// v1.08 : R262 vol reporté plus loin bien visible (cadre / fond violets, pastille « ↓ Reporté », ligne pointillée à sa date, appuis aller-retour) ;
// R263 vol rayé (Rayer ce vol / Annuler la rature, hors de tous les calculs, ligne gardée dans la pagination, PDF barré, CSV « Rayé », synchro) ;
// R264 vol déposé par la fiche de suivi avec `saisie: "loc"` (brouillon en LOC, heures gardées en UTC ; sans champ / valeur inconnue : comme avant).
// Vols, avions, dépôts INVENTÉS ; FAUX NAS local (synchro + vols déposés). Téléphone Android (Chromium 412 px, appareil de référence) et iPad (WebKit,
// appareil qui modifie aussi), captures. Usage : node tests/navigateur/v108.mjs
process.env.PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = '1';
import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serveur, playwright, verifier, RACINE } from './outils.mjs';

const CAPT = join(RACINE, 'tests/navigateur/captures');
mkdirSync(CAPT, { recursive: true });
const H = '2026-11-01T08:00:00Z';
const depot = (id, x = {}) => ({ format: 'carnet-vol-npf', version: 2, id, exporteLe: '2026-12-19T15:00:00Z', date: '2026-12-19', blocDepart: '11:00', blocArrivee: '14:00',
  nomAvion: 'M91', depart: 'LFMN', arrivee: 'LFMN', source: 'fiche-suivi-vol', ...x });
const DEPOTS = [depot('dep-loc', { saisie: 'loc' }), depot('dep-sans', { date: '2026-12-18' }), depot('dep-bad', { date: '2026-12-17', saisie: 'xyz' })];

