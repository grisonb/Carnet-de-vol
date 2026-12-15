// v1.06 (R260) : totaux de bas de page du carnet papier (bulle « Fin page » de l'accueil). Logique pure (testée sous Node).
// Mêmes valeurs par vol que le PDF EASA (`valeursVol` de pdf.js : SE / ME / multi, temps total (0 pour une séance de simulateur),
// atterrissages, approches, nuit, IFR, CDB / copi / DC / instr, simu). « Page » = vols de cette page papier (repères R230) ; « pages
// précédentes » = tous les vols écrits avant, depuis le tout premier vol du carnet électronique (tous carnets) ; « total » = les deux.
// Vols de simulation NPF exclus (l'ordre reçu n'en contient pas) ; vols dans le futur exclus. Rien n'est enregistré.
import { valeursVol, COLONNES_TOTAUX, totauxVides } from './pdf.js';
import { arrondiDixieme } from './temps.js';

// Vol dans le futur : même règle que le « ! » (anomalies.js, j) : départ (date + heure UTC) après maintenant ; sans heure : date après aujourd'hui (UTC)
export function estFutur(v, maintenant = Date.now()) {
  if (!v || !v.date) return false;
  const h = /^\d\d:\d\d$/.test(v.hDep || '') ? Date.parse(`${v.date}T${v.hDep}:00Z`) : null;
  return h !== null && Number.isFinite(h) ? h > maintenant : v.date > new Date(maintenant).toISOString().slice(0, 10);
}

const somme = (vols, avions) => {
  const t = totauxVides();
  for (const v of vols) { if (v.raye === true) continue; const x = valeursVol(v, avions.get(v.avionId)); for (const k of COLONNES_TOTAUX) t[k] += x[k] || 0; } // v1.08 (R263) : ligne rayée : 0
  return t;
};

// ordre : vols du carnet dans l'ORDRE DU PAPIER (du plus ancien, sans simulations NPF) ; pos : Map id -> { carnet, page } (pagination) ;
// finId : vol après lequel la page se termine (bulle « Fin page » / « Fin carnet »).
// estDixiemes(vol) : vrai si le vol est sur un type « Temps en dixièmes » (la page est alors écrite en dixièmes).
// Renvoie null si le vol n'est pas dans l'ordre ; sinon { carnet, page, vols, page: {…}, precedentes: {…}, total: {…}, dixiemes }.
export function totauxDePage(ordre, pos, finId, avions, { maintenant = Date.now(), estDixiemes = () => false } = {}) {
  const iFin = ordre.findIndex(v => v.id === finId), p = pos.get(finId);
  if (iFin < 0 || !p) return null;
  let iDebut = iFin;
  while (iDebut > 0) { const q = pos.get(ordre[iDebut - 1].id); if (!q || q.carnet !== p.carnet || q.page !== p.page) break; iDebut--; }
  const garde = v => !estFutur(v, maintenant);
  const volsPage = ordre.slice(iDebut, iFin + 1).filter(garde), avant = ordre.slice(0, iDebut).filter(garde);
  const page = somme(volsPage, avions), precedentes = somme(avant, avions);
  const total = Object.fromEntries(COLONNES_TOTAUX.map(k => [k, page[k] + precedentes[k]]));
  return { carnet: p.carnet, page: p.page, vols: volsPage.length, totaux: { page, precedentes, total }, dixiemes: volsPage.some(estDixiemes) };
}

// Cases « heures | dixièmes » (ou « heures | minutes ») des 3 lignes d'une colonne de temps. En dixièmes, les cumuls sont arrondis
// au dixième comme le carnet papier (arrondiDixieme : 0-2 min en dessous, 3-5 au-dessus) et la page = total − pages précédentes :
// page + précédentes = total, toujours, et le total temps de la dernière page = le temps exact des Totaux arrondi au dixième.
export function casesTemps(minPage, minPrec, dixiemes) {
  const vide = () => ['', ''];
  if (!dixiemes) {
    const c = m => (m ? [String(Math.floor(m / 60)), String(Math.round(m) % 60).padStart(2, '0')] : vide());
    return [c(minPage), c(minPrec), c(minPage + minPrec)];
  }
  const tPrec = arrondiDixieme(minPrec) / 6, tTot = arrondiDixieme(minPage + minPrec) / 6, tPage = tTot - tPrec;
  const c = t => (t ? [String(Math.floor(t / 10)), String(t % 10)] : vide());
  return [c(tPage), c(tPrec), c(tTot)];
}
