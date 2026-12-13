// v1.06 : R260 totaux de bas de page du carnet papier, ouverts par la bulle « Fin page » / « Fin carnet » de l'accueil.
// Vols INVENTÉS sur 3 pages papier (carnet 5 pages 12-13 et 14-15, carnet 6 page 12-13) : SE, ME, multi, nuit, IFR, CDB / copi / DC / instr,
// séance de simulateur, approches, un vol avant le premier repère, un vol de simulation NPF (jamais compté), un vol dans le futur (jamais compté).
// Chromium profil Android 412 px et WebKit iPad (paysage / portrait), captures. Usage : node tests/navigateur/v106.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2025-01-01T08:00:00Z';
const avion = (id, immat, typeOACI, equipage, moteurs, x = {}) => ({ id, immat, typeOACI, modele: 'ESSAI ' + typeOACI, constructeur: 'ESSAI', nom: '', indicatif: '', equipage, moteurs,
  moteur: 'P', surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H, ...x });
const AVIONS = [avion('a1', 'F-XZAA', 'C172', 'SP', 'SE'), avion('a2', 'F-XZAB', 'PA34', 'SP', 'ME'), avion('a3', 'F-XZAC', 'DH8D', 'MP', 'ME', { moteur: 'T' }),
  avion('a4', 'SIM-ESSAI', 'SIM', 'MP', 'ME', { sim: true })];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const vol = (id, date, avionId, x) => ({ id, creeLe: H, modifieLe: H, source: 'saisie', date, dep: 'LFTW', arr: 'LFMT', escales: [], hDep: '09:00', hArr: '10:00', mode: 'utc', avionId,
  indicatif: '', etiquettes: [], fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomEleve: '', nomInstructeur: '', nomExaminateur: '', tempsSE: null, tempsME: null, tempsMP: null,
  tempsCopi: 0, tempsDC: 0, tempsInst: 0, tempsPICUS: 0, tempsExam: 0, tempsXC: 0, regleIFR: false, approcheType: '', decJour: 1, decNuit: 0, simTemps: 0, simType: '', missions: [],
  feux: 0, compteurs: { ...C0 }, remarques: '', notePerso: '', route: '', aReporter: false, tempsTotal: 0, tempsCdB: 0, tempsNuit: 0, tempsIFR: 0, approches: 0, attJour: 0, attNuit: 0, ...x });
const VOLS = [
  vol('v0', '2024-12-01', 'a1', { tempsTotal: 60, tempsCdB: 60, attJour: 1 }), // avant le premier repère : compté dans « pages précédentes »
  // carnet 5, page 12-13 (aucun Dash : heures | minutes)
  vol('v1', '2025-01-10', 'a1', { tempsTotal: 60, tempsCdB: 60, attJour: 2 }),
  vol('v2', '2025-01-11', 'a2', { tempsTotal: 90, tempsCdB: 90, tempsNuit: 30, attNuit: 1 }),
  vol('v3', '2025-01-12', 'a1', { fonction: 'dc', tempsTotal: 45, tempsDC: 45, attJour: 3 }),
  vol('v4', '2025-01-13', 'a4', { simTemps: 120, simType: 'FFS' }), // séance de simulateur
  // carnet 5, page 14-15 (dernière page du carnet ; Dash : dixièmes)
  vol('v5', '2025-02-01', 'a3', { fonction: 'copi', tempsTotal: 100, tempsCopi: 100, tempsIFR: 80, regleIFR: true, approches: 2, attJour: 1 }),
  vol('v6', '2025-02-02', 'a3', { tempsTotal: 110, tempsCdB: 110, tempsIFR: 110, regleIFR: true, tempsNuit: 40, approches: 1, attNuit: 1 }),
  vol('v7', '2025-02-03', 'a3', { simulation: true, tempsTotal: 200, tempsCdB: 200, attJour: 9, approches: 9 }), // simulation NPF : aucune ligne, jamais comptée
  vol('v8', '2025-02-04', 'a1', { fonction: 'inst', tempsTotal: 50, tempsCdB: 50, tempsInst: 50, attJour: 4 }),
  vol('v9', '2025-02-05', 'a2', { tempsTotal: 70, tempsCdB: 70, attJour: 1 }),
  // carnet 6, page 12-13
  vol('v10', '2025-03-01', 'a3', { tempsTotal: 95, tempsCdB: 95, tempsIFR: 95, regleIFR: true, approches: 3, attJour: 1 }),
  vol('v11', '2025-03-02', 'a1', { tempsTotal: 30, tempsCdB: 30, attJour: 1 }),
  vol('v12', '2025-03-03', 'a3', { tempsTotal: 65, tempsCdB: 65, attJour: 1 }),
  vol('v13', '2025-07-01', 'a1', { tempsTotal: 55, tempsCdB: 55, attJour: 1 }), // dans le futur (horloge : 05/06/2025) : jamais compté
];
const PAPIER = { carnets: [{ n: 5, premiere: 12, derniere: 15, lignes: 4 }, { n: 6, premiere: 12, derniere: 159, lignes: 4 }], enCours: { carnet: 5, page: 12, volId: 'v1' }, fins: [], reperes: [] };

