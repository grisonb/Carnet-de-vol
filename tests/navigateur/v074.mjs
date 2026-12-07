// v0.74 : R193 code OACI seul sous Appr / Att. Jour / Att. Nuit ; R194 plus de phrase « Carnet EASA : … » sous la fonction (CdB, Copi.,
// DC, Inst.) ; R195 / R196 fonds pastel des six cases (Att. Jour bleu, Att. Nuit + Temps nuit gris, Appr + Temps IFR turquoise, Règles
// neutre en VFR et turquoise en IFR, change en basculant ; contrastes lisibles ; lecture et modification) ; 360 / 393 px ; totaux, PDF EASA
// et CSV inchangés. Carnet INVENTÉ, aucun serveur extérieur. Usage : node tests/navigateur/v074.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2025-10-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const VOLS = [{ id: 'v1', date: '2025-10-20', hDep: '08:00', hArr: '09:12', mode: 'utc', dep: 'LFTW', arr: 'LFXA', escales: [], avionId: 'a1', tempsTotal: 72, tempsMP: null,
  tempsSE: null, tempsME: null, tempsCdB: 72, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '',
  feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H }];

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
const carnetEASA = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js'), d = await import('./js/pdf.js');
  const v = [...e.etat.vols].reverse(); return JSON.stringify([t.calculerTotaux(v, e.etat.avions, '2026-12-31'), s.texteTableur(v, e.etat.avions, e.listeDesCompteurs()), d.paginer(v, e.etat.avions).map(x => [x.totalPage, x.cumul])]); });
// Couleurs des six cases + contraste du libellé et du chiffre sur leur fond
const cases = () => p.evaluate(() => {
  const lum = c => { const [r, g, b] = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const r = {};
  for (const m of document.querySelectorAll('#v-saisie .c-vol .mstep:not(.ms-tot)')) { // v0.75 : sans les cases des totaux
    const nom = m.querySelector('.mlbl').textContent.trim().replace(/^Total /, ''), fond = getComputedStyle(m).backgroundColor;
    const val = m.querySelector('output, input.tin, .swwrap span.on'), btn = m.querySelector('.ctl button');
    r[nom] = { fond, lbl: contraste(getComputedStyle(m.querySelector('.mlbl')).color, fond), val: val ? contraste(getComputedStyle(val).color, val.matches('input') ? getComputedStyle(val).backgroundColor : fond) : 99,
      btn: btn ? contraste(getComputedStyle(btn).backgroundColor === 'rgba(0, 0, 0, 0)' ? fond : getComputedStyle(btn).backgroundColor, fond) >= 1 && getComputedStyle(btn.querySelector('svg')).fill !== 'none' : true,
      sw: m.querySelector('.sw') ? getComputedStyle(m.querySelector('.sw')).backgroundColor : null };
  }
  return r;
});
const BLEU = 'rgb(219, 234, 251)', GRIS = 'rgb(205, 211, 222)', TURQ = 'rgb(214, 242, 239)';

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 74, 'version 0.74 ou suivante');
  const easa0 = await carnetEASA();
  const neutre = await p.evaluate(() => { const d = document.createElement('div'); d.className = 'mstep'; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });

  await p.click('.flight[data-id="v1"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])');
  console.log('R193 : code seul (v0.75 : dans le titre de la ligne « Arrivée »)');
  const ter = await p.textContent('#ter-arr-c');
  verifier(ter === 'LFXA(+2)' /* v0.95 (R244) : écart heure locale - UTC à la date du vol après le code */, `« LFXA(+2) » sans « à » (${ter})`);

  console.log('R195 / R196 : couleurs des cases');
  for (const mode of ['lecture', 'modification']) {
    if (mode === 'modification') await p.click('#f-edit');
    const c = await cases();
    verifier(c['Att. Jour'].fond === BLEU && c['Att. Nuit'].fond === GRIS && c['Temps Nuit'].fond === GRIS && c['Appr.'].fond === TURQ && c['Temps IFR'].fond === TURQ && c['Règles'].fond === neutre,
      `${mode} : Att. Jour bleu, Att. Nuit et Temps nuit gris, Appr et Temps IFR turquoise, Règles neutre en VFR`);
    const mal = Object.entries(c).filter(([, x]) => x.lbl < 4.5 || x.val < 4.5 || !x.btn).map(([n, x]) => `${n} ${x.lbl.toFixed(1)}/${x.val.toFixed(1)}`);
    verifier(!mal.length, `${mode} : libellés, chiffres et boutons lisibles (contraste ≥ 4,5:1)${mal.length ? ' — ' + mal.join(', ') : ''}`);
  }
  await p.click('#f-ifr'); await p.waitForTimeout(100);
  let c = await cases();
  verifier(c['Règles'].fond === TURQ && c['Règles'].sw === 'rgb(31, 138, 128)' && c['Règles'].lbl >= 4.5 && c['Règles'].val >= 4.5, 'IFR : Règles turquoise (comme Appr et Temps IFR), interrupteur turquoise, dès qu\'on bascule');
  for (const largeur of [360, 393]) {
    await p.setViewportSize({ width: largeur, height: 852 }); await p.waitForTimeout(150);
    await p.locator('#ms-regles').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -120));
    const m = await p.evaluate(() => ({ deborde: document.documentElement.scrollWidth > innerWidth, coupe: [...document.querySelectorAll('#v-saisie .c-vol .mstep')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.querySelector('.mlbl').textContent + ' ' + e.scrollWidth + '/' + e.clientWidth) }));
    verifier(!m.deborde && !m.coupe.length, `${largeur} px : six cases lisibles, rien ne déborde${m.coupe.length ? ' — ' + m.coupe.join(', ') : ''}`);
    await p.screenshot({ path: join(CAPT, `v074-cases-ifr-${largeur}.png`) });
  }
  await p.setViewportSize({ width: 393, height: 852 });
  await p.click('#f-ifr'); await p.waitForTimeout(100);
  c = await cases();
  verifier(c['Règles'].fond === neutre, 'retour en VFR : Règles de nouveau neutre');
  await p.locator('#ms-regles').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -120)); await p.screenshot({ path: join(CAPT, 'v074-cases-vfr-393.png') });

  console.log('R194 : plus de phrase « Carnet EASA : … »');
  for (const r of ['cdb', 'copi', 'dc', 'inst']) {
    await p.click(`#f-fn [data-r="${r}"]`); await p.waitForTimeout(80);
    const t = await p.$eval('#v-saisie .c-fn', e => e.innerText);
    verifier(!/Carnet EASA/.test(t) && !(await p.$('#f-fn-h')), `fonction ${r} : aucune phrase « Carnet EASA : … »`);
  }
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])');

  verifier(await carnetEASA() === easa0, 'PDF EASA, CSV et totaux inchangés');
  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.74 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
