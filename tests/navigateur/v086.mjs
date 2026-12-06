// v0.86 : R222 titre « Nouveau Vol » cliquable ; R221 « Étape Suivante » (données du vol précédent, fond vert, départ = son arrivée, le reste
// vide ; retour à « Nouveau Vol » ; aucun vol : pas de bascule) ; R223 date d'un vol neuf après une pré-saisie ; R224 J.2 d'office le
// lendemain d'un J.1 (décochable, vol déjà enregistré inchangé) ; R225 heure du coucher du Soleil (fiche, cartes, UTC « Z », rien sans
// arrivée connue, sans chevauchement). Vols INVENTÉS ; aucun serveur extérieur ; horloge simulée. Usage : node tests/navigateur/v086.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-11-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: ['BOMBING', 'TRANSPORT'], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, hArr, dep, arr, x = {}) => ({ id, date, hDep, hArr, mode: 'loc', dep, arr, escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: 60, tempsSE: null, tempsME: null,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const VOLS = [
  vol('j1', '2026-11-02', '09:00', '10:00', 'LFTW', 'LFML', { frais: { type: 'j1', pays: 'France', le: H } }),
  vol('k3', '2026-11-03', '09:00', '10:00', 'LFML', 'LFTW'),
  vol('vu', '2026-11-20', '09:00', '10:00', 'LFTW', 'LFTH', { mode: 'utc' }),
  vol('xz', '2026-11-25', '09:00', '10:00', 'LFTW', 'ZZZZ'),
  // vol précédent (le plus récent) : copilote avec XYZ, IFR, mission, étiquette, J.1
  vol('v1', '2026-12-03', '08:05', '09:12', 'LFTW', 'LFMT', { fonction: 'copi', nomCdB: 'XYZ', nomCopi: 'SELF', tempsCdB: 0, tempsCopi: 60, regleIFR: true, tempsIFR: 60,
    missions: ['TRANSPORT ESSAI'], etiquettes: ['TRANSPORT'], frais: { type: 'j1', pays: 'France', le: H }, remarques: 'REMARQUE ESSAI', attJour: 2, approches: 1 }),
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
const nouveau = async () => { await p.evaluate(() => scrollTo(0, 0)); await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150); };
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150); };
const valider = async () => { await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])', { timeout: 5000 }); await p.waitForTimeout(250); };
const heures = async (a, b) => { await p.fill('#f-t0', ''); await p.type('#f-t0', a); await p.fill('#f-t1', ''); await p.type('#f-t1', b); await p.waitForTimeout(120); };
const fiche = () => p.evaluate(() => { const $ = s => document.querySelector(s), r = s => $(s).classList.contains('repris');
  return { titre: $('#f-title').textContent.trim(), date: $('#f-date').value, dep: $('#f-dep').value, arr: $('#f-arr').value, t0: $('#f-t0').value, t1: $('#f-t1').value, rem: $('#f-rem').value,
    copi: $('#f-copi').value, fn: $('#f-fn button[aria-pressed="true"]')?.dataset.r, ifr: $('#f-ifr').getAttribute('aria-checked'), ml: [...document.querySelectorAll('#ml input')].map(i => i.value),
    tg: [...document.querySelectorAll('#tg-val [aria-pressed="true"]')].map(b => b.dataset.tg3), fe: $('#fe-zone [data-fe][aria-checked="true"]')?.dataset.fe || null,
    escales: document.querySelectorAll('#via-list .ter-esc').length, pa: $('#pa-tard').getAttribute('aria-checked'), cs: $('#f-cs').hidden ? null : $('#f-cs').textContent.trim(),
    repris: ['#f-date', '#ac-cur', '#f-fn', '#f-copi', '#f-dep', '#ms-regles', '#ml', '#tg-val', '#fe-zone'].filter(r), vert: getComputedStyle($('#f-date')).backgroundColor }; });
const csAttendu = (date, arr, mode) => p.evaluate(async ([d, a, m]) => (await import('./js/ui/carnet.js')).texteCS((await import('./js/ui/carnet.js')).heureCS({ date: d, arr: a, mode: m }), { loc: true }), [date, arr, mode]);

