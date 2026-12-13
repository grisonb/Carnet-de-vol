// v1.07 (R261) : frais d'escale envoyés par la « Fiche de suivi de vol » (frais: { type: 'journee' | 'j1' | 'j2' }) : posés à la
// reprise EXACTEMENT comme un appui sur la case : J.1 -> recopié au vol du même jour sans case, J.2 tout seul le lendemain ;
// vol journée ; sans champ : rien ; « detachement » / valeur inconnue : ignorés sans erreur ; vol déjà importé dont la case a été
// choisie à la main : gardée ; vol NPF-Q400 : champ ignoré. Totaux d'heures inchangés.
// FAUX NAS local ; vols, avions et personnes INVENTÉS ; aucune adresse extérieure. Usage : node tests/navigateur/v107.mjs
import { createServer } from 'node:http';
import { serveur, playwright, verifier } from './outils.mjs';

const MDP_NAS = 'mot-de-passe-essai-nas';
const H = '2026-01-01T00:00:00Z';
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const AVIONS = [{ id: 'a73', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: 'M73', indicatif: '', equipage: 'MP',
  moteurs: 'ME', moteur: 'T', surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const vol = (id, date, x = {}) => ({ id, date, hDep: '13:00', hArr: '14:00', mode: 'utc', dep: 'LFMN', arr: 'LFMN', escales: [], avionId: 'a73', tempsTotal: 60,
  tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, regleIFR: false,
  tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H, ...x });
const MEME_JOUR = vol('v-meme', '2025-09-10');                       // même jour que le J.1 reçu, sans case
const LENDEMAIN = vol('v-lend', '2025-09-11');                       // lendemain, sans case -> J.2 tout seul
const MAIN = vol('v-main', '2025-09-20', { npfId: 'fs-m', npfExporteLe: '2026-11-07T10:00:00Z', frais: { type: 'journee', le: H } }); // case choisie à la main
const v2 = (id, date, x = {}) => ({ format: 'carnet-vol-npf', version: 2, id, exporteLe: '2026-11-07T10:00:00Z', date, blocDepart: '09:00',
  blocArrivee: '11:00', nomAvion: 'M73', depart: 'LFMN', arrivee: 'LFMN', source: 'fiche-suivi-vol', ...x });
const DEPOTS = [v2('fs-j1', '2025-09-10', { frais: { type: 'j1' } }), v2('fs-jour', '2025-09-14', { frais: { type: 'journee' } }), v2('fs-sans', '2025-09-15'),
  v2('fs-det', '2025-09-16', { frais: { type: 'detachement' } }), v2('fs-xyz', '2025-09-17', { frais: { type: 'xyz', pays: 'NULLE PART' } }),
  v2('fs-m', '2025-09-20', { exporteLe: '2026-11-07T12:00:00Z', frais: { type: 'j1' } })];
const NPF = { ...v2('npf-n', '2025-09-18', { frais: { type: 'j1' } }), source: undefined };

const nas = { vols: new Map(DEPOTS.map(v => [v.id, v])) };
const srv = await serveur();
const fauxNas = createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), action = u.searchParams.get('action');
  const cors = { 'Access-Control-Allow-Origin': srv.origine, 'Access-Control-Allow-Headers': 'Content-Type, X-Carnet-Cle, X-Carnet-Empreinte',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const json = d => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  req.on('data', () => {});
  req.on('end', () => {
    if (req.headers['x-carnet-cle'] !== MDP_NAS) return json({ erreur: 'mot-de-passe', code: 401 });
    if (action === 'vols-liste') return json({ vols: [...nas.vols.values()] });
    if (action === 'vol-retirer') { const id = u.searchParams.get('id'); return json({ ok: true, retire: nas.vols.delete(id) }); }
    if (action === 'envoyer') return json({ ok: true, vols: 0, taille: 0 });
    json({ erreur: 'action', code: 400 });
  });
});
await new Promise(ok => fauxNas.listen(0, '127.0.0.1', ok));
const ADRESSE_NAS = `http://127.0.0.1:${fauxNas.address().port}/carnet-api/`;

const { chromium } = playwright();
const nav = await chromium.launch();
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR',
  timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
const bloquees = [], erreurs = [];
await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
const p = await ctx.newPage();
p.on('pageerror', e => erreurs.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control/.test(m.text())) erreurs.push(m.text()); });
const tout = () => p.evaluate(async () => { const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
  const l = await new Promise(ok => { const r = db.transaction('vols').objectStore('vols').getAll(); r.onsuccess = () => ok(r.result); }); db.close(); return l; });
const ouvrir = async id => { await p.click('#npf-bandeau'); await p.waitForSelector('#npf-l'); await p.click(`#npf-l [data-npf="${id}"]`);
  if (await p.waitForSelector('#nu-ok', { timeout: 1500 }).catch(() => null)) await p.click('#nu-ok');
  await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(200); };
