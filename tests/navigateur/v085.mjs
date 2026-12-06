// v0.85 : R218 ordre de Plus (Format Carnet Papier avant Frais d'escale) ; R219 anomalie « Vol dans le futur » (horloge simulée : « ! »,
// filtre, puis heure passée -> plus de « ! ») ; R220 vol validé plus ancien que le dernier vol : question (Non -> à sa date ; Oui -> dernier
// vol reporté par défaut, dernier vol saisi, autre date avec 2 vols ce jour ; aucun vol vert -> choix masqué ; Annuler -> rien
// d'enregistré ; même jour -> pas de question ; « Écrit en retard » déjà coché -> pas de question ; date changée d'un vol existant).
// Vols INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v085.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-10-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, x = {}) => ({ id, date, hDep, hArr: hDep ? `${String(Number(hDep.slice(0, 2)) + 1).padStart(2, '0')}${hDep.slice(2)}` : '', mode: 'utc', dep: 'LFTW', arr: 'LFTH', escales: [],
  avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: 60, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n,
  creeLe: H, modifieLe: H, ...x });
const AR = { aReporter: true };
const VOLS = [vol('p1', '2026-11-10', '08:00'), vol('d18a', '2026-11-18', '08:18', AR), vol('d18b', '2026-11-18', '10:12', { ...AR, dep: 'LFTH', arr: 'LFTW' }),
  vol('g22', '2026-11-22', '09:12', { arr: 'LFML' }), vol('n25', '2026-11-25', '09:00', AR), vol('n30', '2026-11-30', '09:24', AR),
  vol('fut', '2026-12-05', '08:00', AR), vol('fsh', '2026-12-03', '', { ...AR, hArr: '' })];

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
const onglet = v => p.click(`.tabs button[data-v="${v}"]`);
const accueil = async () => { await onglet('plus'); await onglet('carnet'); await p.waitForTimeout(150); };
const ordre = async () => { for (let k = 0; k < 4; k++) { await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(120); } await p.evaluate(() => scrollTo(0, 0)); return p.$$eval('#list .flight', l => l.map(c => c.dataset.id)); };
const lu = id => p.evaluate(async i => { const v = (await import('./js/etat.js')).etat.vols.find(x => x.id === i); return v ? { date: v.date, apres: v.papierApres ? v.papierApres.id : null } : null; }, id);
const parDate = d => p.evaluate(async x => (await import('./js/etat.js')).etat.vols.filter(v => v.date === x).map(v => ({ id: v.id, apres: v.papierApres ? v.papierApres.id : null })), d);
const nbVols = () => p.evaluate(async () => (await import('./js/etat.js')).etat.vols.length);
// nouveau vol (avion du dernier vol), le 2026-10-JJ
const volNeuf = async (date, t0 = '0700', t1 = '0800') => {
  await p.evaluate(() => scrollTo(0, 0)); await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  if (await p.getAttribute('#tz-utc', 'aria-pressed') !== 'true') await p.click('#tz-utc');
  await p.fill('#f-date', date); await p.dispatchEvent('#f-date', 'change');
  await p.fill('#f-dep', 'LFTW'); await p.dispatchEvent('#f-dep', 'input'); await p.fill('#f-arr', 'LFTH'); await p.dispatchEvent('#f-arr', 'input');
  await p.fill('#f-t0', ''); await p.type('#f-t0', t0); await p.fill('#f-t1', ''); await p.type('#f-t1', t1); await p.waitForTimeout(150);
};
const valider = () => p.click('#f-ok');
const question = async () => { await p.waitForSelector('#ar-modal:not([hidden])', { timeout: 4000 }); return (await p.innerText('#ar-txt')).replace(/\s+/g, ' ').trim(); };
const ferme = async () => { await p.waitForSelector('#v-carnet:not([hidden])', { timeout: 5000 }); await p.waitForTimeout(200); };
const choix = () => p.$$eval('#ar-l [data-ch]', l => l.map(b => [b.dataset.ch, b.classList.contains('on'), b.querySelector('small').textContent]));

