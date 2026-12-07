// v0.92 : R232 en recherche, bouton « Non reportés sur le papier N » (filtre, avec le texte recherché, rond coché -> N − 1, caché à 0) ;
// R233 « Annuler » sur la question « Vol antérieur au dernier vol » (fiche intacte, rien d'enregistré, question reposée) ; R234 l'atterrissage
// d'arrivée suit l'heure d'arrivée (vol neuf et vol enregistré modifié ; compteur touché -> plus rien ne bouge ; vol non ouvert inchangé).
// Vols INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v092.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-11-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, hArr, x = {}) => ({ id, date, hDep, hArr, mode: 'utc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: null,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const AR = { aReporter: true };
const VOLS = [vol('r1', '2026-11-10', '09:00', '10:00'), vol('r2', '2026-11-11', '09:00', '10:00', { ...AR, arr: 'LFMT' }), vol('r3', '2026-11-12', '09:00', '10:00', AR),
  vol('r4', '2026-11-13', '09:00', '10:00', { ...AR, arr: 'LFMT' }),
  // vol enregistré fini de nuit (décembre, 18h30 UTC à LFML) : 1 att. de nuit
  vol('nuit', '2026-12-02', '16:00', '18:30', { tempsTotal: 150, tempsCdB: 150, attJour: 0, attNuit: 1, tempsNuit: 60 }),
  vol('temoin', '2026-12-03', '16:00', '18:30', { tempsTotal: 150, tempsCdB: 150, attJour: 0, attNuit: 1, tempsNuit: 60 })];

const srv = await serveur({ questionAnterieur: true });
const { chromium } = playwright();
const nav = await chromium.launch();
const bloquees = [], erreurs = [];
const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
const p = await ctx.newPage();
p.on('pageerror', e => erreurs.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/i.test(m.text())) erreurs.push(m.text()); });
const liste = () => p.$$eval('#list .flight', l => l.map(c => c.dataset.id));
const bouton = () => p.evaluate(() => ({ vu: !document.getElementById('nr-btn').hidden, n: document.getElementById('nr-n').textContent, on: document.getElementById('nr-btn').getAttribute('aria-pressed') }));
const att = () => p.evaluate(() => ({ j: document.getElementById('s-attJour').textContent, n: document.getElementById('s-attNuit').textContent }));
const heure = async (sel, h) => { await p.fill(sel, ''); await p.type(sel, h); await p.waitForTimeout(120); };
const lu = id => p.evaluate(async i => (await import('./js/etat.js')).etat.vols.find(v => v.id === i), id);
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150); };

