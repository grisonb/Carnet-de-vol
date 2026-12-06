// v0.79 : R210 vol écrit en retard sur le carnet papier : fiche (case + « Après le vol du »), accueil (après le vol choisi, dans son
// mois, cadre orange + étiquette, vraie date gardée), PDF EASA (ordre du papier, report des pages précédentes), totaux / 3-7-30 jours /
// CSV inchangés, deux vols après le même (ordre de marquage), décocher, vol de référence supprimé (retour + message unique),
// sauvegarde / restauration avec le champ. Vols INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v079.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-05-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, m = 60) => ({ id, date, hDep: '09:00', hArr: `${String(9 + Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, mode: 'utc', dep: 'LFTW', arr: 'LFTH',
  escales: [], avionId: 'a1', tempsTotal: m, tempsMP: null, tempsSE: null, tempsME: m, tempsCdB: m, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H });
// un vol tous les 4 jours du 01/06 au 28/11/2026 (durées différentes), plus les vols du 09/06, du 10/06, du 26/10 et du 28/10
const VOLS = [];
for (let d = Date.parse('2026-06-01'); d <= Date.parse('2026-11-28'); d += 4 * 864e5) {
  const j = new Date(d).toISOString().slice(0, 10);
  if (!['2026-06-09', '2026-06-10', '2026-10-26', '2026-10-28'].includes(j)) VOLS.push(vol(`r${j}`, j, 40 + (VOLS.length % 7) * 5));
}
VOLS.push(vol('v0906', '2026-06-09', 84), vol('v1006', '2026-06-10', 66), vol('v2610', '2026-10-26', 54), vol('v2810', '2026-10-28', 66));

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
// totaux, CSV (sans la colonne « Modifié le »), 3 / 7 / 30 jours, total du haut
const chiffres = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js');
  const csv = s.texteTableur(e.etat.vols, e.etat.avions, e.listeDesCompteurs()).split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n');
  return JSON.stringify([t.calculerTotaux(e.etat.vols, e.etat.avions, '2026-12-31'), csv, [3, 7, 30].map(j => t.heuresDerniersJours(e.etat.vols, j, '2026-12-01')),
    document.getElementById('h-total').textContent, document.getElementById('h-quick').textContent]); });
// la liste se charge par paquets, vers le bas ET vers le haut (ouverte sur le dernier vol touché) : tout charger
const toutCharger = async () => { for (let k = 0; k < 12; k++) { const avant = await p.$$eval('#list .flight', l => l.length);
  await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(200); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(250);
  if (await p.$$eval('#list .flight', l => l.length) === avant && k > 0) break; } await p.evaluate(() => scrollTo(0, 0)); };
