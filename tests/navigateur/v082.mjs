// v0.82 : R215 « Après le vol du » = une date, puis le vol de ce jour. Nouvelle séance simu INVENTÉE datée 20/05/2018 placée après
// le seul vol du 27/09/2018 (choisi d'office) ; jour sans vol (message) ; jour avec 3 vols (liste, choix du 2e, « simu ») ; vol
// existant modifié de la même façon (et « Changer ») ; vol récent ; petite ligne page / ligne recalculée sur une page IMPORTÉE (le
// début de page importé ne bouge pas) ; totaux / 3-7-30 jours / CSV identiques. Vols INVENTÉS ; aucun serveur extérieur.
// Usage : node tests/navigateur/v082.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2018-01-01T08:00:00Z';
const avion = (id, immat, sim) => ({ id, immat, typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H });
const AVIONS = [avion('a1', 'F-XZZA', false), avion('s1', 'FSTD-ESSAI', true)];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, x = {}) => ({ id, date, hDep, hArr: `${String(Number(hDep.slice(0, 2)) + 1).padStart(2, '0')}${hDep.slice(2)}`, mode: 'utc', dep: 'LFTW', arr: 'LFTH', escales: [],
  avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: 60, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n,
  creeLe: H, modifieLe: H, ...x });
const SIM = { avionId: 's1', dep: 'LFTW', arr: 'LFTW', tempsTotal: 0, tempsME: null, tempsCdB: 0, simTemps: 60, attJour: 0 };
const VOLS = [vol('s0105', '2018-05-01', '09:00', SIM), vol('w2709', '2018-09-27', '10:00'),
  vol('w1510a', '2018-10-15', '08:00'), vol('w1510b', '2018-10-15', '11:00'), vol('w1510c', '2018-10-15', '15:00', SIM), vol('w2010', '2018-10-20', '09:00'),
  vol('r0', '2026-11-10', '09:00'), vol('r1', '2026-11-20', '09:00'), vol('r2', '2026-11-25', '09:00')];
