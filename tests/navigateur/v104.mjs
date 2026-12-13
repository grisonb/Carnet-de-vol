// v1.04 : R254 trace du vol sans l'avion à l'arrêt au début et à la fin (roulage gardé ; trace rangée inchangée ; trace entièrement
// arrêtée : affichée comme avant) ; R255 confirmation avant de supprimer la trace importée ; R256 « Pays de la nuit » du J.1 rempli dès
// que l'arrivée est connue (J.1 coché avant / après, étape suivante, vol pré-saisi), choix à la main gardé, fond normal, liste « Fr ».
// Vols et traces INVENTÉS. Chromium profil Android 412 px et WebKit iPad, captures. Usage : node tests/navigateur/v104.mjs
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
const vol = (id, date, dep, arr, hDep, hArr, x) => ({ id, creeLe: H, modifieLe: H, source: 'saisie', date, dep, arr, escales: [], hDep, hArr, mode: 'utc', avionId: 'a1',
  indicatif: 'ESSAI 12', etiquettes: [], fonction: 'cdb', nomCdB: 'SELF', nomCopi: 'ABC', nomEleve: '', nomInstructeur: '', nomExaminateur: '', tempsSE: null, tempsME: null,
  tempsMP: null, tempsCopi: 0, tempsDC: 0, tempsInst: 0, tempsPICUS: 0, tempsExam: 0, tempsXC: 0, regleIFR: false, approcheType: '', decJour: 1, decNuit: 0, simTemps: 0, simType: '',
  missions: [], feux: 0, compteurs: { ...C0 }, remarques: '', notePerso: '', route: '', aReporter: false, tempsTotal: 60, tempsCdB: 60, tempsNuit: 0, tempsIFR: 0, approches: 0,
  attJour: 1, attNuit: 0, ...x });
const VOLS = [
  vol('tr-roule', '2025-03-03', 'LFTW', 'LFMT', '09:00', '10:00'), // trace calculée : arrêt 10 min, roulage, vol, roulage, arrêt 10 min
  vol('tr-vit', '2025-03-04', 'LFTW', 'LFMT', '09:00', '10:00'), // même trace avec la vitesse fournie (0 à l'arrêt)
  vol('tr-arret', '2025-03-05', 'LFTW', 'LFTW', '09:00', '10:00'), // trace entièrement à l'arrêt
  vol('etape', '2025-06-10', 'LFTW', 'LEMD', '08:00', '10:00', { frais: { type: 'j1', le: H } }), // dernier vol : sert à « Étape Suivante »
  vol('presaisi', '2025-06-08', 'LFTW', 'LFPB', '09:00', '10:30', { tempsTotal: 90, tempsCdB: 90 })]; // vol pré-saisi (futur), sans case de frais

// Trace inventée (pas de 10 s) : [t ms, lat, lon, alt ft, vitesse kt]. Arrêt : position qui tremble de ±1 m (comme un GPS).
const T0 = Date.parse('2025-03-03T08:50:00Z');
function trace(jour, { arret = false } = {}) {
  const t0 = T0 + (Date.parse(`${jour}T00:00:00Z`) - Date.parse('2025-03-03T00:00:00Z')), pts = [];
  let lat = 43.58, lon = 3.97, t = t0;
  const pousser = (n, kt, alt) => { for (let i = 0; i < n; i++) {
    if (kt) lon += kt * 0.514444 * 10 / (111320 * Math.cos(lat * Math.PI / 180));
    pts.push([t, +(lat + (kt ? 0 : (i % 2) * 1e-5)).toFixed(5), +lon.toFixed(5), alt(i), kt]); t += 10000;
  } };
  if (arret) { pousser(240, 0, () => 0); return { pts, debutRoule: null, finRoule: null }; }
  pousser(60, 0, () => 0);
  const debutRoule = t;
  pousser(30, 10, () => 0);
  pousser(120, 200, i => Math.min(5000, i * 100));
  pousser(30, 10, () => 0);
  const finRoule = t - 10000;
  pousser(60, 0, () => 0);
  return { pts, debutRoule, finRoule };
}

const srv = await serveur();
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

