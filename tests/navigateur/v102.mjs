// v1.02 (R254) : vols déposés sur le NAS (NPF-Q400, Fiche de suivi de vol) importables sur TOUS les appareils synchronisés
// (téléphone, PC, iPad), jamais deux fois : réservation sur le NAS (vol-retirer, un seul appareil reçoit « retire: true ») et
// contrôle par l'id stable (npfId) après synchro. Dépôt visible sur les trois ; import sur l'iPad -> disparaît du téléphone et
// du PC, un seul vol ; ignoré sur le PC -> disparaît des autres ; import l'un après l'autre et en même temps sur deux appareils
// -> un seul vol ; dépôt « remplace » (même id) mis à jour sur le PC ; NAS éteint -> rien d'enregistré, rien de perdu.
// FAUX NAS v5 local (synchro + vols déposés) ; vols, avions INVENTÉS. Téléphone (Chromium 390 px), PC (Chromium 1280 px),
// iPad (WebKit 1080 × 810). Usage : node tests/navigateur/v102.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { createServer } from 'node:http';
import { serveur, playwright, verifier } from './outils.mjs';

const H = '2026-11-09T18:00:00Z';
const depot = (id, x = {}) => ({ format: 'carnet-vol-npf', version: 2, id, exporteLe: '2026-12-01T10:00:00Z', date: '2026-11-20', blocDepart: '09:00',
  blocArrivee: '10:30', nomAvion: 'M91', depart: 'LFMN', arrivee: 'LFMN', ...x });
const D1 = depot('dep-1', { source: 'fiche-suivi-vol', regles: 'VFR', fonction: 'CDB', approches: 1, mission: 'TRANSPORT ESSAI' });
const D2 = depot('dep-2', { date: '2026-11-21' });
const D3 = depot('dep-3', { date: '2026-11-22' });
const D4 = depot('dep-4', { date: '2026-11-23', source: 'fiche-suivi-vol' });
const D5 = depot('dep-5', { date: '2026-11-24' });

// ---------- Faux NAS v5 : synchro + vols déposés ; vol-retirer « atomique » comme unlink() ; éteint = connexion coupée ----------
const nas = { mdp: 'mot-de-passe-essai-102', rev: 0, el: new Map(), depots: new Map([D1, D2, D3, D4].map(d => [d.id, d])), eteint: false, retraits: [] };
const srv = await serveur();
const faux = createServer((req, res) => {
  if (nas.eteint) { req.socket.destroy(); return; }
  const u = new URL(req.url, 'http://x'), action = u.searchParams.get('action');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, X-Carnet-Cle, X-Carnet-Empreinte', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const morceaux = [];
  req.on('data', m => morceaux.push(m));
  req.on('end', () => {
    const json = (o, code = 200) => { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(code === 200 ? o : { ...o, code })); };
    if (req.headers['x-carnet-cle'] !== nas.mdp) return json({ erreur: 'mot-de-passe' }, 401);
    if (action === 'test') return json({ ok: true, copies: 0, cle: 'carnet', version: 5 });
    if (action === 'envoyer') return json({ ok: true, id: 'x', vols: 1, taille: 1, verification: 'empreinte' });
    if (action === 'vols-liste') return json({ vols: [...nas.depots.values()] });
    if (action === 'vol-retirer') { const id = u.searchParams.get('id'); const retire = nas.depots.delete(id); nas.retraits.push([id, retire]); return json({ ok: true, retire }); }
    if (action === 'vol-depot') { const v = JSON.parse(Buffer.concat(morceaux).toString()); nas.depots.set(v.id, v); return json({ ok: true, id: v.id, remplace: false }); }
    if (action === 'synchro-etat') return json({ ok: true, rev: nas.rev, nombres: {} });
    if (action === 'synchro-recevoir') {
      const depuis = Number(u.searchParams.get('depuis')), limite = Number(u.searchParams.get('limite'));
      const tous = [...nas.el.entries()].filter(([, e]) => e.rev > depuis).sort((a, b) => a[1].rev - b[1].rev);
      const page = tous.slice(0, limite).map(([cle, e]) => ({ magasin: cle.split('/')[0], id: cle.slice(cle.indexOf('/') + 1), ...e }));
      const suite = tous.length > limite;
      return json({ ok: true, rev: nas.rev, elements: page, suite, jusqua: suite ? page.at(-1).rev : nas.rev });
    }
    if (action === 'synchro-envoyer') {
      const b = JSON.parse(Buffer.concat(morceaux).toString());
      const acceptees = [], deja = [], conflits = [];
      for (const m of b.modifications) {
        const cle = `${m.magasin}/${m.id}`, a = nas.el.get(cle), revA = a ? a.rev : 0, donnees = m.supprime ? null : m.donnees;
        if (a && !!a.supprime === !!m.supprime && JSON.stringify(a.donnees) === JSON.stringify(donnees)) { deja.push({ magasin: m.magasin, id: m.id, rev: revA }); continue; }
        if (m.base !== revA) { conflits.push({ magasin: m.magasin, id: m.id, rev: revA }); continue; }
        nas.rev++; nas.el.set(cle, { rev: nas.rev, supprime: !!m.supprime, donnees, appareil: b.appareil, le: H });
        acceptees.push({ magasin: m.magasin, id: m.id, rev: nas.rev });
      }
      return json({ ok: true, rev: nas.rev, acceptees, deja, conflits });
    }
    return json({ erreur: 'action' }, 400);
  });
});
await new Promise(ok => faux.listen(0, '127.0.0.1', ok));
const ADRESSE = `http://127.0.0.1:${faux.address().port}/carnet-api/`;

