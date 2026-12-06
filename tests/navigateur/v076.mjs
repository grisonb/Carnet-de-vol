// v0.76 : R205 compteurs de la ligne « Arrivée » indépendants (chacun ne change que lui-même, comme les lignes « Intermédiaire » ;
// totaux = somme des lignes ; enregistré = affiché ; heures de bloc changées : compteurs inchangés) ; R203 cases des lignes terrain
// plus larges (marge visible autour de − et +, 360 / 393 px) ; R204 totaux « Att. Jour », « Att. Nuit », « Appr. » sur une ligne.
// Carnet INVENTÉ, aucun serveur extérieur. Usage : node tests/navigateur/v076.mjs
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
let n = 0;
const vol = (id, date, hDep, hArr, dep, arr, x = {}) => ({ id, date, hDep, hArr, mode: 'utc', dep, arr, escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: 60,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const VOLS = [
  vol('jour', '2025-10-20', '10:00', '11:00', 'LFTW', 'LFML', { attJour: 2 }),
  // vol de nuit (la règle de la v0.54 aurait tout remis de nuit) : 4 att. de nuit
  vol('nuit', '2025-10-19', '20:00', '21:00', 'LFTW', 'LFML', { attJour: 0, attNuit: 4, tempsNuit: 60 }),
  vol('esc', '2025-10-18', '10:00', '11:30', 'LFTW', 'LFML', { tempsTotal: 90, tempsME: 90, tempsCdB: 90, escales: [{ code: 'LFTH', attJour: 1, attNuit: 0, approches: 1 }], attJour: 2, approches: 1 }),
  vol('autre', '2025-10-17', '10:00', '11:00', 'LFTW', 'LFML'),
];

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
const enBase = id => p.evaluate(async i => { const v = (await import('./js/etat.js')).etat.vols.find(x => x.id === i); return { j: v.attJour, n: v.attNuit, a: v.approches, esc: (v.escales || []).map(e => [e.attJour, e.attNuit, e.approches]) }; }, id);
const ouvrir = async id => { await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(120); };
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); };
const valider = async () => { await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250); };
// arrivée « jour/nuit/appr », totaux « jour/nuit/appr »
const lire = () => p.evaluate(() => ({ arr: ['attJour', 'attNuit', 'approches'].map(k => document.getElementById('s-' + k).textContent).join('/'),
  tot: ['attJour', 'attNuit', 'approches'].map(k => document.getElementById('t-' + k).textContent).join('/'),
  esc: [...document.querySelectorAll('#via-list .ter-esc')].map(l => [...l.querySelectorAll('output')].map(o => o.textContent).join('/')).join(' ') }));
