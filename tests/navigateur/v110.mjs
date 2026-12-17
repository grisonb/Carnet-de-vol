// v1.10 (R266) : « Valider » un vol déposé (Fiche de suivi de vol, NPF-Q400) : message et bouton grisé dès l'appui (< 0,2 s), double appui
// sans effet, réservation et synchro en même temps (un aller-retour au NAS au lieu de deux), NAS qui ne répond pas : message au bout de ~10 s,
// rien d'enregistré, rien de perdu, bouton de nouveau actif ; toujours un seul vol entre deux appareils (en même temps, dépôt « remplace ») ;
// vol saisi à la main inchangé. FAUX NAS local (rapide, lent, éteint = ne répond jamais) ; vols et dépôts INVENTÉS.
// Téléphone Android (Chromium 412 px, référence) et iPad (WebKit, modification) ; captures. Usage : node tests/navigateur/v110.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-11-01T08:00:00Z';
const depot = (id, date, x = {}) => ({ format: 'carnet-vol-npf', version: 2, id, exporteLe: '2026-12-16T15:00:00Z', date, blocDepart: '11:00', blocArrivee: '12:30',
  nomAvion: 'M91', depart: 'LFMN', arrivee: 'LFMN', ...x });
const FICHE = { source: 'fiche-suivi-vol' };
const DEPOTS = [depot('dep-f1', '2026-12-01', FICHE), depot('dep-n1', '2026-12-02'), depot('dep-f2', '2026-12-03', FICHE), depot('dep-f3', '2026-12-04', FICHE),
  depot('dep-f4', '2026-12-05', FICHE), depot('dep-n5', '2026-12-06'), depot('dep-f6', '2026-12-07', FICHE)];

// ---------- Faux NAS v5 : synchro + vols déposés ; `lent` = attente avant chaque réponse ; `eteint` = ne répond jamais ----------
const nas = { mdp: 'mot-de-passe-essai-110', rev: 0, el: new Map(), depots: new Map(DEPOTS.map(d => [d.id, d])), lent: 0, eteint: false, retraits: [], enSuspens: [] };
const faux = createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), action = u.searchParams.get('action');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Carnet-Cle, X-Carnet-Empreinte', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (nas.eteint) { nas.enSuspens.push(req.socket); return; } // le NAS ne répond pas (connexion laissée ouverte)
  const morceaux = [];
  req.on('data', m => morceaux.push(m));
  req.on('end', () => setTimeout(() => {
    const json = o => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.headers['x-carnet-cle'] !== nas.mdp) return json({ erreur: 'mot-de-passe', code: 401 });
    if (action === 'test') return json({ ok: true, copies: 0, cle: 'carnet', version: 5 });
    if (action === 'envoyer') return json({ ok: true, id: 'x', vols: 1, taille: 1, verification: 'empreinte' });
    if (action === 'vols-liste') return json({ vols: [...nas.depots.values()] });
    if (action === 'vol-retirer') { const id = u.searchParams.get('id'), retire = nas.depots.delete(id); nas.retraits.push([id, retire]); return json({ ok: true, retire }); }
    if (action === 'vol-depot') { const v = JSON.parse(Buffer.concat(morceaux).toString()); nas.depots.set(v.id, v); return json({ ok: true, id: v.id, remplace: false }); }
    if (action === 'synchro-etat') return json({ ok: true, rev: nas.rev, nombres: {} });
    if (action === 'synchro-recevoir') {
      const depuis = Number(u.searchParams.get('depuis')), limite = Number(u.searchParams.get('limite'));
      const tous = [...nas.el.entries()].filter(([, e]) => e.rev > depuis).sort((a, b) => a[1].rev - b[1].rev);
      const page = tous.slice(0, limite).map(([cle, e]) => ({ magasin: cle.split('/')[0], id: cle.slice(cle.indexOf('/') + 1), ...e }));
      const suite = tous.length > limite;
      return json({ ok: true, rev: nas.rev, elements: page, suite, jusqua: suite ? page.at(-1).rev : nas.rev });
    }
    if (action === 'synchro-envoyer') {
      const b = JSON.parse(Buffer.concat(morceaux).toString());
      const acceptees = [], deja = [], conflits = [];
      for (const m of b.modifications) {
        const cle = `${m.magasin}/${m.id}`, a = nas.el.get(cle), revA = a ? a.rev : 0, donnees = m.supprime ? null : m.donnees;
        if (a && !!a.supprime === !!m.supprime && JSON.stringify(a.donnees) === JSON.stringify(donnees)) { deja.push({ magasin: m.magasin, id: m.id, rev: revA }); continue; }
        if (m.base !== revA) { conflits.push({ magasin: m.magasin, id: m.id, rev: revA }); continue; }
        nas.rev++; nas.el.set(cle, { rev: nas.rev, supprime: !!m.supprime, donnees, appareil: b.appareil, le: H });
        acceptees.push({ magasin: m.magasin, id: m.id, rev: nas.rev });
      }
      return json({ ok: true, rev: nas.rev, acceptees, deja, conflits });
    }
    json({ erreur: 'action', code: 400 });
  }, nas.lent));
});
await new Promise(ok => faux.listen(0, '127.0.0.1', ok));
const ADRESSE = `http://127.0.0.1:${faux.address().port}/carnet-api/`;

