// v1.09 (R265) : horaires des cartes de l'accueil plus gros (chiffres = taille de la ligne avion, « LOC » / « UTC » un peu plus petits, gris plus
// foncé, flèche dessinée à la nouvelle taille et centrée sur les chiffres) ; une seule ligne à 360 px ; rien d'autre ne bouge : chaque élément de
// chaque carte est mesuré AVEC et SANS les règles v1.09 (même page) : au-dessus de la ligne, même place ; en dessous, décalé exactement de la
// hauteur gagnée par la ligne ; mêmes positions horizontales et tailles. Vols INVENTÉS (UTC, LOC, nuit, minuit, J.1 / J.2, « ! », mission).
// Chromium profil Android 360 et 412 px, WebKit iPad (portrait), clair / sombre ; captures. Usage : node tests/navigateur/v109.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-11-01T08:00:00Z', LE = '2026-12-10T18:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MRE', constructeur: 'ESSAI', nom: 'M91', indicatif: '', equipage: 'MP', moteurs: 'ME',
  moteur: 'T', surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', creeLe: H, modifieLe: H }];
const vol = (id, date, hDep, hArr, min, x = {}) => ({ id, date, hDep, hArr, mode: 'utc', dep: 'LFTW', arr: 'LFTW', escales: [], avionId: 'a1', tempsTotal: min, tempsMP: null,
  tempsSE: null, tempsME: null, tempsCdB: min, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', missions: [], remarques: '', feux: 0, compteurs: {}, etiquettes: [], attJour: 1,
  attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H, ...x });
const VOLS = [
  vol('utc', '2026-12-14', '11:54', '13:18', 84, { missions: ['TRANSPORT ESSAI'] }),
  vol('loc', '2026-12-13', '14:00', '15:18', 78, { mode: 'loc', dep: 'LFMN', arr: 'LFML', missions: ['BOMBING ESSAI'], compteurs: { largCdbDash: 3 } }),
  // vol de nuit qui passe minuit en heure locale : « 23h40 LOC → 01h20 LOC (J+1) » (la plus longue ligne)
  vol('nuit', '2026-12-12', '22:40', '00:20', 100, { mode: 'loc', dep: 'LFKJ', arr: 'LFML', attJour: 0, attNuit: 1, tempsNuit: 100, tempsIFR: 60, regleIFR: true,
    escales: [{ code: 'LFKC', attJour: 0, attNuit: 1, approches: 1 }], approches: 2 }),
  vol('j1', '2026-12-10', '08:00', '09:30', 90, { frais: { type: 'j1', pays: 'France', le: LE }, arr: 'LFKJ' }),
  vol('j2', '2026-12-11', '10:00', '11:30', 90, { frais: { type: 'j2', le: LE, auto: true }, dep: 'LFKJ' }),
  vol('anom', '2026-12-09', '19:00', '20:00', 60, { attNuit: 1, attJour: 0 }), // « ! » : att. de nuit sans temps de nuit
];
const PAPIER = { carnets: [{ n: 5, premiere: 46, derniere: 159, lignes: 12 }], enCours: { carnet: 5, page: 46, volId: 'anom' }, fins: [], reperes: [] };
// règles d'avant (v1.08) : remises par-dessus pour la mesure « sans »
const AVANT = '.flight .fl-meta{font-size:15px!important;color:var(--muted)!important;white-space:normal!important}.flight .fl-meta .fl-u{font-size:inherit!important}';
const PARTIES = ['fl-reporte', 'fl-date', 'fl-cs', 'fl-route', 'fl-bloc', 'fl-id', 'fl-nm', 'fl-reg', 'fl-mod', 'fl-meta', 'chips', 'chips-pap', 'fl-rem', 'fl-cp', 'fl-an', 'fl-ft', 'fl-rep'];

