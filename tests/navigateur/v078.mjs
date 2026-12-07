// v0.78 : R209 détachement : le jour « Au » (jour du retour) apparaît, avec ses 2 repas, sans nuit ni IDO (fenêtre, montant, PDF,
// total de l'année, coupure d'année) ; R208 fiche ouverte depuis Plus › Frais d'escale (liste des vols de la ligne, frais en premier encadrés, le reste
// grisé, « Modifier » ne débloque que les terrains intermédiaires, Valider enregistre, Fermer abandonne ; depuis l'accueil : inchangée).
// Vols et détachements INVENTÉS ; barèmes officiels intégrés (publics) ; aucun serveur extérieur. Usage : node tests/navigateur/v078.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2025-10-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, hArr, dep, arr, x = {}) => ({ id, date, hDep, hArr, mode: 'utc', dep, arr, escales: [], avionId: 'a1', tempsTotal: 45, tempsMP: null, tempsSE: null, tempsME: 45,
  tempsCdB: 45, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, frais: { type: 'journee', le: H }, ...x });
// 4 vols le même jour (une ligne « vol journée ») ; un vol seul un autre jour ; un vol sans frais (ouvert depuis l'accueil)
const VOLS = [
  vol('q1', '2025-11-20', '08:10', '08:55', 'LFTW', 'LFTH'), vol('q2', '2025-11-20', '09:40', '10:30', 'LFTH', 'LFMT'),
  vol('q3', '2025-11-20', '13:05', '13:50', 'LFMT', 'LFTH'), vol('q4', '2025-11-20', '14:30', '15:15', 'LFTH', 'LFTW'),
  vol('s1', '2025-11-25', '10:00', '10:45', 'LFTW', 'LFML'),
  vol('acc', '2025-11-27', '10:00', '10:45', 'LFTW', 'LFML', { frais: undefined }),
  vol('d1', '2025-07-03', '10:00', '10:45', 'LFTW', 'LFML', { frais: undefined }),
];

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
const carnetEASA = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js'), d = await import('./js/pdf.js');
  const v = [...e.etat.vols].reverse(); return JSON.stringify([t.calculerTotaux(v, e.etat.avions, '2026-12-31'), s.texteTableur(v, e.etat.avions, e.listeDesCompteurs()), d.paginer(v, e.etat.avions).map(x => [x.totalPage, x.cumul])]); });
