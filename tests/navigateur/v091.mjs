// v0.91 : R231 trait « Fin page N-N+1 · carnet C » à CHAQUE changement de page (repère importé, clôture à la main, clôture toute seule) ;
// « Fin carnet C » au changement de carnet ; trait puis titre du mois quand ils tombent au même endroit ; aucun trait au milieu d'une page.
// Vols, format et repères INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v091.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-09-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const nom = i => `v${String(i).padStart(2, '0')}`;
// v00 27/09 (avant le premier repère), v01 28/09, v02 29/09, v03 30/09, puis v04 au 01/10 … v22 au 19/10
const date = i => (i <= 3 ? `2026-09-${27 + i}` : `2026-10-${String(i - 3).padStart(2, '0')}`);
const vol = i => ({ id: nom(i), date: date(i), hDep: '09:00', hArr: '10:00', mode: 'loc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null,
  tempsME: null, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 },
  etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: i + 1, creeLe: H, modifieLe: H });
const PAPIER = { carnets: [{ n: 4, premiere: 12, derniere: 15, lignes: 12 }, { n: 5, premiere: 12, derniere: 159, lignes: 12 }], enCours: null,
  // repères importés : v01 carnet 4 page 12 ; v04 page 14 (changement de page, au changement de mois) ; v07 carnet 5 page 12 (changement de carnet)
  reperes: [{ carnet: 4, page: 12, volId: 'v01', source: 'import' }, { carnet: 4, page: 14, volId: 'v04', source: 'import' }, { carnet: 5, page: 12, volId: 'v07', source: 'import' }],
  fins: [{ apres: 'v20', type: 'page', le: H }] }; // clôture à la main après v20 (ligne 2 de la page 14-15)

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
const toutCharger = async () => { for (let k = 0; k < 4; k++) { await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(120); } await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(100); };
const ligne = id => p.evaluate(i => { const c = document.querySelector(`.flight[data-id="${i}"] .fl-cp`); return c ? c.textContent : null; }, id);

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, pap]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: pap });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, Array.from({ length: 23 }, (_, i) => vol(i)), PAPIER]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 91, 'version 0.91 ou suivante');
  await toutCharger();
  const traits = await p.$$eval('#list .fin-page', l => Object.fromEntries(l.map(t => [t.dataset.fin, t.textContent.trim()])));
  console.log('  traits :', JSON.stringify(traits));

  console.log('R231 : un trait à chaque changement de page');
  verifier(await ligne('v03') === 'Carnet 4 · page 12-13 · ligne 3' && await ligne('v04') === 'Carnet 4 · page 14-15 · ligne 1' && traits.v03 === 'Fin page 12-13 · carnet 4',
    `repère importé (page 14-15 au 01/10) : trait « ${traits.v03} »`);
  verifier(await ligne('v07') === 'Carnet 5 · page 12-13 · ligne 1' && traits.v06 === 'Fin carnet 4', `repère importé au carnet 5 : « ${traits.v06} »`);
  verifier(await ligne('v18') === 'Carnet 5 · page 12-13 · ligne 12' && await ligne('v19') === 'Carnet 5 · page 14-15 · ligne 1' && traits.v18 === 'Fin page 12-13 · carnet 5',
    `clôture toute seule (ligne 12) : « ${traits.v18} »`);
  verifier(await ligne('v21') === 'Carnet 5 · page 16-17 · ligne 1' && traits.v20 === 'Fin page 14-15 · carnet 5', `clôture à la main : « ${traits.v20} »`);
  verifier(JSON.stringify(Object.keys(traits).sort()) === '["v03","v06","v18","v20"]', 'aucun trait au milieu d\'une page (ni avant le premier repère)');

  console.log('R231 : trait et titre du mois au même endroit');
  const ordre = await p.evaluate(() => { const c = document.querySelector('.flight[data-id="v03"]').closest('.flrow') || document.querySelector('.flight[data-id="v03"]');
    const a = c.previousElementSibling, b = a && a.previousElementSibling, z = b && b.previousElementSibling;
    return [b && (b.className + ':' + b.textContent.trim()), a && (a.className + ':' + a.textContent.trim()), z && z.querySelector && (z.querySelector('.flight') || z).dataset.id]; });
  verifier(/^fin-page/.test(ordre[0]) && /^month/.test(ordre[1]) && /SEPTEMBRE 2026/i.test(ordre[1]) && ordre[2] === 'v04',
    `entre le 01/10 et le 30/09 : vol du 01/10, trait, puis « ${ordre[1].split(':')[1]} », puis le vol du 30/09`);

  console.log('R231 : fiche du dernier vol d\'une page de repère');
  await p.locator('.flight[data-id="v03"] .fl-route').scrollIntoViewIfNeeded(); await p.click('.flight[data-id="v03"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])');
  verifier((await p.textContent('#clo-zone')).includes('Fin de la page 12-13 (repère importé)'), 'fiche : « Fin de la page 12-13 (repère importé) »');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.91 : OK');
} finally { await nav.close(); await srv.fermer(); }
