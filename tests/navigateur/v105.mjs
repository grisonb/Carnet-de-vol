// v1.05 : R257 trace : début / fin = vrai roulage (vitesse sol ≥ 5 kt pendant au moins 20 s) ; vitesses parasites 1-3 kt et points isolés
// à l'arrêt ignorés (carte, plein écran, profil) ; trace sans roulage : entière. R258 confirmations au milieu de l'écran (portrait / paysage,
// par-dessus la carte plein écran). R259 boutons neutres sur fond gris (texte foncé), Supprimer rouge.
// Vols et traces INVENTÉS. Chromium profil Android 412 px et WebKit iPad, captures. Usage : node tests/navigateur/v105.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, fermerFiche, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2025-01-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MRE', constructeur: 'ESSAI', nom: 'X12', indicatif: 'ESSAI 12', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const vol = (id, date) => ({ id, creeLe: H, modifieLe: H, source: 'saisie', date, dep: 'LFTW', arr: 'LFMT', escales: [], hDep: '09:00', hArr: '10:00', mode: 'utc', avionId: 'a1',
  indicatif: 'ESSAI 12', etiquettes: [], fonction: 'cdb', nomCdB: 'SELF', nomCopi: 'ABC', nomEleve: '', nomInstructeur: '', nomExaminateur: '', tempsSE: null, tempsME: null,
  tempsMP: null, tempsCopi: 0, tempsDC: 0, tempsInst: 0, tempsPICUS: 0, tempsExam: 0, tempsXC: 0, regleIFR: false, approcheType: '', decJour: 1, decNuit: 0, simTemps: 0, simType: '',
  missions: [], feux: 0, compteurs: { ...C0 }, remarques: '', notePerso: '', route: '', aReporter: false, tempsTotal: 60, tempsCdB: 60, tempsNuit: 0, tempsIFR: 0, approches: 0,
  attJour: 1, attNuit: 0 });
const VOLS = [vol('tr-calc', '2025-03-03'), vol('tr-four', '2025-03-04'), vol('tr-sans', '2025-03-05')];

// Trace inventée (pas de 10 s) : [t ms, lat, lon, alt ft, vitesse kt]. Arrêt de 10 min : position qui tremble de ±3 m, vitesse fournie
// parasite 1-3 kt, et deux points isolés (saut de 40 m aller-retour, vitesse 12 kt) ; puis roulage 10 kt, vol, roulage, arrêt pareil.
function trace(jour, { roule = true } = {}) {
  let t = Date.parse(`${jour}T08:50:00Z`), lat = 43.58, lon = 3.97;
  const pts = [], m = 1 / 111320, k = () => m / Math.cos(lat * Math.PI / 180);
  const arret = n => { for (let i = 0; i < n; i++) {
    const isole = i === 18 || i === 41, tremble = [0, 3, -2, 1, -3, 2][i % 6];
    pts.push([t, +(lat + tremble * m).toFixed(5), +(lon + (isole ? 40 * k() : -tremble * k())).toFixed(5), 0, isole ? 12 : [1, 3, 2, 1, 2, 3][i % 6]]); t += 10000;
  } };
  const avance = (n, kt, alt) => { for (let i = 0; i < n; i++) { lon += kt * 0.514444 * 10 * k(); pts.push([t, +lat.toFixed(5), +lon.toFixed(5), alt(i), kt]); t += 10000; } };
  if (!roule) { arret(120); return { pts }; }
  arret(60);
  const debut = t;
  avance(30, 10, () => 0);
  avance(120, 200, i => Math.min(5000, i * 100));
  avance(30, 10, () => 0);
  const fin = t - 10000;
  arret(60);
  return { pts, debut, fin };
}

const srv = await serveur();
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const CONFIRMATIONS = ['trx-modal', 'fd-modal', 'ab-modal', 'tv-modal', 'feu-modal', 'rq-modal', 'ar-modal', 'cpc-modal'];
const NEUTRES = ['trx-no', 'fd-no', 'del-no', 'tv-no', 'feu-non', 'rq-non', 'ar-qann', 'ar-non', 'ar-ann', 'ar-ret', 'rm-x'];