const sansDate = j => { const a = JSON.parse(j); a[1] = a[1].split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n'); return JSON.stringify(a); };
const onglet = v => p.click(`.tabs button[data-v="${v}"]`);
const annee = async a => { await onglet('plus'); await p.click('#pl-frais'); await p.waitForSelector('#fr-l'); await p.click(`#fr-l [data-an="${a}"]`); await p.waitForSelector('#fa-l'); };
const enBase = id => p.evaluate(async i => { const v = (await import('./js/etat.js')).etat.vols.find(x => x.id === i); return JSON.stringify({ e: v.escales, j: v.attJour, n: v.attNuit, a: v.approches, t: v.tempsTotal, dep: v.dep, arr: v.arr }); }, id);
// état de la fiche : ordre, grisé, ce qui est actif
const fiche = () => p.evaluate(() => {
  const s = document.getElementById('v-saisie'), fe = document.getElementById('fe-zone'), op = e => Number(getComputedStyle(e).opacity);
  const secs = [...s.querySelectorAll('.sec')].filter(e => e.offsetParent);
  return { premier: secs[0] && secs[0].id, cadre: getComputedStyle(fe).borderTopColor + ' ' + getComputedStyle(fe).borderTopWidth, grisFe: op(fe),
    grises: secs.filter(e => e.id !== 'fe-zone').every(e => op(e) < 0.5 || e.classList.contains('c-vol')),
    cVol: [...s.querySelectorAll('.c-vol > *')].filter(e => e.offsetParent).map(e => [e.id || e.className, Number(getComputedStyle(e).opacity) < 0.5 || Number(getComputedStyle(e.closest('.sec')).opacity) < 0.5]),
    titre: document.getElementById('f-title').textContent, ok: !document.getElementById('f-ok').hidden, crayon: !document.getElementById('f-edit').hidden };
});
// (l'appui forcé ne fait pas défiler : la fiche a grandi depuis la v0.78 et un bouton peut se trouver derrière la barre d'onglets du bas ;
// l'appui touchait alors « Totaux » : on amène d'abord le bouton au milieu de l'écran, comme le ferait le pilote)
const essaie = async sel => { await p.$eval(sel, e => e.scrollIntoView({ block: 'center' })).catch(() => {}); await p.click(sel, { force: true }).catch(() => {}); await p.waitForTimeout(60); };

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 78, 'version 0.78 ou suivante');
  const easa0 = await carnetEASA();

  console.log('R209 : détachement du 01 au 15 (créé dans l\'appli)');
  await p.click('.flight[data-id="d1"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])');
  await p.click('#fe-zone [data-fe="detachement"]'); await p.waitForSelector('#dt-modal:not([hidden])');
  await p.fill('#dt-du', '2025-07-01'); await p.dispatchEvent('#dt-du', 'change'); await p.fill('#dt-au', '2025-07-15'); await p.dispatchEvent('#dt-au', 'change'); await p.waitForTimeout(150);
  const lignesDt = () => p.$$eval('#dt-nuits .dt-nuit', l => l.map(x => [x.querySelector('span').textContent.trim().slice(0, 13), x.querySelector('[data-ido]').getAttribute('aria-checked'), x.querySelector('output').textContent]));
  let r = await lignesDt();
  const retour = () => p.evaluate(() => { const x = document.querySelector('#dt-nuits [data-retour]'); return x && { t: x.textContent.replace(/\s+/g, ' ').trim().slice(0, 25), r: x.querySelector('output').textContent, ido: !!x.querySelector('[data-ido]'), pays: !!x.querySelector('.pays-in') }; });
  let rt = await retour();
  verifier(r.length === 14 && r.at(-1)[0] === 'Nuit du 14/07' && r.every(x => x[1] === 'true' && x[2] === '2'), `14 nuits du 01/07 au 14/07, IDO cochées, 2 repas chacune (${r.length} lignes, dernière « ${r.at(-1)[0]} »)`);
  verifier(rt && rt.t.startsWith('Retour le 15/07') && rt.r === '2' && !rt.ido && !rt.pays, `jour « Au » affiché comme jour de retour : « ${rt && rt.t} », 2 repas, pas de nuit, pas d'IDO, pas de pays`);
  const m = (await p.textContent('#dt-montant')).replace(/\s/g, ' ');
  verifier(m === '1 223,00 €', `montant : (13 + 1,5) × 174,00 − 14 × 50,00 − 30 × 20,00 = ${m}`);
  await p.screenshot({ path: join(CAPT, 'v078-detachement-15.png') });
  await p.click('#dt-ok'); await p.waitForTimeout(300);
  await p.click('#cancel'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(200); // (le détachement est enregistré par sa fenêtre)
  const pdf = await p.evaluate(async () => { const f = await import('./js/ui/frais.js'), fr = await import('./js/frais.js'); const l = f.lignesActuelles().find(x => x.type === 'detachement');
    const mo = JSON.stringify(f.modelePdf('2025')); return { du: l.du, au: l.au, jours: l.jours, nuits: l.nuits.length, montant: l.montant, total: fr.anneeFrais(f.lignesActuelles(), 2025).resume.detachement?.montant ?? null, pdf15: mo.includes('15/07/2025') }; });
  verifier(pdf.au === '2025-07-15' && pdf.jours === 15 && pdf.nuits === 14 && pdf.montant === 122300 && pdf.pdf15, `ligne enregistrée : 01/07 → 15/07, 15 jours, 14 nuits, 1 223,00 € ; PDF avec le 15/07 (${JSON.stringify(pdf)})`);

  console.log('R209 : détachement 28/12/2024 → 03/01/2025 (coupure d\'année)');
  await p.evaluate(async () => (await import('./js/ui/frais.js')).ouvrirDetachement(null, { du: '2024-12-28' })); await p.waitForSelector('#dt-modal:not([hidden])');
  await p.fill('#dt-au', '2025-01-03'); await p.dispatchEvent('#dt-au', 'change'); await p.waitForTimeout(150);
  r = await lignesDt();
  rt = await retour();
  verifier(r.length === 6 && r[0][0] === 'Nuit du 28/12' && r.at(-1)[0] === 'Nuit du 02/01' && rt && rt.t.startsWith('Retour le 03/01'), `6 nuits du 28/12 au 02/01, retour le 03/01 (${r.map(x => x[0].slice(8)).join(', ')})`);
  await p.click('#dt-ok'); await p.waitForTimeout(300);
  const coupe = await p.evaluate(async () => (await import('./js/ui/frais.js')).lignesActuelles().filter(x => x.type === 'detachement' && x.partie).map(x => [x.annee, x.du, x.au, x.nuits.length, x.partie]).sort());
  verifier(JSON.stringify(coupe) === JSON.stringify([['2024', '2024-12-28', '2024-12-31', 4, 'debut'], ['2025', '2025-01-01', '2025-01-03', 2, 'suite']]), `coupé au 31/12 : ${JSON.stringify(coupe)}`);

  console.log('R208 : depuis Frais d\'escale, ligne de 4 vols : liste pour choisir');
  await annee('2025');
  await p.click('#fa-l [data-ligne="journee|2025-11-20"]'); await p.waitForSelector('#fv-l');
  const liste = await p.$$eval('#fv-l .fv-v', l => l.map(x => x.innerText.replace(/\s+/g, ' ').trim()));
  verifier(liste.length === 4 && liste[0].startsWith('LFTW → LFTH') && liste[0].includes('08h10') && liste[1].startsWith('LFTH → LFMT') && (await p.textContent('#ou-t')).includes('4 vols'),
    `liste des vols du jour : ${liste.join(' | ')}`);
  await p.screenshot({ path: join(CAPT, 'v078-liste-vols.png') });
  await p.click('#fv-l [data-fv="q2"]'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(200);
  let f = await fiche();
  verifier(f.premier === 'fe-zone' && f.cadre.startsWith('rgb(31, 78, 140) 2px') && f.grisFe === 1 && f.grises, `frais en tout premier, encadrés en bleu ; le reste grisé (${f.premier}, ${f.cadre})`);
  await p.screenshot({ path: join(CAPT, 'v078-fiche-frais.png') });
  // frais utilisables tout de suite : Repas + -> Valider apparaît
  await p.click('#fe-rep-p'); await p.waitForTimeout(80);
  verifier((await fiche()).ok && await p.textContent('#fe-rep') === '1', 'compteur Repas utilisable tout de suite, Valider apparaît');
  await p.click('#fe-rep-m'); await p.waitForTimeout(80);
  // le reste ne bouge pas (lecture)
  await essaie('#ter-arr [data-s="attJour"][data-d="1"]'); await essaie('#via-add');
  verifier(await p.textContent('#s-attJour') === '1' && await p.isHidden('#via-modal'), 'reste de la fiche non modifiable (compteurs, + terrain)');

  console.log('R208 : « Modifier » = seulement les terrains intermédiaires');
  await p.click('#cancel'); await p.waitForSelector('#fa-l'); // (un changement de frais en attente cache le crayon : on rouvre)
  await p.click('#fa-l [data-ligne="journee|2025-11-20"]'); await p.waitForSelector('#fv-l'); await p.click('#fv-l [data-fv="q2"]'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  await p.click('#f-edit'); await p.waitForTimeout(150);
  f = await fiche();
  const actifs = f.cVol.filter(x => !x[1]).map(x => x[0]);
  verifier(f.ok && actifs.includes('via-add2') && actifs.every(x => ['via-tag', 'via-list', 'via-add2'].includes(x)), `actifs : ${actifs.join(', ')} (la liste des terrains est vide sur ce vol) ; tout le reste grisé`);
  await essaie('#f-t0'); await p.keyboard.type('1111'); await essaie('#ter-arr [data-s="attJour"][data-d="1"]'); await essaie('#f-fn [data-r="copi"]');
  verifier(await p.inputValue('#f-t0') === '09h40' && await p.textContent('#s-attJour') === '1' && await p.getAttribute('#f-fn [data-r="cdb"]', 'aria-pressed') !== 'false',
    `blocs, arrivée, fonction : non modifiables (bloc départ ${await p.inputValue('#f-t0')})`);
  await p.click('#via-add2'); await p.waitForSelector('#via-modal:not([hidden])'); await p.fill('#vm-icao', 'LFMV'); await p.dispatchEvent('#vm-icao', 'input'); await p.click('#vm-ok'); await p.waitForTimeout(120);
  await p.click('#via-list [data-ei="0"][data-ek="approches"][data-d="1"]'); await p.click('#via-list [data-ei="0"][data-ek="attNuit"][data-d="1"]'); await p.waitForTimeout(80);
  const tot = await p.evaluate(() => ['attJour', 'attNuit', 'approches'].map(k => document.getElementById('t-' + k).textContent).join('/'));
  verifier(tot === '2/1/1', `terrain intermédiaire LFMV ajouté (1 jour, 1 nuit, 1 appr.) : totaux ${tot}`);
  await p.screenshot({ path: join(CAPT, 'v078-modifier-escales.png') });
  // Fermer abandonne
  const avant = await enBase('q2');
  await p.click('#cancel'); await p.waitForSelector('#fa-l', { timeout: 5000 });
  verifier(await enBase('q2') === avant, 'Fermer : rien d\'enregistré, retour à l\'écran des frais');
  // Valider enregistre
  await p.click('#fa-l [data-ligne="journee|2025-11-20"]'); await p.waitForSelector('#fv-l'); await p.click('#fv-l [data-fv="q2"]'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  await p.click('#f-edit'); await p.click('#via-add2'); await p.waitForSelector('#via-modal:not([hidden])'); await p.fill('#vm-icao', 'LFMV'); await p.dispatchEvent('#vm-icao', 'input'); await p.click('#vm-ok'); await p.waitForTimeout(100);
  await p.click('#f-ok'); await p.waitForSelector('#fa-l', { timeout: 5000 }); await p.waitForTimeout(200);
  const apres = JSON.parse(await enBase('q2'));
  verifier(apres.e.map(e => e.code).join() === 'LFMV' && apres.j === 2 && apres.t === 45 && apres.dep === 'LFTH' && apres.arr === 'LFMT', `Valider : terrain LFMV enregistré (total 2 att.), le reste inchangé (${JSON.stringify(apres)})`);

  console.log('R208 : un seul vol : ouverture directe ; depuis l\'accueil : fiche inchangée');
  await p.click('#fa-l [data-ligne="journee|2025-11-25"]'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  verifier((await fiche()).premier === 'fe-zone', 'vol seul : ouvert directement, frais en premier');
  await p.click('#cancel'); await p.waitForSelector('#fa-l'); await p.click('#ou-x');
  await onglet('carnet'); await p.click('.flight[data-id="acc"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  f = await fiche();
  verifier(f.premier !== 'fe-zone' && f.cadre.split(' ').pop() !== '2px' && !(await p.$eval('#v-saisie', s => s.classList.contains('depuis-frais'))), `depuis l'accueil : ordre habituel (${f.premier}), pas de cadre, rien de grisé`);
  await p.click('#f-edit'); await p.fill('#f-t0', ''); await p.type('#f-t0', '1005'); await p.waitForTimeout(80);
  verifier(await p.inputValue('#f-t0') === '10h05', 'depuis l\'accueil, « Modifier » débloque toute la fiche');
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForTimeout(150);

  // les heures et totaux du carnet : seul q2 a changé (un terrain intermédiaire et un atterrissage), le reste identique
  const e1 = JSON.parse(sansDate(await carnetEASA())), e0 = JSON.parse(sansDate(easa0));
  const heures = t => t.map(([p]) => [p.total, p.cdb, p.nuit, p.me]);
  verifier(e1[2].length === e0[2].length && JSON.stringify(heures(e1[2])) === JSON.stringify(heures(e0[2])) && e1[0].tempsTotal === e0[0].tempsTotal && e1[0].atterrissages === e0[0].atterrissages + 1,
    'PDF EASA (pages, heures) et totaux inchangés, sauf l\'atterrissage ajouté exprès sur LFMV');
  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.78 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
