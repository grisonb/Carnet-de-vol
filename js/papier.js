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
export const configPapier = r => ({ carnets: (r && Array.isArray(r.carnets) && r.carnets.length ? r.carnets : CARNETS_DEFAUT).map(c => ({ ...c })),
  enCours: r && r.enCours && r.enCours.volId ? { ...r.enCours } : null, fins: (r && Array.isArray(r.fins) ? r.fins : []).map(f => ({ ...f })),
  reperes: r && Array.isArray(r.reperes) ? r.reperes : [] });
// Format d'un carnet : le sien, sinon celui du carnet d'avant le plus proche (un carnet ajouté reprend le format du précédent)
export function formatCarnet(cfg, n) {
  const l = [...cfg.carnets].sort((a, b) => a.n - b.n);
  return { ...(l.find(c => c.n === n) || [...l].reverse().find(c => c.n < n) || l[0] || CARNETS_DEFAUT[0]), n };
}

// Numéros des vols à partir du premier vol de la page en cours. vols = vols du carnet dans l'ORDRE DU PAPIER (du plus ancien).
// Renvoie { pos: Map id -> { carnet, page, ligne }, fin: Map id -> { type, carnet, page } (clôture après ce vol),
//           courante: { carnet, page, lignes (format), n (lignes écrites) } | null, derniereFin: id du vol de la dernière clôture | null }
export function pagination(vols, cfg) {
  const vide = { pos: new Map(), fin: new Map(), courante: null, derniereFin: null };
  if (!cfg || !cfg.enCours) return vide;
  const i0 = vols.findIndex(v => v.id === cfg.enCours.volId);
  if (i0 < 0) return vide;
  const fins = new Map(cfg.fins.map(f => [f.apres, f]));
  let carnet = Number(cfg.enCours.carnet) || 1, page = Number(cfg.enCours.page) || formatCarnet(cfg, carnet).premiere, ligne = 0, derniereFin = null;
  const pos = new Map(), fin = new Map();
  for (const v of vols.slice(i0)) {
    ligne++;
    pos.set(v.id, { carnet, page, ligne });
    const f = fins.get(v.id);
    if (f) {
      fin.set(v.id, { type: f.type, carnet, page }); derniereFin = v.id;
      if (f.type === 'carnet') { carnet++; page = formatCarnet(cfg, carnet).premiere; } else page++;
      ligne = 0;
    }
  }
  return { pos, fin, courante: { carnet, page, lignes: formatCarnet(cfg, carnet).lignes, n: ligne, derniere: formatCarnet(cfg, carnet).derniere }, derniereFin };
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
