// v0.90 : R230 la page du carnet papier se clôture toute seule à sa dernière ligne (format INVENTÉ : 12 lignes, doubles pages 12-13 et
// 14-15). 13e vol -> ligne 1 de la page + 2, trait « Fin page » ; clôture à la main à la ligne 9 puis annulée ; dernière page pleine sans
// carnet suivant -> « ! » « Carnet 5 plein », avec carnet suivant -> carnet 6 ; repère importé prioritaire (pas de clôture automatique entre
// deux repères) ; vol avant le premier repère sans numéro ; vols jamais modifiés en base. Vols INVENTÉS. Usage : node tests/navigateur/v090.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-09-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const nom = i => `v${String(i).padStart(2, '0')}`;
const vol = i => ({ id: nom(i), date: i === 0 ? '2026-09-30' : `2026-10-${String(i).padStart(2, '0')}`, hDep: '09:00', hArr: '10:00', mode: 'loc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a1',
  tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [],
  remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H });
const CARNET5 = { n: 5, premiere: 12, derniere: 15, lignes: 12 };
const PAPIER = { carnets: [CARNET5], enCours: { carnet: 5, page: 12, volId: 'v01' }, fins: [], reperes: [] };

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
const accueil = async () => { await p.click('.tabs button[data-v="plus"]'); await p.click('.tabs button[data-v="carnet"]'); await p.waitForTimeout(200); await toutCharger(); };
const ligne = id => p.evaluate(i => { const c = document.querySelector(`.flight[data-id="${i}"] .fl-cp`); return c ? c.textContent : null; }, id);
const trait = id => p.evaluate(i => { const t = document.querySelector(`.fin-page[data-fin="${i}"]`); return t ? t.textContent.trim() : null; }, id);
const ancre = id => p.evaluate(i => { const c = document.querySelector(`.flight[data-id="${i}"]`); return !!(c && c.querySelector('.fl-an')); }, id);
const anom = id => p.evaluate(async i => (await import('./js/ui/anomalies.js')).anomaliesDe(i).map(a => a.texte).join(' | '), id);
const papier = cfg => p.evaluate(async c => { const u = await import('./js/ui/papier.js'); await u.enregistrerPapier({ ...u.cfgPapier(), ...c }); }, cfg);
const volsEnBase = () => p.evaluate(async () => { const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
  const l = await new Promise(ok => { const q = db.transaction('vols').objectStore('vols').getAll(); q.onsuccess = () => ok(q.result); }); db.close(); return JSON.stringify(l.sort((a, b) => a.id.localeCompare(b.id))); });
