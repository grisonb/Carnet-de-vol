// v1.01 (R253) : vols envoyés par la « Fiche de suivi de vol » (iPad) : même NAS, même dépôt, même format carnet-vol-npf v2,
// champs FACULTATIFS source / regles / fonction / approches / mission. Brouillon : IFR + Temps IFR = temps bloc, VFR, CdB, Inst.,
// 0 / 1 / 2 approches, mission connue / nouvelle (rien de créé avant Valider), copilote connu / inconnu, avion par son nom ;
// provenance dans le bandeau et la liste ; vol NPF-Q400 sans ces champs inchangé ; mise à jour du même id.
// FAUX NAS local ; vols, avions, personnes et missions INVENTÉS ; aucune adresse extérieure. Usage : node tests/navigateur/v101.mjs
import { createServer } from 'node:http';
import { serveur, playwright, verifier, fermerFiche } from './outils.mjs';

const MDP_NAS = 'mot-de-passe-essai-nas';
const H = '2026-01-01T00:00:00Z';
const C0 = { largCdbDash: 0, largInstrCdbDash: 0, largCopiDash: 0, largCopiCL: 0, ecopages: 0, amerrCL: 0, amerrSEP: 0, largPara: 0 };
const AVIONS = [{ id: 'a73', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400 MR', constructeur: 'ESSAI', nom: 'M73', indicatif: '', equipage: 'MP',
  moteurs: 'ME', moteur: 'T', surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', hexAdsb: '', creeLe: H, modifieLe: H }];
const ANCIEN = { id: 'v-ancien', date: '2025-06-01', hDep: '09:00', hArr: '10:00', mode: 'utc', dep: 'LFTW', arr: 'LFML', escales: [], avionId: 'a73', tempsTotal: 60,
  tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 60, tempsCopi: 0, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', nomInstructeur: '', nomExaminateur: '',
  missions: ['TRANSPORT ESSAI'], remarques: '', feux: 0, compteurs: { ...C0 }, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, regleIFR: false,
  tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H };
const v2 = (id, x = {}) => ({ format: 'carnet-vol-npf', version: 2, id, exporteLe: '2026-11-07T10:00:00Z', date: '2025-08-14', blocDepart: '09:00',
  blocArrivee: '11:00', nomAvion: 'M73', depart: 'LFMN', arrivee: 'LFMN', ...x });
const FICHE = { source: 'fiche-suivi-vol' };
const A = v2('fs-a', { ...FICHE, regles: 'IFR', fonction: 'CDB', approches: 2, mission: ' transport  essai ', copilote: 'ZZK' });
const B = v2('fs-b', { ...FICHE, date: '2025-08-15', regles: 'VFR', fonction: 'INST', approches: 0, mission: 'NOUVELLE MISSION ESSAI', copilote: 'ZZQ' });
const C = v2('fs-c', { ...FICHE, date: '2025-08-16', fonction: 'CDB', approches: 1, escales: [{ oaci: 'LFKB', atterrissages: ['2025-08-16T09:30Z'] }] });
const N = v2('npf-n', { date: '2025-08-17', copilote: 'ZZK' });                                      // NPF-Q400 : aucun champ nouveau

const nas = { vols: new Map([A, B, C, N].map(v => [v.id, v])), retraits: [] };
const srv = await serveur();
const fauxNas = createServer((req, res) => {
  const u = new URL(req.url, 'http://x'), action = u.searchParams.get('action');
  const cors = { 'Access-Control-Allow-Origin': srv.origine, 'Access-Control-Allow-Headers': 'Content-Type, X-Carnet-Cle, X-Carnet-Empreinte',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const json = d => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  req.on('data', () => {});
  req.on('end', () => {
    if (req.headers['x-carnet-cle'] !== MDP_NAS) return json({ erreur: 'mot-de-passe', code: 401 });
    if (action === 'vols-liste') return json({ vols: [...nas.vols.values()] });
    if (action === 'vol-retirer') { const id = u.searchParams.get('id'); nas.retraits.push(id); return json({ ok: true, retire: nas.vols.delete(id) }); }
    if (action === 'envoyer') return json({ ok: true, vols: 0, taille: 0 });
    json({ erreur: 'action', code: 400 });
  });
});
await new Promise(ok => fauxNas.listen(0, '127.0.0.1', ok));
const ADRESSE_NAS = `http://127.0.0.1:${fauxNas.address().port}/carnet-api/`;

const { chromium } = playwright();
const nav = await chromium.launch();
const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR',
  timezoneId: 'Europe/Paris', serviceWorkers: 'block' });
const bloquees = [], erreurs = [];
await ctx.route('**/*', r => { if (new URL(r.request().url()).hostname === '127.0.0.1') return r.continue(); bloquees.push(r.request().url()); return r.abort(); });
await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
const p = await ctx.newPage();
p.on('pageerror', e => erreurs.push(e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control/.test(m.text())) erreurs.push(m.text()); });
const tout = m => p.evaluate(async m => { const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
  const l = await new Promise(ok => { const r = db.transaction(m).objectStore(m).getAll(); r.onsuccess = () => ok(r.result); }); db.close(); return l; }, m);
