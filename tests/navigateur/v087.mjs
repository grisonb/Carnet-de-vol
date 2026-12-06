// v0.87 : R226 « Étape Suivante » : la case de frais reprise (encore verte) suit la date : lendemain d'un J.1 -> J.2 (plus en vert) ; date du
// vol précédent -> la case reprise revient ; autre date -> reste ; case touchée à la main -> plus rien ne change ; vols enregistrés
// inchangés. Vols INVENTÉS ; aucun serveur extérieur ; horloge simulée. Usage : node tests/navigateur/v087.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-12-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, x = {}) => ({ id, date, hDep: '09:00', hArr: '10:00', mode: 'loc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: 60, tempsSE: null, tempsME: null,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const VOLS = [vol('a09', '2026-12-09'), vol('p10', '2026-12-10', { frais: { type: 'j1', pays: 'France', le: H } })];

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
const date = async d => { await p.fill('#f-date', d); await p.dispatchEvent('#f-date', 'input'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(120); };
const cases = () => p.evaluate(() => ({ coche: [...document.querySelectorAll('#fe-zone [data-fe][aria-checked="true"]')].map(b => b.dataset.fe).join(','),
  vert: document.getElementById('fe-zone').classList.contains('repris') }));
const vols = () => p.evaluate(async () => JSON.stringify((await import('./js/etat.js')).etat.vols));

try {
  await p.clock.setFixedTime(new Date('2026-12-12T09:00:00Z'));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 87, 'version 0.87 ou suivante');
  const avant = await vols();

  console.log('R226 : la case reprise suit la date');
  await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  await p.click('#f-title'); await p.waitForTimeout(150);
  let c = await cases();
  verifier(await p.textContent('#f-title') === 'Étape Suivante' && await p.inputValue('#f-date') === '2026-12-10' && c.coche === 'j1' && c.vert, `Étape Suivante : date 10/12, J.1 repris en vert`);
  await date('2026-12-11');
  c = await cases();
  verifier(c.coche === 'j2' && !c.vert, `date 11/12 (lendemain du J.1) : J.2 coché, J.1 décoché, plus en vert (${c.coche})`);
  await date('2026-12-10');
  c = await cases();
  verifier(c.coche === 'j1' && c.vert, 'retour au 10/12 : J.1 repris revient (en vert)');
  await date('2026-12-14');
  c = await cases();
  verifier(c.coche === 'j1' && c.vert, 'autre date (14/12) : la case reprise reste');
  await date('2026-12-11');
  verifier((await cases()).coche === 'j2', 'de nouveau le 11/12 : J.2');

  console.log('R226 : case touchée à la main : plus rien ne change');
  await p.locator('#fe-zone').scrollIntoViewIfNeeded(); await p.click('#fe-zone [data-fe="journee"]'); await p.waitForTimeout(100);
  c = await cases();
  verifier(c.coche === 'journee' && !c.vert, 'Vol journée choisi à la main');
  await date('2026-12-10'); await date('2026-12-11');
  c = await cases();
  verifier(c.coche === 'journee' && !c.vert, `dates changées ensuite : Vol journée gardé (${c.coche})`);
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150);
  verifier(await vols() === avant, 'vols déjà enregistrés inchangés');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.87 : OK');
} finally { await nav.close(); await srv.fermer(); }
