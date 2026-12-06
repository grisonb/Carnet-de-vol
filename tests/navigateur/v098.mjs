// v0.98 : R250 cadre des pastilles « papier » sur une carte AVEC frais d'escale (étiquette « J.2 ») et « ! » : la place réservée à droite
// (pour l'étiquette et le rond) ne s'applique plus à l'intérieur du cadre. Vols INVENTÉS reprenant la structure exacte des vols du pilote
// (Dash 8 en dixièmes, CdB + autre pilote, étiquette, mission, règles IFR, frais J.2, rond à reporter, vol dans le futur -> « ! », UTC et LOC).
// Chromium profil Android 360 / 412 / 430 px et WebKit iPad ; police de secours d'abord puis Barlow (comme v0.97). Usage : node tests/navigateur/v098.mjs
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
  vol('sans', 'LFPB', 'LFTW', '08:00', '10:00', 'loc', { missions: [], tempsTotal: 120, tempsCdB: 120, tempsNuit: 0, tempsIFR: 120, approches: 4, attJour: 3, attNuit: 0 })];

const srv = await serveur({ dixiemesDefaut: null });
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
async function essai(type, largeur, ua) {
  const nav = await pw[type].launch();
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: largeur, height: 1000 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ua, serviceWorkers: 'block' });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== '127.0.0.1') { bloquees.push(u.href); return r.abort(); } return r.continue(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  // police de secours d'abord (plus large), Barlow ensuite (sans recharger)
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.id = 'secours';
    st.textContent = '#list .flight, #list .flight * { font-family: "DejaVu Serif", Georgia, serif !important; letter-spacing: .04em !important }'; document.head.append(st); }));
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-06T12:00:00Z')); // vols du 15/12 : « Vol dans le futur » -> « ! » comme sur le téléphone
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
  const m = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list .flight')].map(card => {
    const c = card.querySelector('.chips-pap'), r = c.getBoundingClientRect(), ch = [...c.children].map(x => x.getBoundingClientRect()), s = getComputedStyle(c);
    const sp = getComputedStyle(c.parentElement), contenu = c.parentElement.clientWidth - parseFloat(sp.paddingLeft) - parseFloat(sp.paddingRight);
    const somme = ch.reduce((t, x) => t + x.width, 0) + parseFloat(s.columnGap || 6) * (ch.length - 1) + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + 2;
    const ft = card.querySelector('.fl-ft'), an = card.querySelector('.fl-an');
    const gene = [ft, an, card.querySelector('.fl-rep')].filter(Boolean).map(x => x.getBoundingClientRect());
    const sous = gene.some(g => g.top < r.bottom && g.bottom > r.top && g.left < r.right); // le cadre passe-t-il sous l'étiquette / le « ! » / le rond ?
    return [card.dataset.id, { classes: card.className, enfants: c.children.length, noeuds: c.childNodes.length, t: [...c.children].map(x => x.textContent.trim()).join(' · '),
      lignes: new Set(ch.map(x => Math.round(x.top))).size, tient: somme <= contenu, gauche: +(Math.min(...ch.map(x => x.left)) - r.left).toFixed(1), droite: +(r.right - Math.max(...ch.map(x => x.right))).toFixed(1), sous }];
  })));
  await p.screenshot({ path: join(CAPT, `v098-${type}-${largeur}.png`), fullPage: true });
  await nav.close();
  return m;
}

try {
  for (const [type, l, ua] of [['chromium', 360, ANDROID], ['chromium', 412, ANDROID], ['chromium', 430, ANDROID], ['webkit', 820, IPAD]]) {
    console.log(`R250 : ${type === 'webkit' ? 'WebKit iPad' : 'Chromium Android'} ${l} px (frais J.2 + « ! », police de secours puis Barlow)`);
    const m = await essai(type, l, ua);
    verifier(/avec-ft/.test(m.nuit.classes) && /avec-an/.test(m.nuit.classes) && /avec-ft/.test(m.jour.classes), '  cartes comme celles du pilote : étiquette J.2 et « ! »');
    verifier(m.nuit.t === '1 att nuit · 1 appr · Nuit 1.1 · IFR 1.5' && m.jour.t === '1 att · 1 appr · IFR 1.3' && m.nuit.noeuds === m.nuit.enfants, `  le cadre ne contient que les pastilles visibles (« ${m.nuit.t} »)`);
    for (const id of ['nuit', 'jour', 'sans']) {
      const x = m[id];
      verifier(x.lignes === 1 || !x.tient, `  ${id} : pas de retour à la ligne quand ça tient (${x.lignes} ligne${x.lignes > 1 ? 's' : ''})`);
      if (x.lignes === 1) verifier(Math.abs(x.gauche - x.droite) <= 2 && x.droite <= 8, `  ${id} : cadre ajusté aux pastilles (marges ${x.gauche} / ${x.droite} px)`);
      verifier(!x.sous, `  ${id} : le cadre ne passe pas sous l'étiquette J.2, le « ! » ni le rond`);
    }
  }
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.98 : OK');
} finally { await srv.fermer(); }