const appui = async (k, d, fois = 1) => { for (let i = 0; i < fois; i++) { await p.click(`#ter-arr [data-s="${k}"][data-d="${d}"]`); await p.waitForTimeout(30); } };

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 76, 'version 0.76 ou suivante');
  const easa0 = await carnetEASA();

  console.log('Ouvrir puis fermer sans rien toucher : rien ne change');
  for (const id of ['jour', 'nuit', 'esc']) { await ouvrir(id); await p.click('#f-edit'); await fermer(); }
  verifier(await carnetEASA() === easa0, 'PDF EASA, CSV et totaux inchangés');

  console.log('R205 : Arrivée, Jour 2 puis + Nuit');
  await ouvrir('jour'); await p.click('#f-edit');
  let l = await lire(); verifier(l.arr === '2/0/0' && l.tot === '2/0/0', `ouvert : arrivée ${l.arr}, totaux ${l.tot}`);
  await appui('attNuit', 1);
  l = await lire(); verifier(l.arr === '2/1/0' && l.tot === '2/1/0', `+ Att. Nuit : Jour 2, Nuit 1, totaux 2 / 1 (${l.arr} ; ${l.tot})`);
  await appui('attJour', -1, 4); await appui('attNuit', -1, 3);
  l = await lire(); verifier(l.arr === '0/0/0' && l.tot === '0/0/0', `− jamais sous 0 (${l.arr})`);
  await appui('attJour', 1, 2); await appui('attNuit', 1); await appui('approches', 1);
  console.log('Heures de bloc changées : compteurs inchangés');
  await p.fill('#f-t0', ''); await p.type('#f-t0', '1930'); await p.fill('#f-t1', ''); await p.type('#f-t1', '2030'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.arr === '2/1/1' && l.tot === '2/1/1', `vol passé de nuit (19h30 → 20h30 UTC) : compteurs inchangés (${l.arr})`);
  await valider();
  verifier(JSON.stringify(await enBase('jour')) === '{"j":2,"n":1,"a":1,"esc":[]}', 'enregistré = affiché (2 / 1 / 1)');
  await ouvrir('jour'); l = await lire();
  verifier(l.arr === '2/1/1' && l.tot === '2/1/1', `rouvert : mêmes valeurs (${l.arr})`);
  await fermer();

  console.log('R205 : Arrivée, Nuit 4 puis + Jour');
  await ouvrir('nuit'); await p.click('#f-edit');
  await appui('attJour', 1);
  l = await lire(); verifier(l.arr === '1/4/0' && l.tot === '1/4/0', `+ Att. Jour : Jour 1, Nuit 4, totaux 1 / 4 (${l.arr} ; ${l.tot})`);
  await p.fill('#f-t0', ''); await p.type('#f-t0', '2015'); await p.fill('#f-t1', ''); await p.type('#f-t1', '2115'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.arr === '1/4/0', `heure d'arrivée changée : compteurs inchangés (${l.arr})`);
  await valider();
  verifier(JSON.stringify(await enBase('nuit')) === '{"j":1,"n":4,"a":0,"esc":[]}', 'enregistré = affiché (1 / 4)');

  console.log('R205 : avec un terrain intermédiaire');
  await ouvrir('esc'); await p.click('#f-edit');
  l = await lire(); verifier(l.esc === '1/0/1' && l.arr === '1/0/0' && l.tot === '2/0/1', `ouvert : LFTH ${l.esc}, arrivée ${l.arr}, totaux ${l.tot}`);
  await appui('attNuit', 1, 2); await p.click('#via-list [data-ei="0"][data-ek="attNuit"][data-d="1"]'); await p.waitForTimeout(40);
  l = await lire(); verifier(l.esc === '1/1/1' && l.arr === '1/2/0' && l.tot === '2/3/1', `Nuit + : chaque ligne seule, totaux = somme (${l.esc} + ${l.arr} = ${l.tot})`);
  await appui('attJour', -1, 3); await appui('approches', -1, 2);
  l = await lire(); verifier(l.arr === '0/2/0' && l.tot === '1/3/1', `arrivée − : jamais sous 0, terrain intermédiaire inchangé (${l.arr} ; ${l.tot})`);
  await p.fill('#f-t0', ''); await p.type('#f-t0', '1015'); await p.fill('#f-t1', ''); await p.type('#f-t1', '1145'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.arr === '0/2/0' && l.esc === '1/1/1', 'heure de bloc changée : compteurs inchangés');

  console.log('R203 / R204 : largeur des cases, totaux sur une ligne');
  for (const largeur of [360, 393]) {
    await p.setViewportSize({ width: largeur, height: 852 }); await p.waitForTimeout(150);
    await p.locator('#ter-arr').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -200));
    const m = await p.evaluate(() => {
      const cases = [...document.querySelectorAll('#v-saisie .ter-ligne .mstep')].map(c => { const r = c.getBoundingClientRect(), b = [...c.querySelectorAll('.ctl button')].map(x => x.getBoundingClientRect());
        return { g: b[0].left - r.left, d: r.right - b[1].right, deborde: c.scrollWidth > c.clientWidth + 1 }; });
      const cadre = document.getElementById('ter-arr').getBoundingClientRect(), g = document.querySelector('#ter-arr .condrow').getBoundingClientRect();
      const tot = [...document.querySelectorAll('#v-saisie .tot-row .mstep')].map(c => { const l = c.querySelector('.mlbl'); return { t: l.textContent, une: l.getBoundingClientRect().height < parseFloat(getComputedStyle(l).fontSize) * 1.6, coupe: c.scrollWidth > c.clientWidth + 1 }; });
      return { cases, marge: Math.min(...cases.map(c => Math.min(c.g, c.d))), place: (g.left - cadre.left) + (cadre.right - g.right), tot, deborde: document.documentElement.scrollWidth > innerWidth };
    });
    verifier(m.marge >= 3 && !m.cases.some(c => c.deborde) && m.place <= 12 && !m.deborde,
      `${largeur} px : − et + avec une marge visible dans leur case (au moins ${m.marge.toFixed(1)} px de chaque côté), cadre de la ligne ${m.place.toFixed(0)} px de marge en tout`);
    verifier(m.tot.map(x => x.t).join(' / ') === 'Att. Jour / Att. Nuit / Appr.' && m.tot.every(x => x.une && !x.coupe), `${largeur} px : totaux « ${m.tot.map(x => x.t).join(' », « ')} », chacun sur une ligne`);
    await p.screenshot({ path: join(CAPT, `v076-terrains-${largeur}.png`) });
  }
  await p.setViewportSize({ width: 393, height: 852 });
  await valider();
  verifier(JSON.stringify(await enBase('esc')) === '{"j":1,"n":3,"a":1,"esc":[[1,1,1]]}', 'enregistré = affiché (total 1 / 3 / 1, LFTH 1 / 1 / 1)');
  await ouvrir('esc'); l = await lire();
  verifier(l.esc === '1/1/1' && l.arr === '0/2/0' && l.tot === '1/3/1', `rouvert : mêmes valeurs (${l.esc} | ${l.arr} | ${l.tot})`);
  await fermer();

  console.log('Vol neuf : son atterrissage est encore placé de nuit tout seul tant qu\'on n\'y a pas touché');
  await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#tz-utc');
  await p.fill('#f-dep', 'LFTW'); await p.fill('#f-arr', 'LFML'); await p.type('#f-t0', '1900'); await p.type('#f-t1', '2130'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.arr === '0/1/0', `vol neuf fini de nuit : 1 att. de nuit (${l.arr})`);
  await appui('attJour', 1);
  await p.fill('#f-t1', ''); await p.type('#f-t1', '2200'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.arr === '1/1/0', `réglé à la main puis heure changée : plus rien ne bouge (${l.arr})`);
  await fermer();

  verifier(JSON.stringify(await enBase('autre')) === '{"j":1,"n":0,"a":0,"esc":[]}', 'vol non touché : inchangé');
  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.76 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
