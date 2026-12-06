// v1.00 : R252 la route des cartes passe sous le cadre du temps de vol (aligné sur la ligne de la date) et utilise toute la largeur : une route à
// 3 terrains tient sur une ligne ; au-delà, retour à la ligne ; le cadre du temps de vol ne chevauche rien ; le « CS » reste au milieu de la date.
// Vols INVENTÉS : 2, 3 (avec « (+1) ») et 4 terrains, frais J.2, « ! », mission, UTC / LOC ; Chromium profil Android 360 / 412 / 430 px et WebKit
// iPad ; police de secours puis Barlow. Usage : node tests/navigateur/v100.mjs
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
  vol('deux', 'LFPB', 'LFTW', '16:00', '17:30', 'utc', { tempsTotal: 90, tempsCdB: 90, tempsNuit: 66, tempsIFR: 90, approches: 1, attJour: 0, attNuit: 1 }),
  vol('trois', 'LFTW', 'LFTW', '09:24', '10:48', 'loc', { escales: [{ code: 'LFML', attJour: 1, attNuit: 0, approches: 1 }], tempsTotal: 84, tempsCdB: 84, tempsIFR: 30, approches: 1, attJour: 2, attNuit: 0, frais: { type: 'journee', le: H } }),
  vol('quatre', 'LFTW', 'LFTW', '12:00', '14:00', 'loc', { escales: [{ code: 'LFML', attJour: 1, attNuit: 0, approches: 0 }, { code: 'LFMT', attJour: 1, attNuit: 0, approches: 0 }], tempsTotal: 120, tempsCdB: 120, tempsIFR: 0, regleIFR: false, approches: 0, attJour: 3, attNuit: 0 })];

const srv = await serveur({ dixiemesDefaut: null });
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const mesures = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list .flight')].map(card => {
  const q = s => { const e = card.querySelector(s); return e ? e.getBoundingClientRect() : null; }, r = card.querySelector('.fl-route');
  const b = q('.fl-bloc'), d = q('.fl-date'), cs = q('.fl-cs'), ro = q('.fl-route'), id = q('.fl-id'), meta = q('.fl-meta');
  const coupe = (x, y) => !!(x && y) && x.left < y.right - 0.5 && y.left < x.right - 0.5 && x.top < y.bottom - 0.5 && y.top < x.bottom - 0.5;
  // lignes de la route : hauteurs des drapeaux / codes distinctes
  const lignes = new Set([...r.querySelectorAll('.ap')].map(x => Math.round(x.getBoundingClientRect().top))).size;
  return [card.dataset.id, { t: r.textContent.replace(/\s+/g, ' ').trim(), lignes, chevauche: [d, cs, ro, id, meta].some(x => coupe(b, x)),
    aligne: Math.abs(b.top - d.top) <= 3, cs: cs ? +Math.abs((cs.top + cs.bottom) / 2 - (d.top + d.bottom) / 2).toFixed(1) : 0, sousCadre: ro.top >= b.bottom - 0.5 }];
})));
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
  const m = await mesures(p);
  await p.screenshot({ path: join(CAPT, `v100-${type}-${largeur}.png`), fullPage: true });
  await nav.close();
  return m;
}

try {
  for (const [type, l, ua] of [['chromium', 360, ANDROID], ['chromium', 412, ANDROID], ['chromium', 430, ANDROID], ['webkit', 820, IPAD]]) {
    console.log(`R252 : ${type === 'webkit' ? 'WebKit iPad' : 'Chromium Android'} ${l} px (police de secours puis Barlow)`);
    const m = await essai(type, l, ua);
    verifier(m.trois.t === 'LFTW(+1) › LFML(+1) › LFTW(+1)' && m.trois.lignes === 1, `  3 terrains sur une ligne : « ${m.trois.t} »`);
    verifier(m.deux.lignes === 1, `  2 terrains : une ligne (« ${m.deux.t} »)`);
    console.log(`  (4 terrains : ${m.quatre.lignes} ligne${m.quatre.lignes > 1 ? 's' : ''})`);
    for (const id of ['deux', 'trois', 'quatre']) {
      const x = m[id];
      verifier(!x.chevauche && x.aligne && x.sousCadre, `  ${id} : cadre du temps de vol aligné sur la date, route en dessous, rien ne chevauche`);
      verifier(x.cs <= 1, `  ${id} : « CS » au milieu de la date (± ${x.cs} px)`);
    }
  }
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v1.00 : OK');
} finally { await srv.fermer(); }