const srv = await serveur();
const { chromium, webkit } = playwright();
const erreurs = [], bloquees = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const CAS = [
  ['android-360', chromium, { viewport: { width: 360, height: 800 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: ANDROID }],
  ['android-412', chromium, { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ANDROID }],
  ['ipad', webkit, { viewport: { width: 810, height: 1080 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD }],
];
// Mesures de toutes les cartes : position de chaque partie par rapport au haut / à la gauche de sa carte
const mesurer = p => p.evaluate(parties => [...document.querySelectorAll('#list .flight')].map(c => {
  const b = c.getBoundingClientRect(), m = c.querySelector('.fl-meta'), r = m.getBoundingClientRect(), o = {};
  for (const k of parties) c.querySelectorAll('.' + k).forEach((e, i) => { const x = e.getBoundingClientRect(); o[`${k}#${i}`] = [x.left - b.left, x.top - b.top, x.width, x.height]; });
  const svg = m.querySelector('.fleche svg'), s = svg && svg.getBoundingClientRect();
  // chiffres de l'heure de départ (premier nœud texte) : boîte du texte
  const t = [...m.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.textContent)), rg = document.createRange();
  rg.selectNodeContents(t); const tb = rg.getBoundingClientRect();
  const cs = getComputedStyle(m), u = m.querySelector('.fl-u');
  return { id: c.dataset.id, h: b.height, w: b.width, o, meta: { haut: r.top - b.top, h: r.height, w: r.width, scroll: m.scrollWidth, client: m.clientWidth, lignes: m.getClientRects().length,
    taille: parseFloat(cs.fontSize), u: u ? parseFloat(getComputedStyle(u).fontSize) : null, couleur: cs.color, texte: m.textContent.trim(),
    svg: s && { w: s.width, h: s.height, milieu: (s.top + s.bottom) / 2 - tb.top, tb: tb.height } },
    reg: parseFloat(getComputedStyle(c.querySelector('.fl-reg')).fontSize), nm: parseFloat(getComputedStyle(c.querySelector('.fl-nm')).fontSize),
    mod: parseFloat(getComputedStyle(c.querySelector('.fl-mod')).fontSize), fond: getComputedStyle(c).backgroundColor };
}), PARTIES);
const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const pres = (a, b, e = 0.6) => Math.abs(a - b) <= e;

let nav;
try {
  for (const [nom, moteur, options] of CAS) {
    nav = await moteur.launch();
    const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', ...options });
    await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); bloquees.push(u.href); return r.abort(); });
    await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
    const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date('2026-12-15T12:00:00Z'));
    p.on('pageerror', e => erreurs.push(`${nom} : ${e.message}`));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|127\.0\.0\.1:9/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
    await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
    if (nom === 'android-360') verifier(await p.evaluate(async () => (await import('./js/version.js')).VERSION) === '1.09', 'version 1.09');
    await p.evaluate(async ([as, vs, papier]) => {
      const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
      const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite');
      for (const a of as) t.objectStore('avions').put(a);
      for (const v of vs) t.objectStore('vols').put(v);
      t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: papier }); t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
      await new Promise(ok => { t.oncomplete = ok; }); db.close();
    }, [AVIONS, VOLS, PAPIER]);
    for (const theme of ['light', 'dark']) {
      await p.emulateMedia({ colorScheme: theme });
      await p.reload(); await p.waitForSelector('#list .flight[data-id="anom"]'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
      const apres = await mesurer(p);
      await p.addStyleTag({ content: AVANT }); await p.waitForTimeout(200);
      const avant = await mesurer(p);
      await p.evaluate(() => document.querySelectorAll('head style').forEach(s => { if (s.textContent.includes('font-size:15px!important')) s.remove(); })); await p.waitForTimeout(200);
      const t = `${nom} ${theme === 'light' ? 'clair' : 'sombre'}`;
      verifier(apres.length === VOLS.length && apres.map(c => c.id).join() === avant.map(c => c.id).join(), `${t} : ${apres.length} cartes`);
      verifier(['anom', 'j1', 'j2', 'nuit'].every(id => { const c = apres.find(x => x.id === id); return c.o[id === 'anom' ? 'fl-an#0' : id === 'nuit' ? 'chips#0' : 'fl-ft#0']; }),
        `${t} : cartes avec « ! », J.1 / J.2, vol de nuit, mission, « Carnet 5 · page… »`);
      for (const c of apres) {
        const a = avant.find(x => x.id === c.id), d = c.meta.h - a.meta.h, M = c.meta;
        if (theme === 'light' && c.id === 'nuit') console.log(`    ${t} : « ${M.texte} » : ${a.meta.taille} -> ${M.taille} px, ligne ${a.meta.h.toFixed(1)} -> ${M.h.toFixed(1)} px, carte +${(c.h - a.h).toFixed(1)} px`);
        verifier(M.taille === c.reg && M.taille === c.nm && M.taille === 17 && M.u === 15 && M.u <= c.mod + 0.01,
          `${t} ${c.id} : horaires ${M.taille} px = ligne avion (${c.nm} / ${c.reg} px), « LOC / UTC » ${M.u} px`);
        verifier(M.lignes === 1 && M.scroll <= M.client && M.h < 1.6 * M.taille, `${t} ${c.id} : une seule ligne, rien de coupé (« ${M.texte} »)`);
        verifier(contraste(M.couleur, c.fond) > contraste(a.meta.couleur, a.fond) + 1 && contraste(M.couleur, c.fond) >= 7,
          `${t} ${c.id} : plus foncé / plus lisible (contraste ${contraste(a.meta.couleur, a.fond).toFixed(1)} -> ${contraste(M.couleur, c.fond).toFixed(1)})`);
        verifier(pres(M.svg.w, 17, 0.3) && pres(M.svg.h, 0.7 * 17, 0.3) && pres(M.svg.milieu / M.svg.tb, a.meta.svg.milieu / a.meta.svg.tb, 0.03),
          `${t} ${c.id} : flèche ${a.meta.svg.w.toFixed(1)} -> ${M.svg.w.toFixed(1)} px, même place par rapport aux chiffres`);
        verifier(pres(c.h - a.h, d, 0.6) && d > 0 && d < 6 && pres(c.w, a.w), `${t} ${c.id} : la carte ne grandit que de la ligne des horaires (+${d.toFixed(1)} px)`);
        const bouge = [];
        for (const [k, [x, y, w, h]] of Object.entries(c.o)) {
          if (k.startsWith('fl-meta')) continue;
          const [x0, y0, w0, h0] = a.o[k] || [];
          const dessous = y0 >= a.meta.haut + a.meta.h - 0.5;
          if (!pres(x, x0) || !pres(w, w0) || !pres(h, h0) || !pres(y, y0 + (dessous ? d : 0))) bouge.push(`${k} ${[x0, y0, w0, h0].map(n => n?.toFixed(1))} -> ${[x, y, w, h].map(n => n.toFixed(1))}`);
        }
        verifier(!bouge.length && Object.keys(c.o).length === Object.keys(a.o).length,
          `${t} ${c.id} : ${Object.keys(c.o).length - 1} éléments à la même place (au-dessous : décalés de ${d.toFixed(1)} px seulement)${bouge.length ? ' — ' + bouge.join(' | ') : ''}`);
      }
      await p.evaluate(() => window.scrollTo(0, document.querySelector('#list .flight').getBoundingClientRect().top + scrollY - 10));
      await p.screenshot({ path: join(CAPT, `v109-${nom}-${theme === 'light' ? 'clair' : 'sombre'}.png`) });
    }
    await nav.close(); nav = null;
  }
  verifier(!bloquees.length, `aucune demande hors du serveur local (${bloquees.slice(0, 3).join(', ')})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.slice(0, 3).join(' | ')})`);
  console.log('\nv1.09 : OK');
} catch (e) {
  console.error(e.message);
  console.error('\nv1.09 : KO');
  process.exitCode = 1;
} finally {
  if (nav) await nav.close();
  await srv.fermer();
}
process.exit(process.exitCode || 0);