const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400', constructeur: 'ESSAI', nom: 'M91', indicatif: '', equipage: 'MP', moteurs: 'ME',
  moteur: 'T', surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', creeLe: H, modifieLe: H }];
const VOLS = Array.from({ length: 200 }, (_, i) => ({ id: `v${i}`, date: new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10), hDep: '10:00', hArr: '11:30',
  mode: 'utc', dep: 'LFTW', arr: 'LFMN', escales: [], avionId: 'a1', tempsTotal: 90, tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 90, fonction: 'cdb', nomCdB: 'SELF',
  nomCopi: '', missions: ['TRANSPORT ESSAI'], remarques: '', feux: 0, compteurs: {}, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0,
  source: 'saisie', ordre: 1, creeLe: H, modifieLe: H }));

const srv = await serveur();
const { chromium, webkit } = playwright();
const navs = [], erreurs = [], bloquees = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
async function appareil(nom, moteur, options, vols) {
  const nav = await moteur.launch(); navs.push(nav);
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', ...options });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); bloquees.push(u.href); return r.abort(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  p.on('pageerror', e => { if (!/due to access control checks|Connection terminated/.test(e.message)) erreurs.push(`${nom} : ${e.message}`); });
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control|access control|Load failed|NetworkError|Could not connect|Connection terminated|due to access control checks|127\.0\.0\.1:9|aborted|timed out/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([as, vs, url, mdp]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite');
    for (const a of as) t.objectStore('avions').put(a);
    for (const v of vs) t.objectStore('vols').put(v);
    const g = t.objectStore('reglages'); g.put({ cle: 'nasAdresse', valeur: url }); g.put({ cle: 'nasMotDePasse', valeur: mdp }); g.put({ cle: 'nasAuto', valeur: false });
    g.put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, vols, ADRESSE, nas.mdp]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  // chronomètre : appui sur Valider -> message visible ; -> retour au Carnet ou message d'erreur
  await p.evaluate(() => {
    window.__t = {};
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#f-ok') && !document.getElementById('v-saisie').hidden && !e.target.closest('#f-ok').disabled) { window.__t.appui = performance.now(); window.__t.message = null; } }, true);
    new MutationObserver(() => { const b = document.getElementById('f-attente'); if (!b.hidden && window.__t.appui && window.__t.message == null) window.__t.message = performance.now() - window.__t.appui; })
      .observe(document.getElementById('f-attente'), { attributes: true, attributeFilter: ['hidden'] });
  });
  return p;
}
const synchro = p => p.evaluate(async () => (await (await import('./js/ui/synchro.js')).synchroniser()).statut);
const nbVols = (p, id) => p.evaluate(i => import('./js/etat.js').then(m => m.etat.vols.filter(v => v.npfId === i).length), id);
async function ouvrirDepot(p, id) {
  await p.evaluate(async () => (await import('./js/ui/npf.js')).verifierVolsNpf());
  await p.click('.tabs button[data-v="carnet"]'); await p.waitForSelector('#npf-bandeau:not([hidden])', { timeout: 15000 });
  await p.click('#npf-bandeau'); await p.waitForSelector(`#npf-l [data-npf="${id}"]`); await p.click(`#npf-l [data-npf="${id}"]`);
  await p.waitForSelector('#v-saisie:not([hidden])');
}
// Valider : attend le retour au Carnet ou un message ; rend le résultat et les temps
async function valider(p, { double = false } = {}) {
  await p.evaluate(() => { document.getElementById('f-err').textContent = ''; });
  if (double) await p.evaluate(() => { const b = document.getElementById('f-ok'); b.click(); b.click(); setTimeout(() => b.click(), 30); });
  else await p.click('#f-ok');
  const pendant = await p.evaluate(() => ({ grise: document.getElementById('f-ok').disabled, texte: document.getElementById('f-attente').textContent, vu: !document.getElementById('f-attente').hidden }));
  await p.waitForFunction(() => !document.getElementById('v-carnet').hidden || document.getElementById('f-err').textContent, null, { timeout: 30000 });
  return p.evaluate(x => ({ ...x, res: document.getElementById('v-carnet').hidden ? document.getElementById('f-err').textContent : 'enregistre',
    total: performance.now() - window.__t.appui, message: window.__t.message, grise: document.getElementById('f-ok').disabled,
    bandeau: document.getElementById('f-attente').hidden ? '' : document.getElementById('f-attente').textContent }), pendant);
}