try {
  await p.clock.setFixedTime(new Date('2026-12-02T10:00:00Z'));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 85, 'version 0.85 ou suivante');

  console.log('R218 : ordre de Plus');
  await onglet('plus');
  const ids = await p.$$eval('#v-plus button.prow2', l => l.map(b => b.id));
  verifier(ids.indexOf('pl-papier') >= 0 && ids.indexOf('pl-frais') === ids.indexOf('pl-papier') + 1, `« Format Carnet Papier » puis « Frais d'escale » (${ids.join(', ')})`);
  await onglet('carnet'); await p.waitForTimeout(150);

  console.log('R219 : vol dans le futur (horloge simulée : 02/12/2026 10h00 UTC)');
  verifier(await p.isVisible('.flight[data-id="fut"] .fl-an') && await p.isVisible('.flight[data-id="fsh"] .fl-an') && !(await p.$('.flight[data-id="n30"] .fl-an')),
    '« ! » sur le vol du 05/12 08h00 et sur celui du 03/12 sans heure ; pas sur le 30/11');
  verifier((await p.textContent('#an-n')).trim() === '2 vols à vérifier', `filtre : « ${(await p.textContent('#an-n')).trim()} »`);
  await p.click('#an-btn'); await p.waitForTimeout(200);
  verifier(JSON.stringify(await p.$$eval('#list .flight', l => l.map(c => c.dataset.id))) === '["fut","fsh"]', 'filtre : seulement ces deux vols');
  await p.click('#an-btn'); await p.waitForTimeout(150);
  await p.click('.flight[data-id="fut"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  const an = (await p.textContent('#an-l')).replace(/\s+/g, ' ').trim();
  verifier(an.includes('Vol dans le futur (départ le 05/12/2026 à 08h00)') && await p.isVisible('#an-ign') && (await p.textContent('#an-ign')).includes('Ignorer'), `fiche : « ${an} » + « Ignorer cette anomalie »`);
  await p.screenshot({ path: join(CAPT, 'v085-futur.png') });
  await p.click('#cancel'); await ferme();
  const fsh = (await p.evaluate(async () => (await import('./js/ui/anomalies.js')).anomaliesDe('fsh')))[0].texte;
  verifier(fsh === 'Vol dans le futur (départ le 03/12/2026)', `sans heure : « ${fsh} »`);
  await p.clock.setFixedTime(new Date('2026-12-05T08:01:00Z')); await accueil();
  verifier(!(await p.$('.flight[data-id="fut"] .fl-an')) && !(await p.$('.flight[data-id="fsh"] .fl-an')) && await p.isHidden('#an-btn'), 'heure passée (05/12 08h01) : plus de « ! », plus de filtre (rien d\'enregistré)');
  await p.evaluate(async () => { const e = await import('./js/etat.js'); await e.supprimerVol('fut'); await e.supprimerVol('fsh'); });
  await p.waitForTimeout(300); await accueil();

  console.log('R220 : vol neuf antérieur -> Non : rangé à sa date');
  await volNeuf('2026-10-14');
  await valider();
  const q = await question();
  verifier(q === 'Ce vol du 14/10/2026 est antérieur au dernier vol saisi (30/11/2026). L\'as-tu écrit en retard sur le carnet papier ?' && await p.textContent('#ar-t') === 'Vol antérieur au dernier vol', `« ${q} »`);
  await p.screenshot({ path: join(CAPT, 'v085-question.png') });
  await p.click('#ar-non'); await ferme();
  let v = await parDate('2026-10-14');
  verifier(v.length === 1 && v[0].apres === null, 'Non : enregistré, rangé à sa date');

  console.log('R220 : Oui -> « Dernier vol reporté sur le papier » par défaut');
  await volNeuf('2026-10-15'); await valider(); await question(); await p.click('#ar-oui');
  let c = await choix();
  verifier(JSON.stringify(c.map(x => [x[0], x[1]])) === '[["rep",true],["der",false],["autre",false]]' && c[0][2] === '22/11/2026 · LFTW → LFML · 09h12 (rond vert)' && c[1][2] === '30/11/2026 · LFTW → LFTH · 09h24',
    `trois choix, « conseillé » sélectionné : ${c.map(x => x[2]).join(' | ')}`);
  verifier(await p.isVisible('#ar-l .ar-rec'), 'étiquette « conseillé »');
  await p.screenshot({ path: join(CAPT, 'v085-choix.png') });
  await p.click('#ar-ok'); await ferme();
  v = await parDate('2026-10-15');
  let o = await ordre();
  verifier(v[0].apres === 'g22' && o.indexOf(v[0].id) === o.indexOf('g22') - 1, 'placé juste après le 22/11 (dernier vol reporté)');

  console.log('R220 : « Dernier vol saisi »');
  await volNeuf('2026-10-16'); await valider(); await question(); await p.click('#ar-oui'); await p.click('#ar-l [data-ch="der"]');
  verifier((await choix()).find(x => x[0] === 'der')[1], '« Dernier vol saisi » sélectionné');
  await p.click('#ar-ok'); await ferme();
  v = await parDate('2026-10-16'); o = await ordre();
  verifier(v[0].apres === 'n30' && o[0] === v[0].id && o[1] === 'n30', 'placé après le 30/11 (en tête de l\'accueil)');

  console.log('R220 : « Autre date… » (2 vols ce jour)');
  await volNeuf('2026-10-17'); await valider(); await question(); await p.click('#ar-oui'); await p.click('#ar-l [data-ch="autre"]');
  verifier(await p.isVisible('#ar-a') && await p.isHidden('#ar-c'), 'écran « Après le vol du… » (date ou calendrier)');
  await p.focus('#ar-date'); await p.keyboard.type('181120', { delay: 15 });
  verifier(!(await p.$$('#ar-vl [data-pa]')).length, 'date incomplète : rien');
  await p.keyboard.type('26', { delay: 15 });
  const l = await p.$$eval('#ar-vl [data-pa]', x => x.map(b => [b.dataset.pa, b.textContent]));
  verifier(JSON.stringify(l.map(x => x[0])) === '["d18a","d18b"]' && l[1][1] === '18/11/2026 · LFTH → LFTW · 10h12', `vols du 18/11/2026 : ${l.map(x => x[1]).join(' | ')}`);
  await p.click('#ar-vl [data-pa="d18b"]');
  await p.screenshot({ path: join(CAPT, 'v085-autre.png') });
  await p.click('#ar-ok2'); await ferme();
  v = await parDate('2026-10-17'); o = await ordre();
  verifier(v[0].apres === 'd18b' && o.indexOf(v[0].id) === o.indexOf('d18b') - 1, 'placé après le 2e vol du 18/11');

  console.log('R220 : aucun vol vert -> choix masqué ; Annuler -> rien d\'enregistré');
  await p.evaluate(async () => { const e = await import('./js/etat.js'); for (const id of ['p1', 'g22']) await e.enregistrerVol({ ...e.etat.vols.find(x => x.id === id), aReporter: true }, { garderDate: true }); });
  await p.waitForTimeout(200);
  const n0 = await nbVols();
  await volNeuf('2026-10-18'); await valider(); await question(); await p.click('#ar-oui');
  c = await choix();
  verifier(JSON.stringify(c.map(x => [x[0], x[1]])) === '[["der",true],["autre",false]]', `pas de vol reporté : « Dernier vol saisi » seul sélectionné (${c.map(x => x[0]).join(', ')})`);
  await p.click('#ar-ann');
  await p.waitForSelector('#ar-modal', { state: 'hidden' });
  verifier(await p.isVisible('#v-saisie') && await nbVols() === n0 && !(await parDate('2026-10-18')).length, 'Annuler : retour à la fiche, rien d\'enregistré');

  console.log('R220 : vol du même jour que le dernier vol -> pas de question');
  await p.fill('#f-date', '2026-11-30'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(100);
  await valider(); await ferme();
  verifier(await p.isHidden('#ar-modal') && (await parDate('2026-11-30')).length === 2, 'enregistré sans question');

  console.log('R220 : « Écrit en retard » déjà coché -> pas de question');
  await volNeuf('2026-10-19');
  await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard'); await p.fill('#pa-date', '25/11/2026'); await p.waitForTimeout(100);
  await valider(); await ferme();
  v = await parDate('2026-10-19');
  verifier(await p.isHidden('#ar-modal') && v[0].apres === 'n25', 'enregistré sans question, après le 25/11 choisi dans la fiche');

  console.log('R220 : vol existant dont la date change');
  await p.locator('.flight[data-id="p1"] .fl-route').scrollIntoViewIfNeeded(); await p.click('.flight[data-id="p1"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])');
  await p.click('#f-edit'); await p.fill('#f-date', '2026-11-09'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(100);
  await valider();
  verifier((await question()).startsWith('Ce vol du 09/11/2026 est antérieur'), 'date changée : question posée');
  await p.click('#ar-non'); await ferme();
  verifier(JSON.stringify(await lu('p1')) === '{"date":"2026-11-09","apres":null}', 'Non : rangé à sa nouvelle date');
  await p.click('.flight[data-id="n25"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#f-edit');
  await p.fill('#f-rem', 'essai'); await valider(); await ferme();
  verifier(await p.isHidden('#ar-modal'), 'vol existant modifié sans changer la date : pas de question');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.85 : OK');
} finally { await nav.close(); await srv.fermer(); }