// Valeurs attendues, calculées ici à part (sans le code de l'app) : colonnes du carnet EASA par vol
const A = new Map(AVIONS.map(a => [a.id, a]));
function colonnes(v) {
  const a = A.get(v.avionId), t = v.tempsTotal;
  return { se: !a.sim && a.equipage === 'SP' && a.moteurs === 'SE' ? t : 0, me: !a.sim && a.equipage === 'SP' && a.moteurs === 'ME' ? t : 0, mp: !a.sim && a.equipage === 'MP' ? t : 0,
    total: a.sim ? 0 : t, attJour: v.attJour, attNuit: v.attNuit, approches: v.approches, nuit: v.tempsNuit, ifr: v.tempsIFR, cdb: v.tempsCdB, copi: v.tempsCopi, dc: v.tempsDC,
    inst: v.tempsInst, sim: v.simTemps };
}
const CLES = ['se', 'me', 'mp', 'total', 'attJour', 'attNuit', 'approches', 'nuit', 'ifr', 'cdb', 'copi', 'dc', 'inst', 'sim'];
const somme = ids => { const s = Object.fromEntries(CLES.map(k => [k, 0])); for (const id of ids) { const c = colonnes(VOLS.find(v => v.id === id)); for (const k of CLES) s[k] += c[k]; } return s; };
const PAGES = { // bulle (vol après lequel la page finit) -> vols de la page, vols d'avant (futur et simulation NPF exclus)
  v4: { titre: 'Totaux · page 12-13 · carnet 5', bulle: 'Fin page 12-13 · carnet 5', page: ['v1', 'v2', 'v3', 'v4'], avant: ['v0'], dx: false },
  v9: { titre: 'Totaux · page 14-15 · carnet 5', bulle: 'Fin carnet 5', page: ['v5', 'v6', 'v8', 'v9'], avant: ['v0', 'v1', 'v2', 'v3', 'v4'], dx: true },
  v13: { titre: 'Totaux · page 12-13 · carnet 6', bulle: 'Fin page 12-13 · carnet 6', page: ['v10', 'v11', 'v12'], avant: ['v0', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v8', 'v9'], dx: true },
};
// Cases attendues : heures | minutes, ou heures | dixièmes (cumuls arrondis au dixième, page = total − précédentes)
const dixieme = m => (m - (m % 6) + (m % 6 >= 3 ? 6 : 0)) / 6;
function attendu(minPage, minPrec, dx) {
  const c = dx ? (t => (t ? [String(Math.floor(t / 10)), String(t % 10)] : ['', ''])) : (m => (m ? [String(Math.floor(m / 60)), String(m % 60).padStart(2, '0')] : ['', '']));
  if (!dx) return [c(minPage), c(minPrec), c(minPage + minPrec)];
  const tp = dixieme(minPrec), tt = dixieme(minPage + minPrec);
  return [c(tt - tp), c(tp), c(tt)];
}

const srv = await serveur();
const pw = playwright();
const bloquees = [], erreurs = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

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
  await p.evaluate(async ([avs, vs, papier]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite');
    for (const a of avs) t.objectStore('avions').put(a);
    for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: papier });
    t.objectStore('reglages').put({ cle: 'dixiemesTypes', valeur: { DH8D: true } });
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, PAPIER]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForSelector('#list .flight');
  verifier(await p.evaluate(async () => (await import('./js/version.js')).VERSION) === '1.06', `${nom} : version 1.06`);
  const avantVols = await p.evaluate(async () => JSON.stringify((await import('./js/etat.js')).etat.vols));
  const avantReglages = await p.evaluate(async () => { const e = (await import('./js/etat.js')); return JSON.stringify([e.reglage('carnetPapier'), e.reglage('dixiemesTypes')]); });

  // Bulles présentes à leur place
  const bulles = await p.$$eval('#list .fin-page[data-fin]', l => l.map(b => [b.dataset.fin, b.textContent.trim()]));
  verifier(JSON.stringify(bulles) === JSON.stringify([['v13', 'Fin page 12-13 · carnet 6'], ['v9', 'Fin carnet 5'], ['v4', 'Fin page 12-13 · carnet 5']]), `${nom} : 3 bulles (${JSON.stringify(bulles)})`);

  // Lecture d'une ligne du tableau : { colonne: [heures, dixièmes|minutes] ou nombre }
  const lire = () => p.evaluate(() => {
    const out = [{}, {}, {}];
    for (const td of document.querySelectorAll('#tp-c td[data-k]')) {
      const tr = td.closest('tr'), i = Number(tr.dataset.l), k = td.dataset.k;
      if (td.classList.contains('tp-n')) out[i][k] = td.textContent;
      else { out[i][k] = out[i][k] || []; out[i][k].push(td.textContent); }
    }
    return out;
  });
  const ouvrir = async (fin, dx, capture) => {
    const P = PAGES[fin];
    await p.locator(`#list .fin-page[data-fin="${fin}"] span`).scrollIntoViewIfNeeded();
    await p.locator(`#list .fin-page[data-fin="${fin}"] span`).click();
    await p.waitForSelector('#tp-modal:not([hidden])');
    verifier(await p.textContent('#tp-t') === P.titre, `${nom} : titre « ${P.titre} »`);
    verifier((await p.textContent('#tp-sub')).includes(dx ? 'Heures | dixièmes' : 'Heures | minutes'), `${nom} : ${P.titre} en ${dx ? 'dixièmes' : 'minutes'}`);
    const lu = await lire(), pg = somme(P.page), av = somme(P.avant);
    let ok = true;
    for (const k of ['se', 'me', 'mp', 'total', 'nuit', 'ifr', 'cdb', 'copi', 'dc', 'inst', 'sim']) {
      const e = attendu(pg[k], av[k], dx);
      for (let i = 0; i < 3; i++) if (JSON.stringify(lu[i][k]) !== JSON.stringify(e[i])) { ok = false; console.log('  écart', P.titre, k, i, lu[i][k], e[i]); }
    }
    const seme = attendu(pg.se + pg.me, av.se + av.me, dx);
    for (let i = 0; i < 3; i++) if (JSON.stringify(lu[i].seme) !== JSON.stringify(seme[i])) { ok = false; console.log('  écart SE+ME', P.titre, i, lu[i].seme, seme[i]); }
    for (const k of ['attJour', 'attNuit', 'approches']) {
      const e = [pg[k], av[k], pg[k] + av[k]].map(n => (n ? String(n) : ''));
      for (let i = 0; i < 3; i++) if (lu[i][k] !== e[i]) { ok = false; console.log('  écart', P.titre, k, i, lu[i][k], e[i]); }
    }
    verifier(ok, `${nom} : ${P.titre} : valeurs des 3 lignes (page, pages précédentes, total)`);
    // Rien de la page 7e colonne (nom du CDB) ; certification et signature
    const txt = await p.textContent('#tp-c');
    verifier(txt.includes('TOTAL DE LA PAGE') && txt.includes('Total from previous pages') && txt.includes('TOTAL TEMPS') && txt.includes('Je certifie que les informations de ce carnet sont exactes.')
      && txt.includes("Pilot's Signature") && !/CDB.*NOM|NOM DU/i.test(txt), `${nom} : ${P.titre} : libellés du papier, certification, signature`);
    if (capture) await p.screenshot({ path: join(CAPT, `v106-${nom}-${capture}.png`), fullPage: false });
    return lu;
  };
  const fermer = async () => { await p.click('#tp-x'); await p.waitForSelector('#tp-modal', { state: 'hidden' }); };

  // Mise en page : téléphone = gauche puis droite ; iPad paysage = côte à côte ; fenêtre centrée ; Fermer gris
  const miseEnPage = async (sens) => {
    const m = await p.evaluate(() => {
      const r = e => e.getBoundingClientRect(), [g, d] = [...document.querySelectorAll('#tp-c .tp-p')].map(r), b = r(document.querySelector('#tp-modal .mbox'));
      const x = document.querySelector('#tp-x'), cs = getComputedStyle(x), fond = getComputedStyle(document.documentElement).getPropertyValue('--neutre-fond').trim();
      return { cote: Math.abs(g.top - d.top) < 2 && d.left > g.right - 1, dessous: d.top >= g.bottom - 1, dx: Math.abs((b.left + b.right) / 2 - innerWidth / 2),
        dedans: b.top >= 0 && b.bottom <= innerHeight + 1 && b.left >= 0 && b.right <= innerWidth + 1, pageLarge: document.documentElement.scrollWidth > innerWidth + 1,
        fond: cs.backgroundColor, fondAttendu: fond, txt: x.textContent };
    });
    verifier(m.dx <= 2 && m.dedans, `${nom} ${sens} : fenêtre centrée et dans l'écran (dx ${m.dx.toFixed(1)})`);
    verifier(!m.pageLarge, `${nom} ${sens} : l'écran ne déborde pas (défilement horizontal seulement dans le tableau)`);
    verifier(m.txt === 'Fermer', `${nom} ${sens} : bouton Fermer`);
    return m;
  };
  const fondNeutre = await p.evaluate(() => { const b = document.createElement('button'); b.className = 'ghost neutre'; document.body.append(b); const c = getComputedStyle(b).backgroundColor; b.remove(); return c; });

  // 1) Les 3 pages : valeurs, report d'une page à l'autre
  const l1 = await ouvrir('v4', false, type === 'chromium' ? 'page12-c5' : null);
  const m1 = await miseEnPage(type === 'chromium' ? 'portrait' : 'paysage');
  if (type === 'chromium') verifier(m1.dessous, `${nom} portrait : page de gauche puis page de droite dessous`);
  else verifier(m1.cote, `${nom} paysage : pages de gauche et de droite côte à côte`);
  verifier(m1.fond === fondNeutre, `${nom} : [Fermer] gris (bouton neutre R259 : ${m1.fond})`);
  await fermer();
  const l2 = await ouvrir('v9', true, type === 'chromium' ? 'page14-c5' : 'paysage-page14-c5');
  await fermer();
  const l3 = await ouvrir('v13', true, type === 'chromium' ? 'page12-c6' : null);
  await fermer();
  // report : « pages précédentes » d'une page = « total temps » de la page d'avant (en minutes exactes : même calcul pour toutes les pages)
  const exact = await p.evaluate(async () => {
    const { paginationActuelle } = await import('./js/ui/papier.js'), { totauxDePage } = await import('./js/totaux-papier.js'), e = await import('./js/etat.js');
    const pg = paginationActuelle();
    return Object.fromEntries(['v4', 'v9', 'v13'].map(id => [id, totauxDePage(pg.ordre, pg.pos, id, e.etat.avions).totaux]));
  });
  verifier(JSON.stringify(exact.v9.precedentes) === JSON.stringify(exact.v4.total) && JSON.stringify(exact.v13.precedentes) === JSON.stringify(exact.v9.total),
    `${nom} : report : pages précédentes de chaque page = total temps de la page d'avant (toutes les colonnes)`);
  verifier(JSON.stringify(l3[1].total) === JSON.stringify(l2[2].total) && l3[1].attJour === l2[2].attJour, `${nom} : report affiché : page 12-13 carnet 6 reprend le total de la page 14-15 carnet 5`);
  void l1;
  verifier(exact.v13.page.total === 95 + 30 + 65 && exact.v9.page.attJour === 6 && exact.v9.page.approches === 3,
    `${nom} : vol de simulation NPF et vol dans le futur jamais comptés`);

  // 2) Total temps de la dernière page = onglet Totaux (période « Dates » jusqu'à aujourd'hui : le vol pré-saisi du futur n'est pas encore fait)
  await p.click('.tabs [data-v="totaux"]');
  await p.click('#per [data-p="dates"]');
  await p.fill('#per-du', '2024-01-01'); await p.dispatchEvent('#per-du', 'change');
  await p.fill('#per-au', '2025-06-05'); await p.dispatchEvent('#per-au', 'change');
  const tab = await p.evaluate(async () => {
    const { calculerTotaux, filtrerPeriode } = await import('./js/totaux.js'), { volsReels } = await import('./js/modele.js'), e = await import('./js/etat.js');
    const t = calculerTotaux(filtrerPeriode(volsReels(e.etat.vols), { genre: 'dates', du: '2024-01-01', au: '2025-06-05' }), e.etat.avions);
    const lignes = Object.fromEntries([...document.querySelectorAll('#t-h .tline')].map(l => [l.children[0].textContent, l.children[1].textContent]));
    return { t, lignes, per: document.querySelector('#per-txt').textContent };
  });
  const T = exact.v13.total, t = tab.t;
  const egal = T.total === t.tempsTotal && T.se === t.se && T.me === t.me && T.mp === t.mp && T.nuit === t.tempsNuit && T.ifr === t.tempsIFR && T.cdb === t.tempsCdB
    && T.copi === t.tempsCopi && T.dc === t.tempsDC && T.inst === t.tempsInst && T.sim === t.simTemps && T.attJour + T.attNuit === t.atterrissages;
  verifier(egal, `${nom} : total temps de la dernière page = onglet Totaux (toutes les colonnes ; ${tab.per})`);
  const hm = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
  verifier(tab.lignes['Temps bloc (total)'] === hm(T.total), `${nom} : onglet Totaux « Temps bloc » ${tab.lignes['Temps bloc (total)']} = ${hm(T.total)}`);
  // En dixièmes, la case = le temps exact des Totaux arrondi au dixième (12h55 -> 12.9)
  verifier(JSON.stringify(l3[2].total) === JSON.stringify([String(Math.floor(dixieme(T.total) / 10)), String(dixieme(T.total) % 10)]), `${nom} : case total temps ${l3[2].total.join('|')} = Totaux arrondi au dixième`);
  await p.click('.tabs [data-v="carnet"]');

  // 3) Même page sans dixièmes (Dash éteint) : heures | minutes, égales à l'onglet Totaux à la minute
  await p.evaluate(async () => (await import('./js/etat.js')).enregistrerReglage('dixiemesTypes', { DH8D: false }));
  await p.waitForSelector('#list .fin-page[data-fin="v13"]');
  const l3m = await ouvrir('v13', false, type === 'chromium' ? 'page12-c6-minutes' : null);
  verifier(JSON.stringify(l3m[2].total) === JSON.stringify([String(Math.floor(T.total / 60)), String(T.total % 60).padStart(2, '0')]), `${nom} : heures | minutes : total temps ${l3m[2].total.join('|')} = ${hm(T.total)} (onglet Totaux)`);
  // flèche retour : ferme la fenêtre
  await p.goBack(); await p.waitForSelector('#tp-modal', { state: 'hidden' });
  verifier(true, `${nom} : flèche retour ferme la fenêtre`);
  await p.evaluate(async () => (await import('./js/etat.js')).enregistrerReglage('dixiemesTypes', { DH8D: true }));

  // 4) iPad portrait / téléphone paysage : mise en page
  await p.setViewportSize(type === 'chromium' ? paysage : portrait);
  await p.waitForTimeout(200);
  await ouvrir('v9', true, type === 'chromium' ? 'paysage-page14-c5' : 'portrait-page14-c5');
  await miseEnPage(type === 'chromium' ? 'paysage' : 'portrait');
  await fermer();

  // 5) Lecture seule : rien n'est enregistré
  await p.evaluate(async () => (await import('./js/etat.js')).enregistrerReglage('dixiemesTypes', { DH8D: true }));
  const apresVols = await p.evaluate(async () => JSON.stringify((await import('./js/etat.js')).etat.vols));
  const apresReglages = await p.evaluate(async () => { const e = (await import('./js/etat.js')); return JSON.stringify([e.reglage('carnetPapier'), e.reglage('dixiemesTypes')]); });
  verifier(apresVols === avantVols && apresReglages === avantReglages, `${nom} : lecture seule (vols et réglages inchangés)`);
  await nav.close();
}

try {
  await essai('chromium');
  await essai('webkit');
  verifier(!bloquees.length, `aucune demande hors du serveur local (${bloquees.slice(0, 3).join(', ')})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.slice(0, 3).join(' | ')})`);
  console.log('\nv1.06 : OK');
} catch (e) {
  console.error(e.message);
  console.error('\nv1.06 : KO');
  process.exitCode = 1;
} finally {
  await srv.fermer();
}
process.exit(process.exitCode || 0);