async function essai(type) {
  const nom = type === 'chromium' ? 'android-412' : 'ipad';
  const nav = await pw[type].launch();
  const ctx = await nav.newContext(type === 'chromium'
    ? { locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ANDROID, serviceWorkers: 'block' }
    : { locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, hasTouch: true, userAgent: IPAD, serviceWorkers: 'block' });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname !== '127.0.0.1') { bloquees.push(u.href); return r.abort(); } return r.continue(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2025-06-05T12:00:00Z'));
  p.on('pageerror', e => erreurs.push(`${nom} : ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|127\.0\.0\.1:9|Could not connect|access control/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  // traces importées rangées avec les vols (même fonction que l'app)
  const T = { roule: trace('2025-03-03'), vit: trace('2025-03-04'), arret: trace('2025-03-05', { arret: true }) };
  await p.evaluate(async ([avs, vs, T]) => {
    const { traceImportee } = await import('./js/trace-import.js');
    const sansVit = pts => pts.map(q => q.slice(0, 4));
    const liste = vs.map(v => v.id === 'tr-roule' ? { ...v, traceImportee: traceImportee(sansVit(T.roule.pts), { nom: 'essai.gpx', format: 'GPX' }, v) }
      : v.id === 'tr-vit' ? { ...v, traceImportee: traceImportee(T.vit.pts, { nom: 'essai.gpx', format: 'GPX' }, v) }
        : v.id === 'tr-arret' ? { ...v, traceImportee: traceImportee(sansVit(T.arret.pts), { nom: 'essai.gpx', format: 'GPX' }, v) } : v);
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of liste) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, T]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForSelector('#list .flight');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 104, `${nom} : version 1.04 ou suivante`);
  const volsJSON = () => p.evaluate(async () => JSON.stringify((await import('./js/etat.js')).etat.vols.map(v => [v.id, v.frais || null, v.arr, v.traceImportee ? v.traceImportee.pts.length : 0]).sort()));
  const avant = await volsJSON();
  const ouvrir = async id => {
    await p.evaluate(id => document.querySelector(`#list .flight[data-id="${id}"]`).scrollIntoView({ block: 'center' }), id);
    await p.click(`#list .flight[data-id="${id}"] .fl-tete`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(250);
  };

  // ---------- R254 ----------
  console.log(`R254 (${nom}) : trace sans l'arrêt du début et de la fin`);
  const mesureTrace = async () => {
    await p.waitForFunction(async () => !!(await import('./js/ui/profil.js'))._profilAffiche(), null, { timeout: 8000 });
    return p.evaluate(async () => {
      const pr = (await import('./js/ui/profil.js'))._profilAffiche().pr, c = document.getElementById('carte-mini')._carte;
      let n = 0; c.eachLayer(l => { if (l.getLatLngs && !l.getRadius) n += l.getLatLngs().length; });
      return { t0: pr.t[0], t1: pr.t[pr.t.length - 1], n: pr.t.length, carte: n };
    });
  };
  for (const [id, tr, txt] of [['tr-roule', T.roule, 'vitesse calculée'], ['tr-vit', T.vit, 'vitesse fournie']]) {
    await ouvrir(id);
    await p.locator('#carte-zone').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
    const m = await mesureTrace();
    verifier(Math.abs(m.t0 - tr.debutRoule) <= 60000, // v1.05 (R257) : début = vrai roulage (≥ 5 kt pendant 20 s)
       `${txt} : le profil commence au début du roulage (${(tr.debutRoule - m.t0) / 1000} s avant), pas 10 min plus tôt`);
    verifier(Math.abs(m.t1 - tr.finRoule) <= 60000,
       `${txt} : le profil finit à la fin du roulage (${(m.t1 - tr.finRoule) / 1000} s après), pas 10 min plus tard`);
    verifier(m.carte === m.n && m.n >= 180 && m.n < 200, `${txt} : la carte dessine la même partie (${m.carte} points sur 300 ; roulage gardé)`);
    if (id === 'tr-roule') await p.locator('#carte-zone').screenshot({ path: join(CAPT, `v104-${nom}-trace.png`) });
    // plein écran : même partie
    await p.click('#carte-mini'); await p.waitForSelector('#carte-plein:not([hidden])'); await p.waitForTimeout(300);
    const nPlein = await p.evaluate(() => { let n = 0; document.getElementById('carte-grande')._carte.eachLayer(l => { if (l.getLatLngs && !l.getRadius) n += l.getLatLngs().length; }); return n; });
    verifier(nPlein === m.n, `${txt} : plein écran, même partie (${nPlein} points)`);
    await p.click('#cp-x'); await p.waitForTimeout(150);
    await fermerFiche(p);
  }
  await ouvrir('tr-arret');
  await p.locator('#carte-zone').scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const ma = await mesureTrace();
  verifier(ma.t0 === T.arret.pts[0][0] && ma.t1 === T.arret.pts[T.arret.pts.length - 1][0], 'trace entièrement arrêtée : affichée comme avant (début et fin du fichier)');
  await fermerFiche(p);
  verifier(await volsJSON() === avant, 'traces rangées inchangées (affichage seulement)');

  // ---------- R255 ----------
  console.log(`R255 (${nom}) : confirmation avant de supprimer la trace`);
  await ouvrir('tr-roule');
  await p.locator('#tr-info').scrollIntoViewIfNeeded();
  await p.click('#tr-x'); await p.waitForSelector('#trx-modal:not([hidden])');
  const dlg = await p.evaluate(() => ({ t: document.getElementById('trx-t').textContent, txt: document.querySelector('#trx-modal .hint').textContent,
    focus: document.activeElement && document.activeElement.id, bg: getComputedStyle(document.getElementById('trx-ok')).backgroundColor,
    ab: getComputedStyle(document.getElementById('fd-yes')).backgroundColor, no: getComputedStyle(document.getElementById('trx-no')).backgroundColor, fdNo: getComputedStyle(document.getElementById('fd-no')).backgroundColor,
    ordre: [...document.querySelectorAll('#trx-modal button')].map(b => b.textContent) }));
  verifier(dlg.t === 'Supprimer la trace de ce vol ?' && dlg.txt === 'Le vol reste dans le carnet.', `texte : « ${dlg.t} ${dlg.txt} »`);
  verifier(dlg.focus === 'trx-no' && dlg.ordre.join('|') === 'Annuler|Supprimer', 'Annuler = choix par défaut, puis Supprimer');
  verifier(dlg.bg === dlg.ab && dlg.no === dlg.fdNo && dlg.no !== dlg.bg, `comme « Supprimer ce vol » : Supprimer en rouge (${dlg.bg}), Annuler neutre (${dlg.no})`);
  await p.screenshot({ path: join(CAPT, `v104-${nom}-confirmation.png`) });
  await p.click('#trx-no'); await p.waitForTimeout(200);
  verifier(await p.isHidden('#trx-modal') && await volsJSON() === avant && await p.isVisible('#tr-info'), 'Annuler : rien ne change (trace gardée)');
  await p.click('#tr-x'); await p.waitForSelector('#trx-modal:not([hidden])');
  await p.click('#trx-ok'); await p.waitForTimeout(400);
  const apres = await p.evaluate(async () => (await import('./js/etat.js')).etat.vols.find(v => v.id === 'tr-roule'));
  verifier(apres && !apres.traceImportee && apres.arr === 'LFMT', 'Supprimer : trace retirée, le vol reste dans le carnet');
  await fermerFiche(p);

  // ---------- R256 ----------
  console.log(`R256 (${nom}) : pays de la nuit du J.1`);
  const pays = () => p.evaluate(() => { const el = document.getElementById('fe-pays'), ref = document.getElementById('f-copi');
    return { v: el.value, manque: el.classList.contains('manque'), vu: !document.getElementById('fe-pays-z').hidden, bg: getComputedStyle(el).backgroundColor,
      normal: getComputedStyle(el).backgroundColor === 'rgb(245, 247, 250)' || getComputedStyle(el).backgroundColor === getComputedStyle(ref).backgroundColor }; });
  const date = async d => { await p.fill('#f-date', d); await p.dispatchEvent('#f-date', 'input'); await p.dispatchEvent('#f-date', 'change'); await p.waitForTimeout(150); };
  const arrivee = async c => { await p.fill('#f-arr', c); await p.dispatchEvent('#f-arr', 'input'); await p.waitForTimeout(150); };
  const j1 = async () => { await p.locator('#fe-zone').scrollIntoViewIfNeeded(); await p.click('#fe-zone [data-fe="j1"]'); await p.waitForTimeout(150); };
  const nouveau = async () => { await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(200); if ((await p.textContent('#f-title')).trim() === 'Étape Suivante') { await p.click('#f-title'); await p.waitForTimeout(200); } };

  // cas du pilote : vol 2026, arrivée LFPB déjà tapée, J.1 coché ensuite
  await nouveau(); await date('2026-12-13'); await arrivee('LFPB'); await j1();
  let x = await pays();
  verifier(x.vu && x.v === 'France' && !x.manque && x.normal, `2026, arrivée LFPB puis J.1 : « ${x.v} », fond normal (${x.bg})`);
  await p.locator('#fe-zone').screenshot({ path: join(CAPT, `v104-${nom}-pays-lfpb.png`) });
  await fermerFiche(p);
  // pays hors barème (barème 2026 = France seule) : pays de la table des terrains, liste mondiale ; seul le montant reste « ? »
  await nouveau(); await date('2026-12-13'); await j1(); await arrivee('EGLL');
  x = await pays();
  verifier(x.v === 'Royaume-Uni' && !x.manque && x.normal, `2026, J.1 puis arrivée EGLL : « ${x.v} » (hors barème 2026), fond normal`);
  await p.click('#fe-pays'); await p.fill('#fe-pays', ''); await p.type('#fe-pays', 'Roy'); await p.waitForTimeout(400);
  const roy = await p.evaluate(() => [...document.querySelectorAll('#fe-pays-l [data-pays]')].map(b => b.textContent));
  verifier(roy[0] === 'Royaume-Uni', `2026, « Roy » propose : ${roy.join(', ')}`);
  await p.fill('#fe-pays', ''); await p.type('#fe-pays', 'jap'); await p.waitForTimeout(300);
  await p.click('#fe-pays-l [data-pays="Japon"]'); await p.waitForTimeout(250);
  x = await pays();
  verifier(x.v === 'Japon' && x.normal, '2026, « jap » -> Japon choisi au doigt (hors barème), fond normal');
  await p.screenshot({ path: join(CAPT, `v104-${nom}-pays-hors-bareme.png`) });
  await fermerFiche(p);
  const calc = await p.evaluate(async () => {
    const f = await import('./js/frais.js'), { paysDe } = await import('./js/ui/frais.js');
    const v = (id, date, arr, type, x = {}) => ({ id, date, dep: 'LFTW', arr, hDep: '08:00', hArr: '09:00', frais: { type, ...x } });
    const l = f.lignesFrais({ vols: [v('a', '2026-03-01', 'EGLL', 'j1'), v('b', '2026-03-02', 'LFPB', 'j2'), v('c', '2025-03-01', 'EGLL', 'j1'), v('d', '2025-03-02', 'LFPB', 'j2'),
      v('e', '2025-04-01', 'LFPB', 'j1', { pays: 'Royaume-Uni', paysManuel: true }), v('f', '2025-04-02', 'LFPB', 'j2')], paysDe });
    return l.map(x => [x.du, x.pays, x.manquant, x.montant, x.detail]);
  });
  const [l26, l25, lm] = [calc.find(c => c[0] === '2026-03-01'), calc.find(c => c[0] === '2025-03-01'), calc.find(c => c[0] === '2025-04-01')];
  verifier(l26[1] === 'Royaume-Uni' && l26[2] && /\?/.test(l26[4]), `calcul 2026 : nuit Royaume-Uni, montant « ? » (${l26[4]})`);
  verifier(l25[1] === 'Royaume-Uni' && !l25[2] && /× 246,00/.test(l25[4]), `calcul 2025 : nuit Royaume-Uni = Grande-Bretagne du bulletin (${l25[4]})`);
  verifier(lm[1] === 'Royaume-Uni' && lm[3] === l25[3], 'choisi à la main « Royaume-Uni » : même montant, nom gardé');
  // J.1 coché AVANT l'arrivée
  await nouveau(); await date('2025-06-12'); await arrivee(''); await j1();
  x = await pays();
  verifier(x.vu && x.v === '' && x.manque, 'J.1 coché sans arrivée : vide, bord rouge « Pays à choisir »');
  await arrivee('LEMD'); x = await pays();
  verifier(x.v === 'Espagne' && !x.manque && x.normal, `puis arrivée LEMD : « ${x.v} » tout seul, fond normal`);
  await arrivee('LFPB'); x = await pays();
  verifier(x.v === 'France', `arrivée changée en LFPB : le pays suit (« ${x.v} »)`);
  // choix à la main : liste « Fr » puis « It »
  await p.click('#fe-pays'); await p.fill('#fe-pays', ''); await p.type('#fe-pays', 'Fr'); await p.waitForTimeout(450);
  const liste = await p.evaluate(() => { const l = document.getElementById('fe-pays-l'), r = l.getBoundingClientRect(), c = document.getElementById('fe-pays').getBoundingClientRect(),
    h = document.querySelector('#v-saisie .formhead').getBoundingClientRect(), vv = window.visualViewport;
    return { noms: [...l.querySelectorAll('[data-pays]')].map(b => b.textContent), haut: Math.round(r.top), bas: Math.round(r.bottom), champ: Math.round(c.bottom), tete: Math.round(h.bottom),
      ecran: Math.round(vv ? vv.height + vv.offsetTop : innerHeight), boutons: Math.min(...[...l.querySelectorAll('[data-pays]')].map(b => b.getBoundingClientRect().height)) }; });
  verifier(liste.noms[0] === 'France' && liste.noms.includes('Polynésie française') && !liste.noms.includes('Espagne'), `« Fr » : ${liste.noms.join(', ')}`);
  verifier(liste.haut >= liste.champ && liste.bas <= liste.ecran && liste.champ > liste.tete && liste.boutons >= 44, `liste sous le champ, dans l'écran, champ sous le bandeau (${liste.tete} < ${liste.champ} ≤ ${liste.haut}…${liste.bas} ≤ ${liste.ecran}), lignes ≥ 44 px`);
  await p.screenshot({ path: join(CAPT, `v104-${nom}-liste-fr.png`) });
  await p.fill('#fe-pays', ''); await p.type('#fe-pays', 'it'); await p.waitForTimeout(300);
  await p.click('#fe-pays-l [data-pays="Italie"]'); await p.waitForTimeout(250);
  x = await pays();
  verifier(x.v === 'Italie' && !x.manque && x.normal && await p.isHidden('#fe-pays-l'), `« it » -> Italie choisie au doigt, liste fermée, fond normal (${x.bg})`);
  await arrivee('LEMD'); x = await pays();
  verifier(x.v === 'Italie', 'arrivée changée ensuite : le choix à la main est gardé (Italie)');
  await p.fill('#fe-pays', ''); await p.type('#fe-pays', 'ÉSP'); await p.waitForTimeout(300);
  verifier((await p.evaluate(() => [...document.querySelectorAll('#fe-pays-l [data-pays]')].map(b => b.textContent))).includes('Espagne'), '« ÉSP » (accent, majuscules) propose Espagne');
  await p.locator('#f-copi').click(); await p.waitForTimeout(300);
  verifier((await pays()).v === 'Italie' && await p.isHidden('#fe-pays-l'), 'texte non choisi abandonné : Italie revient, liste fermée');
  await fermerFiche(p);
  // Étape Suivante (arrivée vidée) : pays du vol d'avant, puis de l'arrivée tapée
  await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(200);
  if ((await p.textContent('#f-title')).trim() !== 'Étape Suivante') { await p.click('#f-title'); await p.waitForTimeout(250); }
  x = await pays();
  verifier(await p.inputValue('#f-date') === '2025-06-10' && x.vu && x.v === 'Espagne', `Étape Suivante (J.1 repris) : « ${x.v} » (arrivée du vol d'avant, LEMD)`);
  await arrivee('LFPB'); x = await pays();
  verifier(x.v === 'France' && x.normal, `Étape Suivante, arrivée LFPB tapée : « ${x.v} »`);
  await fermerFiche(p);
  // vol pré-saisi (enregistré, futur) : J.1 coché
  await ouvrir('presaisi'); await j1();
  x = await pays();
  verifier(x.vu && x.v === 'France' && !x.manque && x.normal, `vol pré-saisi (LFPB) : J.1 -> « ${x.v} »`);
  await fermerFiche(p);
  verifier(await volsJSON() === (await (async () => { const a = JSON.parse(avant); return JSON.stringify(a.map(v => (v[0] === 'tr-roule' ? [v[0], v[1], v[2], 0] : v))); })()),
    'vols enregistrés inchangés (rien n\'est modifié tout seul ; seule la trace supprimée a changé)');
  await nav.close();
}

try {
  await essai('chromium');
  await essai('webkit');
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('\nv1.04 : OK');
} catch (e) {
  console.error(e.message);
  console.error('\nv1.04 : KO');
  process.exitCode = 1;
} finally {
  await srv.fermer();
}
process.exit(process.exitCode || 0);