// ---------- Faux NAS v5 : synchro + vols déposés (comme tests/navigateur/v102.mjs) ----------
const nas = { mdp: 'mot-de-passe-essai-108', rev: 0, el: new Map(), depots: new Map(DEPOTS.map(d => [d.id, d])) };
const faux = createServer((req, res) => {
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
    if (action === 'vol-retirer') { const id = u.searchParams.get('id'); return json({ ok: true, retire: nas.depots.delete(id) }); }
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
const vol = (id, date, hDep, min, x = {}) => {
  const fin = (Number(hDep.slice(0, 2)) * 60 + Number(hDep.slice(3)) + min) % 1440;
  return { id, date, hDep, hArr: `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`, mode: 'utc', dep: 'LFTW', arr: 'LFTW', escales: [],
    avionId: 'a1', tempsTotal: min, tempsMP: null, tempsSE: null, tempsME: null, tempsCdB: min, fonction: 'cdb', nomCdB: 'SELF', nomCopi: '', missions: ['TRANSPORT ESSAI'],
    remarques: '', feux: 0, compteurs: {}, etiquettes: [], attJour: 1, attNuit: 0, approches: 0, tempsIFR: 0, tempsNuit: 0, simTemps: 0, source: 'saisie', ordre: 1,
    creeLe: H, modifieLe: H, ...x };
};
const LE = '2026-12-15T18:00:00Z';
const VOLS = [
  // à rayer : largages, frais « vol journée », un « ! » (att. de nuit sans temps de nuit)
  vol('v08', '2026-12-08', '10:00', 78, { compteurs: { largCdbDash: 2 }, frais: { type: 'journee', le: LE }, attNuit: 1, attJour: 0 }),
  vol('v10', '2026-12-10', '08:00', 84, { frais: { type: 'journee', le: LE } }),
  ...Array.from({ length: 10 }, (_, k) => vol(`f${k + 1}`, '2026-12-13', `${String(6 + k).padStart(2, '0')}:00`, 30)),
  vol('v15', '2026-12-15', '13:00', 90),
  vol('v12', '2026-12-12', '09:10', 72, { papierApres: { id: 'v15', le: LE } }), // oublié, écrit sur le papier après le 15/12
];
const PAPIER = { carnets: [{ n: 5, premiere: 46, derniere: 159, lignes: 12 }], enCours: { carnet: 5, page: 46, volId: 'v08' }, fins: [], reperes: [] };
const hm = m => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;

const srv = await serveur();
const { chromium, webkit } = playwright();
const erreurs = [], bloquees = [];
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const IPAD = 'Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
async function appareil(nom, moteur, options, vols) {
  const nav = await moteur.launch();
  const ctx = await nav.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris', serviceWorkers: 'block', ...options });
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); if (u.hostname === '127.0.0.1') return r.continue(); bloquees.push(u.href); return r.abort(); });
  await ctx.addInitScript(() => { globalThis.CARNET_SERVEUR_TRACES = 'http://127.0.0.1:9/'; globalThis.CARNET_TUILES = 'http://127.0.0.1:9/{z}/{x}/{y}.png'; });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-12-20T12:00:00Z'));
  p.on('pageerror', e => { if (!/due to access control checks|Connection terminated/.test(e.message)) erreurs.push(`${nom} : ${e.message}`); });
  p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::|CORS|Access-Control|access control|restricted network port|Load failed|NetworkError|Could not connect|Connection terminated|due to access control checks|127\.0\.0\.1:9/i.test(m.text())) erreurs.push(`${nom} : ${m.text()}`); });
  await p.goto(srv.url); await p.waitForSelector('body[data-pret="1"]');
  await p.evaluate(async ([as, vs, url, mdp, papier]) => {
    const db = await new Promise(ok => { const r = indexedDB.open('carnet-de-vol'); r.onsuccess = () => ok(r.result); });
    const t = db.transaction(['avions', 'vols', 'reglages'], 'readwrite');
    for (const a of as) t.objectStore('avions').put(a);
    for (const v of vs) t.objectStore('vols').put(v);
    const g = t.objectStore('reglages'); g.put({ cle: 'nasAdresse', valeur: url }); g.put({ cle: 'nasMotDePasse', valeur: mdp }); g.put({ cle: 'nasAuto', valeur: false });
    g.put({ cle: 'annonceRepasDet', valeur: { n: 0 } });
    if (papier) g.put({ cle: 'carnetPapier', valeur: papier });
    await new Promise(ok => { t.oncomplete = ok; }); db.close();
  }, [AVIONS, vols, ADRESSE, nas.mdp, vols.length ? PAPIER : null]);
  await p.reload(); await p.waitForSelector('body[data-pret="1"]');
  return { nav, p };
}
const synchro = p => p.evaluate(async () => (await (await import('./js/ui/synchro.js')).synchroniser()).statut);
const volIci = (p, id) => p.evaluate(i => import('./js/etat.js').then(m => m.etat.vols.find(v => v.id === i) || null), id);
async function valider(p) {
  await p.evaluate(() => { document.getElementById('f-err').textContent = ''; });
  await p.click('#f-ok');
  await p.waitForFunction(() => !document.getElementById('v-carnet').hidden || document.getElementById('f-err').textContent, null, { timeout: 30000 });
  return p.evaluate(() => (document.getElementById('v-carnet').hidden ? document.getElementById('f-err').textContent : 'enregistre'));
}
// Tous les calculs pour un appareil (valeurs lues dans les écrans quand c'est possible)
async function calculs(p) {
  return p.evaluate(async () => {
    const e = await import('./js/etat.js'), to = await import('./js/totaux.js'), pdf = await import('./js/pdf.js'), pa = await import('./js/papier.js');
    const up = await import('./js/ui/papier.js'), tp = await import('./js/totaux-papier.js'), fr = await import('./js/ui/frais.js'), an = await import('./js/ui/anomalies.js');
    const { volsReels } = await import('./js/modele.js');
    const t = to.calculerTotaux(e.etat.vols, e.etat.avions, '2026-12-20');
    const ordre = pa.ordrePapier([...volsReels(e.etat.vols)].sort((a, b) => (a.date + a.hDep).localeCompare(b.date + b.hDep)));
    const pages = pdf.paginer(ordre, e.etat.avions);
    const pg = up.paginationActuelle(), fin = [...pg.fin.keys()][0];
    const r260 = fin ? tp.totauxDePage(pg.ordre, pg.pos, fin, e.etat.avions).totaux.page : null;
    const lignes = fr.lignesActuelles().filter(x => x.type === 'journee').map(x => x.du).sort();
    const q = [...document.querySelectorAll('#h-quick div')].map(d => d.querySelector('b').textContent);
    return { tempsTotal: t.tempsTotal, larg: t.largCdbDash, att: t.atterrissages, vols: t.vols, total30: to.heuresDerniersJours(e.etat.vols, 30, '2026-12-20'),
      htotal: document.getElementById('h-total').textContent, quick: q, pdfTotal: pages.at(-1).cumul.total, pdfVols: pages[0].vols.length,
      r260, fin, posV15: pg.pos.get('v15'), posV08: pg.pos.get('v08'), frais: lignes, anomalies: an.anomaliesActuelles().has('v08'), nAnom: an.anomaliesActuelles().size };
  });
}