const caseCochee = () => p.evaluate(() => document.querySelector('#fe-zone [data-fe][aria-checked="true"]')?.dataset.fe || null);
const valider = async () => { await p.click('#f-ok'); if (await p.isVisible('#tv-ok')) await p.click('#tv-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(500); };
const parNpf = async id => (await tout()).find(v => v.npfId === id);
const sansFrais = v => { const { frais: _f, ...r } = v; return JSON.stringify(r); };
const totaux = l => l.reduce((t, v) => [t[0] + (v.tempsTotal || 0), t[1] + (v.tempsCdB || 0), t[2] + (v.tempsIFR || 0), t[3] + (v.tempsNuit || 0)], [0, 0, 0, 0]);

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, adr, mdp]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite');
    for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    const g = t.objectStore('reglages'); g.put({ cle: 'nasAdresse', valeur: adr }); g.put({ cle: 'nasMotDePasse', valeur: mdp }); g.put({ cle: 'nasAuto', valeur: false });
    g.put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, [MEME_JOUR, LENDEMAIN, MAIN], ADRESSE_NAS, MDP_NAS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier(await p.evaluate(async () => (await import('./js/version.js')).VERSION) === '1.07', 'version 1.07');
  await p.waitForFunction(() => !document.getElementById('npf-bandeau').hidden, null, { timeout: 10000 });

  console.log('J.1 reçu : case J.1 cochée dans le brouillon, recopiée au vol du même jour, J.2 tout seul le lendemain');
  await ouvrir('fs-j1');
  verifier(await caseCochee() === 'j1', `brouillon : case « ${await caseCochee()} »`);
  verifier((await tout()).every(v => !v.npfId || v.npfId === 'fs-m') && !(await tout()).find(v => v.id === 'v-meme').frais, '  rien d\'enregistré avant Valider');
  await valider();
  let l = await tout();
  const j1 = l.find(v => v.npfId === 'fs-j1'), meme = l.find(v => v.id === 'v-meme'), lend = l.find(v => v.id === 'v-lend');
  verifier(j1.frais && j1.frais.type === 'j1' && j1.frais.depot === true && !j1.frais.auto, `vol reçu : J.1 (${JSON.stringify(j1.frais)})`);
  verifier(meme.frais && meme.frais.type === 'j1' && sansFrais(meme) === sansFrais(MEME_JOUR), 'vol du même jour : J.1 recopié, rien d\'autre ne change');
  verifier(lend.frais && lend.frais.type === 'j2' && lend.frais.auto === true && sansFrais(lend) === sansFrais(LENDEMAIN), 'lendemain : J.2 tout seul (auto), rien d\'autre ne change');
  verifier(j1.tempsTotal === 120 && j1.tempsCdB === 120, `heures du vol reçu : ${j1.tempsTotal} min`);

  console.log('Vol journée reçu');
  await ouvrir('fs-jour'); verifier(await caseCochee() === 'journee', 'brouillon : Vol journée'); await valider();
  verifier((await parNpf('fs-jour')).frais?.type === 'journee', 'enregistré : Vol journée');

  console.log('Sans champ, « detachement », valeur inconnue : aucune case, aucune erreur');
  for (const id of ['fs-sans', 'fs-det', 'fs-xyz']) {
    await ouvrir(id); const c = await caseCochee(); await valider();
    const v = await parNpf(id);
    verifier(c === null && v && !(v.frais && v.frais.type), `${id} : aucune case (${JSON.stringify(v && v.frais)})`);
  }

  console.log('Vol déjà importé, case choisie à la main (Vol journée) ; la fiche envoie J.1 : gardée');
  await ouvrir('fs-m');
  verifier(await caseCochee() === 'journee', `brouillon de mise à jour : case « ${await caseCochee()} » gardée`);
  await valider();
  const m = await parNpf('fs-m');
  verifier(m.id === 'v-main' && m.frais.type === 'journee' && !m.frais.depot, `enregistré : ${JSON.stringify(m.frais)}`);

  console.log('Vol NPF-Q400 (autre source) avec un champ frais : ignoré');
  const b = await p.evaluate(async n => { const { brouillonNpf, fraisNpf } = await import('./js/npf.js');
    return [brouillonNpf(n).frais, fraisNpf({ ...n, source: 'fiche-suivi-vol', simulation: true }), fraisNpf({ ...n, source: 'fiche-suivi-vol' }), fraisNpf({ ...n, source: 'fiche-suivi-vol', frais: 'j1' })]; }, NPF);
  verifier(JSON.stringify(b) === JSON.stringify([null, null, 'j1', null]), `NPF-Q400 : null ; simulation : null ; fiche : j1 ; frais mal formé : null (${JSON.stringify(b)})`);

  console.log('Totaux d\'heures : seulement les vols reçus en plus');
  l = await tout();
  const recus = l.filter(v => v.npfId), h = v => JSON.stringify([v.tempsTotal, v.tempsCdB, v.tempsIFR, v.tempsNuit, v.attJour, v.attNuit]);
  verifier(JSON.stringify(totaux(l)) === JSON.stringify(totaux([MEME_JOUR, LENDEMAIN, ...recus])) && recus.length === 6 && recus.every(v => h(v) === h(recus[0])),
    `totaux ${JSON.stringify(totaux(l))} = 2 vols de départ inchangés + 6 vols de la fiche (5 reçus + 1 mis à jour), tous de 2h00 : mêmes heures avec ou sans frais`);

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v1.07 : OK');
} catch (e) {
  console.error(e.message); process.exitCode = 1;
} finally { await nav.close(); srv.fermer(); fauxNas.close(); }
