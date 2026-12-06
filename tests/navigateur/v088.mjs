// v0.88 : R227 bouton Valider : pour chaque commande de la fiche, vol enregistré -> (Modifier) -> un changement -> Valider visible tout
// de suite -> Valider -> valeur enregistrée. En lecture (sans le crayon) : LOC / UTC (corrigé en v0.88), frais d'escale (cases, IDO,
// repas, pays de la nuit), vue ouverte depuis Plus › Frais d'escale (R208). Commandes enregistrées sur-le-champ (Ignorer l'anomalie,
// clôture de page) : enregistrées sans Valider. Vols INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v088.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2025-01-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: ['BOMBING', 'TRANSPORT'], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, x = {}) => ({ id, date, hDep: '09:00', hArr: '10:00', mode: 'loc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: null,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: 'ABC', nomInstructeur: '', nomExaminateur: '', missions: ['TRANSPORT'], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
// un vol par commande (jours différents : les cases de frais d'un jour ne se mélangent pas)
const IDS = ['rem', 'date', 'heure', 'arr', 'copi', 'fn', 'ifr', 'att', 'appr', 'esc', 'tg', 'mi', 'mode', 'case', 'pap', 'lmode', 'lcase', 'lido', 'lrep', 'lpays', 'fv', 'ign', 'clo'];
const VOLS = IDS.map((id, i) => vol(id, `2025-0${3 + Math.floor(i / 9)}-${String(1 + 3 * (i % 9)).padStart(2, '0')}`,
  id === 'lido' || id === 'lpays' ? { frais: { type: 'j1', le: H } } : id === 'lrep' ? { frais: { type: 'journee', le: H } } : id === 'fv' ? { frais: { type: 'journee', le: H } }
    : id === 'ign' ? { tempsNuit: 90 } : {}));
VOLS.push(vol('lido2', '2025-04-26', { frais: { type: 'j2', le: H } }), vol('lpays2', '2025-05-05', { frais: { type: 'j2', le: H } })); // J.2 du lendemain des J.1 (lido 25/04, lpays 04/05)