const ouvrir = async id => { await p.click('#npf-bandeau'); await p.waitForSelector('#npf-l'); await p.click(`#npf-l [data-npf="${id}"]`); };
const fiche = () => p.evaluate(() => ({
  titre: document.getElementById('f-title').textContent, txt: document.getElementById('npf-txt').textContent,
  ifr: document.getElementById('f-ifr').getAttribute('aria-checked'), cIfr: document.getElementById('c-ifr').value, bloc: document.getElementById('f-bloc').textContent,
  fn: document.querySelector('#f-fn [aria-pressed="true"]')?.dataset.r, appr: document.getElementById('t-approches').textContent,
  lignes: [...document.querySelectorAll('#ml input')].map(i => i.value), copi: document.getElementById('f-copi').value,
  add: document.getElementById('npf-copi-add').hidden ? '' : document.getElementById('npf-copi-add').textContent,
  ac: document.getElementById('ac-reg').textContent + ' ' + document.getElementById('ac-sub').textContent }));
const valider = async () => { await p.click('#f-ok'); if (await p.isVisible('#tv-ok')) await p.click('#tv-ok'); await p.waitForSelector('#v-carnet:not([hidden])'); await p.waitForTimeout(500); };
const missionsApp = () => p.evaluate(async () => { const { etat } = await import('./js/etat.js'); const { missionsConnues } = await import('./js/missions.js');
  return missionsConnues([...etat.vols].reverse()); });

