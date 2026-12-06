// v0.95 : R241 croix pour vider « Du » / « Au » ; R242 focus dans le geste lui-même (clavier iPad) pour l'avion et les fenêtres à champ
// texte ; R243 bandeau Annuler / Valider collé en haut pendant le défilement (360 px Chromium, iPad WebKit) ; R244 écart heure locale - UTC
// à côté des codes OACI (fiche et cartes, sur une ligne à 360 px). Vols INVENTÉS ; aucun serveur extérieur. Usage : node tests/navigateur/v095.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-01-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
let n = 0;
const vol = (id, date, dep, arr, x = {}) => ({ id, date, hDep: '09:00', hArr: '10:00', mode: 'loc', dep, arr, escales: [], avionId: 'a1', tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: null,
  tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [],
  attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: ++n, creeLe: H, modifieLe: H, ...x });
const VOLS = [vol('hiver', '2026-01-15', 'LFKJ', 'LFTW'), vol('ete', '2026-07-15', 'LFKJ', 'LFTW'), vol('loin', '2026-03-10', 'FMEE', 'VABB'), vol('inconnu', '2026-03-12', 'LFTW', 'ZZZZ'),
  vol('nov', '2026-11-20', 'LFTW', 'LFML')];

const srv = await serveur();
const pw = playwright();
const bloquees = [], erreurs = [];
const lancer = async (type, opt) => {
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
};
const IPAD = { viewport: { width: 820, height: 1180 }, userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' };

let A = await lancer('chromium', { viewport: { width: 360, height: 740 } });
let p = A.p;
try {
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 95, 'version 0.95 ou suivante');

  console.log('R244 : écart heure locale - UTC (cartes, 360 px)');
  const route = id => p.evaluate(i => { const r = document.querySelector(`.flight[data-id="${i}"] .fl-route`), s = getComputedStyle(r);
    return { t: r.textContent.replace(/\s+/g, ' ').trim(), uneLigne: r.getBoundingClientRect().height < parseFloat(s.lineHeight) * 1.5 }; }, id);
  const h = await route('hiver'), e = await route('ete'), l = await route('loin'), i = await route('inconnu');
  verifier(h.t === 'LFKJ(+1) → LFTW(+1)' && h.uneLigne, `hiver : « ${h.t} », une ligne`);
  verifier(e.t === 'LFKJ(+2) → LFTW(+2)' && e.uneLigne, `été : « ${e.t} », une ligne`);
  verifier(l.t === 'FMEE(+4) → VABB(+5:30)' && l.uneLigne, `autres fuseaux : « ${l.t} »`);
  verifier(i.t === 'LFTW(+1) → ZZZZ', `terrain inconnu : rien (« ${i.t} »)`);
  const couleur = await p.$eval('.flight[data-id="hiver"] .ecart', x => getComputedStyle(x).color);
  verifier(couleur === 'rgb(31, 78, 121)', `petit, bleu foncé (${couleur})`);

  console.log('R244 : fiche');
  await p.click('.flight[data-id="ete"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.waitForTimeout(150);
  const fiche = await p.evaluate(() => [document.getElementById('e-dep').textContent, document.getElementById('e-arr').textContent, document.getElementById('ter-arr-c').textContent]);
  verifier(JSON.stringify(fiche) === '["(+2)","(+2)","LFTW(+2)"]', `départ, arrivée, ligne Arrivée : ${fiche.join(' ')}`);
  await p.click('#f-edit');
  await p.locator('#via-add').scrollIntoViewIfNeeded(); await p.click('#via-add'); await p.fill('#vm-icao', 'FMEE'); await p.dispatchEvent('#vm-icao', 'input'); await p.click('#vm-ok'); await p.waitForTimeout(100);
  await p.fill('#f-arr', 'ZZZZ'); await p.dispatchEvent('#f-arr', 'input'); await p.waitForTimeout(100);
  const f2 = await p.evaluate(() => [document.querySelector('#via-list .ter-t b').textContent, document.getElementById('e-arr').textContent]);
  verifier(f2[0] === 'FMEE(+4)' && f2[1] === '', `terrain intermédiaire « ${f2[0]} » ; arrivée inconnue : rien`);
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.click('#cancel').catch(() => {}); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(150);

  console.log('R241 : croix de « Du » / « Au »');
  await p.click('#q-open'); await p.waitForTimeout(150);
  verifier(await p.isHidden('[data-px="p-du"]') && await p.isHidden('[data-px="p-au"]'), 'champs vides : pas de croix');
  await p.fill('#p-du', '01/11/26'); await p.dispatchEvent('#p-du', 'input'); await p.fill('#p-au', '30/11/26'); await p.dispatchEvent('#p-au', 'input'); await p.waitForTimeout(400);
  const n1 = await p.$$eval('#list .flight', x => x.length);
  verifier(await p.isVisible('[data-px="p-du"]') && await p.isVisible('[data-px="p-au"]') && n1 === 1, `champs remplis : croix visibles, ${n1} vol`);
  await p.evaluate(() => document.activeElement && document.activeElement.blur());
  await p.click('[data-px="p-au"]'); await p.waitForTimeout(400);
  const apres = await p.evaluate(() => ({ au: document.getElementById('p-au').value, croix: document.querySelector('[data-px="p-au"]').hidden, actif: document.activeElement && document.activeElement.id, n: document.querySelectorAll('#list .flight').length }));
  verifier(apres.au === '' && apres.croix && apres.actif !== 'p-au' && apres.n === 1, `appui sur la croix de « Au » : vidé, croix cachée, pas de clavier (actif : ${apres.actif || 'aucun'}), liste à jour`);
  await p.click('[data-px="p-du"]'); await p.waitForTimeout(400);
  verifier(await p.inputValue('#p-du') === '' && (await p.$$eval('#list .flight', x => x.length)) === VOLS.length, 'croix de « Du » : vidé, tous les vols');
  await p.click('#q-open');

  console.log('R243 : bandeau collé en haut (360 px)');
  const bandeau = async (pg, nom) => {
    await pg.click('.flight[data-id="nov"] .fl-route'); await pg.waitForSelector('#v-saisie:not([hidden])'); await pg.click('#f-edit');
    await pg.fill('#f-rem', `BANDEAU ${nom}`);
    await pg.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await pg.waitForTimeout(300);
    const r = await pg.evaluate(() => { const b = document.getElementById('f-ok').getBoundingClientRect(), x = document.getElementById('cancel').getBoundingClientRect(); return { y: scrollY, ok: Math.round(b.top), x: Math.round(x.top), h: innerHeight }; });
    verifier(r.y > 300 && r.ok >= 0 && r.ok < 80 && r.x >= 0 && r.x < 80, `${nom} : défilé de ${r.y} px, croix et coche toujours en haut (${r.x} / ${r.ok} px)`);
    await pg.click('#f-ok'); await pg.waitForSelector('#v-carnet:not([hidden])'); await pg.waitForTimeout(250);
    const rem = await pg.evaluate(async () => (await import('./js/etat.js')).etat.vols.find(v => v.id === 'nov').remarques);
    verifier(rem === `BANDEAU ${nom}`, `${nom} : Valider (en bas de la fiche) enregistre`);
  };
  await bandeau(p, '360 px');
  verifier((await p.getAttribute('meta[name="viewport"]', 'content')).includes('interactive-widget=resizes-content'), 'Android : la page se règle sur le clavier (bandeau visible clavier ouvert)');
  await A.nav.close();

  console.log('R242 / R243 : iPad (WebKit)');
  A = await lancer('webkit', IPAD); p = A.p;
  await p.click('.flight[data-id="nov"] .fl-route'); await p.waitForSelector('#v-saisie:not([hidden])'); await p.click('#f-edit');
  // le focus doit être donné PENDANT l'appui : on appuie et on lit le champ actif dans la même tâche
  const geste = (bouton, champ) => p.evaluate(([b, c]) => { document.activeElement && document.activeElement.blur(); document.querySelector(b).click(); const a = document.activeElement && document.activeElement.id; return a === c ? 'ok' : a || 'aucun'; }, [bouton, champ]);
  const fermerModal = sel => p.evaluate(s => { document.querySelector(s).hidden = true; }, sel);
  verifier(await geste('#ac-cur', 'ac-q') === 'ok', 'appui sur Avion : champ de recherche actif dans le geste (clavier iPad)');
  await geste('#ac-cur', 'x');
  verifier(await geste('#via-add', 'vm-icao') === 'ok', 'terrain intermédiaire : champ du code actif dans le geste'); await fermerModal('#via-modal');
  verifier(await geste('#p-add', 'pm-nom') === 'ok', 'nouvelle personne : champ du nom actif dans le geste'); await fermerModal('#p-modal');
  verifier(await geste('#tg-add', 'pm2-v') === 'ok', 'nouvelle étiquette : champ actif dans le geste'); await fermerModal('#tg-modal');
  verifier(await geste('#ie-add', 'ie-nom') === 'ok', 'instructeur / examinateur : champ du nom actif dans le geste');
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForTimeout(200); if (await p.isVisible('#v-saisie')) { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); }
  await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(200);
  await bandeau(p, 'iPad');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v0.95 : OK');
} finally { await A.nav.close().catch(() => {}); await srv.fermer(); }
