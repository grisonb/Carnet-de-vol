// v0.79 (R210) : vol écrit en retard sur le carnet papier. Le vol garde sa VRAIE date ; son champ `papierApres` = { id du vol après
// lequel il est écrit, le (moment où il a été marqué) } ne sert qu'à l'ORDRE de l'accueil et du PDF EASA (ordre du papier).
// Totaux, 3 / 7 / 30 jours, socle, CSV, frais d'escale : ordre par date, inchangé. Logique pure (testée sous Node).

export const refPapier = v => (v && v.papierApres && typeof v.papierApres.id === 'string' && v.papierApres.id) || null;

// Vol de référence d'un vol marqué, parmi `parId` (Map id -> vol) ; null si absent (supprimé) ou si les références tournent en rond
export function refValide(v, parId) {
  const r = refPapier(v);
  if (!r || r === v.id || !parId.has(r)) return null;
  const vus = new Set([v.id]);
  for (let x = parId.get(r); x; ) {
    if (vus.has(x.id)) return null; // boucle : ignorée
    vus.add(x.id);
    const s = refPapier(x);
    if (!s || !parId.has(s)) break;
    x = parId.get(s);
  }
  return parId.get(r);
}

// Ordre du papier à partir des vols du plus ANCIEN au plus récent : chaque vol marqué juste après son vol de référence ; plusieurs vols
// après le même : dans l'ordre où ils ont été marqués (`le`). Une référence absente de la liste (supprimée, filtrée) : vol à sa date.
export function ordrePapier(volsChrono) {
  if (!volsChrono.some(refPapier)) return volsChrono;
  const parId = new Map(volsChrono.map(v => [v.id, v])), enfants = new Map(), base = [];
  for (const v of volsChrono) {
    const r = refValide(v, parId);
    if (r) { if (!enfants.has(r.id)) enfants.set(r.id, []); enfants.get(r.id).push(v); } else base.push(v);
  }
  for (const l of enfants.values()) l.sort((a, b) => String(a.papierApres.le || '').localeCompare(String(b.papierApres.le || '')));
  const out = [];
  const emettre = v => { out.push(v); for (const e of enfants.get(v.id) || []) emettre(e); };
  for (const v of base) emettre(v);
  return out;
}
// Même chose pour une liste du plus RÉCENT au plus ancien (accueil)
export const ordrePapierRecent = volsRecent => (volsRecent.some(refPapier) ? ordrePapier([...volsRecent].reverse()).reverse() : volsRecent);

// Vol en tête de chaîne (le vol « à sa date » après lequel tout est écrit) : sert au mois affiché sur l'accueil
export function racinePapier(v, parId) {
  let x = v, r;
  for (let n = 0; n < 1000 && (r = refValide(x, parId)); n++) x = r;
  return x;
}

// Vols marqués dont le vol de référence n'existe plus (supprimé) : ils reviennent à leur date
export const orphelinsPapier = vols => { const ids = new Set(vols.map(v => v.id)); return vols.filter(v => refPapier(v) && !ids.has(refPapier(v))); };

// ---------- v0.80 (R211 / R212) : carnets, pages et lignes du carnet papier ----------
// Réglage PARTAGÉ « carnetPapier » (synchro, sauvegarde) :
//   { carnets: [{ n, premiere, derniere, lignes }],          format de chaque carnet (Plus › Format Carnet Papier)
//     enCours: { carnet, page, volId } | null,               page en cours : point de départ des numéros (premier vol de cette page)
//     fins: [{ apres: id du vol, type: 'page'|'carnet', le }], clôtures faites dans la fiche (rien ne se clôture tout seul)
//     reperes: [] }                                          réservé : repères du passé (relevés des scans), importés plus tard,
//                                                            prévus comme [{ volId, carnet, page, ligne }] ; rien n'est importé maintenant
// Une ligne par vol (une séance de simulateur = une ligne) ; les vols de simulation NPF (hors carnet) n'en prennent pas.
export const CLE_CARNET_PAPIER = 'carnetPapier';
export const CARNETS_DEFAUT = [
  { n: 1, premiere: 6, derniere: 157, lignes: 14 }, { n: 2, premiere: 6, derniere: 157, lignes: 14 }, { n: 3, premiere: 6, derniere: 157, lignes: 14 },
  { n: 4, premiere: 12, derniere: 159, lignes: 12 }, { n: 5, premiere: 12, derniere: 159, lignes: 12 },
];
// v0.81 (R213) : une « page » = une DOUBLE page, numérotée par son numéro pair (gauche) : 12-13, 14-15 … 158-159 ; la suivante = + 2.
// Une page saisie impaire (v0.80) est ramenée au numéro de gauche (43 -> 42), rien n'est perdu.
export const pageGauche = (page, premiere) => { const p = Number(page), q = Number(premiere) || 0; return (p - q) % 2 ? p - 1 : p; };
export const texteDoublePage = page => `${page}-${Number(page) + 1}`;
export const pageDerniere = f => f.premiere + 2 * Math.floor((f.derniere - f.premiere) / 2); // double page qui contient la dernière page
export const configPapier = r => {
  const carnets = (r && Array.isArray(r.carnets) && r.carnets.length ? r.carnets : CARNETS_DEFAUT).map(c => ({ ...c }));
  const cfg = { carnets, enCours: r && r.enCours && r.enCours.volId ? { ...r.enCours } : null, fins: (r && Array.isArray(r.fins) ? r.fins : []).map(f => ({ ...f })),
    reperes: (r && Array.isArray(r.reperes) ? r.reperes : []).filter(x => x && x.volId).map(x => ({ ...x })) };
  if (cfg.enCours) cfg.enCours.page = pageGauche(cfg.enCours.page, formatCarnet(cfg, Number(cfg.enCours.carnet) || 1).premiere);
  return cfg;
};
// Format d'un carnet : le sien, sinon celui du carnet d'avant le plus proche (un carnet ajouté reprend le format du précédent)
export function formatCarnet(cfg, n) {
  const l = [...cfg.carnets].sort((a, b) => a.n - b.n);
  return { ...(l.find(c => c.n === n) || [...l].reverse().find(c => c.n < n) || l[0] || CARNETS_DEFAUT[0]), n };
}

