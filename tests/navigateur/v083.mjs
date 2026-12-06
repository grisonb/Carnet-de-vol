// v0.83 : R216 le calendrier « Après le vol du » ne se ferme plus tout seul. Calendrier : changements de mois puis d'année (événements
// « input » successifs, comme Chrome Android) -> rien n'est redessiné, aucune liste ; date finale (« change ») -> liste du jour, sans
// toucher au champ ; calendrier encore ouvert (la page n'a pas la main) -> on attend sa fermeture. Clavier : 27092018 -> 27/09/2018 ->
// liste ; date incomplète -> rien. Vols INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v083.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2018-01-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, x = {}) => ({ id, date, hDep, hArr: `${String(Number(hDep.slice(0, 2)) + 1).padStart(2, '0')}${hDep.slice(2)}`, mode: 'utc', dep: 'LFTW', arr: 'LFTH', escales: [],
  avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: 60, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n,
  creeLe: H, modifieLe: H, ...x });
const VOLS = [vol('m0520', '2018-05-20', '09:00'), vol('k1', '2018-09-27', '09:00'), vol('k2', '2018-09-27', '14:00', { arr: 'LFML' }), vol('k3', '2018-11-03', '10:00'), vol('r1', '2026-11-20', '09:00')];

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
const chiffres = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js');
  const csv = s.texteTableur(e.etat.vols, e.etat.avions, e.listeDesCompteurs()).split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n');
  return JSON.stringify([t.calculerTotaux(e.etat.vols, e.etat.avions, '2026-12-31'), csv, [3, 7, 30].map(j => t.heuresDerniersJours(e.etat.vols, j, '2026-11-28')), document.getElementById('h-total').textContent]); });