// ---------- Carnet inventé ----------
const AVIONS = [{ id: 'a1', immat: 'F-XZZA', typeOACI: 'DH8D', modele: 'Dash 8 Q400', constructeur: 'ESSAI', nom: 'M91', indicatif: '', equipage: 'MP', moteurs: 'ME',
  moteur: 'T', surface: 'L', train: 'tricycle', etiquettes: [], sim: false, photo: null, remarques: '', creeLe: H, modifieLe: H }];
const VOLS = [{ id: 'v-ancien', date: '2026-10-01', hDep: '10:00', hArr: '12:00', mode: 'utc', dep: 'LFTW', arr: 'LFMN', escales: [], avionId: 'a1', tempsTotal: 120,
  tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: 120, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', missions: ['TRANSPORT ESSAI'], remarques: '', feux: 0,
  compteurs: {}, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1, creeLe: H, modifieLe: H }];

const { chromium, webkit } = playwright();
const nav = await chromium.launch(), navSafari = await webkit.launch();
const erreurs = [], bloquees = [];
async function appareil(nom, moteur, options, vols) {
  const ctx = await moteur.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', ...options });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); bloquees.push(u.href); return r.abort(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  p.on('pageerror', e => { if (!/due to access control checks|Connection terminated/.test(e.message)) erreurs.push(`${nom} : ${e.message}`); });
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control|access control|restricted network port|Load failed|NetworkError|Could not connect|Connection terminated|due to access control checks/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([as, vs, url, mdp]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite');
    for (const a of as) t.objectStore('avions').put(a);
    for (const v of vs) t.objectStore('vols').put(v);
    const g = t.objectStore('reglages'); g.put({ cle: 'nasAdresse', valeur: url }); g.put({ cle: 'nasMotDePasse', valeur: mdp }); g.put({ cle: 'nasAuto', valeur: false });
    g.put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, vols, ADRESSE, nas.mdp]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  return { ctx, p };
}
const synchro = p => p.evaluate(async () => (await (await import('./js/ui/synchro.js')).synchroniser()).statut);
const regarderNas = p => p.evaluate(async () => (await (await import('./js/ui/npf.js')).verifierVolsNpf()).statut);
const nb = (p, id) => p.evaluate(i => import('./js/etat.js').then(m => m.etat.vols.filter(v => v.npfId === i).length), id);
const volDe = (p, id) => p.evaluate(i => import('./js/etat.js').then(m => m.etat.vols.find(v => v.npfId === i) || null), id);
const bandeau = p => p.evaluate(() => { const b = document.getElementById('npf-bandeau'); return b.hidden ? '' : b.textContent.trim(); });
const enAttente = p => p.evaluate(() => import('./js/ui/npf.js').then(m => m.volsNpfEnAttente().map(n => n.id).sort().join(',')));
async function toutSynchroniser(...ps) { for (let k = 0; k < 2; k++) for (const p of ps) { await p.waitForTimeout(400); await synchro(p); } }
async function liste(p, id) {
  await p.click('.tabs button[data-v="carnet"]'); await p.waitForSelector('#npf-bandeau:not([hidden])', { timeout: 15000 });
  await p.click('#npf-bandeau'); await p.waitForSelector(`#npf-l [data-npf="${id}"]`);
}
async function ouvrirDepot(p, id) { await liste(p, id); await p.click(`#npf-l [data-npf="${id}"]`); }
// Valider : enregistré (retour au Carnet) ou refusé (message, fiche ouverte)
async function valider(p) {
  await p.evaluate(() => { document.getElementById('f-err').textContent = ''; });
  await p.click('#f-ok');
  await p.waitForFunction(() => !document.getElementById('v-carnet').hidden || document.getElementById('f-err').textContent, null, { timeout: 30000 });
  return p.evaluate(() => (document.getElementById('v-carnet').hidden ? document.getElementById('f-err').textContent : 'enregistre'));
}
const abandonner = async p => { await p.click('#cancel'); if (await p.isVisible('#ab-yes')) await p.click('#ab-yes'); await p.waitForSelector('#v-carnet:not([hidden])'); };

