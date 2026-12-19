// v0.73 : R187 bandeau du vol arrondi (carte flottante, rien au-dessus pendant le défilement) ; R188 terrain sous Appr / Att. Jour /
// Att. Nuit ; R189 / R190 ordre des zones de la fiche ; R191 / R192 IDO et repas (fiche, fenêtre Détachement, barème, liste, PDF, plancher
// 0 €, reprise, synchro A -> B sur FAUX NAS v5, sauvegarde, ancienne sauvegarde) ; 360 / 393 px ; PDF EASA, CSV, totaux inchangés.
// Carnet INVENTÉ, barème 2025 = bulletin intégré (public). Usage : node tests/navigateur/v073.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE, adresseNasTest } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2025-10-01T08:00:00Z', LE = '2025-11-01T08:00:00Z';
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: '', indicatif: '', equipage: 'MP', moteurs: 'ME', moteur: 'T',
  surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const vol = (id, date, dep, arr, h, champs = {}) => ({ id, date, hDep: h, hArr: `${String(+h.slice(0, 2) + 1).padStart(2, '0')}${h.slice(2)}`, mode: 'utc', dep, arr, escales: [], avionId: 'a1',
  tempsTotal: 60, tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '', missions: [],
  remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie',
  ordre: Date.parse(`${date}T${h}Z`), creeLe: H, modifieLe: H, ...champs });
const VOLS = [
  vol('a1', '2025-11-17', 'LFTW', 'LFTH', '07:00'), vol('a2', '2025-11-17', 'LFTH', 'LFPB', '10:00'),
  vol('b1', '2025-11-18', 'LFPB', 'LFRN', '07:00'), vol('b2', '2025-11-18', 'LFRN', 'LFTW', '12:00'),
  vol('c1', '2025-12-03', 'LFTW', 'LFTH', '07:00'),
  vol('d1', '2025-07-06', 'LFTW', 'LEMD', '07:00'), vol('d2', '2025-07-09', 'LEMD', 'LFTW', '07:00'),
  // J.1 / J.2 déjà saisis (v0.72) : sans IDO ni repas enregistrés
  vol('x1', '2025-06-02', 'LFTW', 'LFML', '07:00', { frais: { type: 'j1', le: LE } }), vol('x2', '2025-06-03', 'LFML', 'LFTW', '07:00', { frais: { type: 'j2', le: LE } }),
];

// ---------- Faux NAS v5 (synchro) ----------
const srv = await serveur();
const nas = { mdp: 'mot-de-passe-essai-70', rev: 0, el: new Map() };
const faux = createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), action = u.searchParams.get('action');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Carnet-Cle, X-Carnet-Empreinte', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const morceaux = [];
  req.on('data', m => morceaux.push(m));
  req.on('end', () => {
    const corps = Buffer.concat(morceaux);
    const json = (o, code = 200) => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(code === 200 ? o : { ...o, code })); };
    if (req.headers['x-carnet-cle'] !== nas.mdp) return json({ erreur: 'mot-de-passe' }, 401);
    if (action === 'test') return json({ ok: true, copies: 0, cle: 'carnet', version: 5 });
    if (action === 'envoyer') return json({ ok: true, id: 'x', vols: 0, taille: corps.length, verification: 'empreinte' });
    if (action === 'liste') return json({ copies: [] });
    if (action === 'vols-liste') return json({ vols: [] });
    if (action === 'synchro-etat') return json({ ok: true, rev: nas.rev, nombres: {} });
    if (action === 'synchro-recevoir') {
      const depuis = Number(u.searchParams.get('depuis')), limite = Number(u.searchParams.get('limite'));
      const tous = [...nas.el.entries()].filter(([, e]) => e.rev > depuis).sort((a, b) => a[1].rev - b[1].rev);
      const page = tous.slice(0, limite).map(([cle, e]) => ({ magasin: cle.split('/')[0], id: cle.slice(cle.indexOf('/') + 1), ...e }));
      const suite = tous.length > limite;
      return json({ ok: true, rev: nas.rev, elements: page, suite, jusqua: suite ? page.at(-1).rev : nas.rev });
    }
    if (action === 'synchro-envoyer') {
      const b = JSON.parse(corps.toString()), acceptees = [], deja = [], conflits = [];
      for (const m of b.modifications) {
        const cle = `${m.magasin}/${m.id}`, a = nas.el.get(cle), revA = a ? a.rev : 0, donnees = m.supprime ? null : m.donnees;
        if (a && !!a.supprime === !!m.supprime && JSON.stringify(a.donnees) === JSON.stringify(donnees)) { deja.push({ magasin: m.magasin, id: m.id, rev: revA }); continue; }
        if (m.base !== revA) { conflits.push({ magasin: m.magasin, id: m.id, rev: revA }); continue; }
        nas.rev++; nas.el.set(cle, { rev: nas.rev, supprime: !!m.supprime, donnees, appareil: b.appareil, le: new Date().toISOString() });
        acceptees.push({ magasin: m.magasin, id: m.id, rev: nas.rev });
      }
      return json({ ok: true, rev: nas.rev, acceptees, deja, conflits });
    }
    return json({ erreur: 'action' }, 400);
  });
});
await new Promise(ok => faux.listen(0, '127.0.0.1', ok));
const ADRESSE_NAS = `http://127.0.0.1:${faux.address().port}/carnet-api/`;