try {
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([avs, vs, adr, mdp]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'personnes', 'reglages'], 'readwrite');
    for (const a of avs) t.objectStore('avions').put(a); for (const v of vs) t.objectStore('vols').put(v);
    t.objectStore('personnes').put({ id: 'p-zzk', tri: 'ZZK', prenom: '', nom: 'ESSAI', creeLe: '2026-01-01T00:00:00Z', modifieLe: '2026-01-01T00:00:00Z' });
    const g = t.objectStore('reglages'); g.put({ cle: 'nasAdresse', valeur: adr }); g.put({ cle: 'nasMotDePasse', valeur: mdp }); g.put({ cle: 'nasAuto', valeur: false });
    g.put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, [ANCIEN], ADRESSE_NAS, MDP_NAS]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await p.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 101, 'version 1.01 ou suivante');
  await p.waitForFunction(() => document.getElementById('npf-bandeau').textContent.startsWith('4 vols'), null, { timeout: 10000 });

  console.log('Bandeau et liste : provenance');
  const bandeau = await p.textContent('#npf-bandeau');
  verifier(bandeau.includes('NPF-Q400 et la fiche de suivi'), `bandeau : « ${bandeau.trim()} »`);
  await p.click('#npf-bandeau'); await p.waitForSelector('#npf-l');
  const lignes = await p.$$eval('#npf-l .npfv', l => l.map(b => ({ id: b.dataset.npf, prov: b.querySelector('.npf-prov')?.textContent || '', mi: b.querySelector('.npf-mi')?.textContent || '' })));
  const li = id => lignes.find(l => l.id === id) || {};
  verifier(li('fs-a').prov === 'Fiche de suivi de vol' && li('fs-b').prov === 'Fiche de suivi de vol' && li('fs-c').prov === 'Fiche de suivi de vol',
    'vols de la fiche : « Fiche de suivi de vol » dans la liste');
  verifier(li('npf-n').prov === '' && li('npf-n').mi === '', 'vol NPF-Q400 : pas de provenance ni de mission (comme avant)');
  verifier(li('fs-a').mi === 'transport essai' && li('fs-b').mi === 'NOUVELLE MISSION ESSAI', `mission affichée : « ${li('fs-a').mi} », « ${li('fs-b').mi} »`);
  await p.click('#ou-x');

  console.log('A : IFR, CdB, 2 approches, mission connue (autre casse), copilote connu, avion par son nom');
  await ouvrir('fs-a'); await p.waitForSelector('#v-saisie:not([hidden])');
  let f = await fiche();
  verifier(f.titre === 'Vol de la fiche de suivi à vérifier' && f.txt.startsWith('Vol envoyé par la fiche de suivi de vol'), `titre « ${f.titre} », « ${f.txt.slice(0, 45)}… »`);
  verifier(f.ifr === 'true' && f.cIfr === f.bloc && f.cIfr === '2h00', `IFR : Temps IFR = temps bloc (${f.cIfr} / ${f.bloc})`);
  verifier(f.fn === 'cdb' && f.appr === '2', `fonction CdB, ${f.appr} approches`);
  verifier(f.lignes.join() === 'TRANSPORT ESSAI' && !f.txt.includes('nouvelle mission'),
    `mission connue envoyée « transport  essai » : écrite comme dans mes missions (« ${f.lignes[0]} »), pas proposée comme nouvelle`);
  verifier(f.copi === 'ZZK' && f.add === '' && f.ac.includes('M73') && f.ac.includes('F-XZZA'), `copilote ZZK connu ; avion trouvé par son nom (${f.ac.trim()})`);
  verifier((await tout('vols')).length === 1, '  rien d\'enregistré avant Valider');
  await valider();
  let va = (await tout('vols')).find(v => v.npfId === 'fs-a');
  verifier(va && va.regleIFR === true && va.tempsIFR === 120 && va.fonction === 'cdb' && va.approches === 2 && va.nomCopi === 'ZZK' && va.avionId === 'a73'
    && va.missions.join() === 'TRANSPORT ESSAI', `Valider : IFR 120 min, CdB, 2 appr., copi ZZK, M73 (${JSON.stringify(va && va.missions)})`);
  verifier(nas.retraits.includes('fs-a'), '  retiré du NAS');

  console.log('B : VFR, Inst., 0 approche, nouvelle mission, copilote inconnu');
  const missionsAvant = await missionsApp();
  await ouvrir('fs-b'); await p.waitForSelector('#v-saisie:not([hidden])');
  f = await fiche();
  verifier(f.ifr === 'false' && f.cIfr === '0h00', `VFR : Temps IFR vide (${f.cIfr})`);
  verifier(f.fn === 'inst' && f.appr === '0', `fonction Inst., ${f.appr} approche`);
  verifier(f.lignes.join() === 'NOUVELLE MISSION ESSAI' && f.txt.includes('nouvelle mission « NOUVELLE MISSION ESSAI » (ajoutée à tes missions quand tu enregistres)'),
    'mission inconnue : proposée comme nouvelle');
  verifier(!missionsAvant.includes('NOUVELLE MISSION ESSAI') && !(await missionsApp()).includes('NOUVELLE MISSION ESSAI'), '  rien de créé avant Valider');
  verifier(f.copi === 'ZZQ' && f.add === '+ Ajouter ZZQ à mes personnes' && f.txt.includes('copilote ZZQ inconnu'), 'copilote inconnu : proposé à l\'ajout');
  const personnes = (await tout('personnes')).length;
  await valider();
  const vb = (await tout('vols')).find(v => v.npfId === 'fs-b');
  verifier(vb && vb.regleIFR === false && vb.tempsIFR === 0 && vb.fonction === 'inst' && vb.approches === 0 && vb.missions.join() === 'NOUVELLE MISSION ESSAI',
    'Valider : VFR, IFR 0, Inst., 0 appr., mission gardée');
  verifier((await missionsApp()).includes('NOUVELLE MISSION ESSAI'), '  la nouvelle mission est maintenant dans mes missions');
  verifier((await tout('personnes')).length === personnes, '  aucune personne créée sans mon accord');

  console.log('C : 1 approche au total avec une escale, sans « regles »');
  await ouvrir('fs-c'); await p.waitForSelector('#v-saisie:not([hidden])');
  f = await fiche();
  const esc = await p.evaluate(() => [...document.querySelectorAll('#via-list .ter-esc [data-ev$="-approches"]')].map(x => x.textContent));
  verifier(f.appr === '1' && f.fn === 'cdb' && f.lignes.length === 0 && esc.join() === '0', `total ${f.appr} approche (escale ${esc.join()}, arrivée 1), CdB, pas de mission`);
  await valider();
  const vc = (await tout('vols')).find(v => v.npfId === 'fs-c');
  verifier(vc && vc.approches === 1 && vc.fonction === 'cdb', 'Valider : 1 approche');

  console.log('N : vol NPF-Q400 sans les nouveaux champs : comme avant');
  await ouvrir('npf-n'); await p.waitForSelector('#v-saisie:not([hidden])');
  f = await fiche();
  verifier(f.titre === 'Vol NPF-Q400 à vérifier' && f.txt.startsWith('Vol envoyé par NPF-Q400') && f.fn === 'cdb' && f.appr === '0' && f.lignes.length === 0
    && f.copi === 'ZZK' && !f.txt.includes('mission'), `titre « ${f.titre} », CdB (copilote), 0 approche, pas de mission`);
  const brut = await p.evaluate(async n => { const { brouillonNpf } = await import('./js/npf.js'); const { etat } = await import('./js/etat.js');
    const b = brouillonNpf(n, { avions: [...etat.avions.values()], vols: etat.vols, personnes: etat.personnes, terrain: () => null });
    return { source: b.source, regle: b.regleIFR, fn: b.fonction, appr: b.approches, mi: b.mission }; }, N);
  verifier(brut.source === '' && brut.regle === null && brut.fn === null && brut.appr === null && brut.mi === '', `brouillon : aucun champ nouveau posé (${JSON.stringify(brut)})`);
  await valider();
  const vn = (await tout('vols')).find(v => v.npfId === 'npf-n');
  verifier(vn && vn.fonction === 'cdb' && vn.approches === 0 && vn.missions.length === 0 && vn.nomCopi === 'ZZK', 'Valider : enregistré comme avant');

  console.log('Mise à jour du même id (A) : VFR, 1 approche, autre mission');
  nas.vols.set('fs-a', { ...A, exporteLe: '2026-11-07T12:00:00Z', regles: 'VFR', approches: 1, mission: 'LIAISON ESSAI' });
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  await p.waitForFunction(() => !document.getElementById('npf-bandeau').hidden, null, { timeout: 10000 });
  const bandeau2 = await p.textContent('#npf-bandeau');
  verifier(bandeau2.includes('la fiche de suivi de vol'), `bandeau : « ${bandeau2.trim()} »`);
  await ouvrir('fs-a'); await p.waitForSelector('#nu-ok');
  const diff = await p.$$eval('.npf-diff div', l => l.map(d => d.innerText.replace(/\s+/g, ' ')));
  verifier(diff.some(d => d.startsWith('Règles') && d.includes('IFR') && d.includes('VFR')) && diff.some(d => d.startsWith('Approches') && d.includes('2') && d.includes('1'))
    && diff.some(d => d.startsWith('Mission') && d.includes('LIAISON ESSAI')) && !diff.some(d => d.startsWith('Fonction')), 'ce qui change : ' + diff.join(' ; '));
  await p.click('#nu-ok'); await p.waitForSelector('#v-saisie:not([hidden])');
  f = await fiche();
  verifier(f.titre === 'Mettre à jour le vol' && f.ifr === 'false' && f.appr === '1' && f.lignes.length === 2 && f.lignes.includes('LIAISON ESSAI'),
    `brouillon : VFR, 1 approche, missions ${f.lignes.join(' / ')}`);
  verifier(f.lignes.join(' / ') === 'TRANSPORT ESSAI / LIAISON ESSAI', '  la mission déjà sur le vol est gardée, la nouvelle ajoutée (rien n\'est effacé)');
  verifier(f.cIfr === '0h00', `VFR : Temps IFR vide (${f.cIfr})`);
  await valider();
  const vA = (await tout('vols')).filter(v => v.npfId === 'fs-a');
  verifier(vA.length === 1 && vA[0].id === va.id && vA[0].regleIFR === false && vA[0].tempsIFR === 0 && vA[0].approches === 1 && vA[0].missions.includes('LIAISON ESSAI'),
    'mis à jour (même vol, pas de second) : VFR, IFR 0, 1 approche, mission ajoutée');
  verifier((await tout('vols')).length === 5 && JSON.stringify((await tout('vols')).find(v => v.id === 'v-ancien')) === JSON.stringify(ANCIEN), 'vol déjà là : inchangé');

  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v1.01 : OK');
} catch (e) {
  console.error(e.message); process.exitCode = 1;
} finally { await nav.close(); srv.fermer(); fauxNas.close(); }
