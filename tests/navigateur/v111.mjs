// v1.11 (R267) : adresse du NAS écrite dans l'appli, seulement le mot de passe à taper. Plus de case d'adresse ; mot de passe + « Tester »
// sur un appareil neuf ; appareils « mis à jour » avec une ancienne adresse enregistrée (plusieurs écritures) toujours connectés sans rien
// retaper ; adresse enregistrée différente : signalée, toujours utilisée, « Utiliser l'adresse de l'appli ». L'adresse de l'appli est
// remplacée ICI par celle d'un FAUX NAS local (serveur({ nasDefaut })) ; aucun appel au vrai NAS. Mots de passe et dépôts INVENTÉS.
// Chromium profil Android 412 px et WebKit iPad ; captures. Usage : node tests/navigateur/v111.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const MDP = 'mot-de-passe-essai-111';
const DEPOT = { format: 'carnet-vol-npf', version: 2, id: 'dep-111', exporteLe: '2026-12-18T15:00:00Z', date: '2026-12-18', blocDepart: '11:00',
  blocArrivee: '12:30', nomAvion: 'M91', depart: 'LFMN', arrivee: 'LFMN', source: 'fiche-suivi-vol' };

// ---------- Faux NAS (test, copie, vols déposés, synchro vide) ; chaque demande notée ----------
async function fauxNas(nom) {
  const n = { nom, demandes: [] };
  const s = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), action = u.searchParams.get('action');
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Carnet-Cle, X-Carnet-Empreinte', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
    req.resume();
    req.on('end', () => {
      n.demandes.push({ chemin: u.pathname, action, cle: req.headers['x-carnet-cle'] === MDP });
      const json = o => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.headers['x-carnet-cle'] !== MDP) return json({ erreur: 'mot-de-passe', code: 401 });
      if (action === 'test') return json({ ok: true, copies: 3, cle: 'carnet', version: 6 });
      if (action === 'envoyer') return json({ ok: true, id: 'x', vols: 1, taille: 1, verification: 'empreinte' });
      if (action === 'liste') return json({ ok: true, copies: [] });
      if (action === 'vols-liste') return json({ vols: [DEPOT] });
      if (action === 'synchro-etat') return json({ ok: true, rev: 0, nombres: {} });
      if (action === 'synchro-recevoir') return json({ ok: true, rev: 0, elements: [], suite: false, jusqua: 0 });
      if (action === 'synchro-envoyer') return json({ ok: true, rev: 0, acceptees: [], deja: [], conflits: [] });
      json({ erreur: 'action', code: 400 });
    });
  });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  n.port = s.address().port; n.fermer = () => s.close();
  return n;
}
const A = await fauxNas('NAS de l\'appli'), B = await fauxNas('autre NAS');
const ADRESSE = `http://127.0.0.1:${A.port}/carnet-api/`; // remplace https://grisonb.synology.me/carnet-api/ dans ce test seulement
const srv = await serveur({ nasDefaut: ADRESSE });