// Numéros des vols. vols = vols du carnet dans l'ORDRE DU PAPIER (du plus ancien). Débuts de page connus : les repères importés
// (R214 : { carnet, page, volId }) et la page en cours ({ carnet, page, volId }) ; à partir du premier d'entre eux, une ligne par vol ;
// un début de page connu remet carnet / page / ligne (les lignes vides du papier ne sont pas recréées) ; une clôture faite à la main
// passe à la double page suivante (+ 2) ou au carnet suivant (à sa 1re page).
// Renvoie { pos: Map id -> { carnet, page, ligne }, fin: Map id -> { type, carnet, page } (clôture à la main après ce vol),
//           courante: { carnet, page, lignes, n, derniere (double page de fin du carnet) } | null, derniereFin: id | null }
// v0.90 (R230) : une page qui atteint le nombre de lignes de son carnet se clôture TOUTE SEULE (calcul, rien d'écrit dans les vols) : le vol
// suivant est ligne 1 de la page + 2 (fin { auto: true } : trait « Fin page » sur l'accueil). Priorité : débuts de page (repères importés,
// page en cours) et clôtures à la main ; entre deux repères importés (avant le dernier), aucune clôture automatique. Dernière page du carnet
// pleine : carnet suivant (1re page de son format) s'il existe dans Format Carnet Papier ; sinon les vols en trop restent sur la dernière
// page (lignes au-delà du format) et sont listés dans `trop` (« ! » : « Carnet N plein »).
const carnetDefini = (cfg, n) => (cfg.carnets || []).some(c => Number(c.n) === n);
export function pagination(vols, cfg) {
  const vide = { pos: new Map(), fin: new Map(), courante: null, derniereFin: null, trop: new Map() };
  if (!cfg) return vide;
  const debuts = new Map(), reperes = new Set();
  for (const r of cfg.reperes || []) if (r.volId) { debuts.set(r.volId, { carnet: Number(r.carnet), page: Number(r.page) }); reperes.add(r.volId); }
  if (cfg.enCours && cfg.enCours.volId) debuts.set(cfg.enCours.volId, { carnet: Number(cfg.enCours.carnet) || 1, page: Number(cfg.enCours.page) });
  const i0 = vols.findIndex(v => debuts.has(v.id));
  if (i0 < 0) return vide;
  let dernierRepere = -1;
  vols.forEach((v, i) => { if (reperes.has(v.id)) dernierRepere = i; });
  const fins = new Map((cfg.fins || []).map(f => [f.apres, f]));
  let carnet = 1, page = 0, ligne = 0, derniereFin = null;
  const pos = new Map(), fin = new Map(), trop = new Map();
  for (let i = i0; i < vols.length; i++) {
    const v = vols[i], d = debuts.get(v.id);
    if (d) {
      const nc = d.carnet, np = pageGauche(d.page || formatCarnet(cfg, nc).premiere, formatCarnet(cfg, nc).premiere);
      // v0.91 (R231) : changement de page venu d'un début de page (repère importé, page en cours) : trait « Fin page » aussi
      const prec = i > i0 ? vols[i - 1] : null, q = prec && pos.get(prec.id);
      if (q && !fin.has(prec.id) && (q.carnet !== nc || q.page !== np)) fin.set(prec.id, { type: q.carnet !== nc ? 'carnet' : 'page', carnet: q.carnet, page: q.page, repere: true });
      carnet = nc; page = np; ligne = 0;
    }
    ligne++;
    const fc = formatCarnet(cfg, carnet);
    pos.set(v.id, { carnet, page, ligne });
    if (ligne > fc.lignes && i >= dernierRepere && page >= pageDerniere(fc) && !carnetDefini(cfg, carnet + 1)) trop.set(v.id, carnet); // dernière page pleine, pas de carnet suivant
    const f = fins.get(v.id);
    if (f) {
      fin.set(v.id, { type: f.type, carnet, page }); derniereFin = v.id;
      if (f.type === 'carnet') { carnet++; page = formatCarnet(cfg, carnet).premiere; } else page += 2;
      ligne = 0;
    } else if (ligne === fc.lignes && i >= dernierRepere && !(i + 1 < vols.length && debuts.has(vols[i + 1].id))) {
      // page pleine : clôture automatique (sauf la dernière page sans carnet suivant : on reste, les vols suivants sont « en trop »)
      if (page < pageDerniere(fc)) { fin.set(v.id, { type: 'page', carnet, page, auto: true }); page += 2; ligne = 0; }
      else if (carnetDefini(cfg, carnet + 1)) { fin.set(v.id, { type: 'carnet', carnet, page, auto: true }); carnet++; page = formatCarnet(cfg, carnet).premiere; ligne = 0; }
    }
  }
  const fc = formatCarnet(cfg, carnet);
  return { pos, fin, courante: { carnet, page, lignes: fc.lignes, n: ligne, derniere: pageDerniere(fc) }, derniereFin, trop };
}
// Clôturer après un vol (on remplace une clôture déjà posée sur ce vol) ; annuler
export const cloturer = (cfg, volId, type, le = new Date().toISOString()) => ({ ...cfg, fins: [...cfg.fins.filter(f => f.apres !== volId), { apres: volId, type, le }] });
export const annulerCloture = (cfg, volId) => ({ ...cfg, fins: cfg.fins.filter(f => f.apres !== volId) });
// Le carnet clôturé crée le carnet suivant (format du précédent) s'il n'existe pas
export function avecCarnetSuivant(cfg, n) {
  if (cfg.carnets.some(c => c.n === n + 1)) return cfg;
  const f = formatCarnet(cfg, n);
  return { ...cfg, carnets: [...cfg.carnets, { n: n + 1, premiere: f.premiere, derniere: f.derniere, lignes: f.lignes }] };
}

