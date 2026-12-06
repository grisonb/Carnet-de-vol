// v0.96 : R245 croix de « Rechercher » identique à celles de « Du » / « Au » (Chromium 360 px, WebKit iPad) ; R246 « L » après l'heure du
// coucher du soleil en heure locale (cartes et fiche), « Z » en UTC ; R248 2e ligne des pastilles (à reporter sur le papier) dans un cadre
// fin ajusté au contenu, ordre att. jour, att. nuit, appr., nuit, IFR ; captures 360 / 400 px. Vols INVENTÉS. Usage : node tests/navigateur/v096.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-11-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, x = {}) => ({ id, date, hDep: '15:00', hArr: '16:30', mode: 'loc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 90, tempsMP: null, tempsSE: null, tempsME: null,
  tempsCdB: 90, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: 'ABC', nomInstructeur: '', nomExaminateur: '', missions: ['MI. EXEMPLE'], remarques: '', feux: 0, compteurs: { ...C0 },
  etiquettes: [], attJour: 0, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
// comme la maquette : 1 att nuit + appr + nuit + IFR ; 2 att + appr + IFR ; 1 att seul ; rien à reporter ; vol en UTC
const VOLS = [vol('m1', '2026-12-10', { mode: 'utc', attNuit: 1, approches: 1, tempsNuit: 6, tempsIFR: 90 }), vol('m2', '2026-11-18', { attJour: 2, approches: 1, tempsIFR: 18, compteurs: { ...C0, largCdbDash: 1 } }),
  vol('m3', '2026-11-17', { attJour: 1 }), vol('m4', '2026-11-16', {}), vol('m5', '2026-11-15', { attJour: 3, attNuit: 2, approches: 4, tempsNuit: 42, tempsIFR: 66 })];

const srv = await serveur();
const pw = playwright();
const bloquees = [], erreurs = [];
async function lancer(type, opt) {
  const nav = await pw[type].launch();
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block', ...opt });
  await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  p.on('pageerror', e => erreurs.push(`${type} : ${e.message}`));
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  return { nav, p };
}
// croix : taille, couleur, fond, arrondi, trait, place à droite dans le champ
const croix = (p, b, champ) => p.evaluate(([bs, cs]) => { const x = document.querySelector(bs), c = document.querySelector(cs), r = x.getBoundingClientRect(), rc = c.getBoundingClientRect(), s = getComputedStyle(x), sv = getComputedStyle(x.querySelector('svg path') || x);
  return { w: Math.round(r.width), h: Math.round(r.height), fond: s.backgroundColor, coul: s.color, rayon: s.borderRadius, trait: sv.strokeWidth, droite: Math.round(rc.right - r.right), milieu: Math.round(Math.abs((r.top + r.bottom) / 2 - (rc.top + rc.bottom) / 2)) }; }, [b, champ]);
