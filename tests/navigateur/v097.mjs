// v0.97 : R249 cadre des pastilles « papier » (R248) en CSS seul : il épouse ses pastilles (même marge des deux côtés, écart ≤ 2 px) et rien
// ne passe à la ligne quand la ligne tient, même quand la police Barlow arrive APRÈS l'affichage des cartes (police de secours d'abord). Chromium avec profil
// téléphone Android à 360, 412 et 430 px, WebKit iPad. Vols INVENTÉS comme les deux cartes du pilote. Usage : node tests/navigateur/v097.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-12-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, dep, arr, hDep, x) => ({ id, date: '2026-12-11', hDep, hArr: `${String(Number(hDep.slice(0, 2)) + 2).padStart(2, '0')}${hDep.slice(2)}`, mode: 'utc', dep, arr, escales: [], avionId: 'a1',
  tempsTotal: 120, tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 120, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: 'ABC', nomInstructeur: '', nomExaminateur: '',
  missions: ['MI. EXEMPLE'], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 0, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie',
  ordre: ++n, creeLe: H, modifieLe: H, ...x });
// comme les deux cartes du pilote (inventées) : « 1 att nuit · 1 appr · Nuit 1.1 · IFR 1.5 » et « 1 att · 1 appr · IFR 1.3 »
const VOLS = [vol('c1', 'LFPB', 'LFTW', '16:00', { attNuit: 1, approches: 1, tempsNuit: 66, tempsIFR: 90 }), vol('c2', 'LEBL', 'LFPB', '12:00', { attJour: 1, approches: 1, tempsIFR: 78 }),
  vol('c3', 'LFTW', 'LFML', '08:00', { attJour: 3, attNuit: 2, approches: 4, tempsNuit: 42, tempsIFR: 66 })];

const srv = await serveur({ dixiemesDefaut: null });
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
async function essai(type, largeur, ua) {
  const nav = await pw[type].launch();
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: largeur, height: 900 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ua, serviceWorkers: 'block' });
  await ctx.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.hostname !== '127.0.0.1') { bloquees.push(u.href); return r.abort(); }
    return r.continue();
  });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  // police de secours d'abord (plus large que Barlow, comme sur un téléphone où Barlow arrive après l'affichage des cartes)
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.id = 'secours';
    st.textContent = '#list .flight, #list .flight * { font-family: "DejaVu Serif", Georgia, serif !important; letter-spacing: .04em !important }'; document.head.append(st); }));
  const p = await ctx.newPage();
  p.on('pageerror', e => erreurs.push(`${type} ${largeur} : ${e.message}`));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  // page NEUVE (la page précédente garde la police en mémoire) : la police arrive de nouveau 2 s après la carte
  await p.close();
  const q = await ctx.newPage();
  q.on('pageerror', e => erreurs.push(`${type} ${largeur} : ${e.message}`));
  await q.goto(srv.url); await q.waitForSelector('body[data-pret="1"]'); await q.waitForSelector('#list .flight');
  return mesurer(nav, q, type, largeur);
}
async function mesurer(nav, p, type, largeur) {
  // largeur d'une pastille avec la police de secours, puis Barlow arrive (sans recharger la page)
  const largeurPastille = () => p.evaluate(() => { const x = document.querySelector('.flight[data-id="c1"] .chips-pap .chip'); return x ? x.getBoundingClientRect().width : 0; });
  await p.waitForTimeout(300);
  const w0 = await largeurPastille();
  await p.evaluate(() => document.getElementById('secours').remove()); await p.waitForTimeout(400);
  const w1 = await largeurPastille(), avant = Math.abs(w1 - w0) > 1;
  const m = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list .flight')].map(card => {
    const c = card.querySelector('.chips-pap'); if (!c) return [card.dataset.id, null];
    const r = c.getBoundingClientRect(), ch = [...c.children].map(x => x.getBoundingClientRect()), s = getComputedStyle(c);
    const lignes = new Set(ch.map(x => Math.round(x.top))).size;
    const sp = getComputedStyle(c.parentElement), dispo = c.parentElement.clientWidth - parseFloat(sp.paddingLeft) - parseFloat(sp.paddingRight) - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 2;
    const somme = ch.reduce((t, x) => t + x.width, 0) + parseFloat(s.columnGap || 6) * (ch.length - 1);
    return [card.dataset.id, { t: [...c.children].map(x => x.textContent.trim()).join(' · '), lignes, tient: somme <= dispo - 0.5, gauche: +(Math.min(...ch.map(x => x.left)) - r.left).toFixed(1), droite: +(r.right - Math.max(...ch.map(x => x.right))).toFixed(1) }];
  })));
  await p.screenshot({ path: join(CAPT, `v097-${type}-${largeur}.png`), fullPage: false });
  await nav.close();
  return { avant, m };
}

try {
  const cas = [['chromium', 360, ANDROID], ['chromium', 412, ANDROID], ['chromium', 430, ANDROID], ['webkit', 820, IPAD]];
  for (const [type, l, ua] of cas) {
    console.log(`R249 : ${type === 'webkit' ? 'WebKit iPad' : 'Chromium Android'} ${l} px, police Barlow en retard`);
    const { avant, m } = await essai(type, l, ua);
    verifier(avant, '  la carte s\'affiche d\'abord avec la police de secours, Barlow arrive ensuite (largeur d\'une pastille changée)');
    verifier(m.c1.t === '1 att nuit · 1 appr · Nuit 1.1 · IFR 1.5' && m.c2.t === '1 att · 1 appr · IFR 1.3', `  pastilles : « ${m.c1.t} » ; « ${m.c2.t} »`);
    for (const id of ['c1', 'c2', 'c3']) {
      const x = m[id];
      verifier(x.lignes === 1 || !x.tient, `  ${id} : pas de retour à la ligne quand elle tient (${x.lignes} ligne${x.lignes > 1 ? 's' : ''}, « ${x.t} »)`);
      if (x.lignes === 1) verifier(Math.abs(x.gauche - x.droite) <= 2 && x.droite <= 8, `  ${id} : cadre ajusté aux pastilles (marges ${x.gauche} / ${x.droite} px)`);
    }
  }
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.97 : OK');
} finally { await srv.fermer(); }