try {
  await p.clock.setFixedTime(new Date('2026-12-05T12:00:00Z'));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 92, 'version 0.92 ou suivante');
  const temoin = JSON.stringify(await lu('temoin'));

  console.log('R232 : non reportés sur le papier');
  verifier(!(await bouton()).vu, 'hors recherche : bouton caché');
  await p.click('#q-open'); await p.waitForTimeout(150);
  let b = await bouton();
  verifier(b.vu && b.n === '3' && b.on === 'false', `recherche ouverte : « Non reportés sur le papier ${b.n} »`);
  await p.click('#nr-btn'); await p.waitForTimeout(150);
  verifier(JSON.stringify(await liste()) === '["r4","r3","r2"]' && (await bouton()).on === 'true', `appui : seulement les vols sans rond vert (${(await liste()).join(', ')})`);
  await p.fill('#q', 'LFMT'); await p.dispatchEvent('#q', 'input'); await p.waitForTimeout(300);
  verifier(JSON.stringify(await liste()) === '["r4","r2"]', `avec la recherche « LFMT » : ${(await liste()).join(', ')}`);
  await p.click('.flight[data-id="r2"] [data-rep]'); await p.waitForTimeout(300);
  b = await bouton();
  // v0.93 (R235) : la liste filtrée est figée tant qu'on ne retouche pas le filtre (bouton, texte, Du / Au, loupe) : le vol coché reste affiché
  // (rond vert, il peut être décoché) ; N suit tout de suite ; filtre actif : bouton visible même à 0 (pour pouvoir l'éteindre)
  verifier(b.n === '2' && JSON.stringify(await liste()) === '["r4","r2"]', `rond du 11/11 coché : ${b.n}, il reste affiché jusqu'au changement du filtre`);
  await p.fill('#q', ''); await p.dispatchEvent('#q', 'input'); await p.waitForTimeout(300);
  verifier(JSON.stringify(await liste()) === '["r4","r3"]', `texte effacé : la liste se refait, le 11/11 coché n'y est plus (${(await liste()).join(', ')})`);
  for (const id of ['r3', 'r4']) { await p.click(`.flight[data-id="${id}"] [data-rep]`); await p.waitForTimeout(300); }
  b = await bouton();
  verifier(b.vu && b.n === '0' && b.on === 'true' && JSON.stringify(await liste()) === '["r4","r3"]', `tous reportés : N = ${b.n}, bouton encore visible (filtre actif), vols cochés encore affichés`);
  await p.click('#nr-btn'); await p.waitForTimeout(150);
  b = await bouton();
  verifier(!b.vu && (await liste()).length === VOLS.length, 'filtre éteint : bouton caché (0), tous les vols de nouveau');
  await p.click('#q-open'); await p.waitForTimeout(150);

  console.log('R234 : vol neuf, l\'atterrissage d\'arrivée suit l\'heure');
  await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  if (await p.getAttribute('#tz-utc', 'aria-pressed') !== 'true') await p.click('#tz-utc');
  await p.fill('#f-date', '2026-12-01'); await p.dispatchEvent('#f-date', 'input'); await p.dispatchEvent('#f-date', 'change');
  await p.fill('#f-dep', 'LFTW'); await p.dispatchEvent('#f-dep', 'input'); await p.fill('#f-arr', 'LFML'); await p.dispatchEvent('#f-arr', 'input');
  await heure('#f-t0', '1500'); await heure('#f-t1', '1830');
  let a = await att();
  verifier(a.j === '0' && a.n === '1', `arrivée 18h30 UTC (nuit) : ${a.j} jour / ${a.n} nuit`);
  await heure('#f-t1', '1600'); a = await att();
  verifier(a.j === '1' && a.n === '0', `corrigée à 16h00 (jour) : ${a.j} jour / ${a.n} nuit`);
  await heure('#f-t1', '1830'); a = await att();
  verifier(a.j === '0' && a.n === '1', `et l'inverse (18h30) : ${a.j} jour / ${a.n} nuit`);

  console.log('R233 : Annuler sur la question « Vol antérieur au dernier vol »');
  await p.fill('#f-rem', 'GARDÉ'); await p.click('#f-ok');
  await p.waitForSelector('#ar-modal:not([hidden])');
  const bts = await p.$$eval('#ar-q button', l => l.map(x => x.textContent.trim()));
  verifier(JSON.stringify(bts) === '["Annuler","Non","Oui"]', `boutons : ${bts.join(' / ')} (Annuler à gauche)`);
  const n0 = (await p.evaluate(async () => (await import('./js/etat.js')).etat.vols.length));
  await p.click('#ar-qann'); await p.waitForSelector('#ar-modal', { state: 'hidden' });
  verifier(await p.isVisible('#v-saisie') && await p.inputValue('#f-rem') === 'GARDÉ' && await p.inputValue('#f-t1') === '18h30' && (await p.evaluate(async () => (await import('./js/etat.js')).etat.vols.length)) === n0,
    'Annuler : retour à la fiche, saisie intacte, rien d\'enregistré');
  await p.click('#f-ok');
  await p.waitForSelector('#ar-modal:not([hidden])');
  verifier(true, 'Valider : la question est reposée');
  await p.click('#ar-non'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(200);
  const nv = await p.evaluate(async () => (await import('./js/etat.js')).etat.vols.find(v => v.remarques === 'GARDÉ'));
  verifier(nv && nv.attJour === 0 && nv.attNuit === 1, 'Non : enregistré (1 att. de nuit)');

  console.log('R234 : vol enregistré modifié');
  await p.click('.flight[data-id="nuit"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#f-edit'); await p.waitForTimeout(100);
  a = await att();
  verifier(a.j === '0' && a.n === '1', 'ouverture : répartition enregistrée affichée telle quelle');
  await heure('#f-t1', '1600'); a = await att();
  verifier(a.j === '1' && a.n === '0', `heure d'arrivée corrigée à 16h00 : ${a.j} jour / ${a.n} nuit`);
  await heure('#f-t1', '1830'); a = await att();
  verifier(a.j === '0' && a.n === '1', `remise à 18h30 : ${a.j} jour / ${a.n} nuit`);
  await heure('#f-t1', '1600');
  await p.click('#f-ok'); if (await p.isVisible('#tv-ok')) await p.click('#tv-ok');
  await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(200);
  const v1 = await lu('nuit');
  verifier(v1.hArr === '16:00' && v1.attJour === 1 && v1.attNuit === 0, 'enregistré : 16h00, 1 att. de jour, total inchangé');
  await p.click('.flight[data-id="nuit"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#f-edit'); await p.waitForTimeout(100);
  await p.locator('#ter-arr').scrollIntoViewIfNeeded(); await p.click('#ter-arr [data-s="attNuit"][data-d="1"]'); await p.click('#ter-arr [data-s="attJour"][data-d="-1"]'); await p.waitForTimeout(80);
  await heure('#f-t1', '1500'); a = await att();
  verifier(a.j === '0' && a.n === '1', `compteurs touchés à la main, puis heure changée : plus rien ne bouge (${a.j} jour / ${a.n} nuit)`);
  await fermer();
  verifier(JSON.stringify(await lu('temoin')) === temoin, 'vol non ouvert : inchangé');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.92 : OK');
} finally { await nav.close(); await srv.fermer(); }