// ---------- v0.81 (R214) : importer les repères du passé (fichier JSON PRIVÉ du pilote, jamais dans le dépôt) ----------
// { format: 'reperes-carnet-papier-v1', carnets: [{ carnet, premierePage, dernierePage, lignes, pageEnCours?, pages: [{ page, premierVol: { date,
//   rangDansLeJour?, dep?, arr?, simu?, indice? } }] }], reportsTardifs: [{ vol: { date, immat?, duree?, dep?, arr? }, apres: { date, rangDansLeJour?,
//   dep?, arr? }, carnet?, page? }] }
export const FORMAT_REPERES = 'reperes-carnet-papier-v1';
const norm = x => String(x || '').trim().toUpperCase().replace(/[\s-]/g, '');
const lireMinutes = d => { const m = /^(\d{1,3})\s*[:h]\s*(\d{1,2})$/.exec(String(d || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
// Vols d'un jour (date réelle du vol), triés par heure de bloc
function parJour(vols) {
  const m = new Map();
  for (const v of vols) { if (!m.has(v.date)) m.set(v.date, []); m.get(v.date).push(v); }
  for (const l of m.values()) l.sort((a, b) => String(a.hDep || '').localeCompare(String(b.hDep || '')) || (a.ordre || 0) - (b.ordre || 0));
  return m;
}
// Rapprochement d'une description avec un vol : même date, puis rang dans le jour, puis dep / arr, immatriculation, durée (si donnés)
export function trouverVol(desc, jours, avions = new Map()) {
  if (!desc || !desc.date) return null;
  const jour = jours.get(desc.date) || [];
  const ok = v => (!desc.dep || norm(v.dep) === norm(desc.dep)) && (!desc.arr || norm(v.arr) === norm(desc.arr))
    && (!desc.immat || norm((avions.get(v.avionId) || {}).immat) === norm(desc.immat))
    && (lireMinutes(desc.duree) === null || (v.tempsTotal || v.simTemps || 0) === lireMinutes(desc.duree))
    && (desc.simu === undefined || !!(avions.get(v.avionId) || {}).sim === !!desc.simu);
  const rang = Number(desc.rangDansLeJour) || 0;
  if (rang && jour[rang - 1] && ok(jour[rang - 1])) return jour[rang - 1];
  const l = jour.filter(ok);
  return rang && l.length > 1 ? null : l[0] || null;
}
// Séance de simulateur absente de l'appli : la page commence au premier vol de l'appli qui la suit (même jour, ou jours suivants)
function apresSimuAbsente(desc, jours) {
  const rang = Number(desc.rangDansLeJour) || 1, jour = jours.get(desc.date) || [];
  if (jour[rang - 1]) return jour[rang - 1];
  const dates = [...jours.keys()].filter(d => d > desc.date).sort();
  return dates.length ? jours.get(dates[0])[0] : null;
}
// Analyse du fichier (rien n'est appliqué) : { erreur } ou { pages, reports, identiques, conflits, nonTrouves, carnets, enCours }
export function analyserReperes(json, vols, avions = new Map()) {
  if (!json || json.format !== FORMAT_REPERES || !Array.isArray(json.carnets)) return { erreur: `Ce fichier n'est pas un fichier de repères (format « ${FORMAT_REPERES} » attendu).` };
  const jours = parJour(vols), indice = d => (d && d.indice ? String(d.indice) : '');
  const r = { pages: [], reports: [], identiques: [], conflits: [], nonTrouves: [], carnets: [], enCours: null };
  for (const c of json.carnets) {
    const n = Number(c.carnet);
    if (!n) continue;
    const f = { n, premiere: Number(c.premierePage) || 12, derniere: Number(c.dernierePage) || 159, lignes: Number(c.lignes) || 12 };
    r.carnets.push(f);
    for (const pg of Array.isArray(c.pages) ? c.pages : []) {
      const d = pg.premierVol || {}, page = pageGauche(Number(pg.page), f.premiere);
      let v = trouverVol(d, jours, avions), simuAbsente = false;
      if (!v && d.simu) { v = apresSimuAbsente(d, jours); simuAbsente = !!v; }
      if (v) r.pages.push({ carnet: n, page, volId: v.id, date: d.date, simuAbsente });
      else r.nonTrouves.push({ quoi: `Carnet ${n}, page ${texteDoublePage(page)}`, date: d.date || '?', indice: indice(d) });
    }
    if (c.pageEnCours !== undefined && c.pageEnCours !== null) {
      const pe = typeof c.pageEnCours === 'object' ? c.pageEnCours : { page: c.pageEnCours };
      const page = pageGauche(Number(pe.page), f.premiere);
      const v = pe.premierVol ? trouverVol(pe.premierVol, jours, avions) : null;
      const rep = r.pages.find(x => x.carnet === n && x.page === page);
      if (v || rep) r.enCours = { carnet: n, page, volId: v ? v.id : rep.volId };
      else r.nonTrouves.push({ quoi: `Page en cours (carnet ${n}, page ${texteDoublePage(page)})`, date: (pe.premierVol || {}).date || '?', indice: indice(pe.premierVol) });
    }
  }
  const parId = new Map(vols.map(v => [v.id, v]));
  for (const t of Array.isArray(json.reportsTardifs) ? json.reportsTardifs : []) {
    const v = trouverVol(t.vol, jours, avions), a = trouverVol(t.apres, jours, avions);
    const fr = x => String(x || '?').split('-').reverse().join('/');
    const quoi = `Report tardif du ${fr((t.vol || {}).date)}${t.page ? ` (page ${t.page})` : ''}`;
    if (!v || !a || v.id === a.id) { r.nonTrouves.push({ quoi, date: (t.vol || {}).date || '?', indice: !v ? 'vol non trouvé' : 'vol « après » non trouvé' }); continue; }
    const deja = refPapier(parId.get(v.id));
    if (deja === a.id) r.identiques.push({ volId: v.id, apres: a.id });
    else if (deja) r.conflits.push({ volId: v.id, date: v.date, apres: a.id, deja });
    else r.reports.push({ volId: v.id, apres: a.id, date: v.date });
  }
  return r;
}
// Nouveau réglage : formats des carnets du fichier, repères de ces carnets remplacés (réimport sans doublon), page en cours ; clôtures gardées
export function appliquerReperes(cfg, a) {
  const nums = new Set(a.carnets.map(c => c.n));
  const carnets = [...cfg.carnets.filter(c => !nums.has(c.n)), ...a.carnets].sort((x, y) => x.n - y.n);
  const reperes = [...cfg.reperes.filter(x => !nums.has(Number(x.carnet))), ...a.pages.map(p => ({ carnet: p.carnet, page: p.page, volId: p.volId, source: 'import' }))];
  return { ...cfg, carnets, reperes, enCours: a.enCours || cfg.enCours };
}
