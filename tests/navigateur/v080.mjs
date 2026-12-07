// v0.80 : R212 Plus › Format Carnet Papier (valeurs pré-remplies, ajout d'un carnet, page en cours) ; R211 clôture de la page depuis
// la fiche (compteur de lignes avec une séance de simulateur, clôture, annulation, vols suivants sur la page d'après, dernière page ->
// « Clôturer le carnet » -> carnet suivant page 12, trait « Fin page » et petite ligne « Carnet · page · ligne » sur l'accueil) ;
// R210 (vol écrit en retard : seulement la page en cours proposée, placement, cadre, étiquette, décocher, référence supprimée ;
// totaux / 3-7-30 jours / CSV identiques) ; sauvegarde / restauration du réglage. Vols INVENTÉS ; aucun serveur extérieur.
// Usage : node tests/navigateur/v080.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-05-01T08:00:00Z';
const avion = (id, immat, x = {}) => ({ id, immat, typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H, ...x });
const AVIONS = [avion('a1', 'F-XZZA'), avion('s1', 'FSTD-ESSAI', { sim: true, typeOACI: 'DH8D' })];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, x = {}) => ({ id, date, hDep: '09:00', hArr: '10:00', mode: 'utc', dep: 'LFTW', arr: 'LFTH', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null,
  tempsME: 60, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 },
  etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const d = i => `2026-11-${String(i).padStart(2, '0')}`;
// f1 à f16 du 01 au 16/11 ; une séance de simulateur le 05/11 (une ligne) ; un vol de simulation NPF le 06/11 (hors carnet : pas de ligne)
const VOLS = [...Array.from({ length: 16 }, (_, i) => vol(`f${i + 1}`, d(i + 1))),
  vol('sim', d(5), { hDep: '14:00', hArr: '15:00', avionId: 's1', tempsTotal: 0, tempsME: null, tempsCdB: 60, simTemps: 60, attJour: 0 }),
  vol('npfsim', d(6), { hDep: '14:00', hArr: '15:00', simulation: true })];

const srv = await serveur();
const { chromium } = playwright();
const nav = await chromium.launch();
const bloquees = [], erreurs = [];
const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
const p = await ctx.newPage();
// v0.82 (R215) : « Après le vol du » = date, puis le vol de ce jour (choisi d'office s'il est seul)
const choisirApres = async id => {
  if (await p.isVisible('#pa-choix')) await p.click('#pa-choix');
  const d = await p.evaluate(async id => (await import('./js/etat.js')).etat.vols.find(v => v.id === id).date, id);
  await p.fill('#pa-date', d.split('-').reverse().join('/')); await p.waitForTimeout(60); // v0.83 (R216) : JJ/MM/AAAA tapé
  if (await p.isVisible(`#pa-l [data-pa="${id}"]`)) await p.click(`#pa-l [data-pa="${id}"]`);
};
p.on('pageerror', e => erreurs.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/i.test(m.text())) erreurs.push(m.text()); });
const chiffres = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js');
  const csv = s.texteTableur(e.etat.vols, e.etat.avions, e.listeDesCompteurs()).split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n');
  return JSON.stringify([t.calculerTotaux(e.etat.vols, e.etat.avions, '2026-12-31'), csv, [3, 7, 30].map(j => t.heuresDerniersJours(e.etat.vols, j, '2026-12-01')), document.getElementById('h-total').textContent]); });