async function essai(type) {
  const nom = type === 'chromium' ? 'android-412' : 'ipad';
  const portrait = type === 'chromium' ? { width: 412, height: 915 } : { width: 810, height: 1080 };
  const paysage = { width: portrait.height, height: portrait.width };
  const nav = await pw[type].launch();
  const ctx = await nav.newContext(type === 'chromium'
    ? { locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: portrait, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ANDROID, serviceWorkers: 'block' }
    : { locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: paysage, deviceScaleFactor: 2, hasTouch: true, userAgent: IPAD, serviceWorkers: 'block' });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== '127.0.0.1') { bloquees.push(u.href); return r.abort(); } return r.continue(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2025-06-05T12:00:00Z'));
  p.on('pageerror', e => erreurs.push(`${nom} : ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|127\.0\.0\.1:9|Could not connect|access control/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  const T = { calc: trace('2025-03-03'), four: trace('2025-03-04'), sans: trace('2025-03-05', { roule: false }) };
  await p.evaluate(async ([avs, vs, T]) => {
    const { traceImportee } = await import('./js/trace-import.js');
    const sansVit = pts => pts.map(q => q.slice(0, 4));
    const pts = { 'tr-calc': sansVit(T.calc.pts), 'tr-four': T.four.pts, 'tr-sans': T.sans.pts };
    const liste = vs.map(v => ({ ...v, traceImportee: traceImportee(pts[v.id], { nom: 'essai.gpx', format: 'GPX' }, v) }));
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of liste) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, T]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForSelector('#list .flight');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 105, `${nom} : version 1.05 ou suivante`);
  const traces = () => p.evaluate(async () => JSON.stringify((await import('./js/etat.js')).etat.vols.map(v => [v.id, v.traceImportee && v.traceImportee.pts]).sort()));
  const avant = await traces();
  const ouvrir = async id => {
    await p.evaluate(id => document.querySelector(`#list .flight[data-id="${id}"]`).scrollIntoView({ block: 'center' }), id);
    await p.click(`#list .flight[data-id="${id}"] .fl-tete`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(250);
    await p.locator('#carte-zone').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  };
  const mesure = async () => {
    await p.waitForFunction(async () => !!(await import('./js/ui/profil.js'))._profilAffiche(), null, { timeout: 8000 });
    return p.evaluate(async () => {
      const pr = (await import('./js/ui/profil.js'))._profilAffiche().pr, c = document.getElementById('carte-mini')._carte;
      let n = 0; c.eachLayer(l => { if (l.getLatLngs && !l.getRadius) n += l.getLatLngs().length; });
      return { t0: pr.t[0], t1: pr.t[pr.t.length - 1], n: pr.t.length, carte: n };
    });
  };
  const hm = ms => new Date(ms).toISOString().slice(11, 19);

  // ---------- R257 ----------
  console.log(`R257 (${nom}) : vitesses parasites et points isolés à l'arrêt ignorés`);
  for (const [id, tr, txt] of [['tr-four', T.four, 'vitesse fournie (parasites 1-3 kt, points isolés à 12 kt)'], ['tr-calc', T.calc, 'vitesse calculée (position qui tremble, points isolés)']]) {
    await ouvrir(id);
    const m = await mesure();
    verifier(Math.abs(m.t0 - tr.debut) <= 20000, `${txt} : début ${hm(m.t0)} (roulage à ${hm(tr.debut)}), pas 08:50`);
    verifier(Math.abs(m.t1 - tr.fin) <= 20000, `${txt} : fin ${hm(m.t1)} (fin du roulage ${hm(tr.fin)})`);
    verifier(m.carte === m.n && m.n >= 175 && m.n <= 185, `${txt} : carte = profil (${m.n} points : roulage + vol)`);
    await p.locator('#carte-zone').screenshot({ path: join(CAPT, `v105-${nom}-${id}.png`) });
    await p.click('#carte-mini'); await p.waitForSelector('#carte-plein:not([hidden])'); await p.waitForTimeout(300);
    const nPlein = await p.evaluate(() => { let n = 0; document.getElementById('carte-grande')._carte.eachLayer(l => { if (l.getLatLngs && !l.getRadius) n += l.getLatLngs().length; }); return n; });
    verifier(nPlein === m.n, `${txt} : plein écran, même partie (${nPlein} points)`);
    if (id === 'tr-calc') {
      // R258 : confirmation par-dessus la carte plein écran
      const dessus = await p.evaluate(() => { const m = document.getElementById('trx-modal'); m.hidden = false; const b = m.querySelector('.mbox').getBoundingClientRect();
        const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const r = !!(e && e.closest('#trx-modal')); m.hidden = true; return r; });
      verifier(dessus, 'R258 : la confirmation passe par-dessus la carte plein écran');
    }
    await p.click('#cp-x'); await p.waitForTimeout(150);
    await fermerFiche(p);
  }
  await ouvrir('tr-sans');
  const ms = await mesure();
  verifier(ms.t0 === T.sans.pts[0][0] && ms.t1 === T.sans.pts[T.sans.pts.length - 1][0], 'trace sans roulage (parasites et points isolés seulement) : entière, comme avant');
  await fermerFiche(p);
  verifier(await traces() === avant, 'traces rangées inchangées (affichage seulement)');

  // ---------- R258 ----------
  console.log(`R258 (${nom}) : confirmations au milieu de l'écran`);
  const centre = () => p.evaluate(ids => ids.map(id => {
    const m = document.getElementById(id); m.hidden = false;
    const b = m.querySelector('.mbox').getBoundingClientRect(), h = innerHeight, w = innerWidth;
    const r = { id, dy: Math.round(Math.abs((b.top + b.bottom) / 2 - h / 2)), dx: Math.round(Math.abs((b.left + b.right) / 2 - w / 2)), dedans: b.top >= 0 && b.bottom <= h };
    m.hidden = true; return r;
  }), CONFIRMATIONS);
  for (const [vue, taille] of [['portrait', portrait], ['paysage', paysage]]) {
    await p.setViewportSize(taille); await p.waitForTimeout(200);
    const c = await centre();
    const mal = c.filter(x => x.dy > 2 || x.dx > 2 || !x.dedans);
    verifier(!mal.length, `${vue} ${taille.width}×${taille.height} : ${c.length} confirmations centrées (${mal.map(x => `${x.id} ${x.dx}/${x.dy}`).join(', ') || 'écart ≤ 2 px'})`);
  }
  // la vraie confirmation de la trace (R255) : au milieu, captures portrait et paysage
  await ouvrir('tr-four');
  await p.locator('#tr-info').scrollIntoViewIfNeeded();
  for (const [vue, taille] of [['portrait', portrait], ['paysage', paysage]]) {
    await p.setViewportSize(taille); await p.waitForTimeout(250);
    await p.click('#tr-x'); await p.waitForSelector('#trx-modal:not([hidden])');
    const g = await p.evaluate(() => { const b = document.querySelector('#trx-modal .mbox').getBoundingClientRect(); return Math.round(Math.abs((b.top + b.bottom) / 2 - innerHeight / 2)); });
    verifier(g <= 2, `« Supprimer la trace de ce vol ? » au milieu (${vue}, écart ${g} px)`);
    await p.screenshot({ path: join(CAPT, `v105-${nom}-confirmation-${vue}.png`) });
    await p.click('#trx-no'); await p.waitForTimeout(150);
  }
  verifier(await traces() === avant, 'Annuler : trace gardée');
  await fermerFiche(p);

  // ---------- R259 ----------
  console.log(`R259 (${nom}) : boutons neutres sur fond gris`);
  for (const sombre of [false, true]) {
    await p.emulateMedia({ colorScheme: sombre ? 'dark' : 'light' });
    await p.reload(); await p.waitForSelector('body[data-pret="1"]'); // WebKit : le mode sombre n'est pris qu'au chargement
    const c = await p.evaluate(ids => {
      const rgb = s => (s.match(/[\d.]+/g) || []).slice(0, 4).map(Number), lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ct = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return Math.round((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) * 10) / 10; };
      const fenetre = getComputedStyle(document.querySelector('#trx-modal .mbox')).backgroundColor, rouge = getComputedStyle(document.getElementById('trx-ok')).backgroundColor;
      return { fenetre, rouge, l: ids.map(id => { const s = getComputedStyle(document.getElementById(id)); return { id, fond: s.backgroundColor, texte: ct(s.color, s.backgroundColor), surFenetre: ct(s.backgroundColor, fenetre), a: rgb(s.backgroundColor)[3] }; }) };
    }, NEUTRES);
    const fonds = new Set(c.l.map(x => x.fond));
    verifier(fonds.size === 1 && c.l.every(x => x.a === undefined || x.a === 1), `${sombre ? 'sombre' : 'clair'} : ${c.l.length} boutons neutres (Annuler, Non, Retour, Fermer) sur le même fond gris plein (${[...fonds][0]})`);
    verifier(c.l.every(x => x.texte >= 7), `${sombre ? 'sombre' : 'clair'} : texte lisible, foncé en clair (contraste ≥ 7:1, mini ${Math.min(...c.l.map(x => x.texte))})`);
    verifier(c.l.every(x => x.surFenetre >= 1.3 && x.fond !== c.fenetre), `${sombre ? 'sombre' : 'clair'} : gris visible sur la fenêtre (${c.l[0].surFenetre}:1, fenêtre ${c.fenetre})`);
    verifier(!fonds.has(c.rouge) && c.rouge === 'rgb(198, 40, 40)' || sombre, `${sombre ? 'sombre' : 'clair'} : Supprimer reste rouge (${c.rouge})`);
  }
  await p.emulateMedia({ colorScheme: 'light' });
  await nav.close();
}

try {
  await essai('chromium');
  await essai('webkit');
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('\nv1.05 : OK');
} catch (e) {
  console.error(e.message);
  console.error('\nv1.05 : KO');
  process.exitCode = 1;
} finally {
  await srv.fermer();
}
process.exit(process.exitCode || 0);