const { chromium, webkit } = playwright();
const navs = [], erreurs = [], bloquees = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
async function appareil(nom, moteur, options) {
  const nav = await moteur.launch(); navs.push(nav);
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', ...options });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); bloquees.push(u.href); return r.abort(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  p.on('pageerror', e => erreurs.push(`${nom} : ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control|access control|Load failed|NetworkError|Could not connect|127\.0\.0\.1:9/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  return p;
}
// Réglages laissés par l'ancienne version (adresse + mot de passe tapés), puis relance = mise à jour de l'app
async function ancienAppareil(p, adresse) {
  await p.evaluate(async ([adr, mdp]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['reglages'], 'readwrite'), g = t.objectStore('reglages');
    g.put({ cle: 'nasAdresse', valeur: adr }); g.put({ cle: 'nasMotDePasse', valeur: mdp }); g.put({ cle: 'nasAuto', valeur: true });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [adresse, MDP]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
}
const ouvrirNas = async p => { await p.evaluate(async () => (await import('./js/ui/nas.js')).ecranNas()); await p.waitForSelector('#nas-mdp'); };
const fermer = async p => { await p.click('#ou-x'); };
async function tester(p) {
  await p.click('#nas-test');
  await p.waitForFunction(() => /OK|refusé|répond pas|invalide|Pas de réseau/i.test(document.getElementById('nas-res').textContent) && !/en cours/.test(document.getElementById('nas-res').textContent), null, { timeout: 25000 });
  return p.textContent('#nas-res');
}
const config = p => p.evaluate(async () => { const m = await import('./js/ui/nas.js'), e = await import('./js/etat.js'); const c = m.configNas(); return { url: c.url, ok: c.configuree, enregistree: e.reglage('nasAdresse') || '' }; });
const npf = p => p.evaluate(async () => (await import('./js/ui/npf.js')).verifierVolsNpf());

async function appareilNeuf(nom, p, capture) {
  // Plus › Synchro du carnet (pas encore réglée) -> « Mot de passe du NAS › »
  await p.click('.tabs button[data-v="plus"]'); await p.click('#pl-sync'); await p.waitForSelector('#sy-nas');
  verifier(/^Mot de passe du NAS/.test((await p.textContent('#sy-nas')).trim()), `${nom} : Synchro pas réglée -> « ${(await p.textContent('#sy-nas')).trim()} »`);
  await p.click('#sy-nas'); await p.waitForSelector('#nas-mdp');
  const champs = await p.evaluate(() => [...document.querySelectorAll('#outil input')].map(i => `${i.id}:${i.type}`));
  verifier(!champs.some(c => /url/.test(c)) && !(await p.$('#nas-adr')) && !/Adresse de la copie/.test(await p.textContent('#outil')),
    `${nom} : plus de case d'adresse (cases : ${champs.join(', ')})`);
  verifier(await p.isVisible('#nas-test') && await p.isVisible('#nas-ok') && !(await p.$('#nas-autre')), `${nom} : mot de passe, « Tester », « Enregistrer », pas d'autre adresse signalée`);
  await p.fill('#nas-mdp', 'mauvais-mot-de-passe');
  let r = await tester(p);
  verifier(/refusé/i.test(r), `${nom} : mauvais mot de passe : « ${r} »`);
  const avant = A.demandes.length;
  await p.fill('#nas-mdp', MDP);
  r = await tester(p);
  verifier(/^OK : le NAS répond/.test(r) && A.demandes.slice(avant).some(d => d.action === 'test' && d.cle && d.chemin === '/carnet-api/carnet.php'),
    `${nom} : mot de passe seul + Tester : « ${r} » (demande reçue par le NAS de l'appli, /carnet-api/carnet.php)`);
  await p.screenshot({ path: join(CAPT, capture) });
  await p.click('#nas-ok'); await p.waitForTimeout(400);
  const c = await config(p);
  verifier(c.ok && c.url === ADRESSE + 'carnet.php' && c.enregistree === '', `${nom} : enregistré : connecté à l'adresse de l'appli, aucune adresse écrite sur l'appareil`);
  await fermer(p);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  const v = await npf(p);
  verifier(v.statut === 'ok' && v.n === 1, `${nom} : après relance, vols déposés lus sur le NAS de l'appli (${v.statut}, ${v.n})`);
  await ouvrirNas(p);
  verifier(await p.inputValue('#nas-mdp') === MDP, `${nom} : mot de passe gardé`);
  await fermer(p);
}

async function anciennesAdresses(nom, p, captureAutre) {
  const ecritures = [ADRESSE, ADRESSE.replace(/\/$/, ''), ADRESSE + 'carnet.php', `  ${ADRESSE}  `, ADRESSE.replace('http://', 'HTTP://')];
  for (const adr of ecritures) {
    await ancienAppareil(p, adr);
    const c = await config(p), avant = A.demandes.length;
    await ouvrirNas(p);
    const mdp = await p.inputValue('#nas-mdp'), autre = !!(await p.$('#nas-autre'));
    const r = await tester(p);
    verifier(c.ok && c.enregistree === adr && mdp === MDP && !autre && /^OK/.test(r) && A.demandes.slice(avant).some(d => d.action === 'test' && d.cle),
      `${nom} : ancienne adresse « ${adr.trim()} » : toujours connecté sans rien retaper, adresse gardée, rien de signalé`);
    await fermer(p);
  }
  // Sans /carnet-api (dossier différent) : signalée, toujours utilisée telle quelle
  const racine = `http://127.0.0.1:${A.port}/`;
  await ancienAppareil(p, racine);
  let avant = A.demandes.length;
  await ouvrirNas(p);
  let r = await tester(p);
  verifier(await p.isVisible('#nas-autre') && /^OK/.test(r) && A.demandes.slice(avant).some(d => d.chemin === '/carnet.php' && d.cle),
    `${nom} : ancienne adresse sans /carnet-api : signalée, toujours utilisée (/carnet.php)`);
  await fermer(p);
  // Adresse d'un autre NAS : signalée, toujours utilisée ; « Utiliser l'adresse de l'appli »
  const autreAdr = `http://127.0.0.1:${B.port}/carnet-api/`;
  await ancienAppareil(p, autreAdr);
  avant = B.demandes.length;
  const v = await npf(p);
  verifier(v.statut === 'ok' && B.demandes.slice(avant).some(d => d.action === 'vols-liste'), `${nom} : adresse d'un autre NAS : toujours utilisée (vols déposés lus sur lui)`);
  await ouvrirNas(p);
  verifier(await p.isVisible('#nas-autre') && (await p.textContent('#nas-autre')).includes(autreAdr), `${nom} : adresse différente affichée : « ${(await p.textContent('#nas-autre')).slice(0, 70)}… »`);
  await p.screenshot({ path: join(CAPT, captureAutre) });
  await p.click('#nas-defaut'); await p.waitForTimeout(400);
  const c = await config(p);
  avant = A.demandes.length;
  r = await tester(p);
  verifier(c.ok && c.url === ADRESSE + 'carnet.php' && c.enregistree === '' && !(await p.$('#nas-autre')) && await p.inputValue('#nas-mdp') === MDP && /^OK/.test(r)
    && A.demandes.slice(avant).some(d => d.action === 'test'), `${nom} : « Utiliser l'adresse de l'appli » : adresse de l'appli, mot de passe gardé, Tester OK`);
  await fermer(p);
}

try {
  const P = await appareil('android-412', chromium, { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ANDROID });
  verifier(await P.evaluate(() => globalThis.VERSION_CARNET) === '1.11', 'version 1.11');
  // Écritures de la vraie adresse : même script que l'adresse de l'appli (calcul seulement, aucun appel réseau)
  const vraies = await P.evaluate(async () => {
    const { urlApi } = await import('./js/copieur.js'), { NAS_DEFAUT } = await import('./js/ui/nas.js');
    const ref = urlApi(NAS_DEFAUT);
    return { defaut: NAS_DEFAUT, pareilles: ['grisonb.synology.me/carnet-api', 'https://grisonb.synology.me/carnet-api/', 'https://grisonb.synology.me/carnet-api',
      'grisonb.synology.me/carnet-api/carnet.php', ' HTTPS://grisonb.synology.me/carnet-api/ '].map(a => urlApi(a) === ref), autre: urlApi('grisonb.synology.me') === ref };
  });
  verifier(vraies.defaut === 'https://grisonb.synology.me/carnet-api/' && vraies.pareilles.every(Boolean) && !vraies.autre,
    'adresse écrite dans l\'appli = https://grisonb.synology.me/carnet-api/ ; avec ou sans https://, / final, carnet.php : même adresse');
  await appareilNeuf('android-412', P, 'v111-android-412-mot-de-passe.png');
  await anciennesAdresses('android-412', P, 'v111-android-412-autre-adresse.png');

  const I = await appareil('ipad', webkit, { viewport: { width: 1024, height: 1366 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD });
  await appareilNeuf('ipad', I, 'v111-ipad-mot-de-passe.png');
  await anciennesAdresses('ipad', I, 'v111-ipad-autre-adresse.png');

  verifier(bloquees.length === 0, `aucune demande hors du serveur local (${bloquees.slice(0, 3).join(', ')})`);
  verifier(erreurs.length === 0, `aucune erreur (${erreurs.slice(0, 3).join(' | ')})`);
  console.log('\nv1.11 : OK');
} catch (e) {
  console.error(e.message); console.log('\nv1.11 : KO'); process.exitCode = 1;
} finally {
  for (const n of navs) await n.close();
  srv.fermer(); A.fermer(); B.fermer();
}