let T, P, I;
try {
  const tel = await appareil('téléphone', nav, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, VOLS);
  T = tel.p;
  verifier((v => Number(v.split('.')[0]) * 100 + Number(v.split('.')[1]))(await T.evaluate(async () => (await import('./js/version.js')).VERSION)) >= 102, 'version 1.02 ou suivante');
  await T.click('.tabs button[data-v="plus"]'); await T.click('#pl-sync'); await T.click('#sy-ref'); await T.click('#sr-ok');
  await T.waitForFunction(() => /^Synchronisé/.test(document.getElementById('sr-res').textContent), null, { timeout: 30000 }); await T.click('#ou-x');
  const pc = await appareil('PC', nav, { viewport: { width: 1280, height: 800 } }, []);
  P = pc.p;
  await P.click('.tabs button[data-v="plus"]'); await P.click('#pl-sync'); await P.click('#sy-mod'); await P.click('#sc-ok');
  await P.waitForFunction(() => /^À jour/.test(document.getElementById('sc-res').textContent), null, { timeout: 30000 }); await P.click('#ou-x');
  const ipad = await appareil('iPad', navSafari, { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1' }, []);
  I = ipad.p;
  await I.click('.tabs button[data-v="plus"]'); await I.click('#pl-sync'); await I.click('#sy-mod'); await I.click('#sc-ok');
  await I.waitForFunction(() => /^À jour/.test(document.getElementById('sc-res').textContent), null, { timeout: 30000 }); await I.click('#ou-x');
  verifier(await I.evaluate(() => navigator.userAgent.includes('iPad')) && await P.evaluate(() => import('./js/etat.js').then(m => m.reglage('synchroRole'))) === 'modification',
    'trois appareils synchronisés : téléphone (référence), PC et iPad (WebKit) en modification');

  console.log('Dépôt visible sur le téléphone, le PC et l\'iPad');
  for (const [nom, p] of [['téléphone', T], ['PC', P], ['iPad', I]]) {
    verifier(await regarderNas(p) === 'ok' && (await bandeau(p)).startsWith('4 vols à importer'), `${nom} : « ${await bandeau(p)} »`);
  }

  console.log('Import sur l\'iPad -> disparaît du téléphone et du PC, un seul vol');
  await ouvrirDepot(I, 'dep-1'); await I.waitForSelector('#v-saisie:not([hidden])');
  verifier(await valider(I) === 'enregistre' && !nas.depots.has('dep-1') && nas.retraits.some(([id, r]) => id === 'dep-1' && r), 'iPad : Valider -> enregistré, réservé puis retiré du NAS');
  await toutSynchroniser(I, T, P);
  for (const [nom, p] of [['téléphone', T], ['PC', P], ['iPad', I]]) {
    verifier(await nb(p, 'dep-1') === 1 && !(await enAttente(p)).includes('dep-1') && (await bandeau(p)).startsWith('3 vols'), `${nom} : un seul vol dep-1, plus à importer (« ${await bandeau(p)} »)`);
  }
  const v1 = await volDe(T, 'dep-1');
  verifier(v1.missions.includes('TRANSPORT ESSAI') && v1.approches === 1, '  le vol de la fiche importé sur l\'iPad est arrivé complet sur le téléphone');

  console.log('Ignoré sur le PC -> disparaît des autres');
  await liste(P, 'dep-2'); await P.click('#npf-l [data-ign="dep-2"]'); await P.click('#ni-ok');
  await P.waitForFunction(() => !document.querySelector('#npf-l [data-npf="dep-2"]'), null, { timeout: 10000 }); await P.click('#ou-x');
  verifier(!nas.depots.has('dep-2'), 'PC : « Ignorer » -> retiré du NAS');
  for (const [nom, p] of [['téléphone', T], ['iPad', I]]) {
    await regarderNas(p);
    verifier(!(await enAttente(p)).includes('dep-2') && await nb(p, 'dep-2') === 0, `${nom} : dep-2 n'est plus à importer, rien dans le carnet`);
  }
  // Liste déjà ouverte sur un appareil : redessinée dès la vérification
  nas.depots.set('dep-2b', depot('dep-2b', { date: '2026-11-25' }));
  await regarderNas(T); await liste(T, 'dep-2b');
  nas.depots.delete('dep-2b'); await regarderNas(T);
  verifier(!(await T.$('#npf-l [data-npf="dep-2b"]')), 'téléphone : liste ouverte redessinée quand un vol est retiré ailleurs');
  await T.click('#ou-x');

  console.log('Import l\'un après l\'autre sur deux appareils (téléphone puis iPad) : pas de doublon');
  await regarderNas(I);
  await ouvrirDepot(T, 'dep-3'); await T.waitForSelector('#v-saisie:not([hidden])');
  await ouvrirDepot(I, 'dep-3'); await I.waitForSelector('#v-saisie:not([hidden])');
  verifier(await valider(T) === 'enregistre', 'téléphone : enregistré');
  const refusI = await valider(I);
  verifier(/pas enregistré une 2e fois/.test(refusI) && await I.isVisible('#v-saisie'), `iPad, ouvert en même temps : refusé, fiche encore ouverte (« ${refusI.slice(0, 70)}… »)`);
  verifier(await nb(I, 'dep-3') <= 1, `  l'iPad n'a créé aucun vol (${await nb(I, 'dep-3')} : celui du téléphone, s'il est déjà arrivé par la synchro)`);
  await abandonner(I);

  console.log('Import EN MÊME TEMPS sur le téléphone et le PC : pas de doublon');
  await regarderNas(T); await regarderNas(P);
  await ouvrirDepot(T, 'dep-4'); await T.waitForSelector('#v-saisie:not([hidden])');
  await ouvrirDepot(P, 'dep-4'); await P.waitForSelector('#v-saisie:not([hidden])');
  const [rT, rP] = await Promise.all([valider(T), valider(P)]);
  const gagnants = [rT, rP].filter(r => r === 'enregistre').length;
  verifier(gagnants === 1 && nas.retraits.filter(([id, r]) => id === 'dep-4' && r).length === 1, `un seul appareil a obtenu le vol (téléphone : ${rT === 'enregistre' ? 'enregistré' : 'refusé'}, PC : ${rP === 'enregistre' ? 'enregistré' : 'refusé'})`);
  const perdant = rT === 'enregistre' ? P : T;
  verifier(/pas enregistré une 2e fois/.test(rT === 'enregistre' ? rP : rT), '  l\'autre : message « pas enregistré une 2e fois »');
  await abandonner(perdant);
  await toutSynchroniser(T, P, I);
  for (const [nom, p] of [['téléphone', T], ['PC', P], ['iPad', I]]) {
    verifier(await nb(p, 'dep-3') === 1 && await nb(p, 'dep-4') === 1, `${nom} : un seul vol dep-3 et un seul dep-4 après synchro`);
  }

  console.log('Dépôt « remplace » (même id, envoyé de nouveau) : mis à jour sur le PC');
  const idAvant = (await volDe(P, 'dep-1')).id;
  nas.depots.set('dep-1', { ...D1, exporteLe: '2026-12-02T10:00:00Z', blocArrivee: '11:00', approches: 2 });
  await regarderNas(P);
  await ouvrirDepot(P, 'dep-1');
  verifier(await P.isVisible('#nu-ok'), 'PC : « Ce vol est déjà dans ton carnet » -> Mettre à jour');
  await P.click('#nu-ok'); await P.waitForSelector('#v-saisie:not([hidden])');
  verifier(await valider(P) === 'enregistre' && !nas.depots.has('dep-1'), 'PC : mis à jour et retiré du NAS');
  await toutSynchroniser(P, T, I);
  for (const [nom, p] of [['téléphone', T], ['PC', P], ['iPad', I]]) {
    const v = await volDe(p, 'dep-1');
    verifier(await nb(p, 'dep-1') === 1 && v.id === idAvant && v.hArr === '11:00' && v.approches === 2 && !(await enAttente(p)).includes('dep-1'),
      `${nom} : même vol mis à jour (arrivée ${v.hArr}, ${v.approches} approches), toujours un seul`);
  }

  console.log('NAS éteint pendant l\'import : rien d\'enregistré, rien de perdu');
  nas.depots.set('dep-5', D5);
  await regarderNas(I);
  await ouvrirDepot(I, 'dep-5'); await I.waitForSelector('#v-saisie:not([hidden])');
  nas.eteint = true;
  const r5 = await valider(I);
  verifier(/NAS injoignable|Le NAS ne répond pas/.test(r5) && await nb(I, 'dep-5') === 0 && nas.depots.has('dep-5'), `iPad, NAS éteint : « ${r5.slice(0, 60)}… », rien d'enregistré, le vol reste sur le NAS`);
  verifier(await T.evaluate(() => document.querySelectorAll('.toast.erreur, .alerte-npf').length) === 0, '  aucun message ailleurs (téléphone)');
  nas.eteint = false;
  verifier(await valider(I) === 'enregistre' && !nas.depots.has('dep-5'), 'NAS rallumé : « Valider » de nouveau -> enregistré, retiré du NAS');
  await toutSynchroniser(I, T, P);
  for (const [nom, p] of [['téléphone', T], ['PC', P], ['iPad', I]]) verifier(await nb(p, 'dep-5') === 1, `${nom} : un seul vol dep-5`);
  // NAS éteint : l'appareil ne montre aucune erreur, le bandeau reste tel quel
  nas.eteint = true;
  verifier(['injoignable', 'horsLigne'].includes(await regarderNas(P)) && await bandeau(P) === '', 'NAS éteint : recherche sans message, pas de bandeau');
  nas.eteint = false;

  const totaux = [];
  for (const p of [T, P, I]) totaux.push(await p.evaluate(() => import('./js/etat.js').then(m => m.etat.vols.length)));
  verifier(totaux.every(n => n === 1 + 4), `même nombre de vols sur les trois appareils : ${totaux.join(' / ')} (1 ancien + 4 importés)`);
  verifier(!bloquees.length, `aucune demande vers l'extérieur (${bloquees.length})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.join(' | ')})`);
  console.log('v1.02 : OK');
} catch (e) {
  console.error(e.message); process.exitCode = 1;
} finally { await nav.close(); await navSafari.close(); srv.fermer(); faux.close(); }