const srv = await serveur();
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
const toutCharger = async () => { for (let k = 0; k < 3; k++) { await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(120); } };
const ouvrir = async id => { await toutCharger(); await p.locator(`.flight[data-id="${id}"] .fl-route`).scrollIntoViewIfNeeded(); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(120); };
const okVisible = () => p.evaluate(() => { const b = document.getElementById('f-ok'); return !b.hidden && getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width > 0; });
const vers = async sel => { await p.locator(sel).scrollIntoViewIfNeeded(); };
const manques = [];
// vol enregistré -> (crayon) -> changement -> Valider visible ? -> Valider -> contrôle
async function cas(nom, id, action, controle, { crayon = true } = {}) {
  await ouvrir(id);
  if (crayon) { await p.click('#f-edit'); await p.waitForTimeout(80); }
  else verifier(!(await okVisible()), `${nom} : avant le changement, pas de Valider (lecture)`);
  await action(); await p.waitForTimeout(150);
  const vu = await okVisible();
  if (!vu) manques.push(nom);
  await p.click('#f-ok', { force: true });
  if (await p.isVisible('#tv-ok')) await p.click('#tv-ok'); // R150 : temps de vol changé
  await p.waitForSelector('#v-carnet:not([hidden])', { timeout: 5000 }); await p.waitForTimeout(200);
  const v = await lu(id);
  verifier(vu && controle(v), `${nom} : Valider visible tout de suite, valeur enregistrée`);
}

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: { enCours: { carnet: 5, page: 12, volId: 'rem' }, fins: [] } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 88, 'version 0.88 ou suivante');

  console.log('Vol enregistré -> Modifier (crayon) -> un changement');
  await cas('Remarques', 'rem', async () => { await vers('#f-rem'); await p.fill('#f-rem', 'REMARQUE ESSAI'); }, v => v.remarques === 'REMARQUE ESSAI');
  await cas('Date', 'date', async () => { await p.fill('#f-date', '2025-03-05'); await p.dispatchEvent('#f-date', 'input'); await p.dispatchEvent('#f-date', 'change'); }, v => v.date === '2025-03-05');
  await cas('Heure bloc', 'heure', async () => { await p.fill('#f-t1', ''); await p.type('#f-t1', '1230'); }, v => v.hArr !== '10:00' && v.tempsTotal > 60);
  await cas('Arrivée', 'arr', async () => { await p.fill('#f-arr', 'LFMT'); await p.dispatchEvent('#f-arr', 'input'); }, v => v.arr === 'LFMT');
  await cas('Autre pilote', 'copi', async () => { await p.fill('#f-copi', 'XYZ'); await p.dispatchEvent('#f-copi', 'input'); }, v => v.nomCopi === 'XYZ');
  await cas('Fonction', 'fn', () => p.click('#f-fn [data-r="copi"]'), v => v.fonction === 'copi');
  await cas('VFR / IFR', 'ifr', async () => { await vers('#f-ifr'); await p.click('#f-ifr'); }, v => v.regleIFR === true);
  await cas('Atterrissages +', 'att', async () => { await vers('#ter-arr'); await p.click('#ter-arr [data-s="attJour"][data-d="1"]'); }, v => v.attJour === 2);
  await cas('Approches +', 'appr', async () => { await vers('#ter-arr'); await p.click('#ter-arr [data-s="approches"][data-d="1"]'); }, v => v.approches === 1);
  await cas('Terrain intermédiaire', 'esc', async () => { await vers('#via-add'); await p.click('#via-add'); await p.waitForSelector('#via-modal:not([hidden])'); await p.fill('#vm-icao', 'LFMT'); await p.dispatchEvent('#vm-icao', 'input'); await p.click('#vm-ok'); },
    v => v.escales.length === 1 && v.escales[0].code === 'LFMT');
  await cas('Étiquette', 'tg', async () => { await vers('#tg-val'); await p.click('#tg-val [data-tg3="BOMBING"]'); }, v => v.etiquettes.includes('BOMBING'));
  await cas('Mission', 'mi', async () => { await vers('#ml'); await p.fill('#ml input[data-mi="0"]', 'LIAISON'); await p.dispatchEvent('#ml input[data-mi="0"]', 'input'); }, v => v.missions[0] === 'LIAISON');
  await cas('LOC / UTC', 'mode', () => p.click('#tz-utc'), v => v.mode === 'utc');
  await cas('Frais : case', 'case', async () => { await vers('#fe-zone'); await p.click('#fe-zone [data-fe="journee"]'); }, v => v.frais && v.frais.type === 'journee');
  await cas('Carnet papier', 'pap', async () => { await vers('#pa-zone'); await p.click('#pa-tard'); await p.fill('#pa-date', '25/04/2025'); await p.waitForTimeout(80); }, v => v.papierApres && v.papierApres.id === 'lido');

  console.log('Vol ouvert en lecture (sans le crayon) : commandes permises');
  await cas('Lecture : LOC / UTC', 'lmode', () => p.click('#tz-utc'), v => v.mode === 'utc' && v.dep === 'LFTW', { crayon: false });
  await cas('Lecture : frais, case', 'lcase', async () => { await vers('#fe-zone'); await p.click('#fe-zone [data-fe="journee"]'); }, v => v.frais && v.frais.type === 'journee', { crayon: false });
  await cas('Lecture : frais, IDO', 'lido', async () => { await vers('#fe-zone'); await p.click('#fe-ido'); }, () => true, { crayon: false });
  verifier(await p.evaluate(async () => (await import('./js/etat.js')).reglage('fraisjour-2025-04-25')?.ido === false), '  IDO décochée enregistrée');
  await cas('Lecture : frais, repas +', 'lrep', async () => { await vers('#fe-zone'); await p.click('#fe-rep-p'); }, () => true, { crayon: false });
  verifier(await p.evaluate(async () => (await import('./js/etat.js')).reglage('fraisjour-2025-05-01')?.repas === 1), '  repas enregistré');
  await cas('Lecture : frais, pays de la nuit', 'lpays', async () => { await vers('#fe-zone'); await p.fill('#fe-pays', ''); await p.click('#fe-pays'); await p.keyboard.type('Espa'); await p.waitForTimeout(80); if (await okVisible()) manques.push('pays : pris avant la fin du nom'); await p.keyboard.type('gne'); }, // v0.88 : sans quitter le champ
    v => v.frais && v.frais.pays === 'Espagne' && v.frais.paysManuel, { crayon: false });

  console.log('Vue ouverte depuis Plus › Frais d\'escale (R208)');
  await p.click('.tabs button[data-v="plus"]'); await p.click('#pl-frais'); await p.waitForSelector('#fr-l'); await p.click('#fr-l [data-an="2025"]'); await p.waitForSelector('#fa-l');
  const fv = (await lu('fv')).date;
  await p.click(`#fa-l [data-ligne="journee|${fv}"]`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  verifier(!(await okVisible()), 'vue des frais : pas de Valider avant un changement');
  await p.click('#fe-zone [data-fe="journee"]'); await p.waitForTimeout(120);
  const vuFv = await okVisible(); if (!vuFv) manques.push('Vue Frais d\'escale : case');
  await p.click('#f-ok'); await p.waitForTimeout(300);
  verifier(vuFv && !((await lu('fv')).frais || {}).type, 'vue des frais : case décochée -> Valider visible, enregistré');
  if (await p.isVisible('#ou-x')) await p.click('#ou-x');
  await p.click('.tabs button[data-v="carnet"]'); await p.waitForTimeout(150);

  console.log('Enregistrés sur-le-champ (sans Valider)');
  await ouvrir('ign'); await vers('#an-cadre');
  await p.click('#an-ign'); await p.waitForTimeout(300);
  verifier(!!(await lu('ign')).anomaliesIgnorees, '« Ignorer cette anomalie » : enregistré tout de suite');
  if (await p.isVisible('#v-saisie')) { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); }
  await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150);
  await ouvrir('clo'); await vers('#clo-zone');
  await p.click('#clo-page'); await p.waitForTimeout(300);
  verifier(await p.evaluate(async () => (await import('./js/etat.js')).reglage('carnetPapier').fins.some(f => f.apres === 'clo')), 'clôture de page : enregistrée tout de suite');
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])');

  verifier(!manques.length, `toutes les commandes font apparaître Valider (${manques.join(', ') || 'aucun manque'})`);
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.88 : OK');
} finally { await nav.close(); await srv.fermer(); }
