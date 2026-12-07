// v0.75 : R197 retour en VFR = temps IFR à 0h00 (au moment de la bascule seulement) ; R198 détachement : 2 repas par jour par défaut
// (détachements d'avant jamais touchés aussi, pas ceux modifiés à la main ; message unique avec le nombre de jours) ; R199 type de frais
// à gauche du rond (« Jour. », « J.1 », « J.2 », « Dét. »), sans chevaucher le « ! » ni la carte, 360 / 393 px ; R200 / R201 / R202
// une ligne par terrain (intermédiaires puis arrivée) avec Att. Jour / Att. Nuit / Appr., puis TOTAUX DU VOL (calculés), puis Règles,
// Temps IFR, Temps Nuit. Vols existants : totaux jamais changés. PDF EASA, CSV et totaux inchangés.
// Carnet et détachements INVENTÉS, aucun serveur extérieur. Usage : node tests/navigateur/v075.mjs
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
const vol = (id, date, hDep, hArr, dep, arr, x = {}) => ({ id, date, hDep, hArr, mode: 'utc', dep, arr, escales: [], avionId: 'a1', tempsTotal: 0, tempsMP: null, tempsSE: null, tempsME: null,
  tempsCdB: 0, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const T = (m, x = {}) => ({ tempsTotal: m, tempsME: m, tempsCdB: m, ...x });
const VOLS = [
  // LFXA -> LFXB -> LFXA : LFXB 1 att jour + 1 appr ; total 2 att jour, 1 appr (arrivée : 1 att, 0 appr)
  vol('esc', '2025-10-20', '14:12', '15:36', 'LFXA', 'LFXA', { ...T(84), escales: [{ code: 'LFXB', attJour: 1, attNuit: 0, approches: 1 }], attJour: 2, approches: 1 }),
  vol('simple', '2025-10-19', '10:00', '11:12', 'LFXA', 'LFXC', T(72)),
  // ancien terrain intermédiaire avec un seul compteur « att » : 2 -> Att. Jour ; arrivée = 3 − 2 = 1
  vol('att', '2025-10-18', '09:00', '10:30', 'LFTW', 'LFTW', { ...T(90), escales: [{ code: 'LFTH', att: 2 }], attJour: 3 }),
  // total plus petit que le terrain intermédiaire : arrivée 0, total gardé (1)
  vol('neg', '2025-10-17', '09:00', '10:00', 'LFTW', 'LFTW', { ...T(60), escales: [{ code: 'LFMT', attJour: 2, attNuit: 0, approches: 2 }], attJour: 1, approches: 1 }),
  // deux terrains intermédiaires, dans l'ordre du vol
  vol('deux', '2025-10-16', '09:00', '11:00', 'LFTW', 'LFML', { ...T(120), escales: [{ code: 'LFTH', attJour: 1, attNuit: 0 }, { code: 'LFMT', attJour: 2, attNuit: 0, approches: 1 }], attJour: 4, approches: 1 }),
  vol('ifr', '2025-10-15', '09:00', '10:00', 'LFTW', 'LFML', { ...T(60), regleIFR: true, tempsIFR: 30, approches: 1 }),
  // frais : vol journée, J.1 / J.2, détachement ; « ! » (temps CdB différent du temps de vol) sur un J.1
  vol('fj', '2025-09-10', '09:00', '10:00', 'LFTW', 'LFML', { ...T(60), frais: { type: 'journee', le: H } }),
  vol('f1', '2025-09-12', '09:00', '10:00', 'LFTW', 'LFML', { ...T(60), tempsCdB: 30, frais: { type: 'j1', le: H } }),
  vol('f2', '2025-09-13', '09:00', '10:00', 'LFML', 'LFTW', { ...T(60), frais: { type: 'j2', le: H } }),
  vol('fd', '2025-08-05', '09:00', '10:00', 'LFTW', 'LFML', T(60)),
  vol('fdan', '2025-08-06', '09:00', '10:00', 'LFML', 'LFTW', { ...T(60), tempsCdB: 20 }),
];
// détachements d'avant la v0.75 : jamais touché (3 nuits -> 3 jours à 2 repas) ; repas modifiés à la main (inchangé)
const REGLAGES = [
  { cle: 'detachement-dj', valeur: { id: 'dj', du: '2025-08-04', au: '2025-08-07', pays: 'France', nuits: {}, le: H } },
  { cle: 'detachement-dm', valeur: { id: 'dm', du: '2025-06-01', au: '2025-06-03', pays: 'France', nuits: {}, sansIdo: {}, repas: { '2025-06-01': 1 }, le: H } },
  { cle: 'annonceJourRetour', valeur: { n: 0 } }, // v0.84 (R217) : message unique testé par v084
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
// (la date de modification, dernière colonne du CSV, change quand on valide un vol)
const sansDate = j => { const a = JSON.parse(j); a[1] = a[1].split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n'); return JSON.stringify(a); };
const enBase = id => p.evaluate(async i => { const v = (await import('./js/etat.js')).etat.vols.find(x => x.id === i); return { attJour: v.attJour, attNuit: v.attNuit, approches: v.approches, tempsIFR: v.tempsIFR, regleIFR: !!v.regleIFR, escales: v.escales }; }, id);
const ouvrir = async id => { await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(120); };
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); };
const valider = async () => { await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250); };
// la zone des terrains, des totaux et des règles, lue dans l'ordre de la page
const zone = () => p.evaluate(() => {
  const lignes = [...document.querySelectorAll('#v-saisie .ter-ligne')].filter(l => l.offsetParent).map(l => ({
    titre: l.querySelector('.ter-t').textContent.replace(/\s+/g, ' ').trim(), drapeau: !!l.querySelector('.ter-t svg.flag'),
    sorte: l.querySelector('.ter-t small').textContent, gris: getComputedStyle(l.querySelector('.ter-t small')).textTransform,
    cpt: [...l.querySelectorAll('.mstep')].map(m => `${m.querySelector('.mlbl').textContent}=${m.querySelector('output').textContent}`) }));
  const tot = [...document.querySelectorAll('#v-saisie .tot-row .mstep')].map(m => ({ t: `${m.querySelector('.mlbl').textContent}=${m.querySelector('output').textContent}`,
    pointille: getComputedStyle(m).borderTopStyle === 'dashed', boutons: m.querySelectorAll('button').length }));
  const y = s => document.querySelector(s).getBoundingClientRect().top;
  const derniere = [...document.querySelectorAll('#v-saisie .ter-ligne')].filter(l => l.offsetParent).at(-1);
  const bas = [...document.querySelector('#ms-regles').parentElement.querySelectorAll('.mstep .mlbl')].map(x => x.textContent);
  return { lignes, tot, titreTot: document.querySelector('.tot-titre').textContent, bas, terOk: document.querySelectorAll('#v-saisie [data-ter]').length === 0,
    ordre: y('.blocrow') < y('#via-list') && y('#via-list') <= y('#ter-arr') && derniere.getBoundingClientRect().bottom < y('.tot-titre') && y('.tot-titre') < y('.tot-row') && y('.tot-row') < y('#ms-regles') };
});
const totaux = async () => (await zone()).tot.map(x => x.t).join(' ');

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, rg]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    for (const r of rg) t.objectStore('reglages').put(r);
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, REGLAGES]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 75, 'version 0.75 ou suivante');
  const easa0 = await carnetEASA();
  const base0 = {}; for (const v of VOLS) base0[v.id] = JSON.stringify(await enBase(v.id));

  console.log('R198 : message unique, 2 repas par jour');
  await p.waitForFunction(() => !document.getElementById('toast').hidden && /repas/.test(document.getElementById('toast').textContent), null, { timeout: 6000 });
  const msg = await p.textContent('#toast');
  verifier(msg.includes('3 jours passent à 2 repas'), `message : « ${msg.trim()} »`);
  const lig = () => p.evaluate(async () => Object.fromEntries((await import('./js/ui/frais.js')).lignesActuelles().filter(x => x.type === 'detachement').map(x => [x.detachementId, x.nRepas])));
  let l = await lig();
  // v0.84 (R217) : ancien détachement : jour de retour ajouté (jamais touché : + 2 repas ; modifié à la main : 0 ce jour-là)
  verifier(l.dj === 8 && l.dm === 1, `détachement jamais touché : 3 jours × 2 repas + jour de retour (2, v0.84) = ${l.dj} ; modifié à la main : inchangé (${l.dm})`);
  const repasFenetre = () => p.$$eval('#dt-nuits .dt-nuit output', o => o.map(x => x.textContent).join(','));
  await p.evaluate(async () => { const f = await import('./js/ui/frais.js'); f.ouvrirDetachement(f.donneesFrais().detachements.find(d => d.id === 'dm')); });
  await p.waitForSelector('#dt-modal:not([hidden])');
  verifier(await repasFenetre() === '1,0', `détachement aux repas modifiés : 1 et 0 (${await repasFenetre()})`);
  await p.click('#dt-no'); await p.waitForTimeout(150);
  // détachement neuf sur un vol
  await ouvrir('fj');
  // (le vol journée sert seulement à ouvrir la fenêtre : on l'annule ensuite)
  await p.evaluate(async () => (await import('./js/ui/frais.js')).ouvrirDetachement(null, { du: '2025-11-03' }));
  await p.waitForSelector('#dt-modal:not([hidden])');
  await p.fill('#dt-au', '2025-11-06'); await p.dispatchEvent('#dt-au', 'change'); await p.waitForTimeout(100);
  verifier(await repasFenetre() === '2,2,2', `détachement neuf : 2 repas chaque jour (${await repasFenetre()})`);
  await p.click('#dt-nuits [data-rep="2025-11-04"][data-d="-1"]'); for (let k = 0; k < 3; k++) await p.click('#dt-nuits [data-rep="2025-11-05"][data-d="-1"]');
  verifier(await repasFenetre() === '2,1,0', `compteur Repas modifiable, jamais sous 0 (${await repasFenetre()})`);
  await p.click('#dt-ok'); await p.waitForTimeout(300);
  l = await lig(); const neuf = Object.entries(l).find(([k]) => k !== 'dj' && k !== 'dm');
  verifier(neuf && neuf[1] === 5, `détachement neuf enregistré : 2 + 1 + 0 + 2 (jour du retour, v0.78) = ${neuf && neuf[1]} repas (un 0 reste 0)`);
  await fermer();

  console.log('R197 : retour en VFR = temps IFR à 0h00');
  await ouvrir('simple'); await p.click('#f-edit');
  await p.click('#f-ifr'); await p.waitForTimeout(80);
  const ifr1 = await p.inputValue('#c-ifr');
  verifier(ifr1 === '1h12', `IFR : temps IFR rempli (${ifr1})`);
  await p.click('#f-ifr'); await p.waitForTimeout(80);
  verifier(await p.inputValue('#c-ifr') === '0h00', `retour en VFR : temps IFR ${await p.inputValue('#c-ifr')}`);
  await p.fill('#c-ifr', '0h20'); await p.dispatchEvent('#c-ifr', 'input');
  verifier(await p.inputValue('#c-ifr') === '0h20', 'en VFR, un temps IFR tapé à la main reste');
  await fermer();
  await ouvrir('ifr');
  verifier(await p.inputValue('#c-ifr') === '0h30' && await p.getAttribute('#f-ifr', 'aria-checked') === 'true', 'vol IFR existant ouvert : temps IFR 0h30 gardé');
  await p.click('#f-edit'); await valider();
  verifier(JSON.stringify(await enBase('ifr')) === base0.ifr, 'vol IFR existant ouvert puis validé : rien ne change');

  console.log('R200 / R201 / R202 : vol LFXA → LFXB → LFXA');
  await ouvrir('esc');
  let z = await zone();
  verifier(z.ordre, 'ordre : blocs, terrains intermédiaires, arrivée, TOTAUX DU VOL, puis Règles / Temps IFR / Temps Nuit');
  verifier(z.lignes.length === 2 && z.lignes[0].titre === 'LFXB(+2) Intermédiaire' && z.lignes[1].titre === 'LFXA(+2) Arrivée' /* v0.95 (R244) : écart heure locale - UTC à la date du vol après le code */ && z.lignes.every(x => x.drapeau) && z.lignes.every(x => x.gris === 'uppercase'),
    `lignes : ${z.lignes.map(x => x.titre).join(' / ')} (drapeau, « Intermédiaire » / « Arrivée » en majuscules)`);
  verifier(z.lignes[0].cpt.join(' ') === 'Att. Jour=1 Att. Nuit=0 Appr.=1' && z.lignes[1].cpt.join(' ') === 'Att. Jour=1 Att. Nuit=0 Appr.=0', `compteurs : ${z.lignes.map(x => x.cpt.join(' ')).join(' | ')}`);
  verifier(z.titreTot === 'TOTAUX DU VOL' && z.tot.map(x => x.t).join(' ') === 'Att. Jour=2 Att. Nuit=0 Appr.=1' && z.tot.every(x => x.pointille && !x.boutons),
    `TOTAUX DU VOL : ${z.tot.map(x => x.t).join(' ')} (pointillés, sans boutons)`);
  verifier(z.bas.join(' / ') === 'Règles / Temps IFR / Temps Nuit' && z.terOk, `en bas : ${z.bas.join(' / ')} ; plus de code sous les compteurs`);
  verifier(!(await p.$('#via-list .vc-p')), 'plus de petite pastille « 1 att · 0 appr »');
  // lecture : les boutons ne changent rien
  await p.click('#via-list [data-ei="0"][data-ek="attJour"][data-d="1"]', { force: true }); await p.waitForTimeout(60);
  verifier(await totaux() === 'Att. Jour=2 Att. Nuit=0 Appr.=1', 'en lecture : rien ne bouge');
  await p.click('#f-edit');
  const plusEsc = async (k, d) => { await p.click(`#via-list [data-ei="0"][data-ek="${k}"][data-d="${d}"]`); await p.waitForTimeout(40); };
  await plusEsc('attJour', 1); verifier(await totaux() === 'Att. Jour=3 Att. Nuit=0 Appr.=1', 'LFXB Att. Jour + : total 3 tout de suite');
  await plusEsc('attNuit', 1); verifier(await totaux() === 'Att. Jour=3 Att. Nuit=1 Appr.=1', 'LFXB Att. Nuit + : total nuit 1');
  await plusEsc('approches', 1); verifier(await totaux() === 'Att. Jour=3 Att. Nuit=1 Appr.=2', 'LFXB Appr. + : total 2');
  for (let k = 0; k < 4; k++) await plusEsc('attNuit', -1);
  verifier((await zone()).lignes[0].cpt[1] === 'Att. Nuit=0' && await totaux() === 'Att. Jour=3 Att. Nuit=0 Appr.=2', 'LFXB Att. Nuit − (4 fois) : 0, jamais sous 0');
  await p.click('[data-s="approches"][data-d="1"]'); await p.waitForTimeout(40);
  verifier(await totaux() === 'Att. Jour=3 Att. Nuit=0 Appr.=3', 'Arrivée Appr. + : total 3');
  for (let k = 0; k < 3; k++) { await p.click('[data-s="attJour"][data-d="-1"]'); await p.waitForTimeout(40); }
  z = await zone();
  verifier(z.lignes[1].cpt[0] === 'Att. Jour=0' && z.tot[0].t === 'Att. Jour=2', `Arrivée Att. Jour − (3 fois) : 0, jamais sous 0 ; total ${z.tot[0].t}`);
  for (let k = 0; k < 3; k++) { await p.click('[data-s="approches"][data-d="-1"]'); await p.waitForTimeout(30); }
  verifier((await zone()).lignes[1].cpt[2] === 'Appr.=0' && (await zone()).tot[2].t === 'Appr.=2', 'Arrivée Appr. − : jamais sous 0');
  for (const largeur of [360, 393]) {
    await p.setViewportSize({ width: largeur, height: 852 }); await p.waitForTimeout(150);
    await p.locator('#via-list').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -170));
    const m = await p.evaluate(() => ({ deborde: document.documentElement.scrollWidth > innerWidth,
      coupe: [...document.querySelectorAll('#v-saisie .c-vol .mstep, #v-saisie .ter-t')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent.trim().slice(0, 20)) }));
    verifier(!m.deborde && !m.coupe.length, `${largeur} px : lignes de terrain et totaux lisibles, rien ne déborde${m.coupe.length ? ' — ' + m.coupe.join(', ') : ''}`);
    await p.screenshot({ path: join(CAPT, `v075-terrains-${largeur}.png`) });
  }
  await p.setViewportSize({ width: 393, height: 852 });
  await valider();
  const apres = await enBase('esc');
  verifier(apres.attJour === 2 && apres.attNuit === 0 && apres.approches === 2 && JSON.stringify(apres.escales.map(e => [e.code, e.attJour, e.attNuit, e.approches])) === '[["LFXB",2,0,2]]',
    `enregistré : total ${apres.attJour} jour / ${apres.attNuit} nuit / ${apres.approches} appr, LFXB 2 / 0 / 2 (même format qu'avant)`);

  console.log('Vol simple : une seule ligne Arrivée');
  await ouvrir('simple'); z = await zone();
  verifier(z.lignes.length === 1 && z.lignes[0].titre === 'LFXC Arrivée' && z.lignes[0].cpt.join(' ') === 'Att. Jour=1 Att. Nuit=0 Appr.=0' && z.tot.map(x => x.t).join(' ') === 'Att. Jour=1 Att. Nuit=0 Appr.=0',
    `vol simple : ${z.lignes.map(x => x.titre + ' ' + x.cpt.join(' ')).join(' | ')} ; ${z.tot.map(x => x.t).join(' ')}`);
  await p.screenshot({ path: join(CAPT, 'v075-vol-simple.png') });
  await fermer();

  console.log('Vols existants avec escale : totaux identiques avant / après');
  await ouvrir('deux'); z = await zone();
  verifier(z.lignes.map(x => x.titre).join(' / ') === 'LFTH(+2) Intermédiaire / LFMT(+2) Intermédiaire / LFML(+2) Arrivée' /* v0.95 (R244) : écart heure locale - UTC à la date du vol après le code */ && z.lignes.map(x => x.cpt.join(',')).join(' | ') === 'Att. Jour=1,Att. Nuit=0,Appr.=0 | Att. Jour=2,Att. Nuit=0,Appr.=1 | Att. Jour=1,Att. Nuit=0,Appr.=0'
    && await totaux() === 'Att. Jour=4 Att. Nuit=0 Appr.=1', `deux terrains, dans l'ordre du vol : ${z.lignes.map(x => x.titre + ' ' + x.cpt.join(',')).join(' | ')}`);
  await p.click('#f-edit'); await valider();
  await ouvrir('att'); z = await zone();
  verifier(z.lignes[0].cpt.join(',') === 'Att. Jour=2,Att. Nuit=0,Appr.=0' && z.lignes[1].cpt.join(',') === 'Att. Jour=1,Att. Nuit=0,Appr.=0' && await totaux() === 'Att. Jour=3 Att. Nuit=0 Appr.=0',
    'ancien « att » seul : en Att. Jour (2) ; arrivée = 3 − 2 = 1');
  await p.click('#f-edit'); await valider();
  await ouvrir('neg'); z = await zone();
  verifier(z.lignes[1].cpt.join(',') === 'Att. Jour=0,Att. Nuit=0,Appr.=0' && await totaux() === 'Att. Jour=1 Att. Nuit=0 Appr.=1',
    `total plus petit que le terrain intermédiaire : arrivée à 0, total gardé (${await totaux()})`);
  await p.click('#f-edit'); await valider();
  for (const id of ['esc', 'simple', 'att', 'neg', 'deux', 'ifr']) {
    const b = await enBase(id), a = JSON.parse(base0[id]);
    if (id === 'esc') continue; // modifié exprès plus haut
    verifier(b.attJour === a.attJour && b.attNuit === a.attNuit && b.approches === a.approches && b.tempsIFR === a.tempsIFR, `vol ${id} ouvert / validé : totaux identiques (${b.attJour} / ${b.attNuit} / ${b.approches})`);
  }

  console.log('R199 : type de frais sur les cartes');
  for (const largeur of [360, 393]) {
    await p.setViewportSize({ width: largeur, height: 852 }); await p.waitForTimeout(200);
    for (const [id, t] of [['fj', 'Jour.'], ['f1', 'J.1'], ['f2', 'J.2'], ['fd', 'Dét.'], ['fdan', 'Dét.'], ['simple', null]]) {
      await p.locator(`.flight[data-id="${id}"]`).scrollIntoViewIfNeeded();
      const m = await p.$eval(`.flight[data-id="${id}"]`, c => {
        const ft = c.querySelector('.fl-ft'), r = s => { const e = c.querySelector(s); return e ? e.getBoundingClientRect() : null; };
        if (!ft) return { t: null };
        const a = ft.getBoundingClientRect(), rond = c.querySelector('.fl-rep .fe-anneau').getBoundingClientRect(), an = r('.fl-an');
        const sep = (x, y) => !y || x.right <= y.left || y.right <= x.left || x.bottom <= y.top || y.bottom <= x.top;
        const autres = [...c.querySelectorAll('.chips .chip, .fl-rem, .fl-meta, .fl-id, .fl-tete > *')].map(e => e.getBoundingClientRect());
        return { t: ft.textContent, gauche: a.right <= rond.left + 0.5 && a.top < rond.bottom && a.bottom > rond.top, an: sep(a, an), anGauche: !an || a.right <= an.left,
          libre: autres.every(o => sep(a, o)), dedans: a.left >= c.getBoundingClientRect().left };
      });
      if (!t) { verifier(m.t === null, `${largeur} px : vol sans frais : pas de texte`); continue; }
      verifier(m.t === t && m.gauche && m.an && m.libre && m.dedans, `${largeur} px : « ${m.t} » à gauche du rond, sans chevaucher ${id === 'f1' || id === 'fdan' ? 'le « ! » ni ' : ''}la carte`);
    }
    await p.evaluate(() => scrollTo(0, 0)); await p.locator('.flight[data-id="f1"]').scrollIntoViewIfNeeded();
    await p.screenshot({ path: join(CAPT, `v075-cartes-${largeur}.png`) });
  }
  await p.setViewportSize({ width: 393, height: 852 });

  // le vol « esc » a été modifié exprès : on compare le reste du carnet avec ses valeurs d'origine remises
  await p.evaluate(async v => { const e = await import('./js/etat.js'); const i = e.etat.vols.findIndex(x => x.id === v.id); const o = e.etat.vols[i];
    e.etat.vols[i] = { ...o, attJour: v.attJour, attNuit: v.attNuit, approches: v.approches, escales: v.escales }; }, VOLS[0]);
  verifier(sansDate(await carnetEASA()) === sansDate(easa0), 'PDF EASA, CSV et totaux inchangés');
  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.75 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
