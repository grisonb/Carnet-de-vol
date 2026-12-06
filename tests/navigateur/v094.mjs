// v0.94 : R238 fond jaune pâle quand le filtre « vols à vérifier » est actif ; R239 temps de nuit recalculé (règle R207) quand on modifie
// l'heure d'un vol enregistré, avec une alerte (pas si Temps Nuit a été touché à la main) ; R240 bouton « Corriger » dans l'anomalie
// « Arrivée de nuit : 0 atterrissage de nuit » (pas de bouton si R207 ne voit pas de nuit à l'arrivée). Vols INVENTÉS (terrains de la table
// OACI publique) ; Dash 8 en dixièmes comme dans l'app ; aucun serveur extérieur. Usage : node tests/navigateur/v094.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2017-06-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, hArr, dep, arr, x = {}) => {
  const t = (Date.parse(`${date}T${hArr}:00Z`) - Date.parse(`${date}T${hDep}:00Z`)) / 60000;
  return { id, date, hDep, hArr, mode: 'loc', dep, arr, escales: [], avionId: 'a1', tempsTotal: t, tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: t, tempsCopi: 0, fonction: 'cdb',
    nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0,
    tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x };
};
// coucher du soleil à LFTW le 06/06/2017 : 19h21 UTC (21h21 LOC), nuit (R207) dès 19h51 UTC
const VOLS = [
  vol('jour', '2017-06-05', '17:00', '18:30', 'LFKJ', 'LFTW'),               // arrivée de jour (20h30 LOC)
  vol('main', '2017-06-04', '17:00', '18:30', 'LFKJ', 'LFTW'),               // pour « Temps Nuit touché à la main »
  vol('cas', '2017-06-06', '18:30', '20:00', 'LFKJ', 'LFTW'),                // le cas du pilote : arrivée 22h00 LOC, 0 att de nuit, nuit 0
  vol('eq', '2017-06-06', '16:30', '17:52', 'FKKD', 'FOOL'),                 // Libreville : 26 min après le coucher : nuit pour −6°, pas pour R207
  vol('temoin', '2017-06-07', '18:30', '20:00', 'LFKJ', 'LFTW')];            // jamais ouvert

const srv = await serveur({ dixiemesDefaut: null });
const { chromium } = playwright();
const nav = await chromium.launch();
const bloquees = [], erreurs = [];
const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
const p = await ctx.newPage();
p.on('pageerror', e => erreurs.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/i.test(m.text())) erreurs.push(m.text()); });
const lu = id => p.evaluate(async i => (await import('./js/etat.js')).etat.vols.find(v => v.id === i), id);
const ouvrir = async id => { await p.locator(`.flight[data-id="${id}"] .fl-route`).scrollIntoViewIfNeeded(); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150); };
const heure = async (sel, h) => { await p.fill(sel, ''); await p.type(sel, h); await p.waitForTimeout(150); };
const etatFiche = () => p.evaluate(() => ({ nuit: document.getElementById('c-nuit').value, al: document.getElementById('nuit-al').hidden ? null : document.getElementById('nuit-al').textContent.trim(),
  j: document.getElementById('s-attJour').textContent, n: document.getElementById('s-attNuit').textContent, ok: !document.getElementById('f-ok').hidden }));
const valider = async () => { await p.click('#f-ok'); if (await p.isVisible('#tv-ok')) await p.click('#tv-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250); };
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150); };
const fond = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 94, 'version 0.94 ou suivante');
  const temoin = JSON.stringify(await lu('temoin'));

  console.log('R238 : fond jaune quand le filtre « vols à vérifier » est actif');
  const bleu = await fond();
  await p.click('#an-btn'); await p.waitForTimeout(200);
  const jaune = await fond();
  await p.click('#an-btn'); await p.waitForTimeout(200);
  verifier(bleu === 'rgb(212, 222, 236)' && jaune === 'rgb(247, 233, 166)' && await fond() === bleu, `fond ${bleu} -> filtre : ${jaune} -> retiré : ${await fond()}`);

  console.log('R239 : heure d\'un vol enregistré changée -> nuit recalculée + alerte');
  await ouvrir('jour'); await p.click('#f-edit');
  let f = await etatFiche();
  verifier(f.nuit === '0.0' && f.al === null, 'ouverture : nuit enregistrée (0.0), pas d\'alerte');
  await heure('#f-t1', '2200');
  f = await etatFiche();
  verifier(f.nuit === '0.2' && f.al === '⚠ Temps de nuit recalculé : 0.0 → 0.2 (heures modifiées)' && f.n === '1', `arrivée 22h00 LOC : nuit ${f.nuit}, « ${f.al} », 1 att de nuit (R234)`);
  await valider();
  let v = await lu('jour');
  verifier(v.hArr === '20:00' && v.tempsNuit === 12 && v.attNuit === 1 && v.attJour === 0, `enregistré : nuit ${v.tempsNuit} min, 1 att de nuit`);
  await ouvrir('main'); await p.click('#f-edit');
  await p.fill('#c-nuit', '0.1'); await p.dispatchEvent('#c-nuit', 'input');
  await heure('#f-t1', '2200');
  f = await etatFiche();
  verifier(f.nuit === '0.1' && f.al === null, `Temps Nuit tapé à la main puis heure changée : pas de recalcul (${f.nuit})`);
  await fermer();
  await ouvrir('cas'); await p.click('#f-edit'); await heure('#f-t1', '2200');
  f = await etatFiche();
  verifier(f.nuit === '0.2' && /0\.0 → 0\.2/.test(f.al || ''), `heure retapée à l'identique (22h00) : recalculée aussi (${f.nuit})`);
  await fermer();

  console.log('R240 : correction proposée dans l\'anomalie');
  await ouvrir('cas');
  const corr = await p.evaluate(() => { const b = document.getElementById('an-corr'); return b.hidden ? null : b.textContent; });
  verifier(corr === 'Corriger : 1 att de nuit, 0.2 de nuit' && (await p.textContent('#an-l')).includes('0 atterrissage de nuit'), `bouton : « ${corr} » à côté de « Ignorer »`);
  await p.click('#an-corr'); await p.waitForTimeout(150);
  f = await etatFiche();
  verifier(f.j === '0' && f.n === '1' && f.nuit === '0.2' && f.ok && f.al === '⚠ Temps de nuit recalculé : 0.0 → 0.2' && JSON.stringify(await lu('cas')) === JSON.stringify(VOLS[2]),
    'appui : 1 att de nuit (total inchangé), nuit 0.2, alerte, Valider visible ; rien d\'enregistré avant Valider');
  await valider();
  v = await lu('cas');
  const an = await p.evaluate(async () => (await import('./js/ui/anomalies.js')).anomaliesDe('cas').length);
  verifier(v.attNuit === 1 && v.attJour === 0 && v.tempsNuit === 12 && an === 0 && !(await p.$('.flight[data-id="cas"] .fl-an')), 'Valider : enregistré, anomalie disparue');
  await ouvrir('eq');
  const eq = await p.evaluate(() => ({ an: document.getElementById('an-l').textContent, corr: !document.getElementById('an-corr').hidden }));
  verifier(eq.an.includes('0 atterrissage de nuit') && !eq.corr && await p.isVisible('#an-ign'), 'R207 ne voit pas de nuit à l\'arrivée (Libreville, 26 min après le coucher) : pas de bouton, seulement « Ignorer »');
  await fermer();
  verifier(JSON.stringify(await lu('temoin')) === temoin, 'vol non ouvert : inchangé');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.94 : OK');
} finally { await nav.close(); await srv.fermer(); }