const IPAD = { viewport: { width: 820, height: 1180 }, userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

let A = await lancer('chromium', { viewport: { width: 360, height: 800 } });
try {
  let p = A.p;
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 96, 'version 0.96 ou suivante');

  for (const [nom, type, opt] of [['Chromium 360 px', 'chromium', null], ['WebKit iPad', 'webkit', IPAD]]) {
    console.log(`R245 : croix de « Rechercher » (${nom})`);
    if (opt) { await A.nav.close(); A = await lancer(type, opt); p = A.p; }
    await p.click('#q-open'); await p.waitForTimeout(150);
    verifier(await p.isHidden('[data-qx]'), 'champ vide : pas de croix');
    await p.fill('#q', 'LFML'); await p.dispatchEvent('#q', 'input'); await p.fill('#p-du', '01/11/26'); await p.dispatchEvent('#p-du', 'input'); await p.waitForTimeout(400);
    const q = await croix(p, '[data-qx]', '#q'), d = await croix(p, '[data-px="p-du"]', '.pchamp:has(#p-du)'); // cadre visible de « Du » : son libellé
    const meme = ['w', 'h', 'fond', 'coul', 'rayon', 'trait'].every(k => q[k] === d[k]);
    verifier(await p.isVisible('[data-qx]') && meme && q.milieu <= 1 && Math.abs(q.droite - d.droite) <= 8, `même croix que « Du » (${q.w}×${q.h} px, ${q.fond}, à ${q.droite} / ${d.droite} px du bord droit)`);
    const natif = await p.evaluate(() => [document.getElementById('q').type, document.getElementById('q').getAttribute('enterkeyhint')]);
    verifier(natif[0] === 'text' && natif[1] === 'search', 'champ texte (aucune croix du navigateur), touche « Rechercher » du clavier gardée');
    await p.screenshot({ path: join(CAPT, `v096-recherche-${type}.png`), clip: { x: 0, y: 0, width: opt ? 820 : 360, height: 420 } });
    await p.click('[data-px="p-du"]'); await p.waitForTimeout(300);
    const n1 = await p.$$eval('#list .flight', x => x.length);
    await p.click('[data-qx]'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => ({ q: document.getElementById('q').value, croix: document.querySelector('[data-qx]').hidden, n: document.querySelectorAll('#list .flight').length }));
    verifier(r.q === '' && r.croix && n1 === 5 && r.n === 5, `appui : champ vidé, croix cachée, liste à jour (${r.n} vols)`);
    await p.click('#q-open');
  }
  await A.nav.close(); A = await lancer('chromium', { viewport: { width: 360, height: 800 } }); p = A.p;

  console.log('R246 : « L » en heure locale, « Z » en UTC');
  const cs = id => p.$eval(`.flight[data-id="${id}"] .fl-cs`, x => x.textContent.trim());
  verifier(/^CS \d\dh\d\d L$/.test(await cs('m2')) && /^CS \d\dh\d\d Z$/.test(await cs('m1')), `cartes : « ${await cs('m2')} » (LOC), « ${await cs('m1')} » (UTC)`);
  await p.click('.flight[data-id="m2"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  const f = (await p.textContent('#f-cs')).trim();
  verifier(/^CS \d\dh\d\d L$/.test(f), `fiche : « ${f} »`);
  await p.click('#cancel'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150);

  console.log('R248 : pastilles à reporter sur le papier, 2e ligne dans un cadre fin');
  for (const largeur of [360, 400]) {
    await p.setViewportSize({ width: largeur, height: 900 }); await p.waitForTimeout(250);
    const c = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#list .flight')].map(card => {
      const l1 = card.querySelector('.chips:not(.chips-pap)'), pap = card.querySelector('.chips-pap');
      const rang = el => { if (!el) return null; const ch = [...el.children], tops = new Set(ch.map(x => Math.round(x.getBoundingClientRect().top))), s = getComputedStyle(el);
        // place réelle pour les pastilles : largeur du contenu de la carte, moins bords et marges intérieures du cadre
        const sp = getComputedStyle(el.parentElement), contenu = el.parentElement.clientWidth - parseFloat(sp.paddingLeft) - parseFloat(sp.paddingRight);
        const dispo = contenu - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth);
        const somme = ch.reduce((t, x) => t + x.getBoundingClientRect().width, 0) + parseFloat(s.columnGap || 6) * (ch.length - 1);
        return { t: ch.map(x => x.textContent.trim()), lignes: tops.size, tient: somme <= dispo - 0.5, somme: Math.round(somme), dispo: Math.round(dispo), w: Math.round(el.getBoundingClientRect().width), carte: Math.round(card.getBoundingClientRect().width), bord: s.borderTopWidth + ' ' + s.borderTopStyle, rayon: s.borderTopLeftRadius }; };
      return [card.dataset.id, { l1: rang(l1), pap: rang(pap) }]; })));
    verifier(JSON.stringify(c.m1.pap.t) === '["1 att nuit","1 appr","Nuit 0h06","IFR 1h30"]' && JSON.stringify(c.m2.pap.t) === '["2 att","1 appr","IFR 0h18"]'
      && JSON.stringify(c.m5.pap.t) === '["3 att","2 att nuit","4 appr","Nuit 0h42","IFR 1h06"]', `${largeur} px : ordre att. jour, att. nuit, appr., nuit, IFR (${c.m5.pap.t.join(' · ')})`);
    verifier(c.m1.l1.t.join() === 'CdB,Copi ABC' && c.m2.l1.t.join() === 'CdB,Copi ABC,1 lrg Dash' || c.m2.l1.t.length === 3, `${largeur} px : 1re ligne : fonction, autre pilote, métier (${c.m2.l1.t.join(' · ')})`);
    verifier(c.m3.pap.t.join() === '1 att' && c.m4.pap === null, `${largeur} px : « 1 att » seul encadré ; vol sans rien à reporter : pas de cadre`);
    await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: join(CAPT, `v096-pastilles-${largeur}.png`), fullPage: false });
    verifier(c.m1.pap.bord === '1px solid' && parseFloat(c.m1.pap.rayon) >= 8 && c.m3.pap.w < c.m3.pap.carte / 2 && (c.m1.pap.lignes > 1 || c.m1.pap.w < c.m1.pap.carte - 40) /* v0.97 (R249) : passé à la ligne : largeur de la carte (CSS seul) */, `${largeur} px : cadre fin (${c.m1.pap.bord}, coins ${c.m1.pap.rayon}), ajusté au contenu (${c.m3.pap.w} px pour « 1 att »)`);
    const tous = Object.values(c).flatMap(x => [x.l1, x.pap]).filter(Boolean);
    verifier(tous.every(x => x.lignes === 1 || !x.tient), `${largeur} px : aucune pastille ne passe à la ligne quand elle tenait (${tous.map(x => `${x.lignes}:${x.somme}/${x.dispo}`).join(' ')})`);
    await p.evaluate(() => scrollTo(0, 0));
    await p.screenshot({ path: join(CAPT, `v096-pastilles-${largeur}.png`), fullPage: false });
  }

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.96 : OK');
} finally { await A.nav.close().catch(() => {}); await srv.fermer(); }
