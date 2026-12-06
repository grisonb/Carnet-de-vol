// v0.93 : R235 filtre « Non reportés » : un vol coché (ou validé) reste affiché jusqu'au prochain changement du filtre / de la recherche ;
// R236 date dans « Rechercher » et période Du / Au ne se mélangent plus ; R237 « Du » / « Au » en JJ/MM/AA. Vols INVENTÉS ; aucun serveur
// extérieur ; horloge simulée (2026). Usage : node tests/navigateur/v093.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-11-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, x = {}) => ({ id, date, hDep: '09:00', hArr: '10:00', mode: 'utc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: null,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const AR = { aReporter: true };
const VOLS = [vol('o98', '1998-01-01'), vol('o17', '2017-01-01'), vol('d05', '2026-12-05', { dep: 'LFMT' }), vol('r1', '2026-11-10', AR), vol('r2', '2026-11-11', AR), vol('r3', '2026-11-12', AR),
  vol('t1', '2026-10-12', { arr: 'LFTW' })];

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
const liste = () => p.$$eval('#list .flight', l => l.map(c => c.dataset.id).join(','));
const nb = () => p.textContent('#nr-n');
const vert = id => p.evaluate(i => document.querySelector(`.flight[data-id="${i}"] [data-rep]`).getAttribute('aria-checked'), id);
const rond = async id => { await p.click(`.flight[data-id="${id}"] [data-rep]`); await p.waitForTimeout(300); };
const filtre = async () => { await p.click('#nr-btn'); await p.waitForTimeout(250); };
const loupe = async () => { await p.click('#q-open'); await p.waitForTimeout(250); };
const taper = async (sel, t) => { await p.fill(sel, ''); await p.click(sel); await p.keyboard.type(t, { delay: 15 }); await p.waitForTimeout(350); };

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
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 93, 'version 0.93 ou suivante');

  console.log('R235 : le vol coché reste affiché');
  await loupe(); await filtre();
  verifier(await liste() === 'r3,r2,r1' && await nb() === '3', `filtre actif : ${await liste()} (N = ${await nb()})`);
  await rond('r2');
  verifier(await liste() === 'r3,r2,r1' && await vert('r2') === 'true' && await nb() === '2', `2e vol coché : il reste affiché, rond vert, N = ${await nb()}`);
  await rond('r2');
  verifier(await vert('r2') === 'false' && await nb() === '3', `décoché pour corriger : N = ${await nb()}`);
  await rond('r2'); await filtre(); await filtre();
  verifier(await liste() === 'r3,r1', `recoché puis filtre retouché : il disparaît (${await liste()})`);
  await rond('r3'); await loupe(); await loupe(); await filtre();
  verifier(await liste() === 'r1', `même chose en fermant puis rouvrant la recherche (${await liste()})`);
  await p.click('.flight[data-id="r1"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#f-edit');
  await p.fill('#f-rem', 'ESSAI'); await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(300);
  await rond('r1');
  verifier(await liste() === 'r1' && await vert('r1') === 'true' && await p.isVisible('#nr-btn') && await nb() === '0', 'vol ouvert, validé puis coché, filtre actif : il reste affiché ; bouton toujours là (0)');
  await filtre();
  verifier(await p.isHidden('#nr-btn') && (await liste()).split(',').length === VOLS.length, 'filtre retiré : bouton caché à 0, tous les vols');

  console.log('R236 : date dans « Rechercher » / période Du / Au');
  await taper('#q', '12/10/2026');
  verifier(await liste() === 't1', `date dans Rechercher : ${await liste()}`);
  await taper('#p-du', '011126');
  verifier(await p.inputValue('#q') === '' && await p.inputValue('#p-du') === '01/11/26', `date dans « Du » : Rechercher vidé (Du = ${await p.inputValue('#p-du')})`);
  await taper('#q', 'LFMT'); await p.fill('#p-du', ''); await p.dispatchEvent('#p-du', 'input');
  await taper('#p-au', '051226');
  verifier(await p.inputValue('#q') === 'LFMT' && await liste() === 'd05', `« LFMT » puis date dans « Au » : texte gardé, filtres combinés (${await liste()})`);
  await taper('#p-du', '011126');
  await taper('#q', '2017');
  verifier(await p.inputValue('#p-du') === '' && await p.inputValue('#p-au') === '' && await liste() === 'o17', `date tapée dans Rechercher : Du et Au vidés (${await liste()})`);
  await p.fill('#q', ''); await p.dispatchEvent('#q', 'input'); await p.waitForTimeout(300);

  console.log('R237 : Du / Au en JJ/MM/AA');
  verifier(await p.getAttribute('#p-du', 'placeholder') === 'JJ/MM/AA' && await p.getAttribute('#p-au', 'placeholder') === 'JJ/MM/AA', 'aide « JJ/MM/AA »');
  await taper('#p-du', '051226'); await taper('#p-au', '051226');
  verifier(await p.inputValue('#p-du') === '05/12/26' && await liste() === 'd05' && (await p.textContent('#pb-txt')).includes('05/12/2026'), `« 051226 » -> 05/12/26 = 05/12/2026 (${await liste()})`);
  await taper('#p-du', '010198'); await taper('#p-au', '010198');
  verifier(await liste() === 'o98' && (await p.textContent('#pb-txt')).includes('01/01/1998'), `« 01/01/98 » -> 1998 (${await liste()})`);
  await taper('#p-du', '01/01/2017'); await p.dispatchEvent('#p-du', 'change'); await taper('#p-au', '311217'); await p.waitForTimeout(200);
  verifier(await p.inputValue('#p-du') === '01/01/17' && await liste() === 'o17', `« 01/01/2017 » accepté, affiché ${await p.inputValue('#p-du')} (${await liste()})`);
  await taper('#p-du', '011126'); await taper('#p-au', '301126');
  verifier(await liste() === 'r3,r2,r1', `période 01/11/26 -> 30/11/26 : ${await liste()}`);

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.93 : OK');
} finally { await nav.close(); await srv.fermer(); }