const { chromium } = playwright();
const nav = await chromium.launch();
const bloquees = [], erreurs = [];
async function appareil(nom) {
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  p.on('pageerror', e => erreurs.push(`${nom} : ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control|access control/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  return { p, ctx };
}
const fini = (p, sel) => p.waitForFunction(s => { const e = document.querySelector(s); return e && e.textContent.trim() && !/en cours|Envoi :|Réception :|prêt \?/.test(e.textContent); }, sel, { timeout: 60000 });
const onglet = (p, v) => p.click(`.tabs button[data-v="${v}"]`);
async function rejoindre(p, role) {
  await onglet(p, 'plus'); await p.click('#pl-sync'); await p.click('#sy-nas'); await adresseNasTest(p, ADRESSE_NAS); await p.fill('#nas-mdp', nas.mdp); await p.click('#nas-ok'); await p.waitForTimeout(400); await p.click('#ou-x');
  await p.click('#pl-sync');
  if (role === 'ref') { await p.click('#sy-ref'); await p.click('#sr-ok'); await fini(p, '#sr-res'); } else { await p.click('#sy-mod'); await p.click('#sc-ok'); await fini(p, '#sc-res'); }
  await p.click('#ou-x'); await onglet(p, 'carnet');
}
const actualiser = async p => { await onglet(p, 'carnet'); await p.click('#rafraichir'); await p.waitForFunction(() => !document.getElementById('rafraichir').classList.contains('tourne'), null, { timeout: 30000 }); await p.waitForTimeout(400); };
const remplir = async (p, vols) => {
  await p.evaluate(async ([avs, vs]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols'], 'readwrite'); for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, vols]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
};
const ouvrir = async (p, id) => { await onglet(p, 'carnet'); await p.click(`.flight[data-id="${id}"] .fl-route`); await p.waitForSelector('#v-saisie:not([hidden])'); };
const fermer = async p => { if (await p.isVisible('#v-saisie')) await p.click('#cancel'); await p.waitForSelector('#v-carnet:not([hidden])'); };
const valider = async p => { await p.click('#f-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(250); };
const cocher = async (p, id, t) => { await ouvrir(p, id); await p.click(`#fe-zone [data-fe="${t}"]`); await p.waitForTimeout(150); await valider(p); };
const lignes = p => p.evaluate(async () => Object.fromEntries((await import('./js/ui/frais.js')).lignesActuelles().map(x => [x.id, { m: x.montant, nIdo: x.nIdo, nRepas: x.nRepas }])));
const eur = c => (c / 100).toFixed(2).replace('.', ',');
const annee = async (p, a) => { await onglet(p, 'plus'); await p.click('#pl-frais'); await p.waitForSelector('#fr-l'); await p.click(`#fr-l [data-an="${a}"]`); await p.waitForSelector('#fa-l'); };
const carnetEASA = p => p.evaluate(async () => { const e = await import('./js/etat.js'), t = await import('./js/totaux.js'), s = await import('./js/sauvegarde.js'), d = await import('./js/pdf.js');
  const v = [...e.etat.vols].reverse(); return JSON.stringify([t.calculerTotaux(v, e.etat.avions, '2026-12-31'), s.texteTableur(v, e.etat.avions, e.listeDesCompteurs()), d.paginer(v, e.etat.avions).map(x => [x.totalPage, x.cumul])]); });

try {
  const A = await appareil('A'); await remplir(A.p, VOLS);
  const p = A.p, easa0 = await carnetEASA(p);
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))((await p.evaluate(async () => (await import('./js/version.js')).VERSION))) >= 73, 'version 0.73 ou suivante');

  console.log('R189 / R190 : ordre des zones de la fiche');
  await ouvrir(p, 'a1');
  const ordre = await p.$$eval('#v-saisie > .sec', l => l.map(s => (s.querySelector('h3, .tr-tete h3') || {}).textContent || '').filter(Boolean));
  const i = n => ordre.findIndex(t => t.toUpperCase() === n);
  verifier(i('MISSION') >= 0 && i('REMARQUES') === i('MISSION') + 1 && i('TRACE DU VOL') === i('MISSION') + 2 && i("FRAIS D'ESCALE") === i('MISSION') + 3 && i('TEMPS DU CARNET') === i('MISSION') + 5 && i('CARNET PAPIER') === i('MISSION') + 4, // v0.79 : « Carnet papier » avant « Temps du carnet »
    `Mission, Remarques, Trace du vol, Frais d'escale, Temps du carnet (${ordre.join(' · ')})`);

  console.log('R188 : terrain sous les compteurs d\'atterrissage');
  const ter = async () => [await p.textContent('#ter-arr-c')]; // v0.75 (R200) : le code est dans le titre de la ligne « Arrivée »
  verifier(JSON.stringify(await ter()) === '["LFTH(+1)"]' /* v0.95 (R244) : écart heure locale - UTC à la date du vol après le code */, `« LFTH » sous (v0.74 : sans « à ») Appr, Att. Jour et Att. Nuit (${(await ter()).join(' / ')})`);
  await p.click('#f-edit'); await p.fill('#f-arr', 'LFXB'); await p.dispatchEvent('#f-arr', 'input'); await p.waitForTimeout(100);
  verifier(JSON.stringify(await ter()) === '["LFXB(+1)"]' /* v0.95 (R244) : écart heure locale - UTC à la date du vol après le code */, 'arrivée changée : « LFXB(+1) »');
  await p.fill('#f-arr', ''); await p.dispatchEvent('#f-arr', 'input'); await p.waitForTimeout(100);
  verifier(JSON.stringify(await ter()) === '["—"]', 'arrivée vide : « — »');
  await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])');

  console.log('R187 : bandeau arrondi qui flotte');
  for (const largeur of [360, 393]) {
    await p.setViewportSize({ width: largeur, height: 852 }); await ouvrir(p, 'a1');
    for (const y of [400, 1200, 99999]) {
      await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(150);
      const b = await p.evaluate(() => { const h = document.querySelector('#v-saisie .formhead'), s = getComputedStyle(h), r = h.getBoundingClientRect(), a = getComputedStyle(h, '::before');
        return { top: r.top, rayon: parseFloat(s.borderTopLeftRadius), fond: s.backgroundColor, trait: a.backgroundColor, l: r.width, fondPage: getComputedStyle(document.body).backgroundColor, x: r.left }; });
      // rien entre le haut de l'écran et la carte : les pixels au-dessus de la carte ont tous la couleur du fond
      const png = (await p.screenshot({ clip: { x: 0, y: 0, width: largeur, height: Math.max(1, Math.floor(b.top) - 1) } })).toString('base64');
      const autre = await p.evaluate(async ([b64, fond]) => {
        const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height).data, [r, v, bl] = fond.match(/\d+/g).map(Number); let n = 0;
        for (let k = 0; k < d.length; k += 4) if (Math.abs(d[k] - r) + Math.abs(d[k + 1] - v) + Math.abs(d[k + 2] - bl) > 24) n++;
        return n;
      }, [png, b.fondPage]);
      verifier(b.top >= 6 && b.top <= 12 && b.rayon >= 12 && b.fond === 'rgb(255, 255, 255)' && b.trait === 'rgb(31, 78, 121)' && autre === 0,
        `${largeur} px, défilé à ${y} : carte blanche arrondie (${b.rayon} px) à ${Math.round(b.top)} px du haut, trait bleu, rien de visible au-dessus`);
    }
    await p.evaluate(() => scrollTo(0, 700)); await p.screenshot({ path: join(CAPT, `v073-bandeau-${largeur}.png`) });
    await fermer(p);
  }
  await p.setViewportSize({ width: 393, height: 852 });

  console.log('Reprise d\'une ligne v0.72 : IDO cochée, 0 repas');
  let l = await lignes(p);
  verifier(l['j2|2025-06-02'] && l['j2|2025-06-02'].nIdo === 1 && l['j2|2025-06-02'].nRepas === 0 && eur(l['j2|2025-06-02'].m) === '211,00', `J.1 / J.2 déjà saisi : 1 IDO, 0 repas = ${eur(l['j2|2025-06-02'].m)} €`);

  console.log('R191 / R192 : J.1 / J.2 France 2025, 1 IDO, 1 repas');
  await ouvrir(p, 'a1'); await p.click('#fe-zone [data-fe="j1"]'); await p.waitForTimeout(150);
  const ir = await p.evaluate(() => ({ vis: !document.getElementById('fe-ir').hidden, ido: document.getElementById('fe-ido').getAttribute('aria-checked'), idoVis: !document.getElementById('fe-ido').hidden,
    rep: document.getElementById('fe-rep').textContent, sous: document.getElementById('fe-pays-z').compareDocumentPosition(document.getElementById('fe-ir')) & Node.DOCUMENT_POSITION_FOLLOWING }));
  verifier(ir.vis && ir.idoVis && ir.ido === 'true' && ir.rep === '0' && ir.sous, 'J.1 : IDO cochée d\'office et Repas 0, sur une ligne sous « Pays de la nuit »');
  await p.click('#fe-rep-p'); await p.waitForTimeout(100);
  verifier(await p.textContent('#fe-rep') === '1' && await p.isVisible('#f-ok'), 'Repas + : 1, bouton Valider');
  for (const largeur of [360, 393]) { await p.setViewportSize({ width: largeur, height: 852 }); await p.locator('#fe-zone').scrollIntoViewIfNeeded();
    verifier(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${largeur} px : zone Frais d'escale lisible`); await p.screenshot({ path: join(CAPT, `v073-fiche-j1-${largeur}.png`) }); }
  await p.setViewportSize({ width: 393, height: 852 });
  await valider(p);
  l = await lignes(p);
  verifier(eur(l['j2|2025-11-17'].m) === '191,00', `261,00 − 50,00 − 20,00 = ${eur(l['j2|2025-11-17'].m)} €`);
  await ouvrir(p, 'b2');
  verifier(await p.isHidden('#fe-ido') && await p.isVisible('#fe-sans-ido') && (await p.textContent('#fe-sans-ido')) === 'pas d\'IDO (pas de nuit)' && await p.textContent('#fe-rep') === '0', 'J.2 : « pas d\'IDO (pas de nuit) » et Repas seul');
  await fermer(p);
  await ouvrir(p, 'a2'); verifier(await p.textContent('#fe-rep') === '1', 'Repas de la journée : le même sur l\'autre vol du 17');
  await p.click('#fe-ido'); await p.waitForTimeout(100); verifier(await p.isVisible('#f-ok'), 'IDO décochée : bouton Valider');
  await valider(p);
  l = await lignes(p); verifier(eur(l['j2|2025-11-17'].m) === '241,00', `IDO décochée : ${eur(l['j2|2025-11-17'].m)} €`);
  // Fermer abandonne
  await ouvrir(p, 'a2'); await p.click('#fe-rep-p'); await fermer(p);
  l = await lignes(p); verifier(eur(l['j2|2025-11-17'].m) === '241,00', 'Repas changé puis Fermer : rien d\'enregistré');

  console.log('Vol journée 2025 : 2 repas, puis 5 repas');
  await cocher(p, 'c1', 'journee');
  await ouvrir(p, 'c1'); await p.click('#fe-rep-p'); await p.click('#fe-rep-p'); await p.waitForTimeout(100);
  verifier(await p.isVisible('#fe-sans-ido') && (await p.textContent('#fe-info')).includes('après IDO et repas : 47,00'), `vol journée : « ${await p.textContent('#fe-info')} »`);
  await valider(p);
  l = await lignes(p); verifier(eur(l['journee|2025-12-03'].m) === '47,00', `87,00 − 2 × 20,00 = ${eur(l['journee|2025-12-03'].m)} €`);
  await ouvrir(p, 'c1'); for (let k = 0; k < 3; k++) await p.click('#fe-rep-p'); await valider(p);
  l = await lignes(p); verifier(l['journee|2025-12-03'].m === 0 && l['journee|2025-12-03'].nRepas === 5, '5 repas : 0,00 € (jamais sous 0)');
  await ouvrir(p, 'c1'); for (let k = 0; k < 3; k++) await p.click('#fe-rep-m'); await valider(p); // de nouveau 2 repas

  console.log('Détachement 3 nuits Euro-Europe 2025, une IDO décochée, 1 repas');
  await ouvrir(p, 'd1'); await p.click('#fe-zone [data-fe="detachement"]'); await p.waitForSelector('#dt-modal:not([hidden])');
  await p.fill('#dt-du', '2025-07-06'); await p.dispatchEvent('#dt-du', 'change'); await p.fill('#dt-au', '2025-07-09'); await p.dispatchEvent('#dt-au', 'change');
  await p.fill('#dt-pays', 'espagne'); await p.dispatchEvent('#dt-pays', 'change'); await p.waitForTimeout(100);
  const nuits = () => p.$$eval('#dt-nuits .dt-nuit', l => l.map(n => [n.querySelector('[data-ido]').getAttribute('aria-checked'), n.querySelector('output').textContent].join('/')));
  // v0.75 (R198) : 2 repas par jour par défaut ; on les remet à 0 pour garder le calcul de la v0.73
  verifier(JSON.stringify(await nuits()) === '["true/2","true/2","true/2"]', 'chaque nuit : IDO cochée, 2 repas (v0.75)');
  // v0.78 (R209) : le 09 (jour du retour) est affiché avec ses 2 repas, sans nuit ni IDO : remis à 0 aussi
  verifier(await p.textContent('#dt-nuits [data-retour="2025-07-09"] output') === '2' && !(await p.$('#dt-nuits [data-retour] [data-ido]')), 'jour du retour 09/07 : 2 repas, pas de nuit ni d\'IDO');
  for (const d of ['2025-07-06', '2025-07-07', '2025-07-08', '2025-07-09']) for (let k = 0; k < 2; k++) await p.click(`#dt-nuits [data-rep="${d}"][data-d="-1"]`);
  verifier(JSON.stringify(await nuits()) === '["true/0","true/0","true/0"]', 'repas remis à 0 (jamais sous 0)');
  await p.click('#dt-nuits [data-ido="2025-07-07"]'); await p.click('#dt-nuits [data-rep="2025-07-08"][data-d="1"]'); await p.waitForTimeout(100);
  verifier(JSON.stringify(await nuits()) === '["true/0","false/0","true/1"]' && (await p.textContent('#dt-montant')).replace(/\s/g, ' ') === '489,00 €',
    `(1 + 1 + 1,5) × 174,00 − 2 × 50,00 − 1 × 20,00 = ${await p.textContent('#dt-montant')}`);
  verifier((await p.textContent('#dt-ret')).includes('− 2 IDO × 50,00 €') && (await p.textContent('#dt-ret')).includes('− 1 repas × 20,00 €'), 'retenues détaillées dans la fenêtre');
  for (const largeur of [360, 393]) { await p.setViewportSize({ width: largeur, height: 852 }); await p.waitForTimeout(100);
    const m = await p.evaluate(() => ({ deborde: document.documentElement.scrollWidth > innerWidth, sort: [...document.querySelectorAll('#dt-nuits .dt-nuit')].some(n => n.getBoundingClientRect().right > innerWidth - 8 || n.scrollWidth > n.clientWidth + 1) }));
    verifier(!m.deborde && !m.sort, `${largeur} px : nuits avec pays, IDO et Repas lisibles`); await p.screenshot({ path: join(CAPT, `v073-detachement-${largeur}.png`) }); }
  await p.setViewportSize({ width: 393, height: 852 });
  await p.click('#dt-ok'); await p.waitForTimeout(300); await fermer(p);
  const idDet = await p.evaluate(async () => (await import('./js/ui/frais.js')).lignesActuelles().find(x => x.type === 'detachement').id);
  l = await lignes(p); verifier(eur(l[idDet].m) === '489,00', `détachement : ${eur(l[idDet].m)} €`);

  console.log('Barème : IDO à 55,00');
  await annee(p, '2025');
  const bar = await p.evaluate(() => [...document.querySelectorAll('.fb .fb-j label')].map(x => x.textContent.trim()));
  verifier(bar[1].startsWith('IDO (par nuit)') && bar[2].startsWith('Repas (par repas)') && await p.inputValue('#fb-ido') === '50,00' && await p.inputValue('#fb-repas') === '20,00' && await p.isVisible('#fb-ido'),
    `sous « Vol journée » : « IDO (par nuit) » 50,00 et « Repas (par repas) » 20,00 (${bar.join(' / ')})`);
  await p.fill('#fb-ido', '55,00'); await p.click('#fb-ok'); await p.waitForTimeout(300);
  l = await lignes(p);
  verifier(eur(l[idDet].m) === '479,00' && eur(l['j2|2025-06-02'].m) === '206,00', `recalcul : détachement ${eur(l[idDet].m)} €, J.1 / J.2 ${eur(l['j2|2025-06-02'].m)} €`);
  const calc = await p.$$eval(`#fa-l [data-ligne="${idDet}"] .fr-calc > div`, l => l.map(d => [d.className, d.textContent.replace(/ /g, ' ')]));
  verifier(JSON.stringify(calc) === JSON.stringify([['base', 'frais des nuits (1 + 1 + 1,5) × 174,00 = 609,00 €'], ['moins', '− 2 IDO × 55,00 €'], ['moins', '− 1 repas × 20,00 €'], ['total', '= 479,00 €']])
    && await p.$eval(`#fa-l [data-ligne="${idDet}"] .fr-calc .moins`, e => getComputedStyle(e).color) === 'rgb(178, 59, 46)', 'liste : calcul détaillé, retenues en rouge');
  const cj = await p.$$eval('#fa-l [data-ligne="journee|2025-12-03"] .fr-calc > div', l => l.map(d => d.textContent.replace(/ /g, ' ')));
  verifier(JSON.stringify(cj) === JSON.stringify(['frais ½ journée 87,00 €', '− 2 repas × 20,00 €', '= 47,00 €']), `vol journée : ${cj.join(' / ')}`);
  for (const largeur of [360, 393]) { await p.setViewportSize({ width: largeur, height: 852 }); await p.waitForTimeout(100);
    verifier(!(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)), `${largeur} px : barème et liste lisibles`); await p.screenshot({ path: join(CAPT, `v073-annee-${largeur}.png`), fullPage: true }); }
  await p.setViewportSize({ width: 393, height: 852 });
  const tot = (await p.textContent('#fa-tot')).replace(/\s/g, ' ');
  await p.click('#ou-x');

  console.log('PDF : calcul détaillé, résumé et total');
  const m = await p.evaluate(async () => (await import('./js/ui/frais.js')).modelePdf('2025'));
  const somme = l2 => Object.values(l2).reduce((s, x) => s + x.m, 0);
  const tous = await p.evaluate(async () => { const f = await import('./js/frais.js'), u = await import('./js/ui/frais.js'); return f.anneeFrais(u.lignesActuelles(), 2025).total; });
  verifier(m.resume.at(-1)[2].replace(/\s/g, ' ') === tot && tous === somme(Object.fromEntries(Object.entries(await lignes(p)).filter(([k]) => !k.includes('2026')))), `total de l'année avec les retenues : ${tot} (liste = PDF)`);
  const pd = m.lignes.find(x => x.titre.startsWith('06/07/2025 · Détachement'));
  verifier(pd && pd.calc.map(c => c.k).join(',') === 'base,moins,moins,total' && pd.calc[3].t.includes('479,00') && pd.detail.includes('07/07 Espagne (sans IDO)'), 'PDF : frais, − IDO, − repas, total ; nuit sans IDO notée');
  const pdf = await p.evaluate(async () => { const f = await import('./js/ui/frais.js'), d = f.dessinerPdf(window.jspdf.jsPDF, f.modelePdf('2025')), s = d.output();
    return { pages: d.getNumberOfPages(), ido: s.includes('- 2 IDO \xd7 55,00 \x80'), rouge: /0\.698 0\.231 0\.18[0-9]* rg/.test(s), bareme: s.includes('IDO 55,00 \x80 par nuit') }; });
  verifier(pdf.pages >= 1 && pdf.ido && pdf.rouge && pdf.bareme, `PDF dessiné (${pdf.pages} page(s)) : « - 2 IDO × 55,00 € » en rouge, barème avec l'IDO`);

  console.log('Synchro A -> B, sauvegarde, ancienne sauvegarde');
  const vue = async X => JSON.stringify(Object.entries(await lignes(X.p)).sort());
  const refA = await vue(A);
  await rejoindre(p, 'ref'); await actualiser(p);
  const B = await appareil('B'); await rejoindre(B.p, 'mod');
  verifier(await vue(B) === refA, 'B : mêmes montants (IDO, repas, détachement et barème reçus)');
  await ouvrir(B.p, 'c1'); verifier(await B.p.textContent('#fe-rep') === '2', 'B : 2 repas sur le vol journée'); await fermer(B.p);
  const json = await p.evaluate(async () => { const e = await import('./js/etat.js'), s = await import('./js/sauvegarde.js'); return JSON.stringify(s.creerSauvegarde(await e.contenuComplet())); });
  const C = await appareil('C');
  const restaurer = async f => { await onglet(C.p, 'plus'); await C.p.click('#pl-restore');
    const [ch] = await Promise.all([C.p.waitForEvent('filechooser'), C.p.click('#rs-fichier')]); await ch.setFiles(f); await C.p.waitForSelector('#rs-ok'); await C.p.click('#rs-ok'); await C.p.waitForTimeout(900); await onglet(C.p, 'carnet'); };
  const f1 = join(CAPT, 'v073-sauvegarde.json'); writeFileSync(f1, json); await restaurer(f1);
  verifier(await vue(C) === refA, 'C restauré : mêmes montants');
  const vieux = JSON.parse(json); vieux.versionApp = '0.72';
  vieux.reglages = vieux.reglages.filter(x => !x.cle.startsWith('fraisjour-')).map(x => (x.cle.startsWith('detachement-') ? { ...x, valeur: (({ sansIdo, repas, ...r }) => r)(x.valeur) } : x.cle.startsWith('bareme-') ? { ...x, valeur: (({ ido, repas, ...r }) => r)(x.valeur) } : x));
  const f2 = join(CAPT, 'v073-ancienne.json'); writeFileSync(f2, JSON.stringify(vieux)); await restaurer(f2);
  const lc = await lignes(C.p);
  verifier(eur(lc[idDet].m) === '299,00' && eur(lc['j2|2025-11-17'].m) === '211,00' && eur(lc['journee|2025-12-03'].m) === '87,00', 'ancienne sauvegarde : IDO cochées, 0 repas (v0.75 : détachement jamais touché -> 2 repas par jour, v0.78 : jour du retour compris), 50,00 € (299,00 / 211,00 / 87,00)');

  verifier(await carnetEASA(p) === easa0, 'PDF EASA, CSV et totaux d\'heures inchangés');
  verifier(!bloquees.length, 'aucun appel hors de cet ordinateur' + (bloquees.length ? ' : ' + [...new Set(bloquees)].slice(0, 5).join(' ') : ''));
  verifier(!erreurs.length, 'aucune erreur JavaScript' + (erreurs.length ? ' : ' + erreurs.slice(0, 5).join(' | ') : ''));
  console.log('\nv0.73 réussie.');
} catch (err) {
  console.error(err.message); if (erreurs.length) console.error('Erreurs JS :', erreurs.slice(0, 5).join(' | '));
  process.exitCode = 1;
} finally {
  await nav.close(); faux.closeAllConnections?.(); faux.close(); srv.fermer();
}
