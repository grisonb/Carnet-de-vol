// v0.84 : R217 détachements enregistrés avant la v0.78 : jour de retour ajouté une seule fois. Zone euro 01 -> 15 aux repas jamais
// modifiés (jour de retour, 2 repas, −40,00 €, nuits / IDO / indemnités inchangés) ; repas modifiés (0 ce jour-là, montant inchangé) ;
// zone Monde ; détachement v0.78 non touché ; message unique (liste repliable, OK) ; deuxième lancement : rien ne change.
// Détachements INVENTÉS ; barèmes officiels intégrés (publics) ; aucun serveur extérieur. Usage : node tests/navigateur/v084.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2025-06-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const VOLS = [{ id: 'v1', date: '2025-07-03', hDep: '10:00', hArr: '10:45', mode: 'utc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 45, tempsMP: null, tempsSE: null, tempsME: 45,
  tempsCdB: 45, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H }];
// format d'avant la v0.78 (ni auInclus ni repasDefaut) ; dD : créé en v0.78 (auInclus)
const DETS = {
  dA: { id: 'dA', du: '2025-07-01', au: '2025-07-15', pays: 'France', nuits: {}, le: '2025-07-01T10:00:00Z' },
  dB: { id: 'dB', du: '2025-08-01', au: '2025-08-15', pays: 'France', nuits: {}, sansIdo: { '2025-08-04': true }, repas: { '2025-08-03': 1, '2025-08-05': 2 }, le: '2025-08-01T10:00:00Z' },
  dC: { id: 'dC', du: '2025-09-01', au: '2025-09-10', pays: 'Canada', nuits: {}, le: '2025-09-01T10:00:00Z' },
  dD: { id: 'dD', du: '2025-10-01', au: '2025-10-05', pays: 'France', nuits: {}, sansIdo: {}, repas: {}, repasDefaut: 2, auInclus: true, le: '2025-10-01T10:00:00Z' },
};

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
const carnet = () => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js');
  return JSON.stringify([t.calculerTotaux(e.etat.vols, e.etat.avions, '2026-12-31'), s.texteTableur(e.etat.vols, e.etat.avions, e.listeDesCompteurs()).split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n')]); });
// lignes de détachement : avec les détachements donnés (avant) ou ceux du carnet (après)
const lignes = dets => p.evaluate(async ds => { const f = await import('./js/ui/frais.js'), fr = await import('./js/frais.js');
  const d = f.donneesFrais(), l = fr.lignesFrais(ds ? { ...d, detachements: ds } : d).filter(x => x.type === 'detachement');
  return Object.fromEntries(l.map(x => [x.detachementId, { brut: x.brut, montant: x.montant, nIdo: x.nIdo, nRepas: x.nRepas, nuits: x.nuits.length, jours: x.jours, termes: JSON.stringify(x.nuits.map(n => [n.date, n.pays, n.ido])) }])); }, dets);
const dets = () => p.evaluate(async () => { const e = await import('./js/etat.js'); return Object.fromEntries(Object.entries(e.etat.reglages).filter(([k]) => k.startsWith('detachement-')).map(([k, v]) => [k.slice(12), v])); });

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, ds]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    for (const d of Object.values(ds)) t.objectStore('reglages').put({ cle: `detachement-${d.id}`, valeur: d, modifieLe: d.le });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, DETS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 84, 'version 0.84 ou suivante');

  console.log('R217 : message unique au premier lancement');
  await p.waitForSelector('#jr-txt', { timeout: 8000 });
  const txt = (await p.textContent('#jr-txt')).replace(/\s/g, ' ');
  verifier(txt === '3 détachements enregistrés avant la v0.78 ont reçu leur jour de retour. Écart total : −80,00 €', `« ${txt} »`);
  verifier(!(await p.$eval('#jr-det', d => d.open)), 'liste repliée');
  await p.click('#jr-det summary');
  const li = await p.$$eval('#jr-det li', l => l.map(x => [x.dataset.jr, x.textContent.replace(/\s/g, ' ')]));
  verifier(JSON.stringify(li) === JSON.stringify([['dA', '01/07/2025 → 15/07/2025−40,00 €'], ['dB', '01/08/2025 → 15/08/2025 0,00 €'.replace(' 0,00', '0,00')], ['dC', '01/09/2025 → 10/09/2025−40,00 €']]),
    `liste dépliée : ${li.map(x => x[1]).join(' | ')}`);
  await p.screenshot({ path: join(CAPT, 'v084-message.png') });
  await p.click('#jr-ok');
  verifier(await p.isHidden('#outil'), 'OK : message fermé');

  console.log('R217 : détachements corrigés');
  const d1 = await dets();
  verifier(d1.dA.auInclus === true && d1.dA.jourRetourAjoute && JSON.stringify(d1.dA.repas) === '{}' && d1.dA.le === DETS.dA.le, 'euro, repas jamais modifiés : jour de retour ajouté, marqué corrigé, aucun repas saisi (2 par défaut)');
  verifier(d1.dB.auInclus === true && JSON.stringify(d1.dB.repas) === '{"2025-08-03":1,"2025-08-05":2,"2025-08-15":0}' && JSON.stringify(d1.dB.sansIdo) === '{"2025-08-04":true}', 'repas modifiés à la main : 0 repas le jour du retour, le reste intact');
  verifier(d1.dC.auInclus === true && d1.dC.jourRetourAjoute, 'zone Monde : corrigé');
  verifier(JSON.stringify(d1.dD) === JSON.stringify(DETS.dD), 'détachement créé en v0.78 : pas touché');
  const avant = await lignes(Object.values(DETS)), apres = await lignes(null);
  const meme = id => ['brut', 'nIdo', 'nuits', 'jours', 'termes'].every(k => avant[id][k] === apres[id][k]);
  verifier(meme('dA') && apres.dA.montant === 122300 && avant.dA.montant === 126300 && apres.dA.nRepas === avant.dA.nRepas + 2 && apres.dA.nIdo === 14 && apres.dA.nuits === 14,
    `euro 01 -> 15 : 14 nuits, 14 IDO, indemnités inchangées (brut ${apres.dA.brut}) ; repas ${avant.dA.nRepas} -> ${apres.dA.nRepas} ; 1 263,00 -> 1 223,00 € (−40,00 €)`);
  verifier(meme('dB') && apres.dB.montant === avant.dB.montant && apres.dB.nRepas === avant.dB.nRepas, `repas modifiés : montant inchangé (${apres.dB.montant}), nuits / IDO inchangés`);
  verifier(meme('dC') && apres.dC.montant === avant.dC.montant - 4000, `Monde : indemnités inchangées (brut ${apres.dC.brut}, ${apres.dC.jours} jours), −40,00 €`);
  verifier(JSON.stringify(apres.dD) === JSON.stringify(avant.dD), 'v0.78 : montant inchangé');

  console.log('R217 : fenêtre du détachement : jour de retour');
  const retour = async id => { await p.evaluate(async i => { const f = await import('./js/ui/frais.js'), e = await import('./js/etat.js'); f.ouvrirDetachement(e.etat.reglages[`detachement-${i}`]); }, id);
    await p.waitForSelector('#dt-modal:not([hidden])'); await p.waitForTimeout(100);
    const r = await p.evaluate(() => { const x = document.querySelector('#dt-nuits [data-retour]'); return { n: document.querySelectorAll('#dt-nuits .dt-nuit').length, t: x && x.textContent.replace(/\s+/g, ' ').trim().slice(0, 15), r: x && x.querySelector('output').textContent, ido: x && !!x.querySelector('[data-ido]'), pays: x && !!x.querySelector('.pays-in'), m: document.getElementById('dt-montant').textContent.replace(/\s/g, ' ') }; });
    await p.click('#dt-no'); await p.waitForTimeout(100);
    return r; };
  let r = await retour('dA');
  verifier(r.n === 14 && r.t === 'Retour le 15/07' && r.r === '2' && !r.ido && !r.pays && r.m === '1 223,00 €', `euro : 14 nuits + « ${r.t} » 2 repas, sans nuit ni IDO ni pays ; ${r.m}`);
  r = await retour('dB');
  verifier(r.t === 'Retour le 15/08' && r.r === '0', `repas modifiés : « ${r.t} » 0 repas`);
  r = await retour('dC');
  verifier(r.n === 9 && r.t === 'Retour le 10/09' && r.r === '2', `Monde : 9 nuits + « ${r.t} » 2 repas`);
  const c0 = await carnet();

  console.log('R217 : deuxième lancement : rien ne change, pas de message');
  await p.reload(); await p.waitForSelector('body[data-pret="1"]'); await p.waitForTimeout(3500);
  const d2 = await dets();
  verifier(await p.isHidden('#outil') && JSON.stringify(d2) === JSON.stringify(d1), 'aucun message ; détachements identiques (pas de seconde correction)');
  verifier(await carnet() === c0, 'totaux et CSV identiques');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.84 : OK');
} finally { await nav.close(); await srv.fermer(); }
