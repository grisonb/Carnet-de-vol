// v1.12 (R268) : réparation automatique du cache hors ligne. Cache du Carnet supprimé (comme le faisait une autre app du site) -> une
// ouverture avec réseau le recrée en entier -> l'ouverture SANS réseau marche ; seulement les fichiers manquants redemandés, avec
// ?v=<version> ; rien ne manque : aucune demande ; site passé à une autre version : rien de rangé ; vols (inventés) et caches des autres
// applis intacts. Chromium Android 412 px et WebKit iPad. Usage : node tests/navigateur/v112.mjs
// Contre-épreuve : V112_SW=<ancien sw.js> sert ce service worker à la place (le test doit alors échouer).
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE, DOSSIER } from './outils.mjs';

const VERSION = /'([\d.]+)'/.exec(readFileSync(join(RACINE, 'js/numero-version.js'), 'utf8'))[1];
const CACHE = `carnet-app-v${VERSION}`;
const LISTE = [...readFileSync(join(RACINE, 'sw.js'), 'utf8').split('const FICHIERS = [')[1].split('];')[0].matchAll(/'([^']+)'/g)].map(m => DOSSIER + (m[1] === './' ? '' : m[1]));

// Relais devant le serveur de test : note les demandes, coupe le réseau, annonce une autre version
const srv = await serveur();
const relais = { demandes: [], coupe: false, autreVersion: false };
const facade = createServer(async (req, res) => {
  if (relais.coupe) return req.socket.destroy();
  const u = new URL(req.url, 'http://x');
  relais.demandes.push({ chemin: u.pathname, v: u.searchParams.get('v'), t: u.searchParams.has('t') });
  if (process.env.V112_SW && u.pathname === DOSSIER + 'sw.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(readFileSync(process.env.V112_SW)); }
  if (relais.autreVersion && u.searchParams.has('t')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("globalThis.VERSION_CARNET = '99.0';"); }
  const r = await fetch(srv.origine + req.url);
  res.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || '' }); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise(ok => facade.listen(0, '127.0.0.1', ok));
const URL_APP = `http://127.0.0.1:${facade.address().port}${DOSSIER}`;

const { chromium, webkit } = playwright();
const navs = [];
const noms = (p, cache) => p.evaluate(async c => (await caches.has(c)) ? (await (await caches.open(c)).keys()).map(q => { const u = new URL(q.url); return u.pathname + u.search; }) : null, cache);
const ouvrir = async ctx => { const p = await ctx.newPage(); await p.goto(URL_APP); await p.waitForSelector('body[data-pret="1"]', { timeout: 20000 }); return p; };
async function attendreCache(p, n) {
  for (let i = 0; i < 50; i++) { const l = await noms(p, CACHE); if (l && l.length >= n) return l; await p.waitForTimeout(200); }
  return (await noms(p, CACHE)) || [];
}

async function essai(nom, moteur, options) {
  Object.assign(relais, { demandes: [], coupe: false, autreVersion: false });
  const nav = await moteur.launch(); navs.push(nav);
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', ...options });
  let p = await ouvrir(ctx);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  verifier((await attendreCache(p, LISTE.length)).length === LISTE.length, `${nom} : v${VERSION} installée, ${LISTE.length} fichiers en cache`);
  // Un vol inventé et les caches d'autres applis
  await p.evaluate(async () => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['vols'], 'readwrite');
    t.objectStore('vols').put({ id: 'essai-112', date: '2026-12-01', hDep: '10:00', hArr: '11:00', mode: 'utc', dep: 'LFTW', arr: 'LFMN', escales: [], avionId: null, tempsTotal: 60,
      fonction: 'cdb', missions: [], feux: 0, compteurs: {}, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, source: 'saisie', creeLe: '2026-12-01T12:00:00Z', modifieLe: '2026-12-01T12:00:00Z' });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  });
  // Page d'une autre appli du site, ouverte pendant tout l'essai avec ses caches (WebKit de test, en mémoire, vide un cache que plus
  // aucune page ne tient : vérifié sans aucun code du Carnet)
  const autre = await ctx.newPage(); await autre.goto(URL_APP.replace(DOSSIER, '/NPF-Q400/'));
  await autre.evaluate(async () => { window.tenus = []; for (const c of ['wb-dash8-essai', 'npf-q400-essai', 'carnet-de-vol-v0.38']) { const k = await caches.open(c); await k.put('/autre/fichier', new Response(c)); window.tenus.push(k); } });
  const vol = q => q.evaluate(async () => JSON.stringify((await import('./js/etat.js')).etat.vols.find(v => v.id === 'essai-112') || null));
  await p.close(); p = await ouvrir(ctx);
  const avant = await vol(p);

  // Rien ne manque : aucune demande de réparation
  relais.demandes = []; await p.close(); p = await ouvrir(ctx); await p.waitForTimeout(800);
  verifier(!relais.demandes.some(d => d.v), `${nom} : rien ne manque : aucun fichier redemandé`);

  // Cache supprimé -> ouverture avec réseau -> recréé
  verifier(await p.evaluate(c => caches.delete(c), CACHE) && await noms(p, CACHE) === null, `${nom} : cache du Carnet supprimé`);
  relais.demandes = []; await p.close(); p = await ouvrir(ctx);
  const apres = await attendreCache(p, LISTE.length);
  verifier(LISTE.every(f => apres.includes(f)) && apres.length === LISTE.length, `${nom} : ouverture avec réseau : cache recréé (${apres.length} / ${LISTE.length} fichiers)`);
  // (sans ?v : seul js/numero-version.js, relu par le navigateur lui-même avec sw.js pour chercher une mise à jour)
  const sansV = relais.demandes.filter(d => LISTE.includes(d.chemin) && !d.v).map(d => d.chemin);
  verifier(sansV.every(c => c === DOSSIER + 'js/numero-version.js'), `${nom} : aucun fichier demandé sans ?v (sauf la recherche de mise à jour du navigateur : ${sansV.length})`);
  const dem = relais.demandes.filter(d => LISTE.includes(d.chemin) && d.v && !d.t);
  verifier(dem.every(d => d.v === VERSION) && dem.length === LISTE.length, `${nom} : chaque fichier demandé une seule fois, avec ?v=${VERSION} (${dem.length} demandes)`);
  const differents = [];
  for (const f of LISTE) {
    const cache = await p.evaluate(async ([c, u]) => { const b = new Uint8Array(await (await (await caches.open(c)).match(u)).arrayBuffer()); let h = 0; for (const x of b) h = (h * 31 + x) >>> 0; return `${b.length}-${h}`; }, [CACHE, f]);
    let h = 0; const b = new Uint8Array(await (await fetch(srv.origine + f)).arrayBuffer()); for (const x of b) h = (h * 31 + x) >>> 0;
    if (cache !== `${b.length}-${h}`) differents.push(f);
  }
  verifier(!differents.length, `${nom} : contenu du cache identique aux fichiers du site (${differents.join(', ')})`);

  // Sans réseau
  await p.close(); relais.coupe = true;
  p = await ouvrir(ctx);
  verifier(await p.evaluate(async u => { try { await fetch(u); return false; } catch { return true; } }, `${URL_APP}sw.js?essai`) && await p.evaluate(() => globalThis.VERSION_CARNET) === VERSION,
    `${nom} : SANS réseau (serveur coupé) : le Carnet s'ouvre, v${VERSION}`);
  verifier(avant !== 'null' && await vol(p) === avant, `${nom} : le vol est intact`);
  relais.coupe = false;

  // Deux fichiers manquants : eux seuls
  const deux = [DOSSIER + 'js/totaux.js', DOSSIER + 'vendor/jspdf.umd.min.js'];
  await p.evaluate(async ([c, l]) => { const k = await caches.open(c); for (const f of l) await k.delete(f); }, [CACHE, deux]);
  relais.demandes = []; await p.close(); p = await ouvrir(ctx);
  const l2 = await attendreCache(p, LISTE.length);
  verifier(l2.length === LISTE.length && relais.demandes.filter(d => d.v && !d.t).map(d => d.chemin).sort().join() === deux.join(), `${nom} : deux fichiers manquants : eux seuls redemandés et rangés`);

  // Manque découvert pendant l'utilisation (app déjà ouverte)
  await p.evaluate(async ([c, f]) => { await (await caches.open(c)).delete(f); await (await fetch(f)).text(); }, [CACHE, deux[1]]);
  verifier((await attendreCache(p, LISTE.length)).includes(deux[1]), `${nom} : fichier manquant servi par le réseau : remis dans le cache`);

  // Le site publie déjà une autre version : rien n'est rangé dans le cache de celle-ci
  relais.autreVersion = true;
  await p.evaluate(async ([c, f]) => { await (await caches.open(c)).delete(f); }, [CACHE, deux[0]]);
  await p.close(); p = await ouvrir(ctx); await p.waitForTimeout(1500);
  verifier(!(await noms(p, CACHE)).includes(deux[0]), `${nom} : autre version en ligne : l'app s'ouvre, rien de mélangé dans le cache`);

  const autres = await p.evaluate(async () => { const r = []; for (const c of ['wb-dash8-essai', 'npf-q400-essai', 'carnet-de-vol-v0.38']) { const m = await caches.has(c) && await (await caches.open(c)).match('/autre/fichier'); r.push(m ? await m.text() : null); } return r; });
  verifier(autres.join() === 'wb-dash8-essai,npf-q400-essai,carnet-de-vol-v0.38' && await vol(p) === avant, `${nom} : caches des autres applis et vol intacts (${autres.join(', ')} ; vol ${await vol(p) === avant})`);
}

try {
  await essai('android-412', chromium, { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true });
  await essai('ipad', webkit, { viewport: { width: 1024, height: 1366 }, isMobile: true, hasTouch: true });
  console.log(`\nv${VERSION} : OK`);
} catch (e) { console.error(e.message); console.log(`\nv${VERSION} : KO`); process.exitCode = 1; } finally {
  for (const n of navs) await n.close();
  facade.closeAllConnections(); facade.close(); srv.fermer();
}
