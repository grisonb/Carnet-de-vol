// v0.81 : R213 doubles pages (page en cours impaire de la v0.80 ramenée au pair, « 42-43 ») ; R214 importer les repères du passé
// (fichier INVENTÉ choisi sur le téléphone : résumé, non trouvés, Annuler n'applique rien, Importer, page trouvée par rang dans le
// jour, page dont le 1er vol est une simu absente, report tardif appliqué, vol déjà marqué identique gardé, réimport sans doublon,
// petite ligne « Carnet X · page N-N+1 · ligne L » sur l'accueil ; totaux / 3-7-30 jours / CSV identiques).
// Vols et repères INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v081.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2019-01-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, hDep, x = {}) => ({ id, date, hDep, hArr: `${String(Number(hDep.slice(0, 2)) + 1).padStart(2, '0')}${hDep.slice(2)}`, mode: 'utc', dep: 'LFTW', arr: 'LFTH', escales: [],
  avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: 60, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n,
  creeLe: H, modifieLe: H, ...x });
const VOLS = [vol('x1a', '2019-03-01', '08:00'), vol('x1b', '2019-03-01', '11:00'), vol('x1c', '2019-03-01', '15:00'), vol('x2a', '2019-03-02', '09:00'),
  vol('x5a', '2019-03-05', '09:00'), vol('x5b', '2019-03-05', '13:00'), vol('x8a', '2019-03-08', '09:00'), vol('x9a', '2019-03-09', '09:00'),
  vol('t1', '2018-12-24', '10:00', { hArr: '11:36', tempsTotal: 96, tempsME: 96, tempsCdB: 96 }), vol('t2', '2018-12-20', '10:00', { papierApres: { id: 'x5a', le: '2019-01-01T00:00:00Z' } })];
// fichier de repères INVENTÉ
const FICHIER = { format: 'reperes-carnet-papier-v1', carnets: [
  { carnet: 4, premierePage: 12, dernierePage: 159, lignes: 12, pages: [
    { page: 40, premierVol: { date: '2019-03-01', rangDansLeJour: 2 } },
    { page: 42, premierVol: { date: '2019-03-05', rangDansLeJour: 1, simu: true, indice: 'séance simu' } },
    { page: 44, premierVol: { date: '2019-03-07', indice: 'page sans vol connu' } }] },
  { carnet: 5, premierePage: 12, dernierePage: 159, lignes: 12, pageEnCours: 12, pages: [{ page: 12, premierVol: { date: '2019-03-08' } }] }],
reportsTardifs: [
  { vol: { date: '2018-12-24', immat: 'F-XZZA', duree: '1:36' }, apres: { date: '2019-03-02' }, carnet: 4, page: 40 },
  { vol: { date: '2018-12-20' }, apres: { date: '2019-03-05', rangDansLeJour: 1 } },
  { vol: { date: '2018-11-11', immat: 'F-XZZA' }, apres: { date: '2019-03-08' } }] };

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
const chiffres = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js');
  const csv = s.texteTableur(e.etat.vols, e.etat.avions, e.listeDesCompteurs()).split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n');
  return JSON.stringify([t.calculerTotaux(e.etat.vols, e.etat.avions, '2026-12-31'), csv, [3, 7, 30].map(j => t.heuresDerniersJours(e.etat.vols, j, '2019-03-10')), document.getElementById('h-total').textContent]); });
