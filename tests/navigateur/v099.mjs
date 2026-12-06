// v0.99 : R251 flèches « → » et chevrons « › » dessinés, centrés sur le milieu des majuscules voisines (± 1 px) : route et heures des cartes,
// terrains intermédiaires, en-tête de la fiche, choix « Après le vol du » ; vols INVENTÉS avec frais J.2, « ! », mission, UTC / LOC et un
// terrain intermédiaire ; Chromium profil Android 412 px et WebKit iPad ; police de secours puis Barlow. Usage : node tests/navigateur/v099.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-12-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MRE', constructeur: 'ESSAI', nom: 'X12', indicatif: 'ESSAI 12', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: ['BOMBING', 'TRANSPORT'], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
// mêmes champs que les vols saisis sur le téléphone (valeurs inventées)
const vol = (id, dep, arr, hDep, hArr, mode, x) => ({ id, creeLe: H, modifieLe: H, source: 'saisie', ordre: ++n, date: '2026-12-15', dep, arr, escales: [], hDep, hArr, mode, avionId: 'a1',
  indicatif: 'ESSAI 12', etiquettes: ['TRANSPORT'], fonction: 'cdb', nomCdB: 'SELF', nomCopi: 'ABC', nomEleve: '', nomInstructeur: '', nomExaminateur: '', tempsSE: null, tempsME: null,
  tempsMP: null, tempsCopi: 0, tempsDC: 0, tempsInst: 0, tempsPICUS: 0, tempsExam: 0, tempsXC: 0, regleIFR: true, approcheType: '', decJour: 0, decNuit: 0, simTemps: 0, simType: '',
  missions: ['MI. EXEMPLE'], feux: 0, compteurs: { ...C0 }, remarques: '', notePerso: '', route: '', aReporter: true, frais: { type: 'j2', le: H }, ...x });
const VOLS = [
  vol('nuit', 'LFPB', 'LFTW', '16:00', '17:30', 'utc', { tempsTotal: 90, tempsCdB: 90, tempsNuit: 66, tempsIFR: 90, approches: 1, attJour: 0, attNuit: 1 }),
  vol('jour', 'LEBL', 'LFPB', '13:00', '14:20', 'loc', { tempsTotal: 80, tempsCdB: 80, tempsNuit: 0, tempsIFR: 80, approches: 1, attJour: 1, attNuit: 0 }),
  // sans ligne de mission : le cadre est la dernière ligne, à côté de l'étiquette et du rond (il garde la réserve)
  vol('esc', 'LFPB', 'LFTW', '08:00', '10:00', 'loc', { escales: [{ code: 'LFML', attJour: 1, attNuit: 0, approches: 1 }], tempsTotal: 120, tempsCdB: 120, tempsNuit: 0, tempsIFR: 120, approches: 2, attJour: 2, attNuit: 0 })];

const srv = await serveur({ dixiemesDefaut: null });
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
// écart (px) entre le milieu de chaque signe dessiné et le milieu des majuscules du texte voisin (ligne de base + hauteur des majuscules)
const ecarts = (p, sel) => p.evaluate(s => [...document.querySelectorAll(s)].filter(f => f.getBoundingClientRect().width).map(f => {
  const svg = f.querySelector('svg'), r = svg.getBoundingClientRect();
  const sonde = document.createElement('span'); sonde.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  f.parentNode.insertBefore(sonde, f); const base = sonde.getBoundingClientRect().bottom; sonde.remove();
  const st = getComputedStyle(f.parentElement), c = document.createElement('canvas').getContext('2d');
  c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
  const caps = c.measureText('H').actualBoundingBoxAscent;
  return { e: +((r.top + r.bottom) / 2 - (base - caps / 2)).toFixed(2), signe: f.textContent, ou: f.parentElement.className || f.parentElement.id };
}), sel);
async function essai(type, largeur, ua) {
  const nav = await pw[type].launch();
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: largeur, height: 1000 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ua, serviceWorkers: 'block' });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== '127.0.0.1') { bloquees.push(u.href); return r.abort(); } return r.continue(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.id = 'secours';
    st.textContent = '#list .flight, #list .flight * { font-family: "DejaVu Serif", Georgia, serif !important; letter-spacing: .04em !important }'; document.head.append(st); }));
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-06T12:00:00Z'));
  p.on('pageerror', e => erreurs.push(`${type} ${largeur} : ${e.message}`));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForSelector('#list .flight'); await p.waitForTimeout(300);
  await p.evaluate(() => document.getElementById('secours').remove()); await p.waitForTimeout(400);
  const cartes = await ecarts(p, '#list .fleche');
  const textes = await p.$$eval('#list .flight', l => l.map(c => [c.querySelector('.fl-route').textContent.replace(/\s+/g, ' ').trim(), c.querySelector('.fl-meta').textContent.trim()]));
  await p.screenshot({ path: join(CAPT, `v099-${type}-${largeur}.png`), fullPage: true });
  await p.click('.flight[data-id="esc"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(200);
  const fiche = await ecarts(p, '#f-sub .fleche');
  const sub = (await p.textContent('#f-sub')).trim();
  await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard'); await p.fill('#pa-date', '15/12/2026'); await p.waitForTimeout(200);
  const papier = await ecarts(p, '#pa-l .fleche');
  await p.screenshot({ path: join(CAPT, `v099-${type}-${largeur}-fiche.png`), clip: { x: 0, y: 0, width: largeur, height: 260 } });
  await nav.close();
  return { cartes, fiche, papier, textes, sub };
}

try {
  for (const [type, l, ua] of [['chromium', 412, ANDROID], ['webkit', 820, IPAD]]) {
    console.log(`R251 : ${type === 'webkit' ? 'WebKit iPad' : 'Chromium Android'} ${l} px (police de secours puis Barlow)`);
    const r = await essai(type, l, ua);
    const pire = l2 => l2.reduce((m, x) => Math.max(m, Math.abs(x.e)), 0);
    verifier(r.textes.some(t => t[0].includes('→')) && r.textes.some(t => t[0].includes('›')) && r.textes.every(t => t[1].includes('→')), `  le signe reste dans le texte (lecteur d'écran) : « ${r.textes[0][0]} », « ${r.textes[0][1]} »`);
    verifier(r.cartes.length === 7 && pire(r.cartes) <= 1, `  cartes : ${r.cartes.length} signes (routes, heures, terrain intermédiaire) centrés à ± ${pire(r.cartes)} px`);
    verifier(r.fiche.length === 2 && pire(r.fiche) <= 1, `  en-tête de la fiche « ${r.sub} » : chevrons centrés à ± ${pire(r.fiche)} px`);
    verifier(r.papier.length >= 1 && pire(r.papier) <= 1, `  « Après le vol du » : flèches centrées à ± ${pire(r.papier)} px`);
  }
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.99 : OK');
} finally { await srv.fermer(); }