const liste = () => p.$$eval('#pa-l [data-pa]', l => l.map(b => b.dataset.pa));
// espion : toute modification de la zone « Carnet papier » hors de la ligne du vol choisi et de la liste ; champs jamais remplacés
const poserEspion = () => p.evaluate(() => {
  const z = document.getElementById('pa-z');
  window.__champs = [document.getElementById('pa-date'), document.getElementById('pa-cal'), document.getElementById('pa-cherche')];
  window.__muta = [];
  window.__obs && window.__obs.disconnect();
  window.__obs = new MutationObserver(ms => { for (const m of ms) if (!m.target.closest || !(m.target.closest('#pa-l') || m.target.closest('#pa-choix'))) window.__muta.push(`${m.type}:${m.target.id || m.target.className}:${m.attributeName || ''}`); });
  window.__obs.observe(z, { subtree: true, childList: true, attributes: true, characterData: true });
});
const espion = () => p.evaluate(() => ({ muta: window.__muta.slice(), memes: ['pa-date', 'pa-cal', 'pa-cherche'].every((id, i) => document.getElementById(id) === window.__champs[i]) }));
// calendrier : la valeur bouge (mois puis année) avec un événement « input » à chaque fois, comme Chrome Android
const calendrier = (valeurs, fin) => p.evaluate(([vs, f]) => { const c = document.getElementById('pa-cal');
  for (const v of vs) { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); }
  if (f) c.dispatchEvent(new Event('change', { bubbles: true })); }, [valeurs, fin]);

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 83, 'version 0.83 ou suivante');
  const chiffres0 = await chiffres();

  await p.locator('.flight[data-id="m0520"] .fl-route').scrollIntoViewIfNeeded(); await p.click('.flight[data-id="m0520"] .fl-route');
  await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#f-edit');
  await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard');
  verifier(await p.getAttribute('#pa-date', 'inputmode') === 'numeric' && await p.getAttribute('#pa-date', 'placeholder') === 'JJ/MM/AAAA' && await p.isVisible('#pa-cal-b')
    && await p.getAttribute('#pa-cal', 'type') === 'date' && await p.getAttribute('#pa-cal', 'min') === '2018-05-20', 'champ JJ/MM/AAAA (pavé numérique) + bouton calendrier, à partir du 20/05/2018');

  console.log('R216 : calendrier : changer de mois puis d\'année ne referme rien');
  await poserEspion();
  await calendrier(['2018-06-20', '2018-07-20', '2018-08-20', '2018-09-20', '2019-09-20', '2018-09-20'], false);
  let e = await espion();
  verifier(!e.muta.length && e.memes && !(await liste()).length && await p.textContent('#pa-l') === '' && await p.inputValue('#pa-date') === '',
    `6 « input » (mois, année) : aucune modification de la zone (${e.muta.length}), champs jamais remplacés, aucune liste`);

  console.log('R216 : calendrier encore ouvert (la page n\'a pas la main) : on attend sa fermeture');
  await p.evaluate(() => { window.__hf = document.hasFocus; document.hasFocus = () => false; });
  await calendrier(['2018-09-27'], true);
  e = await espion();
  verifier(!e.muta.length && !(await liste()).length, '« change » pendant que le calendrier est ouvert : rien ne bouge');
  await p.evaluate(() => { document.hasFocus = window.__hf; window.dispatchEvent(new Event('focus')); });
  await p.waitForTimeout(60);
  e = await espion();
  verifier(JSON.stringify(await liste()) === '["k1","k2"]' && await p.inputValue('#pa-date') === '27/09/2018' && e.memes && e.muta.every(m => m.startsWith('attributes:pa-cal:min') === false),
    `calendrier refermé : date finale 27/09/2018 -> liste du jour (${(await liste()).join(', ')}), champs non remplacés`);
  await p.screenshot({ path: join(CAPT, 'v083-calendrier.png') });

  console.log('R216 : date finale (calendrier PC / déjà fermé) : un seul vol -> choisi');
  await poserEspion();
  await calendrier(['2018-11-03'], true); await p.waitForTimeout(60);
  e = await espion();
  verifier(await p.isVisible('#pa-choix') && (await p.textContent('#pa-choix-t')).startsWith('03/11/2018 · LFTW → LFTH') && e.memes && await p.isVisible('#pa-date') && !e.muta.length,
    `« change » -> vol du 03/11/2018 choisi d'office ; le champ date reste affiché, rien d'autre ne bouge (${e.muta.join(' ') || 'aucune modification'})`);

  console.log('R216 : saisie au clavier');
  await p.fill('#pa-date', ''); await p.focus('#pa-date');
  await p.keyboard.type('270920', { delay: 20 });
  verifier(await p.inputValue('#pa-date') === '27/09/20' && !(await liste()).length && await p.isHidden('#pa-choix'), `date incomplète « ${await p.inputValue('#pa-date')} » : rien`);
  await p.keyboard.type('18', { delay: 20 });
  verifier(await p.inputValue('#pa-date') === '27/09/2018' && JSON.stringify(await liste()) === '["k1","k2"]', '27092018 -> « 27/09/2018 » -> liste des vols du jour');
  await p.click('#pa-l [data-pa="k2"]');
  verifier((await p.textContent('#pa-choix-t')) === '27/09/2018 · LFTW → LFML · 14h00', 'choix du 2e vol');
  await p.fill('#pa-date', '31/02/2018');
  verifier(!(await liste()).length && (await p.textContent('#pa-l')) === '', 'date impossible (31/02) : rien');
  await p.fill('#pa-date', '27/09/2018'); await p.click('#pa-l [data-pa="k2"]');
  await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250);
  const enr = await p.evaluate(async () => { const v = (await import('./js/etat.js')).etat.vols.find(x => x.id === 'm0520'); return [v.date, v.papierApres && v.papierApres.id]; });
  verifier(enr[0] === '2018-05-20' && enr[1] === 'k2', 'enregistré : date gardée, après le 2e vol du 27/09/2018');
  verifier(await chiffres() === chiffres0, 'totaux, 3 / 7 / 30 jours, total du haut et CSV identiques');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.83 : OK');
} finally { await nav.close(); await srv.fermer(); }
