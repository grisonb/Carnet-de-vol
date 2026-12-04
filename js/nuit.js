// Temps de nuit. v0.77 (R207) : règle française : de 30 minutes après le coucher du Soleil jusqu'à 30 minutes avant son lever
// (coucher / lever : centre du Soleil à −0,833° : réfraction et demi-diamètre, comme les éphémérides). Avant la v0.77 : fin / début
// du crépuscule civil (centre du Soleil à plus de 6° sous l'horizon), gardée seulement pour les anomalies des vols enregistrés.
// Calcul minute par minute le long de la route directe (inchangé). Sert au calcul automatique d'un vol neuf (fiche, NPF-Q400).

const RAD = Math.PI / 180;
export const SEUIL_NUIT = -6;

// Hauteur du Soleil (degrés) à un instant (ms UTC) et un lieu. Précision ~0,01°.
export function hauteurSoleil(ms, lat, lon) {
  const n = ms / 86400000 + 2440587.5 - 2451545.0; // jours depuis J2000
  const L = (280.460 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ad = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const tsmg = ((280.46061837 + 360.98564736629 * n) % 360) * RAD;
  const ah = tsmg + lon * RAD - ad;
  const phi = lat * RAD;
  const s = Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ah);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

// avant la v0.77 (crépuscule civil) : seulement pour les anomalies (« ! ») des vols déjà enregistrés, qui ne changent pas
export const estNuitCrepuscule = (ms, lat, lon) => hauteurSoleil(ms, lat, lon) < SEUIL_NUIT;
// v0.77 (R207) : nuit = au moins 30 min après le coucher et au moins 30 min avant le lever
export const HAUTEUR_COUCHER = -0.833, DECALAGE_NUIT_MIN = 30;
export const estNuit = (ms, lat, lon) => hauteurSoleil(ms - DECALAGE_NUIT_MIN * 60000, lat, lon) < HAUTEUR_COUCHER
  && hauteurSoleil(ms + DECALAGE_NUIT_MIN * 60000, lat, lon) < HAUTEUR_COUCHER;

// v0.86 (R225) : coucher du Soleil officiel (centre à −0,833°, même calcul que la nuit, sans les 30 min) le jour `date` (AAAA-MM-JJ)
// au lieu (lat, lon) : instant en ms UTC, arrondi à la minute ; null s'il n'y a pas de coucher ce jour-là (régions polaires).
// Cherché après le midi solaire (pas de 10 min, puis par dichotomie).
export function coucherSoleil(date, lat, lon) {
  const midi = Date.parse(`${date}T12:00:00Z`) - (lon / 15) * 3600000;
  if (!Number.isFinite(midi) || !Number.isFinite(lat) || !Number.isFinite(lon) || hauteurSoleil(midi, lat, lon) < HAUTEUR_COUCHER) return null;
  const PAS = 600000;
  for (let t = midi; t < midi + 13 * 3600000; t += PAS) {
    if (hauteurSoleil(t + PAS, lat, lon) >= HAUTEUR_COUCHER) continue;
    let a = t, b = t + PAS;
    while (b - a > 1000) { const m = (a + b) / 2; if (hauteurSoleil(m, lat, lon) >= HAUTEUR_COUCHER) a = m; else b = m; }
    return Math.round(b / 60000) * 60000;
  }
  return null;
}

// Point à la fraction f (0..1) de l'arc de grand cercle entre a et b ({lat, lon})
export function interpoler(a, b, f) {
  const p1 = a.lat * RAD, l1 = a.lon * RAD, p2 = b.lat * RAD, l2 = b.lon * RAD;
  const d = 2 * Math.asin(Math.sqrt(Math.sin((p2 - p1) / 2) ** 2
    + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
  const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
  const z = A * Math.sin(p1) + B * Math.sin(p2);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / RAD, lon: Math.atan2(y, x) / RAD };
}

// Minutes de nuit d'un vol : départ à debutMs, durée en minutes, points = terrains dans l'ordre
// (départ, escales, arrivée). Le temps est réparti sur les tronçons selon leur longueur.
export function minutesDeNuit(debutMs, duree, points) {
  if (!duree || !points.length) return 0;
  const legs = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const d = Math.hypot(b.lat - a.lat, (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD));
    legs.push({ a, b, d });
    total += d;
  }
  const position = f => {
    if (!legs.length || total === 0) return points[0];
    let reste = f * total;
    for (const l of legs) {
      if (reste <= l.d || l === legs[legs.length - 1]) return interpoler(l.a, l.b, l.d ? Math.min(1, reste / l.d) : 0);
      reste -= l.d;
    }
    return points[points.length - 1];
  };
  let nuit = 0;
  for (let i = 0; i < duree; i++) {
    const p = position((i + 0.5) / duree);
    if (estNuit(debutMs + (i + 0.5) * 60000, p.lat, p.lon)) nuit++;
  }
  return nuit;
}

// v0.54 (R134) : répartition de n atterrissages (à l'arrivée) entre jour et nuit : vol fini de jour -> tous de jour ;
// commencé de jour et fini de nuit -> 1 de nuit, les autres de jour ; entièrement de nuit -> tous de nuit
export function repartitionAtterrissages(n, nuitDebut, nuitFin) {
  if (!nuitFin || n <= 0) return { jour: Math.max(0, n), nuit: 0 };
  return nuitDebut ? { jour: 0, nuit: n } : { jour: n - 1, nuit: 1 };
}