const ligne = id => p.evaluate(i => { const c = document.querySelector(`.flight[data-id="${i}"] .fl-cp`); return c ? c.textContent : null; }, id);
const ordre = () => p.$$eval('#list .flight, #list .fin-page', l => l.map(c => (c.dataset.id ? c.dataset.id : `[${c.textContent}]`)));
const ouvrir = async id => { await p.locator(`.flight[data-id="${id}"] .fl-route`).scrollIntoViewIfNeeded(); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(120); await p.locator('#clo-zone').scrollIntoViewIfNeeded().catch(() => {}); };
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150); };
const zone = () => p.evaluate(() => { const z = document.getElementById('clo-zone'); return { cache: z.hidden, t: z.innerText.replace(/\s+/g, ' ').trim(), b: [...z.querySelectorAll('button')].map(b => [b.id, b.textContent.trim(), getComputedStyle(b).backgroundColor]) }; });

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
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 80, 'version 0.80 ou suivante');
  const chiffres0 = await chiffres();
  verifier(await ligne('f10') === null, 'sans page en cours : aucune ligne « Carnet · page · ligne »');

  console.log('R212 : Plus › Format Carnet Papier');
  await p.click('.tabs button[data-v="plus"]'); await p.click('#pl-papier'); await p.waitForSelector('#cpf-l');
  const rangs = () => p.$$eval('#cpf-l .cpf-r', l => l.map(r => [...r.querySelectorAll('input')].map(i => i.value).join('/')));
  verifier(JSON.stringify(await rangs()) === JSON.stringify(['1/6/157/14', '2/6/157/14', '3/6/157/14', '4/12/159/12', '5/12/159/12']), `pré-rempli : ${(await rangs()).join(' · ')}`);
  await p.click('#cpf-add');
  verifier((await rangs()).at(-1) === '6/12/159/12', `« + Ajouter un carnet » : reprend le format du précédent (${(await rangs()).at(-1)})`);
  await p.fill('#cpf-c', '5'); // v0.81 (R213) : doubles pages 156-157 puis 158-159 (dernière)
  // v0.90 (R230) : une page pleine se clôture toute seule ; ce test met 15 lignes sur la page 156-157 pour la clôture À LA MAIN (R211) :
  // le carnet 5 passe à 16 lignes par page (carnet 6, ajouté avant, garde 12 lignes)
  await p.locator('#cpf-l .cpf-r').nth(4).locator('.cpf-li').fill('16');
  await p.fill('#cpf-p', '156'); await p.selectOption('#cpf-v', 'f3');
  await p.screenshot({ path: join(CAPT, 'v080-format-carnet.png'), fullPage: true });
  await p.click('#cpf-ok'); await p.waitForTimeout(250);
  const cfg = await p.evaluate(async () => (await import('./js/etat.js')).reglage('carnetPapier'));
  verifier(cfg.carnets.length === 6 && JSON.stringify(cfg.enCours) === '{"carnet":5,"page":156,"volId":"f3"}', `enregistré : 6 carnets, page en cours ${JSON.stringify(cfg.enCours)}`);
  await p.click('.tabs button[data-v="carnet"]'); await p.waitForTimeout(250);
  verifier(await ligne('f3') === 'Carnet 5 · page 156-157 · ligne 1' && await ligne('f2') === null && await ligne('sim') === 'Carnet 5 · page 156-157 · ligne 4' && await ligne('f5') === 'Carnet 5 · page 156-157 · ligne 3' && await ligne('npfsim') === null,
    `accueil : « ${await ligne('f3')} » ; rien avant ; séance simu = une ligne (${await ligne('sim')}) ; vol de simulation NPF : pas de ligne`);
  const st = await p.$eval('.flight[data-id="f3"] .fl-cp', e => { const s = getComputedStyle(e); return [s.fontSize, s.color]; });
  verifier(st[0] === '10.5px' && st[1] === 'rgb(122, 131, 148)', `petite ligne : ${st.join(', ')} (petit, gris clair)`);

  console.log('R211 : clôturer la page depuis la fiche');
  await ouvrir('f8');
  let z = await zone();
  // f3..f16 = 14 vols + la séance simu = 15 lignes sur la page 156-157
  verifier(z.t.includes('Carnet 5 · page 156-157 · ligne 7') && z.b.length === 1 && z.b[0][1] === 'Clôturer la page 156-157 après ce vol' && z.t.includes('Page 156-157 : 15 lignes / 16') /* v0.90 (R230) : 16 lignes, voir plus haut */, `fiche en lecture : « ${z.t} »`);
  await p.screenshot({ path: join(CAPT, 'v080-fiche-cloturer.png') });
  await p.click('#clo-page'); await p.waitForTimeout(250);
  z = await zone();
  verifier(z.t.includes('Page 156-157 clôturée après ce vol') && z.b[0][1] === 'Annuler la clôture de la page' && z.t.includes('Le vol suivant commencera la page 158-159'), `après le clic : « ${z.t} »`);
  await p.screenshot({ path: join(CAPT, 'v080-fiche-cloturee.png') });
  await fermer();
  verifier(await ligne('f9') === 'Carnet 5 · page 158-159 · ligne 1' && await ligne('f8') === 'Carnet 5 · page 156-157 · ligne 7', `vols suivants sur la page d'après : f9 « ${await ligne('f9')} »`);
  let o = await ordre();
  verifier(o.indexOf('[Fin page 156-157 · carnet 5]') === o.indexOf('f8') - 1 && o.indexOf('f9') === o.indexOf('f8') - 2, `trait « Fin page 156-157 · carnet 5 » entre f9 et f8 (${o.slice(o.indexOf('f9'), o.indexOf('f8') + 1).join(' > ')})`);
  await p.locator('.fin-page').first().scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, -250));
  await p.screenshot({ path: join(CAPT, 'v080-accueil-fin-page.png') });
  // annuler, puis reclôturer
  await ouvrir('f8'); await p.click('#clo-annuler'); await p.waitForTimeout(200);
  z = await zone();
  verifier(z.b[0][1] === 'Clôturer la page 156-157 après ce vol', 'annuler la clôture : le bouton revient');
  await fermer();
  verifier(await ligne('f9') === 'Carnet 5 · page 156-157 · ligne 8' && !(await p.$('.fin-page')), 'annulé : f9 revient sur la page 156-157, plus de trait');
  await ouvrir('f8'); await p.click('#clo-page'); await p.waitForTimeout(200); await fermer();

  console.log('R211 : dernière page du carnet -> clôturer le carnet');
  await ouvrir('f12');
  z = await zone();
  const violet = z.b.find(b => b[0] === 'clo-carnet');
  verifier(z.b.length === 2 && violet && violet[1] === 'Clôturer le carnet 5 après ce vol' && violet[2] === 'rgb(90, 45, 130)' && z.t.includes('Le vol suivant commencera le carnet 6, page 12-13'), `page 158-159 (dernière) : « ${z.t} »`);
  await p.screenshot({ path: join(CAPT, 'v080-fiche-carnet.png') });
  await p.click('#clo-carnet'); await p.waitForTimeout(250);
  z = await zone();
  verifier(z.t.includes('Carnet 5 clôturé après ce vol') && z.b[0][1] === 'Annuler la clôture du carnet', `« ${z.t} »`);
  await fermer();
  verifier(await ligne('f13') === 'Carnet 6 · page 12-13 · ligne 1' && await ligne('f16') === 'Carnet 6 · page 12-13 · ligne 4', `carnet suivant, page 12 : f13 « ${await ligne('f13')} »`);
  await ouvrir('f8'); z = await zone();
  verifier(z.t.includes('Page 156-157 clôturée après ce vol') && !z.b.length, 'page plus ancienne : simple texte « Page 156-157 clôturée après ce vol », sans bouton');
  await fermer();
  await ouvrir('f10'); z = await zone();
  verifier(!z.b.length && z.t === 'Carnet 5 · page 158-159 · ligne 2', 'vol d\'une page clôturée : pas de bouton');
  await fermer();

  console.log('R210 : vol écrit en retard (v0.82 : choisi par sa date, plus limité à la page en cours)');
  await ouvrir('f1'); await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard');
  await choisirApres('f14'); await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250);
  o = await ordre();
  const tard = await p.$eval('.flight[data-id="f1"]', c => [getComputedStyle(c).borderTopColor, (c.querySelector('.fl-tard') || {}).textContent, c.querySelector('.fl-date').textContent]);
  verifier(o.indexOf('f1') === o.indexOf('f14') - 1 && await ligne('f1') === 'Carnet 6 · page 12-13 · ligne 3' && await ligne('f15') === 'Carnet 6 · page 12-13 · ligne 4'
    && tard[0] === 'rgb(200, 101, 15)' && tard[1] === 'Écrit après le vol du 14/11/2026' && tard[2] === '01/11/2026', `placé après f14, ligne 3 de la page en cours, cadre orange, « ${tard[1]} », date ${tard[2]}`);
  verifier(await chiffres() === chiffres0, 'totaux, 3 / 7 / 30 jours, total du haut et CSV identiques');

  console.log('Sauvegarde / restauration du réglage et du champ');
  const r = await p.evaluate(async () => { const s = await import('./js/sauvegarde.js'), e = await import('./js/etat.js');
    const avant = JSON.stringify(e.reglage('carnetPapier'));
    const lu = s.lireSauvegarde(s.texteSauvegarde(s.creerSauvegarde(await e.contenuComplet())));
    await e.restaurer(lu.donnees);
    return { meme: JSON.stringify(e.reglage('carnetPapier')) === avant, fins: e.reglage('carnetPapier').fins.length, papier: e.etat.vols.find(v => v.id === 'f1').papierApres?.id }; });
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForTimeout(300);
  verifier(r.meme && r.fins === 2 && r.papier === 'f14' && await ligne('f13') === 'Carnet 6 · page 12-13 · ligne 1', `restauré : format, page en cours et ${r.fins} clôtures identiques ; vol écrit en retard gardé`);

  console.log('R210 : décocher, puis vol de référence supprimé');
  await ouvrir('f1'); await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard'); await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250);
  o = await ordre();
  verifier(o.at(-1) === 'f1' && await ligne('f1') === null, 'décoché : f1 revient à sa date (avant la page en cours : sans numéro)');
  await ouvrir('f2'); await p.click('#f-edit'); await p.locator('#pa-zone').scrollIntoViewIfNeeded(); await p.click('#pa-tard'); await choisirApres('f15'); await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250);
  await p.evaluate(async () => (await import('./js/etat.js')).supprimerVol('f15'));
  await p.waitForFunction(() => /revient à sa date/.test(document.getElementById('toast').textContent) && !document.getElementById('toast').hidden, null, { timeout: 5000 });
  o = await ordre();
  verifier(o.indexOf('f2') === o.indexOf('f1') - 1 && (await p.textContent('#toast')).includes('02/11/2026'), `vol choisi supprimé : f2 revient à sa date, message « ${(await p.textContent('#toast')).trim()} »`);

  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.80 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