const ouvrir = async id => { await toutCharger(); await p.locator(`.flight[data-id="${id}"] .fl-route`).scrollIntoViewIfNeeded(); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150); };
const fermer = async () => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(200); };

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, pap]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('reglages').put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    t.objectStore('reglages').put({ cle: 'carnetPapier', valeur: pap });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, Array.from({ length: 12 }, (_, i) => vol(i)), PAPIER]); // v00 (avant la page en cours) à v11
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 90, 'version 0.90 ou suivante');
  await toutCharger();
  verifier(await ligne('v00') === null && await ligne('v11') === 'Carnet 5 · page 12-13 · ligne 11', `vol avant la page en cours : sans numéro ; 11e vol « ${await ligne('v11')} »`);

  console.log('R230 : clôture à la main à la ligne 9, puis annulée');
  await ouvrir('v09'); await p.locator('#clo-zone').scrollIntoViewIfNeeded(); await p.click('#clo-page'); await p.waitForTimeout(300); await fermer(); await accueil();
  verifier(await ligne('v10') === 'Carnet 5 · page 14-15 · ligne 1' && (await trait('v09') || '').startsWith('Fin page 12-13'), `après la ligne 9 : « ${await ligne('v10')} », trait « ${await trait('v09')} »`);
  await ouvrir('v09'); await p.locator('#clo-zone').scrollIntoViewIfNeeded(); await p.click('#clo-annuler'); await p.waitForTimeout(300); await fermer(); await accueil();
  verifier(await ligne('v10') === 'Carnet 5 · page 12-13 · ligne 10' && await trait('v09') === null, 'annulée : le 10e vol revient en ligne 10');
  const base0 = await volsEnBase();

  console.log('R230 : page pleine -> clôture toute seule');
  await p.evaluate(async vs => { const e = await import('./js/etat.js'); for (const v of vs) await e.enregistrerVol(v, { garderDate: true }); }, Array.from({ length: 19 }, (_, i) => vol(i + 12)));
  await p.waitForTimeout(300); await accueil();
  verifier(await ligne('v12') === 'Carnet 5 · page 12-13 · ligne 12' && await ligne('v13') === 'Carnet 5 · page 14-15 · ligne 1' && (await trait('v12') || '').startsWith('Fin page 12-13 · carnet 5'),
    `12e vol en ligne 12 ; 13e vol « ${await ligne('v13')} » ; trait « ${await trait('v12')} »`);
  await ouvrir('v12');
  verifier((await p.textContent('#clo-zone')).includes('Page 12-13 pleine : clôturée toute seule après ce vol'), 'fiche du 12e vol : « Page 12-13 pleine : clôturée toute seule »');
  await fermer();

  console.log('R230 : dernière page pleine, sans carnet suivant -> « ! »');
  verifier(await ligne('v24') === 'Carnet 5 · page 14-15 · ligne 12' && await ligne('v25') === 'Carnet 5 · page 14-15 · ligne 13' && !(await anom('v24')), 'dernière page : 12 lignes ; le 25e vol déborde');
  verifier(await anom('v25') === 'Carnet 5 plein : ajoute le carnet suivant dans Format Carnet Papier' && await ancre('v25') && await ancre('v30'), `« ! » sur les vols en trop : « ${await anom('v25')} »`);
  await ouvrir('v30');
  verifier(await p.isVisible('#clo-carnet') && (await p.textContent('#an-l')).includes('Carnet 5 plein'), 'fiche : « ! » et bouton « Clôturer le carnet 5 après ce vol » toujours là');
  await fermer();

  console.log('R230 : carnet suivant ajouté dans Format Carnet Papier');
  await papier({ carnets: [CARNET5, { n: 6, premiere: 12, derniere: 159, lignes: 12 }] }); await p.waitForTimeout(200); await accueil();
  verifier(await ligne('v25') === 'Carnet 6 · page 12-13 · ligne 1' && (await trait('v24') || '').includes('carnet 5') && !(await anom('v25')) && !(await ancre('v30')),
    `carnet 6 : « ${await ligne('v25')} », trait « ${await trait('v24')} », plus de « ! »`);

  console.log('R230 : repères importés prioritaires');
  await papier({ enCours: null, reperes: [{ carnet: 5, page: 12, volId: 'v01', source: 'import' }, { carnet: 5, page: 14, volId: 'v16', source: 'import' }] }); await p.waitForTimeout(200); await accueil();
  verifier(await ligne('v15') === 'Carnet 5 · page 12-13 · ligne 15' && await trait('v12') === null && await ligne('v16') === 'Carnet 5 · page 14-15 · ligne 1',
    `entre deux repères : pas de clôture toute seule (« ${await ligne('v15')} ») ; le repère commence sa page (« ${await ligne('v16')} »)`);
  verifier(await ligne('v27') === 'Carnet 5 · page 14-15 · ligne 12' && await ligne('v28') === 'Carnet 6 · page 12-13 · ligne 1' && await ligne('v00') === null,
    `après le dernier repère : clôtures toutes seules (« ${await ligne('v28')} ») ; vol avant le premier repère sans numéro`);

  const base1 = await volsEnBase();
  await p.evaluate(async () => (await import('./js/ui/papier.js')).enregistrerPapier({ ...(await import('./js/ui/papier.js')).cfgPapier(), carnets: [{ n: 5, premiere: 12, derniere: 15, lignes: 10 }] }));
  await p.waitForTimeout(200); await accueil();
  verifier(await volsEnBase() === base1 && base1.includes('"v01"') && base0.length < base1.length, 'calcul seulement : aucun vol modifié en base par les clôtures automatiques ni par le format');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.90 : OK');
} finally { await nav.close(); await srv.fermer(); }
