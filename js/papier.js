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