const ligne = id => p.evaluate(i => { const c = document.querySelector(`.flight[data-id="${i}"] .fl-cp`); return c ? c.textContent : null; }, id);
const etatPapier = () => p.evaluate(async () => { const e = await import('./js/etat.js'); return { r: e.reglage('carnetPapier'), pa: Object.fromEntries(e.etat.vols.filter(v => v.papierApres).map(v => [v.id, v.papierApres.id])) }; });
const ouvrirFormat = async () => { await p.click('.tabs button[data-v="plus"]'); await p.click('#pl-papier'); await p.waitForSelector('#cpf-l'); };
const choisirFichier = async () => {
  const [ch] = await Promise.all([p.waitForEvent('filechooser'), p.click('#cpf-imp')]);
  await ch.setFiles({ name: 'mes-reperes.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(FICHIER)) });
  await p.waitForSelector('#ri-res');
};

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    // page en cours saisie en v0.80 avec un numéro IMPAIR (43) : ramenée au numéro de gauche (42)
    t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: { enCours: { carnet: 5, page: 43, volId: 'x8a' }, fins: [] } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 81, 'version 0.81 ou suivante');
  const chiffres0 = await chiffres();

  console.log('R213 : page en cours impaire de la v0.80 ramenée au pair');
  verifier(await ligne('x8a') === 'Carnet 5 · page 42-43 · ligne 1' && await ligne('x9a') === 'Carnet 5 · page 42-43 · ligne 2', `accueil : « ${await ligne('x8a')} »`);
  await ouvrirFormat();
  verifier(await p.inputValue('#cpf-p') === '42' && (await p.textContent('#cpf-pd')).includes('42-43'), `Format Carnet Papier : page ${await p.inputValue('#cpf-p')} (${await p.textContent('#cpf-pd')})`);

  console.log('R214 : importer des repères (fichier inventé)');
  await choisirFichier();
  const res = (await p.textContent('#ri-res')).replace(/\s+/g, ' ');
  const nt = await p.$$eval('#ri-nt li', l => l.map(x => x.textContent));
  verifier(res.includes('3 pages trouvées, 2 reports tardifs trouvés, 2 non trouvés') && res.includes('séance de simulateur') && res.includes('Page en cours : carnet 5, page 12-13'), `résumé : « ${res.trim()} »`);
  verifier(nt.length === 2 && nt[0].includes('07/03/2019') && nt[0].includes('page sans vol connu') && nt[1].includes('11/11/2018'), `non trouvés : ${nt.join(' | ')}`);
  await p.screenshot({ path: join(CAPT, 'v081-resume-import.png'), fullPage: true });
  const avant = await etatPapier();
  await p.click('#ri-no'); await p.waitForSelector('#cpf-l');
  verifier(JSON.stringify(await etatPapier()) === JSON.stringify(avant), 'Annuler : rien n\'est appliqué');
  await choisirFichier(); await p.click('#ri-ok'); await p.waitForSelector('#cpf-l'); await p.waitForTimeout(250);
  let e = await etatPapier();
  verifier(e.r.reperes.length === 3 && JSON.stringify(e.r.enCours) === '{"carnet":5,"page":12,"volId":"x8a"}' && e.pa.t1 === 'x2a' && e.pa.t2 === 'x5a',
    `importé : 3 débuts de page, page en cours 5 / 12, report tardif du 24/12/2018 après le 02/03/2019, vol déjà marqué gardé`);
  verifier((await p.textContent('#ou-c')).includes('3 débuts de page importés'), 'Format Carnet Papier : « 3 débuts de page importés »');
  await p.click('#ou-x'); await p.click('.tabs button[data-v="carnet"]'); await p.waitForTimeout(250);
  const L = {}; for (const id of ['x1a', 'x1b', 'x1c', 'x2a', 't1', 'x5a', 't2', 'x5b', 'x8a', 'x9a']) L[id] = await ligne(id);
  verifier(L.x1a === null && L.x1b === 'Carnet 4 · page 40-41 · ligne 1' && L.x1c === 'Carnet 4 · page 40-41 · ligne 2' && L.x2a === 'Carnet 4 · page 40-41 · ligne 3' && L.t1 === 'Carnet 4 · page 40-41 · ligne 4',
    `page 40-41 : 1er vol trouvé par rang dans le jour ; report tardif à sa place (${L.x1b} … ${L.t1})`);
  verifier(L.x5a === 'Carnet 4 · page 42-43 · ligne 1' && L.t2 === 'Carnet 4 · page 42-43 · ligne 2' && L.x5b === 'Carnet 4 · page 42-43 · ligne 3' && L.x8a === 'Carnet 5 · page 12-13 · ligne 1',
    `page 42-43 (1er vol = simu absente : commence au vol suivant) ; carnet 5 page 12-13 (${L.x5a} ; ${L.x8a})`);
  await p.locator('.flight[data-id="x1b"]').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(CAPT, 'v081-accueil-reperes.png') });

  console.log('Réimport du même fichier : pas de doublon');
  await ouvrirFormat(); await choisirFichier();
  verifier((await p.textContent('#ri-res')).includes('2 reports tardifs trouvés') && (await p.textContent('#ri-res')).includes('2 vol(s) déjà marqué(s)'), 'réimport : les reports déjà appliqués sont reconnus « identiques »');
  await p.click('#ri-ok'); await p.waitForSelector('#cpf-l'); await p.waitForTimeout(200);
  e = await etatPapier();
  verifier(e.r.reperes.length === 3 && Object.keys(e.pa).length === 2, `toujours 3 débuts de page et 2 vols marqués (${e.r.reperes.length} / ${Object.keys(e.pa).length})`);
  await p.click('#ou-x'); await p.click('.tabs button[data-v="carnet"]'); await p.waitForTimeout(200);
  verifier(await chiffres() === chiffres0, 'totaux, 3 / 7 / 30 jours, total du haut et CSV identiques');

  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.81 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
