// v0.77 : R207 nuit = de 30 min après le coucher du Soleil jusqu'à 30 min avant son lever (règle française), pour le calcul
// automatique d'un vol NEUF ; les vols enregistrés ne sont jamais recalculés (ouverture, validation). PDF EASA, CSV et totaux inchangés.
// Terrain INVENTÉ « LFXA » (terrain du pilote) aux coordonnées publiques de LFTW ; carnet inventé ; aucun serveur extérieur.
// Usage : node tests/navigateur/v077.mjs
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
const PERSO = { LFXA: { nom: 'TERRAIN ESSAI', lat: 43.757, lon: 4.416, tz: 'Europe/Paris', pays: 'FR' } };
// vol enregistré le même soir avec la nuit de l'ancienne règle (0h18, 1 att. jour) : jamais recalculé
const VOLS = [{ id: 'ancien', date: '2026-11-28', hDep: '16:00', hArr: '17:00', mode: 'utc', dep: 'LFXA', arr: 'LFXA', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null,
  tempsSE: null, tempsME: 60, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0,
  compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 18, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H }];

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
const sansDate = j => { const a = JSON.parse(j); a[1] = a[1].split('\n').map(l => l.replace(/;[^;]*$/, '')).join('\n'); return JSON.stringify(a); };
const lire = () => p.evaluate(() => ({ nuit: document.getElementById('c-nuit').value, arr: `${document.getElementById('s-attJour').textContent}/${document.getElementById('s-attNuit').textContent}` }));
const volNeuf = async (date, t0, t1) => {
  await p.click('#fab'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  if (await p.getAttribute('#tz-utc', 'aria-pressed') !== 'true') await p.click('#tz-utc');
  await p.fill('#f-date', date); await p.dispatchEvent('#f-date', 'change');
  await p.fill('#f-dep', 'LFXA'); await p.dispatchEvent('#f-dep', 'input'); await p.fill('#f-arr', 'LFXA'); await p.dispatchEvent('#f-arr', 'input');
  await p.fill('#f-t0', ''); await p.type('#f-t0', t0); await p.fill('#f-t1', ''); await p.type('#f-t1', t1); await p.waitForTimeout(200);
  return lire();
};
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); };

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, perso]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'terrainsPerso', valeur: perso });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, VOLS, PERSO]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 77, 'version 0.77 ou suivante');
  const easa0 = await carnetEASA();

  console.log('R207 : règle de nuit (coucher + 30 min / lever − 30 min)');
  const r = await p.evaluate(async () => { const n = await import('./js/nuit.js'), lat = 43.757, lon = 4.416;
    let t = Date.parse('2026-11-28T15:30:00Z'); while (n.hauteurSoleil(t, lat, lon) >= -0.833) t += 60000;
    let u = Date.parse('2026-11-28T15:30:00Z'); while (!n.estNuit(u, lat, lon)) u += 60000;
    let m = Date.parse('2026-11-29T05:00:00Z'); while (n.estNuit(m, lat, lon)) m += 60000;
    let l = m; while (n.hauteurSoleil(l, lat, lon) < -0.833) l += 60000;
    const h = x => new Date(x).toISOString().slice(11, 16); return { coucher: h(t), nuit: h(u), finNuit: h(m), lever: h(l) }; });
  verifier(r.coucher === '16:08' && r.nuit === '16:38', `LFXA (coordonnées de LFTW) le 28/11/2026 : coucher ${r.coucher} UTC -> nuit dès ${r.nuit} UTC`);
  verifier(Date.parse(`2026-11-29T${r.lever}:00Z`) - Date.parse(`2026-11-29T${r.finNuit}:00Z`) === 30 * 60000, `matin du 29/11 : lever ${r.lever} UTC, nuit jusqu'à ${r.finNuit} UTC (lever − 30 min)`);

  console.log('Vol neuf LFXA -> LFXA, 28/11/2026, 16h00 -> 17h00 UTC');
  let l = await volNeuf('2026-11-28', '1600', '1700');
  verifier(l.nuit === '0h24' && l.arr === '0/1', `nuit 16h38 -> 17h00 = 22 min -> ${l.nuit} (R160) ; atterrissage d'arrivée de nuit (${l.arr})`);
  await p.locator('#c-nuit').scrollIntoViewIfNeeded(); await p.screenshot({ path: join(CAPT, 'v077-vol-soir.png') });
  await fermer();
  console.log('Vol neuf du matin, 29/11/2026');
  l = await volNeuf('2026-11-29', '0600', '0700');
  const attendu = Math.ceil((Date.parse(`2026-11-29T${r.finNuit}:00Z`) - Date.parse('2026-11-29T06:00:00Z')) / 60000 / 6) * 6;
  const nuitMin = await p.evaluate(async () => (await import('./js/temps.js')).lireDuree(document.getElementById('c-nuit').value));
  verifier(Math.abs(nuitMin - attendu) <= 6 && nuitMin > 0 && l.arr === '1/0', `06h00 -> 07h00 UTC : nuit jusqu'à ${r.finNuit} (lever − 30 min) : ${l.nuit} ; atterrissage de jour (${l.arr})`);
  await fermer();

  console.log('Vol enregistré : jamais recalculé');
  await p.click('.flight[data-id="ancien"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.nuit === '0h18' && l.arr === '1/0', `ouvert : nuit ${l.nuit}, atterrissages ${l.arr} (valeurs enregistrées)`);
  await p.click('#f-edit'); await p.waitForTimeout(150);
  l = await lire(); verifier(l.nuit === '0h18' && l.arr === '1/0', `en modification : rien de recalculé (${l.nuit}, ${l.arr})`);
  await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250);
  const v = await p.evaluate(async () => { const x = (await import('./js/etat.js')).etat.vols.find(y => y.id === 'ancien'); return [x.tempsNuit, x.attJour, x.attNuit]; });
  verifier(JSON.stringify(v) === '[18,1,0]', `validé : toujours 0h18, 1 att. jour (${v.join(' / ')})`);

  verifier(sansDate(await carnetEASA()) === sansDate(easa0), 'PDF EASA, CSV et totaux inchangés');
  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.77 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); srv.fermer();
}