let A, B;
try {
  A = await appareil('android-412', chromium, { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ANDROID }, VOLS);
  verifier(await A.evaluate(async () => (await import('./js/version.js')).VERSION) === '1.10', 'version 1.10');
  await A.click('.tabs button[data-v="plus"]'); await A.click('#pl-sync'); await A.click('#sy-ref'); await A.click('#sr-ok');
  await A.waitForFunction(() => /^Synchronisé/.test(document.getElementById('sr-res').textContent), null, { timeout: 60000 }); await A.click('#ou-x');
  B = await appareil('ipad', webkit, { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD }, []);
  await B.click('.tabs button[data-v="plus"]'); await B.click('#pl-sync'); await B.click('#sy-mod'); await B.click('#sc-ok');
  await B.waitForFunction(() => /^À jour/.test(document.getElementById('sc-res').textContent), null, { timeout: 60000 }); await B.click('#ou-x');
  await synchro(A); await synchro(B);

  // 1. NAS rapide, vol de la Fiche, double appui (téléphone)
  await ouvrirDepot(A, 'dep-f1');
  let r = await valider(A, { double: true });
  verifier(r.message != null && r.message < 200 && r.vu && r.grise === false && r.pendant === undefined, `android-412 : message en ${r.message?.toFixed(0)} ms`);
  verifier(r.res === 'enregistre' && await nbVols(A, 'dep-f1') === 1 && nas.retraits.filter(([i]) => i === 'dep-f1').length === 1,
    `android-412 : NAS rapide, appui double : un seul vol, une seule réservation (${r.total.toFixed(0)} ms)`);

  // 2. NAS lent (1,5 s par réponse), vol NPF-Q400 : message pendant l'attente, un seul aller-retour d'attente
  await ouvrirDepot(A, 'dep-n1');
  nas.lent = 1500;
  await A.evaluate(() => { document.getElementById('f-err').textContent = ''; });
  await A.click('#f-ok');
  await A.waitForTimeout(400);
  const enCours = await A.evaluate(() => ({ vu: !document.getElementById('f-attente').hidden, texte: document.getElementById('f-attente').textContent, grise: document.getElementById('f-ok').disabled,
    message: window.__t.message }));
  verifier(enCours.vu && enCours.texte === 'Enregistrement… vérification sur le NAS' && enCours.grise && enCours.message < 200,
    `android-412 : NAS lent : « ${enCours.texte} » affiché en ${enCours.message.toFixed(0)} ms, bouton grisé`);
  await A.screenshot({ path: join(CAPT, 'v110-android-412-attente.png') });
  await A.click('#f-ok', { force: true }); // nouvel appui pendant l'attente : sans effet
  await A.waitForFunction(() => !document.getElementById('v-carnet').hidden || document.getElementById('f-err').textContent, null, { timeout: 30000 });
  const lent = await A.evaluate(() => performance.now() - window.__t.appui);
  nas.lent = 0;
  verifier(await nbVols(A, 'dep-n1') === 1 && nas.retraits.filter(([i]) => i === 'dep-n1').length === 1,
    `android-412 : NAS lent : vol NPF enregistré une fois, en ${(lent / 1000).toFixed(1)} s (un aller-retour de 1,5 s + enregistrement ; avant : deux allers-retours, ≥ 3 s)`);
  verifier(lent < 2900, 'android-412 : NAS lent : moins de deux allers-retours d\'attente');

  // 3. NAS éteint : message au bout de ~10 s, rien d'enregistré, rien de perdu, bouton actif ; puis NAS rallumé : enregistré
  await ouvrirDepot(A, 'dep-f2');
  nas.eteint = true;
  r = await valider(A);
  verifier(/^Le NAS ne répond pas : le vol n'est pas enregistré/.test(r.res) && r.total > 9500 && r.total < 14000,
    `android-412 : NAS éteint : « ${r.res.slice(0, 62)}… » au bout de ${(r.total / 1000).toFixed(1)} s`);
  verifier(r.bandeau.startsWith('Le NAS ne répond pas') && !r.grise && await nbVols(A, 'dep-f2') === 0 && nas.depots.has('dep-f2'),
    'android-412 : NAS éteint : message visible, bouton de nouveau actif, rien d\'enregistré, vol toujours sur le NAS');
  await A.screenshot({ path: join(CAPT, 'v110-android-412-nas-ne-repond-pas.png') });
  nas.eteint = false; for (const k of nas.enSuspens.splice(0)) k.destroy(); // NAS redémarré : les connexions restées ouvertes sont coupées
  await A.waitForTimeout(500);
  r = await valider(A);
  verifier(r.res === 'enregistre' && await nbVols(A, 'dep-f2') === 1 && !nas.depots.has('dep-f2'), 'android-412 : NAS rallumé : nouvel appui sur Valider, vol enregistré');

  // 4. Les deux appareils valident le même vol en même temps (NAS lent) : un seul vol
  await synchro(A); await synchro(B);
  await ouvrirDepot(A, 'dep-n5'); await ouvrirDepot(B, 'dep-n5');
  nas.lent = 800;
  const [ra, rb] = await Promise.all([valider(A), valider(B)]);
  nas.lent = 0;
  const gagnants = [ra, rb].filter(x => x.res === 'enregistre').length;
  verifier(gagnants === 1 && [ra, rb].some(x => /pas enregistré une 2e fois/.test(x.res)), `même vol validé en même temps sur les deux appareils : 1 enregistré, l'autre « pas enregistré une 2e fois »`);
  for (let k = 0; k < 2; k++) { await synchro(A); await synchro(B); }
  verifier(await nbVols(A, 'dep-n5') === 1 && await nbVols(B, 'dep-n5') === 1, 'après synchro : un seul vol sur le téléphone et sur l\'iPad');
  for (const p of [A, B]) if (await p.isVisible('#v-saisie')) { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); }

  // 5. Dépôt « remplace » d'un vol déjà importé ailleurs, pas encore reçu ici : jamais de doublon, dépôt remis sur le NAS
  await ouvrirDepot(B, 'dep-f3');
  r = await valider(B);
  verifier(r.res === 'enregistre' && await nbVols(B, 'dep-f3') === 1, 'ipad : vol de la Fiche importé');
  await synchro(B);
  nas.depots.set('dep-f3', depot('dep-f3', '2026-12-04', { ...FICHE, exporteLe: '2026-12-16T16:00:00Z', blocArrivee: '12:40' })); // la Fiche le renvoie (même id)
  await ouvrirDepot(A, 'dep-f3'); // le téléphone n'a pas encore reçu l'import de l'iPad : le vol lui paraît nouveau
  verifier(await nbVols(A, 'dep-f3') === 0, 'android-412 : le vol importé sur l\'iPad n\'est pas encore reçu ici');
  r = await valider(A);
  for (let k = 0; k < 50 && await nbVols(A, 'dep-f3') === 0; k++) await A.waitForTimeout(200); // le vol de l'iPad arrive par la synchro de fond
  verifier(/déjà dans le carnet/.test(r.res) && await nbVols(A, 'dep-f3') === 1 && nas.depots.has('dep-f3'),
    `android-412 : « déjà dans le carnet » (vu dans ce que le NAS a reçu), pas de 2e vol (${await nbVols(A, 'dep-f3')}), le nouveau dépôt est remis sur le NAS (${nas.depots.has('dep-f3')}) — « ${r.res.slice(0, 50)}… »`);
  await A.click('#cancel'); if (await A.isVisible('#ab-yes')) await A.click('#ab-yes');
  await synchro(B);
  verifier(await nbVols(B, 'dep-f3') === 1, 'ipad : toujours un seul vol');

  // 6. iPad : message immédiat et double appui
  await synchro(A); await synchro(B);
  await ouvrirDepot(B, 'dep-f4');
  nas.lent = 600;
  r = await valider(B, { double: true });
  nas.lent = 0;
  verifier(r.message != null && r.message < 200 && r.res === 'enregistre' && await nbVols(B, 'dep-f4') === 1 && nas.retraits.filter(([i]) => i === 'dep-f4').length === 1,
    `ipad : message en ${r.message?.toFixed(0)} ms, appui double : un seul vol, une seule réservation (${r.total.toFixed(0)} ms)`);
  await ouvrirDepot(B, 'dep-f6');
  nas.lent = 1500;
  await B.evaluate(() => { document.getElementById('f-ok').click(); });
  await B.waitForTimeout(300);
  verifier(await B.isVisible('#f-attente') && await B.isDisabled('#f-ok'), 'ipad : NAS lent : message affiché, bouton grisé');
  await B.screenshot({ path: join(CAPT, 'v110-ipad-attente.png') });
  await B.waitForFunction(() => !document.getElementById('v-carnet').hidden || document.getElementById('f-err').textContent, null, { timeout: 30000 });
  nas.lent = 0;
  verifier(await nbVols(B, 'dep-f6') === 1, 'ipad : NAS lent : vol enregistré une fois');

  // 7. Vol saisi à la main : comportement inchangé (pas de message, pas de demande au NAS avant l'enregistrement)
  await A.click('.tabs button[data-v="carnet"]');
  await A.click('.flight[data-id="v199"] .fl-date'); await A.waitForSelector('#v-saisie:not([hidden])'); await A.click('#f-edit');
  await A.fill('#f-rem', 'REMARQUE ESSAI');
  const avantRetraits = nas.retraits.length;
  r = await valider(A);
  verifier(r.res === 'enregistre' && r.message == null && nas.retraits.length === avantRetraits
    && (await A.evaluate(() => import('./js/etat.js').then(m => m.etat.vols.find(v => v.id === 'v199').remarques))) === 'REMARQUE ESSAI',
    'vol saisi à la main : enregistré comme avant, sans message ni réservation');

  verifier(!bloquees.length, `aucune demande hors du serveur local (${bloquees.slice(0, 3).join(', ')})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.slice(0, 3).join(' | ')})`);
  console.log('\nv1.10 : OK');
} catch (e) {
  console.error(e.message);
  console.error('\nv1.10 : KO');
  process.exitCode = 1;
} finally {
  for (const n of navs) await n.close().catch(() => {});
  faux.closeAllConnections?.(); faux.close(); await srv.fermer();
}
process.exit(process.exitCode || 0);