let A, B, navA, navB;
try {
  ({ nav: navA, p: A } = await appareil('android-412', chromium, { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: ANDROID }, VOLS));
  verifier(await A.evaluate(async () => (await import('./js/version.js')).VERSION) === '1.08', 'version 1.08');
  await A.click('.tabs button[data-v="plus"]'); await A.click('#pl-sync'); await A.click('#sy-ref'); await A.click('#sr-ok');
  await A.waitForFunction(() => /^Synchronisé/.test(document.getElementById('sr-res').textContent), null, { timeout: 30000 }); await A.click('#ou-x');
  await A.click('.tabs button[data-v="carnet"]'); await A.waitForSelector('#list .flight');
  ({ nav: navB, p: B } = await appareil('ipad', webkit, { viewport: { width: 1080, height: 810 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD }, []));
  await B.click('.tabs button[data-v="plus"]'); await B.click('#pl-sync'); await B.click('#sy-mod'); await B.click('#sc-ok');
  await B.waitForFunction(() => /^À jour/.test(document.getElementById('sc-res').textContent), null, { timeout: 30000 }); await B.click('#ou-x');
  await B.click('.tabs button[data-v="carnet"]'); await B.waitForSelector('#list .flight[data-id="v12"]');

  // ================= R262 : vol reporté plus loin =================
  for (const [nom, p] of [['android-412', A], ['ipad', B]]) {
    await p.evaluate(() => window.scrollTo(0, 0));
    const r = await p.evaluate(() => {
      const c = document.querySelector('.flight[data-id="v12"]'), cs = getComputedStyle(c), past = c.querySelector('.fl-reporte');
      const ordre = [...document.querySelectorAll('#list .flight, #list .fl-fantome')].map(x => x.dataset.id || 'fant:' + x.dataset.fant);
      const autre = getComputedStyle(document.querySelector('.flight[data-id="v15"]'));
      const f = document.querySelector('.fl-fantome[data-fant="v12"]');
      return { tard: c.classList.contains('tard'), bord: cs.borderTopWidth, coul: cs.borderTopColor, fond: cs.backgroundColor, fondAutre: autre.backgroundColor,
        past: past && past.textContent, pastHaut: past && past.getBoundingClientRect().top - c.getBoundingClientRect().top, ordre,
        fant: f && f.textContent.trim(), fantStyle: f && getComputedStyle(f, '::before').borderTopStyle, hauteur: [c.offsetHeight, document.querySelector('.flight[data-id="v15"]').offsetHeight] };
    });
    verifier(r.tard && r.bord === '4px' && /rgb\((122, 69, 184|180, 138, 230)\)/.test(r.coul), `${nom} : vol reporté : cadre violet 4 px (${r.bord} ${r.coul})`);
    verifier(r.fond !== r.fondAutre && /rgb\((246, 240, 253|42, 33, 64)\)/.test(r.fond), `${nom} : fond violet très pâle au lieu du blanc (${r.fond})`);
    verifier(r.past === '↓ Reporté' && r.pastHaut < 20, `${nom} : pastille « ↓ Reporté » en haut de la carte`);
    verifier(r.ordre.slice(0, 3).join() === 'v12,v15,f10' && r.ordre.indexOf('fant:v12') === r.ordre.indexOf('v10') - 1 && r.ordre.indexOf('fant:v12') > r.ordre.indexOf('f1'),
      `${nom} : ligne pointillée à la place de la date (entre les vols du 13/12 et le 10/12)`);
    verifier(r.fant === '↑ Vol du 12/12 · reporté plus haut' && r.fantStyle === 'dotted', `${nom} : « ↑ Vol du 12/12 · reporté plus haut » pointillé`);
    if (nom === 'android-412') await p.screenshot({ path: join(CAPT, `v108-${nom}-reporte.png`) });
    // appui sur la pastille : la liste descend jusqu'à la ligne pointillée
    await p.click('.flight[data-id="v12"] .fl-reporte');
    await p.waitForTimeout(300);
    const vu = sel => p.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }, sel);
    const yF = await p.evaluate(() => window.scrollY);
    verifier(await vu('.fl-fantome[data-fant="v12"]') && yF > 1000 && await p.evaluate(() => !document.getElementById('v-carnet').hidden),
      `${nom} : appui sur « ↓ Reporté » : la liste descend jusqu'à sa date (défilement ${Math.round(yF)} px, la fiche ne s'ouvre pas)`);
    await p.screenshot({ path: join(CAPT, `v108-${nom}-ligne-pointillee.png`) });
    await p.click('.fl-fantome[data-fant="v12"] span');
    await p.waitForTimeout(300);
    verifier(await vu('.flight[data-id="v12"]') && await p.evaluate(() => window.scrollY) < yF, `${nom} : appui sur la ligne pointillée : la liste remonte jusqu'au vol`);
    // mode sombre lisible
    await p.emulateMedia({ colorScheme: 'dark' }); await p.reload(); await p.waitForSelector('#list .flight[data-id="v12"]');
    const s = await p.evaluate(() => { const c = document.querySelector('.flight[data-id="v12"] .fl-reporte'), cs = getComputedStyle(c); return [cs.color, cs.backgroundColor, getComputedStyle(c.closest('.flight')).backgroundColor]; });
    const lum = c => { const [r, g, b] = c.match(/\d+/g).map(Number).map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const contraste = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    verifier(contraste(s[0], s[1]) >= 4.5 && lum(s[2]) < 0.1, `${nom} : sombre : pastille lisible (contraste ${contraste(s[0], s[1]).toFixed(1)}), fond violet foncé`);
    if (nom === 'ipad') await p.screenshot({ path: join(CAPT, `v108-${nom}-reporte-sombre.png`) });
    await p.emulateMedia({ colorScheme: 'light' }); await p.reload(); await p.waitForSelector('#list .flight[data-id="v12"]');
  }

  // ================= R263 : rayer un vol (téléphone), synchro (iPad), annuler la rature (iPad) =================
  const avant = await calculs(A);
  const somme = ids => VOLS.filter(v => ids.includes(v.id)).reduce((s, v) => s + v.tempsTotal, 0);
  verifier(avant.tempsTotal === somme(VOLS.map(v => v.id)) && avant.larg === 2 && avant.frais.join() === '2026-12-08,2026-12-10' && avant.anomalies,
    'avant : vol du 08/12 compté partout (temps, largages, frais, « ! »)');
  await A.locator('.flight[data-id="v08"]').scrollIntoViewIfNeeded();
  await A.click('.flight[data-id="v08"] .fl-date');
  await A.waitForSelector('#v-saisie:not([hidden])');
  verifier(await A.isHidden('#ray-zone'), 'android-412 : fiche en lecture : « Rayer ce vol » caché (il faut le crayon, comme Supprimer)');
  await A.click('#f-edit');
  verifier(await A.textContent('#ray') === 'Rayer ce vol', 'android-412 : bouton « Rayer ce vol »');
  await A.click('#ray');
  await A.waitForSelector('#ray-modal:not([hidden])');
  const m = await A.evaluate(() => {
    const b = document.querySelector('#ray-modal .mbox').getBoundingClientRect(), no = getComputedStyle(document.getElementById('ray-no'));
    return { dx: Math.abs((b.left + b.right) / 2 - innerWidth / 2), dy: Math.abs((b.top + b.bottom) / 2 - innerHeight / 2), t: document.getElementById('ray-t').textContent,
      p: document.querySelector('#ray-modal p').textContent, no: no.backgroundColor, ok: document.getElementById('ray-ok').textContent,
      neutre: (() => { const x = document.createElement('button'); x.className = 'ghost neutre'; document.body.append(x); const c = getComputedStyle(x).backgroundColor; x.remove(); return c; })() };
  });
  verifier(m.dx <= 2 && m.dy <= 2, `android-412 : confirmation centrée (dx ${m.dx.toFixed(1)}, dy ${m.dy.toFixed(1)})`);
  verifier(m.t === 'Rayer ce vol ?' && m.p === 'Il restera à sa place mais ne comptera plus dans aucun total.' && m.ok === 'Rayer' && m.no === m.neutre,
    'android-412 : « Rayer ce vol ? Il restera à sa place… », [Annuler] gris / [Rayer]');
  await A.screenshot({ path: join(CAPT, 'v108-android-412-confirmation-rayer.png') });
  await A.click('#ray-no');
  verifier(await A.isHidden('#ray-modal') && await A.isHidden('#f-raye'), 'android-412 : Annuler : rien ne change');
  await A.click('#ray'); await A.click('#ray-ok');
  verifier(await A.isVisible('#f-raye') && await A.textContent('#ray') === 'Annuler la rature' && (await volIci(A, 'v08')).raye !== true,
    'android-412 : rayé dans la fiche, pas encore enregistré (Valider)');
  verifier(await valider(A) === 'enregistre' && (await volIci(A, 'v08')).raye === true, 'android-412 : Valider : vol rayé enregistré');
  await A.waitForSelector('.flight[data-id="v08"].raye');
  const apres = await calculs(A);
  const sansRaye = somme(VOLS.filter(v => v.id !== 'v08').map(v => v.id));
  verifier(apres.tempsTotal === sansRaye && apres.tempsTotal === avant.tempsTotal - 78 && apres.vols === avant.vols - 1, `totaux : ${hm(avant.tempsTotal)} -> ${hm(apres.tempsTotal)} (vol rayé hors totaux)`);
  verifier(apres.htotal.replace(/\s/g, '') === hm(sansRaye) && apres.quick[2] === hm(sansRaye) && apres.total30 === sansRaye, `Temps du carnet (${apres.htotal}) et 30 jours (${apres.quick[2]}) sans le vol rayé`);
  verifier(apres.larg === 0 && apres.att === avant.att - 1, 'compteurs (largages) et atterrissages sans le vol rayé');
  verifier(apres.frais.join() === '2026-12-10', 'frais d\'escale : la journée du 08/12 (vol rayé) ne compte plus');
  verifier(!apres.anomalies && apres.nAnom === avant.nAnom - 1, 'anomalies : plus de « ! » sur le vol rayé');
  verifier(apres.pdfTotal === avant.pdfTotal - 78 && apres.pdfVols === avant.pdfVols, 'PDF : la ligne reste (même nombre de lignes), compte pour 0 dans les totaux de page');
  verifier(JSON.stringify(apres.posV15) === JSON.stringify(avant.posV15) && JSON.stringify(apres.posV08) === JSON.stringify(avant.posV08) && apres.fin === avant.fin,
    `pagination papier inchangée : vol rayé ligne ${apres.posV08.ligne}, 15/12 toujours page ${apres.posV15.page} ligne ${apres.posV15.ligne}`);
  verifier(apres.r260.total === avant.r260.total - 78 && apres.r260.attNuit === avant.r260.attNuit - 1, 'totaux de bas de page (R260) : la page 46-47 sans le vol rayé');
  // carte grisée, barrée, pointillée, pastille
  const c = await A.evaluate(() => {
    const f = document.querySelector('.flight[data-id="v08"]'), cs = getComputedStyle(f);
    return { bord: cs.borderTopStyle, fond: cs.backgroundColor, barre: getComputedStyle(f.querySelector('.fl-route')).textDecorationLine, past: (f.querySelector('.fl-raye') || {}).textContent,
      cp: (f.querySelector('.fl-cp') || {}).textContent, rond: !!f.querySelector('.fl-ft') };
  });
  verifier(c.bord === 'dashed' && c.fond === 'rgb(236, 238, 242)' && c.barre.includes('line-through') && c.past === 'Rayé · hors totaux' && /\(rayée\)$/.test(c.cp),
    'carte du vol rayé : grisée, texte barré, bordure pointillée, « Rayé · hors totaux », ligne « (rayée) »');
  await A.locator('.flight[data-id="v08"]').scrollIntoViewIfNeeded();
  await A.screenshot({ path: join(CAPT, 'v108-android-412-vol-raye.png') });
  // PDF : ligne imprimée barrée
  const pdfBarre = await A.evaluate(async () => {
    const e = await import('./js/etat.js'), pdf = await import('./js/pdf.js'), pa = await import('./js/papier.js'), { volsReels } = await import('./js/modele.js');
    for (let k = 0; k < 50 && !window.jspdf; k++) await new Promise(ok => setTimeout(ok, 100));
    const traits = [];
    const J = function (...a) { const d = new window.jspdf.jsPDF(...a), l = d.line.bind(d); d.line = (...x) => { traits.push(x); return l(...x); }; return d; };
    const ordre = pa.ordrePapier([...volsReels(e.etat.vols)].sort((a, b) => (a.date + a.hDep).localeCompare(b.date + b.hDep)));
    await pdf.dessinerPDF(J, pdf.paginer(ordre, e.etat.avions), e.etat.avions);
    return { n: traits.filter(t => t[2] - t[0] > 250).length, ligne: ordre.findIndex(v => v.id === 'v08') };
  });
  verifier(pdfBarre.n === 1, `PDF : la ligne du vol rayé (ligne ${pdfBarre.ligne + 1}) est imprimée barrée (1 trait sur toute la ligne)`);
  // CSV : colonne « Rayé »
  const csv = await A.evaluate(async () => {
    const e = await import('./js/etat.js'), s = await import('./js/sauvegarde.js');
    const vols = [...e.etat.vols].sort((a, b) => (a.date + a.hDep).localeCompare(b.date + b.hDep));
    const t = s.texteTableur(vols, e.etat.avions), l = t.replace(/^﻿/, '').split(/\r?\n/), sep = l[0].includes(';') ? ';' : ',';
    const tete = l[0].split(sep), i = tete.indexOf('Rayé'), id = tete.indexOf('Identifiant');
    const sans = s.texteTableur(vols.map(v => { const { raye, rayeLe, ...x } = v; return x; }), e.etat.avions).split(/\r?\n/)[0].split(sep).includes('Rayé');
    return { i, oui: l.slice(1).filter(x => x.split(sep)[i] === 'oui').map(x => x.split(sep)[id]), sans };
  });
  verifier(csv.i > 0 && csv.oui.join() === 'v08' && !csv.sans, 'CSV : colonne « Rayé » = oui pour le vol rayé (sans vol rayé : pas de colonne, tableur inchangé)');
  // synchro vers l'iPad
  await synchro(A); await B.waitForTimeout(300); await synchro(B);
  await B.click('.tabs button[data-v="totaux"]'); await B.click('.tabs button[data-v="carnet"]');
  await B.waitForSelector('.flight[data-id="v08"].raye', { timeout: 15000 });
  const bApres = await calculs(B);
  verifier((await volIci(B, 'v08')).raye === true && bApres.tempsTotal === sansRaye && bApres.larg === 0, 'ipad : vol rayé reçu par la synchro, hors totaux');
  await B.locator('.flight[data-id="v08"]').scrollIntoViewIfNeeded();
  await B.screenshot({ path: join(CAPT, 'v108-ipad-vol-raye.png') });
  // onglet Totaux de l'iPad
  await B.click('.tabs button[data-v="totaux"]');
  const tb = await B.evaluate(() => Object.fromEntries([...document.querySelectorAll('#t-h .tline')].map(l => [l.children[0].textContent, l.children[1].textContent])));
  verifier(tb['Temps bloc (total)'] === hm(sansRaye), `ipad : onglet Totaux « Temps bloc » ${tb['Temps bloc (total)']}`);
  await B.click('.tabs button[data-v="carnet"]');
  // annuler la rature sur l'iPad (sans confirmation), Valider, retour sur le téléphone
  await B.click('.flight[data-id="v08"] .fl-date'); await B.waitForSelector('#v-saisie:not([hidden])');
  verifier(await B.isVisible('#f-raye'), 'ipad : fiche du vol rayé : bandeau « Rayé · hors totaux »');
  await B.click('#f-edit');
  verifier(await B.textContent('#ray') === 'Annuler la rature', 'ipad : bouton « Annuler la rature »');
  await B.click('#ray');
  verifier(await B.isHidden('#ray-modal') && await B.isHidden('#f-raye'), 'ipad : Annuler la rature : sans confirmation');
  verifier(await valider(B) === 'enregistre' && (await volIci(B, 'v08')).raye !== true, 'ipad : Valider : rature annulée');
  await synchro(B); await A.waitForTimeout(300); await synchro(A);
  const retour = await calculs(A);
  verifier((await volIci(A, 'v08')).raye !== true && retour.tempsTotal === avant.tempsTotal && retour.larg === 2 && retour.frais.join() === avant.frais.join() && retour.anomalies,
    'android-412 : rature annulée reçue : le vol compte de nouveau partout');

  // ================= R264 : vols déposés par la fiche avec saisie LOC =================
  const ouvrirDepot = async (p, id) => {
    await p.evaluate(async () => (await import('./js/ui/npf.js')).verifierVolsNpf());
    await p.click('.tabs button[data-v="carnet"]'); await p.waitForSelector('#npf-bandeau:not([hidden])', { timeout: 15000 });
    await p.click('#npf-bandeau'); await p.waitForSelector(`#npf-l [data-npf="${id}"]`); await p.click(`#npf-l [data-npf="${id}"]`);
    await p.waitForSelector('#v-saisie:not([hidden])');
    return p.evaluate(() => ({ t0: document.getElementById('f-t0').value, t1: document.getElementById('f-t1').value,
      loc: document.querySelector('.seg.mini button[aria-pressed="true"]')?.textContent.trim() || [...document.querySelectorAll('.seg.mini button')].find(b => b.classList.contains('on'))?.textContent.trim() }));
  };
  // sans champ / valeur inconnue : comme avant (mode du dernier vol enregistré, ici UTC) ; ouverts avant le vol LOC
  for (const [id, quoi] of [['dep-sans', 'sans champ « saisie »'], ['dep-bad', 'valeur « xyz »']]) {
    const x = await ouvrirDepot(A, id);
    verifier(x.t0 === '11h00' && x.t1 === '14h00' && /UTC/i.test(x.loc || ''), `dépôt ${quoi} : comme avant : mode du dernier vol (UTC), 11h00-14h00 (${x.loc})`);
    verifier(await valider(A) === 'enregistre', `dépôt ${quoi} enregistré sans erreur`);
    const v = await A.evaluate(i => import('./js/etat.js').then(m => m.etat.vols.find(x => x.npfId === i)), id);
    verifier(v.hDep === '11:00' && v.hArr === '14:00' && v.mode === 'utc', `dépôt ${quoi} : stocké 11:00-14:00, mode UTC`);
  }
  const lu = await ouvrirDepot(A, 'dep-loc');
  verifier(lu.t0 === '12h00' && lu.t1 === '15h00' && /LOC/i.test(lu.loc || ''), `dépôt « saisie: loc » (11:00-14:00 UTC, LFMN en hiver) : brouillon en LOC 12h00-15h00 (${lu.t0}-${lu.t1}, ${lu.loc})`);
  await A.screenshot({ path: join(CAPT, 'v108-android-412-depot-loc.png') });
  verifier(await valider(A) === 'enregistre', 'dépôt LOC enregistré');
  const vl = await A.evaluate(() => import('./js/etat.js').then(m => m.etat.vols.find(v => v.npfId === 'dep-loc')));
  verifier(vl.hDep === '11:00' && vl.hArr === '14:00' && vl.mode === 'loc' && vl.date === '2026-12-19', `stocké 11:00-14:00 UTC, affiché en LOC (mode ${vl.mode})`);
  // réouverture : fiche en LOC comme un vol saisi à la main
  await A.click(`.flight[data-id="${vl.id}"] .fl-date`); await A.waitForSelector('#v-saisie:not([hidden])');
  verifier(await A.inputValue('#f-t0') === '12h00' && await A.inputValue('#f-t1') === '15h00', 'réouverture du vol : 12h00-15h00 (LOC)');
  await A.click('#cancel'); await A.waitForSelector('#v-carnet:not([hidden])');
  // logique pure : la saisie LOC ne vaut que pour la fiche de suivi
  const pur = await A.evaluate(async () => { const n = await import('./js/npf.js'); const d = { source: 'fiche-suivi-vol' };
    return [n.saisieNpf({ ...d, saisie: 'loc' }), n.saisieNpf({ ...d, saisie: 'LOC ' }), n.saisieNpf({ ...d, saisie: 'utc' }), n.saisieNpf(d), n.saisieNpf({ saisie: 'loc' }), n.saisieNpf({ ...d, saisie: 3 })]; });
  verifier(JSON.stringify(pur) === JSON.stringify(['loc', 'loc', null, null, null, null]), 'saisieNpf : « loc » seulement pour la fiche de suivi ; utc / absent / invalide / NPF-Q400 : comme avant');

  verifier(!bloquees.length, `aucune demande hors du serveur local (${bloquees.slice(0, 3).join(', ')})`);
  verifier(!erreurs.length, `aucune erreur (${erreurs.slice(0, 3).join(' | ')})`);
  console.log('\nv1.08 : OK');
} catch (e) {
  console.error(e.message);
  console.error('\nv1.08 : KO');
  process.exitCode = 1;
} finally {
  if (navA) await navA.close(); if (navB) await navB.close();
  faux.close(); await srv.fermer();
}
process.exit(process.exitCode || 0);