// repères INVENTÉS (comme après un import) : carnet 2 page 40 commence au vol du 27/09/2018, page 42 à la simu du 15/10/2018 ; page en cours : carnet 5 page 12
const PAPIER = { enCours: { carnet: 5, page: 12, volId: 'r1' }, fins: [], reperes: [{ carnet: 2, page: 40, volId: 'w2709', source: 'import' }, { carnet: 2, page: 42, volId: 'w1510c', source: 'import' }] };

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
const ligne = id => p.evaluate(i => { const c = document.querySelector(`.flight[data-id="${i}"] .fl-cp`); return c ? c.textContent : null; }, id);
const toutCharger = async () => { for (let k = 0; k < 6; k++) { await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(150); } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(150); };
const ordre = async () => { await toutCharger(); return p.$$eval('#list .flight', l => l.map(c => c.dataset.id)); };
const ouvrir = async id => { await toutCharger(); await p.locator(`.flight[data-id="${id}"] .fl-route`).scrollIntoViewIfNeeded(); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(120); };
const valider = async () => { await p.click('#f-ok'); if (await p.isVisible('#tv-ok').catch(() => false)) await p.click('#tv-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250); };
const jour = async d => { await p.fill('#pa-date', d.split('-').reverse().join('/')); await p.waitForTimeout(80); }; // v0.83 (R216) : JJ/MM/AAAA tapé
const liste = () => p.$$eval('#pa-l [data-pa]', l => l.map(b => [b.dataset.pa, b.textContent, b.classList.contains('on')]));
const vide = () => p.$eval('#pa-l', l => (l.querySelector('.pa-vide') || {}).textContent || null);
const enreg = id => p.evaluate(async i => { const v = (await import('./js/etat.js')).etat.vols.find(x => x.id === i); return v && { date: v.date, apres: v.papierApres && v.papierApres.id }; }, id);

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, pap]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: pap });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, PAPIER]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 82, 'version 0.82 ou suivante');
  await toutCharger();
  verifier(await ligne('w2709') === 'Carnet 2 · page 40-41 · ligne 1' && await ligne('w1510b') === 'Carnet 2 · page 40-41 · ligne 3' && await ligne('w1510c') === 'Carnet 2 · page 42-43 · ligne 1',
    `départ : page importée 40-41 (w1510b « ${await ligne('w1510b')} »), page 42-43 commence à la simu du 15/10`);

  console.log('R215 : nouvelle séance simu du 20/05/2018 (fiche nouveau vol)');
  await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  if (await p.getAttribute('#tz-utc', 'aria-pressed') !== 'true') await p.click('#tz-utc');
  await p.fill('#f-date', '2018-05-20'); await p.dispatchEvent('#f-date', 'change');
  await p.click('#ac-cur'); await p.fill('#ac-q', 'fstd'); await p.click('#ac-res [data-ac="s1"]'); await p.waitForTimeout(100);
  await p.fill('#f-dep', 'LFTW'); await p.dispatchEvent('#f-dep', 'input'); await p.fill('#f-arr', 'LFTW'); await p.dispatchEvent('#f-arr', 'input');
  await p.fill('#f-t0', ''); await p.type('#f-t0', '1400'); await p.fill('#f-t1', ''); await p.type('#f-t1', '1500'); await p.waitForTimeout(150);
  await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard');
  verifier(await p.isVisible('#pa-date') && await p.getAttribute('#pa-cal', 'type') === 'date' && await p.getAttribute('#pa-cal', 'min') === '2018-05-20' && await p.isHidden('#pa-choix'),
    'case cochée : champ date « Après le vol du » (calendrier), à partir du 20/05/2018, aucune limite de page');
  await jour('2018-09-28');
  verifier(await vide() === 'Aucun vol le 28/09/2018', `jour sans vol : « ${await vide()} »`);
  await jour('2018-09-27');
  const t1 = await p.textContent('#pa-choix-t');
  verifier(await p.isVisible('#pa-choix') && await p.isVisible('#pa-cherche') && t1 === '27/09/2018 · LFTW → LFTH · 10h00', `un seul vol ce jour-là : choisi d'office, le champ affiche « ${t1} »`);
  await p.screenshot({ path: join(CAPT, 'v082-choisi.png') });
  await valider();
  const nv = await p.evaluate(async () => (await import('./js/etat.js')).etat.vols.find(v => v.date === '2018-05-20'));
  verifier(nv && nv.avionId === 's1' && nv.papierApres && nv.papierApres.id === 'w2709', `enregistrée : vraie date 20/05/2018, simu, après le vol du 27/09/2018`);
  const S = nv.id;
  let o = await ordre();
  verifier(o.indexOf(S) === o.indexOf('w2709') - 1 && o.indexOf('w1510a') === o.indexOf(S) - 1, 'accueil : juste après le vol du 27/09/2018 (au-dessus de lui), avant ceux du 15/10');
  verifier(await ligne(S) === 'Carnet 2 · page 40-41 · ligne 2' && await ligne('w1510a') === 'Carnet 2 · page 40-41 · ligne 3' && await ligne('w1510b') === 'Carnet 2 · page 40-41 · ligne 4'
    && await ligne('w1510c') === 'Carnet 2 · page 42-43 · ligne 1', `page importée : lignes recalculées (simu ligne 2, w1510b ${await ligne('w1510b')}), début de la page 42-43 inchangé`);
  const chiffres0 = await chiffres();

  console.log('R215 : vol existant (simu du 01/05/2018) : jour avec 3 vols, choix du 2e, « Changer »');
  await ouvrir('s0105'); await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard');
  await jour('2018-04-30');
  verifier((await vide() || '').startsWith('Choisis une date à partir du 01/05/2018'), `date avant le vol : « ${await vide()} »`);
  await jour('2018-10-15');
  let l = await liste();
  verifier(JSON.stringify(l.map(x => x[0])) === '["w1510a","w1510b","w1510c"]' && l[1][1] === '15/10/2018 · LFTW → LFTH · 11h00' && l[2][1] === '15/10/2018 · LFTW → LFTW · 15h00 · simu' && !l.some(x => x[2]),
    `3 vols ce jour-là : liste dans l'ordre de la journée, « simu » sur la séance (${l.map(x => x[1]).join(' | ')})`);
  await p.screenshot({ path: join(CAPT, 'v082-liste.png') });
  await p.click('#pa-l [data-pa="w1510b"]');
  verifier(await p.textContent('#pa-choix-t') === '15/10/2018 · LFTW → LFTH · 11h00', 'le 2e choisi : le champ l\'affiche');
  await p.click('#pa-choix'); l = await liste();
  verifier(await p.inputValue('#pa-date') === '15/10/2018' && l.length === 3 && l[1][2], '« Changer » : la liste du jour revient, le 2e en surbrillance');
  await p.click('#pa-l [data-pa="w1510b"]');
  await valider();
  verifier(JSON.stringify(await enreg('s0105')) === '{"date":"2018-05-01","apres":"w1510b"}', 'enregistré : date gardée, après le 2e vol du 15/10');
  o = await ordre();
  verifier(o.indexOf('s0105') === o.indexOf('w1510b') - 1 && o.indexOf('w1510c') === o.indexOf('s0105') - 1, 'accueil : après le 2e vol du 15/10, avant le 3e');
  verifier(await ligne('s0105') === 'Carnet 2 · page 40-41 · ligne 5' && await ligne('w1510c') === 'Carnet 2 · page 42-43 · ligne 1', `ligne 5 de la page importée 40-41 ; la page 42-43 commence toujours à sa simu`);

  console.log('R215 : vol récent (10/11/2026 écrit après le 25/11/2026)');
  await ouvrir('r0'); await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard');
  await jour('2026-11-25');
  verifier(await p.textContent('#pa-choix-t') === '25/11/2026 · LFTW → LFTH · 09h00', 'vol récent : choisi d\'office');
  await valider();
  o = await ordre();
  verifier(o[0] === 'r0' && o[1] === 'r2' && await ligne('r0') === 'Carnet 5 · page 12-13 · ligne 3', `en tête de l'accueil après le 25/11, « ${await ligne('r0')} »`);

  verifier(await chiffres() === chiffres0, 'totaux, 3 / 7 / 30 jours, total du haut et CSV identiques');
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.82 : OK');
} finally { await nav.close(); await srv.fermer(); }