try {
  await p.clock.setFixedTime(new Date('2026-12-04T09:00:00Z'));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 86, 'version 0.86 ou suivante');

  console.log('R222 / R221 : « Nouveau Vol » <-> « Étape Suivante »');
  await nouveau();
  let f = await fiche();
  verifier(f.titre === 'Nouveau Vol' && await p.$eval('#f-title', t => t.classList.contains('bascule') && t.getAttribute('role') === 'button') && f.date === '2026-12-04' && !f.repris.length && f.fe === 'j2',
    `titre « ${f.titre} » (cliquable), vol neuf normal du ${f.date}, rien en vert ; J.2 d'office (lendemain du J.1 du 03/12)`);
  const neuf = f;
  await p.click('#f-title'); await p.waitForTimeout(150);
  f = await fiche();
  verifier(f.titre === 'Étape Suivante', `appui : « ${f.titre} »`);
  // v0.89 (R229) : titre en grand, sur une ligne, sans toucher les boutons, même à 360 px
  const titre = () => p.evaluate(() => { const t = document.getElementById('f-title').getBoundingClientRect(), x = document.getElementById('cancel').getBoundingClientRect(), o = document.getElementById('f-ok').getBoundingClientRect();
    const st = getComputedStyle(document.getElementById('f-title'));
    return { taille: parseFloat(st.fontSize), gras: Number(st.fontWeight), une: t.height < parseFloat(st.fontSize) * 2, libre: t.left > x.right + 2 && t.right < o.left - 2, texte: document.getElementById('f-title').textContent }; });
  for (const l of [393, 360]) {
    await p.setViewportSize({ width: l, height: 800 }); await p.waitForTimeout(150);
    const t = await titre();
    verifier(t.taille >= 22 && t.gras >= 700 && t.une && t.libre, `${l} px : « ${t.texte} » en ${t.taille} px gras, sur une ligne, sans toucher la croix ni la coche`);
  }
  await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: join(CAPT, 'v089-etape-360.png'), clip: { x: 0, y: 0, width: 360, height: 140 } });
  await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(150);
  verifier(f.date === '2026-12-03' && f.fn === 'copi' && f.copi === 'XYZ' && f.dep === 'LFMT' && f.ifr === 'true' && JSON.stringify(f.ml) === '["TRANSPORT ESSAI"]'
    && JSON.stringify(f.tg) === '["TRANSPORT"]' && f.fe === 'j1', `repris : date 03/12, avion, Copi. avec ${f.copi}, départ ${f.dep} (arrivée du vol précédent), IFR, mission, étiquette, J.1`);
  verifier(f.arr === '' && f.t0 === '' && f.t1 === '' && f.rem === '' && f.escales === 0 && f.pa === 'false' && f.cs === null, 'vides : arrivée, heures, terrains intermédiaires, remarques, carnet papier ; pas de CS sans arrivée');
  const cpt = await p.evaluate(() => [...document.querySelectorAll('#ter-arr output, #ter-arr .ms-v, #t-attJour, #t-approches')].map(e => e.textContent.trim()).join(' '));
  verifier(f.repris.length === 9 && f.vert === 'rgb(231, 243, 232)', `fond vert sur les 9 champs repris (${f.repris.join(' ')})`);
  await p.screenshot({ path: join(CAPT, 'v086-etape.png') });
  // arrivée tapée : CS ; départ modifié : plus vert
  await p.fill('#f-arr', 'LFTW'); await p.dispatchEvent('#f-arr', 'input'); await p.waitForTimeout(120);
  f = await fiche();
  const cs1 = await csAttendu('2026-12-03', 'LFTW', 'loc');
  verifier(f.cs === cs1 && /^CS \d\dh\d\d L$/.test(f.cs) /* v0.96 (R246) */ && await p.isVisible('#f-cs svg'), `CS sous la date : « ${f.cs} » (soleil dessiné)`);
  await p.fill('#f-dep', 'LFML'); await p.dispatchEvent('#f-dep', 'input'); await p.waitForTimeout(100);
  f = await fiche();
  verifier(!f.repris.includes('#f-dep') && f.repris.length === 8, 'départ modifié : plus en vert, les autres le restent');
  await p.click('#f-title'); await p.waitForTimeout(150);
  f = await fiche();
  verifier(f.titre === 'Nouveau Vol' && f.date === neuf.date && f.fn === neuf.fn && f.copi === neuf.copi && f.ifr === 'false' && !f.ml.length && f.fe === neuf.fe && !f.repris.length
    && f.dep === 'LFML' && f.arr === 'LFTW', `nouvel appui : retour au vol neuf (date ${f.date}, CdB, VFR, sans mission ni case) ; départ et arrivée tapés gardés ; case du vol neuf (${f.fe} : lendemain du J.1 du 03/12, R224)`);
  await fermer();

  console.log('R225 : CS sur les cartes de l\'accueil');
  const cartes = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list .flight')].map(c => { const cs = c.querySelector('.fl-cs'), d = c.querySelector('.fl-date').getBoundingClientRect(), b = c.querySelector('.fl-bloc').getBoundingClientRect();
    const r = cs && cs.getBoundingClientRect(); return [c.dataset.id, cs ? { t: cs.textContent.trim(), libre: r.left >= d.right && r.right <= b.left && r.width > 40 } : null]; })));
  const csV1 = (await csAttendu('2026-12-03', 'LFMT', 'loc')).replace(' loc', ''), csVu = await csAttendu('2026-11-20', 'LFTH', 'utc');
  verifier(cartes.v1 && cartes.v1.t === csV1 && cartes.v1.libre, `carte du 03/12 : « ${cartes.v1 && cartes.v1.t} », entre la date et le temps de vol, sans chevauchement`);
  verifier(cartes.vu && cartes.vu.t === csVu && / Z$/.test(csVu), `vol en UTC : « ${cartes.vu && cartes.vu.t} »`);
  verifier(cartes.xz === null, 'arrivée inconnue (ZZZZ) : pas de CS');
  await p.setViewportSize({ width: 360, height: 800 }); await p.waitForTimeout(250);
  const etroit = await p.evaluate(() => [...document.querySelectorAll('#list .flight')].every(c => { const cs = c.querySelector('.fl-cs'); if (!cs) return true; const r = cs.getBoundingClientRect(), d = c.querySelector('.fl-date').getBoundingClientRect(), b = c.querySelector('.fl-bloc').getBoundingClientRect(); return r.left >= d.right - 0.5 && r.right <= b.left + 0.5; }));
  verifier(etroit, '360 px : le CS ne chevauche ni la date ni le temps de vol');
  await p.screenshot({ path: join(CAPT, 'v086-accueil-360.png') });
  await p.setViewportSize({ width: 393, height: 852 }); await p.waitForTimeout(200);

  console.log('R223 : date d\'un vol neuf après une pré-saisie');
  await nouveau();
  await p.fill('#f-date', '2026-12-05'); await p.dispatchEvent('#f-date', 'change'); await heures('0800', '0900');
  await valider();
  await nouveau(); f = await fiche();
  verifier(f.date === '2026-12-05', `vol validé pour demain : le « + » propose le ${f.date}`);
  await heures('1000', '1100'); await p.fill('#f-date', '2026-12-04'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(100);
  await valider();
  await nouveau(); f = await fiche();
  verifier(f.date === '2026-12-04', `vol d'aujourd'hui validé : date du jour (${f.date})`);
  await fermer();

  console.log('R224 : J.2 d\'office le lendemain d\'un J.1');
  await nouveau();
  await p.fill('#f-date', '2026-11-03'); await p.dispatchEvent('#f-date', 'input'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(120);
  f = await fiche();
  verifier(f.fe === 'j2', `vol neuf le 03/11 (J.1 le 02/11) : J.2 coché (${f.fe})`);
  await heures('1400', '1500'); await valider();
  const k3 = await p.evaluate(async () => { const e = await import('./js/etat.js'); return [e.etat.vols.find(v => v.id === 'k3').frais || null, e.etat.vols.filter(v => v.date === '2026-11-03' && v.id !== 'k3').map(v => v.frais && v.frais.type)]; });
  verifier(k3[0] === null && JSON.stringify(k3[1]) === '["j2"]', 'enregistré avec J.2 ; le vol du 03/11 déjà enregistré n\'a pas changé');
  await nouveau();
  await p.fill('#f-date', '2026-11-03'); await p.dispatchEvent('#f-date', 'input'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(120);
  await p.locator('#fe-zone').scrollIntoViewIfNeeded(); await p.click('#fe-zone [data-fe="j2"]'); await p.waitForTimeout(100);
  await heures('1600', '1700');
  f = await fiche();
  verifier(f.fe === null, 'décochable (et reste décoché quand les heures changent)');
  await fermer();
  await nouveau();
  await p.fill('#f-date', '2026-11-05'); await p.dispatchEvent('#f-date', 'input'); await p.waitForTimeout(100);
  verifier((await fiche()).fe === null, 'autre jour (pas de J.1 la veille) : rien de coché');
  await fermer();

  console.log('R222 : aucun vol : pas de bascule');
  await p.evaluate(async () => { const e = await import('./js/etat.js'); for (const v of [...e.etat.vols]) await e.supprimerVol(v.id); });
  await p.waitForTimeout(300);
  await nouveau();
  await p.click('#f-title'); await p.waitForTimeout(100);
  f = await fiche();
  verifier(f.titre === 'Nouveau Vol' && !(await p.$eval('#f-title', t => t.classList.contains('bascule'))), 'carnet vide : « Nouveau Vol », le titre ne bascule pas');
  await fermer();

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.86 : OK');
} finally { await nav.close(); await srv.fermer(); }