const ordre = async () => { await toutCharger(); return p.$$eval('#list .flight', l => l.map(c => c.dataset.id)); };
const ouvrir = async id => { await toutCharger(); await p.locator(`.flight[data-id="${id}"] .fl-route`).scrollIntoViewIfNeeded(); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(120); };
const valider = async () => { await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250); };
// v0.82 (R215) : « Après le vol du » = date, puis le vol de ce jour (choisi d'office s'il est seul)
const choisirApres = async id => {
  if (await p.isVisible('#pa-choix')) await p.click('#pa-choix');
  const d = await p.evaluate(async id => (await import('./js/etat.js')).etat.vols.find(v => v.id === id).date, id);
  await p.fill('#pa-date', d.split('-').reverse().join('/')); await p.waitForTimeout(60); // v0.83 (R216) : JJ/MM/AAAA tapé
  if (await p.isVisible(`#pa-l [data-pa="${id}"]`)) await p.click(`#pa-l [data-pa="${id}"]`);
};
const marquer = async (id, apres) => {
  await ouvrir(id); await p.click('#f-edit');
  await p.locator('#pa-zone').scrollIntoViewIfNeeded();
  if (await p.getAttribute('#pa-tard', 'aria-checked') !== 'true') await p.click('#pa-tard');
  if (apres) await choisirApres(apres);
  await valider();
};
// textes écrits dans le PDF EASA (export réel de Plus › Carnet officiel), dans l'ordre
const textesPdf = async () => {
  await p.click('.tabs button[data-v="plus"]'); await p.click('#pl-pdf');
  await p.waitForFunction(() => !!window.jspdf, null, { timeout: 15000 });
  await p.evaluate(() => { window.__txt = []; const J = window.jspdf.jsPDF; if (J.__espion) return;
    const E = function (...a) { const d = new J(...a), t = d.text.bind(d); d.text = (x, ...r) => { window.__txt.push(String(x)); return t(x, ...r); }; return d; };
    Object.assign(E, J); E.API = J.API; E.__espion = true; window.jspdf.jsPDF = E; });
  await p.click('#xp-go'); await p.waitForSelector('#xp-fin:not([hidden])', { timeout: 30000 }).catch(async e => { throw new Error('PDF : ' + await p.textContent('#xp-prog')); });
  const t = await p.evaluate(() => window.__txt);
  await p.click('#ou-x'); await p.click('.tabs button[data-v="carnet"]'); await p.waitForTimeout(200);
  return t;
};

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.clock.setFixedTime(new Date('2026-12-01T12:00:00Z'));
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 79, 'version 0.79 ou suivante');
  const chiffres0 = await chiffres(), ordre0 = await ordre(), pdf0 = await textesPdf();
  verifier(pdf0.indexOf('09/06/26') < pdf0.indexOf('26/10/26'), 'avant : PDF par date (09/06 avant 26/10)');

  console.log('R210 : fiche « Carnet papier »');
  await ouvrir('v0906'); await p.click('#f-edit');
  await p.locator('#pa-zone').scrollIntoViewIfNeeded();
  verifier(await p.textContent('#pa-zone h3') === 'Carnet papier' && await p.getAttribute('#pa-tard', 'aria-checked') === 'false' && await p.isHidden('#pa-z'), 'section « Carnet papier » : case décochée, pas de choix');
  await p.click('#pa-tard');
  verifier(!(await p.isHidden('#pa-z')) && await p.getAttribute('#pa-cal', 'min') === '2026-06-09' && await p.isHidden('#pa-choix'), '« Après le vol du » : champ date, à partir du jour du vol (v0.82)');
  await choisirApres('v2610');
  const txt = await p.textContent('#pa-choix-t');
  verifier(txt === '26/10/2026 · LFTW → LFTH · 09h00', `un seul vol ce jour-là : choisi d'office, « ${txt} »`);

  await p.screenshot({ path: join(CAPT, 'v079-fiche-papier.png') });
  await valider();
  const enr = await p.evaluate(async () => (await import('./js/etat.js')).etat.vols.find(v => v.id === 'v0906'));
  verifier(enr.date === '2026-06-09' && enr.papierApres && enr.papierApres.id === 'v2610' && enr.papierApres.le, `enregistré : vraie date ${enr.date}, papierApres → v2610`);

  console.log('R210 : accueil');
  let o = await ordre();
  verifier(o.indexOf('r2026-10-27') === o.indexOf('v0906') - 1 && o.indexOf('v0906') === o.indexOf('v2610') - 1, `juste après le vol du 26/10 (au-dessus de lui dans la liste), avant celui du 27/10 : ${o.slice(o.indexOf('v2810'), o.indexOf('v2610') + 1).join(' > ')}`);
  await toutCharger();
  const carte = await p.$eval('.flight[data-id="v0906"]', c => { let h = c.closest('.flrow'); while (h && !(h.matches && h.matches('h3.month'))) h = h.previousElementSibling;
    const cs = getComputedStyle(c); return { mois: h && h.textContent, cadre: `${cs.borderTopColor} ${cs.borderTopWidth}`, tag: (c.querySelector('.fl-tard') || {}).textContent, date: c.querySelector('.fl-date').textContent }; });
  verifier(/octobre 2026/i.test(carte.mois) && carte.cadre === 'rgb(200, 101, 15) 2px' && carte.tag === 'Écrit après le vol du 26/10/2026' && carte.date === '09/06/2026',
    `dans le mois d'octobre, cadre orange, « ${carte.tag} », date ${carte.date} (${carte.mois}, ${carte.cadre})`);
  await toutCharger(); await p.locator('.flight[data-id="v0906"]').scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -200));
  await p.screenshot({ path: join(CAPT, 'v079-accueil.png') });
  verifier(await chiffres() === chiffres0, 'totaux, 3 / 7 / 30 jours, total du haut et CSV identiques');

  console.log('R210 : PDF EASA');
  const pdf1 = await textesPdf();
  const i26 = pdf1.indexOf('26/10/26'), i09 = pdf1.indexOf('09/06/26'), i27 = pdf1.indexOf('27/10/26');
  verifier(i26 >= 0 && i09 > i26 && i27 > i09, 'PDF : 26/10, puis 09/06 (écrit après), puis 27/10');
  const rep = await p.evaluate(async () => { const e = await import('./js/etat.js'), d = await import('./js/pdf.js'), pa = await import('./js/papier.js'), m = await import('./js/modele.js');
    const ch = [...m.volsReels(e.etat.vols)].reverse(), a = d.paginer(ch, e.etat.avions), b = d.paginer(pa.ordrePapier(ch), e.etat.avions);
    return { pages: [a.length, b.length], fin: JSON.stringify(a.at(-1).cumul) === JSON.stringify(b.at(-1).cumul), p1: [a[0].totalPage.total, b[0].totalPage.total], c1: [a[1].cumul.total, b[1].cumul.total] }; });
  verifier(rep.pages[0] === rep.pages[1] && rep.fin && rep.p1[1] !== rep.p1[0] && rep.c1[1] !== rep.c1[0], // page 1 : sans le 09/06 (84 min), avec le vol suivant
    `report des pages précédentes selon l'ordre du papier (page 1 : ${rep.p1.join(' → ')} min ; total général identique, ${rep.pages[1]} pages)`);

  console.log('R210 : deux vols écrits après le même vol, dans l\'ordre de marquage');
  await marquer('v1006', 'v2610');
  o = await ordre();
  verifier(o.indexOf('v1006') === o.indexOf('v0906') - 1 && o.indexOf('v0906') === o.indexOf('v2610') - 1, `26/10, puis 09/06, puis 10/06 : ${o.slice(o.indexOf('v2810'), o.indexOf('v2610') + 1).join(' > ')}`);

  console.log('Sauvegarde / restauration avec le champ');
  const r = await p.evaluate(async () => { const s = await import('./js/sauvegarde.js'), e = await import('./js/etat.js');
    const lu = s.lireSauvegarde(s.texteSauvegarde(s.creerSauvegarde(await e.contenuComplet())));
    await e.restaurer(lu.donnees);
    return e.etat.vols.filter(v => v.papierApres).map(v => `${v.id}>${v.papierApres.id}`).sort().join(','); });
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  const o2 = await ordre();
  verifier(r === 'v0906>v2610,v1006>v2610' && JSON.stringify(o2) === JSON.stringify(o), `restauré : ${r} ; même ordre sur l'accueil`);

  console.log('Décocher : retour à sa place');
  await ouvrir('v1006'); await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard'); await valider();
  o = await ordre();
  verifier(o.indexOf('v1006') === o.indexOf('r2026-06-13') + 1 && o.indexOf('v1006') === o.indexOf('r2026-06-05') - 1, `10/06 revenu en juin (${o.slice(o.indexOf('v1006') - 1, o.indexOf('v1006') + 2).join(' > ')})`);
  verifier(await p.evaluate(async () => !(await import('./js/etat.js')).etat.vols.find(v => v.id === 'v1006').papierApres), 'champ retiré du vol');

  console.log('Vol de référence supprimé : retour à sa date + message unique');
  await p.evaluate(async () => (await import('./js/etat.js')).supprimerVol('v2610'));
  await p.waitForFunction(() => /revient à sa date/.test(document.getElementById('toast').textContent) && !document.getElementById('toast').hidden, null, { timeout: 5000 });
  const msg = await p.textContent('#toast');
  o = await ordre();
  const ou = o.indexOf('v0906');
  verifier(msg.includes('09/06/2026') && ou > o.indexOf('r2026-06-13') && !(await p.$('.flight[data-id="v0906"].tard')), `« ${msg.trim()} » ; vol du 09/06 revenu en juin, sans cadre`);
  await p.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 8000 }).catch(() => {});
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForTimeout(800);
  verifier(!/revient à sa date/.test((await p.textContent('#toast')) || '') || await p.isHidden('#toast'), 'message une seule fois (pas répété au lancement suivant)');
  await ouvrir('v0906');
  verifier(await p.getAttribute('#pa-tard', 'aria-checked') === 'false', 'fiche : case décochée (le vol est à sa date)');

  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.79 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
