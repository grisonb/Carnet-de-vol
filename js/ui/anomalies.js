// v0.61 (R155) : anomalies du carnet, calculées UNE fois par changement du carnet (4 000 vols : une passe + un tri) et partagées
// par l'accueil (triangle « ! », bouton jaune) et la saisie (cadre « Anomalie détectée »). Affichage seulement.
import { etat } from '../etat.js';
import { terrain } from '../terrains.js';
import { anomaliesDuCarnet, estIgnore } from '../anomalies.js';
import { paginationActuelle } from './papier.js'; // v0.90 (R230) : carnet papier plein

let cache = { cle: null, map: new Map() };
// v0.85 (R219) : « vol dans le futur » : recalculé dès que l'heure de départ du prochain vol futur est passée (à l'affichage)
const perime = c => c.cle !== `${etat.revision}|${etat.vols.length}|${etat.avions.size}` || c.vols !== etat.vols || Date.now() >= (c.map.prochainFutur ?? Infinity);
// vrai quand un « vol dans le futur » vient de passer : l'accueil doit se redessiner (app.js, à l'affichage)
export const anomaliesPerimees = () => cache.cle !== null && Date.now() >= (cache.map.prochainFutur ?? Infinity);
// v0.90 (R230) : dernière page du carnet pleine sans carnet suivant : « ! » sur les vols en trop (calcul du carnet papier, rien d'enregistré)
function avecCarnetPlein(map) {
  const trop = paginationActuelle().trop;
  if (!trop || !trop.size) return map;
  const parId = new Map(etat.vols.map(v => [v.id, v]));
  for (const [id, n] of trop) {
    if (estIgnore(parId.get(id))) continue;
    if (!map.has(id)) map.set(id, []);
    map.get(id).push({ type: 'k', cle: 'k', texte: `Carnet ${n} plein : ajoute le carnet suivant dans Format Carnet Papier` });
  }
  return map;
}
export function anomaliesActuelles() {
  const cle = `${etat.revision}|${etat.vols.length}|${etat.avions.size}`;
  if (perime(cache)) cache = { cle, vols: etat.vols, map: avecCarnetPlein(anomaliesDuCarnet(etat.vols, etat.avions, c => terrain(c))) };
  return cache.map;
}
export const anomaliesDe = id => anomaliesActuelles().get(id) || [];
// Triangle jaune « ! » dessiné par l'app (pas un emoji)
export const TRIANGLE = '<svg viewBox="0 0 24 22" width="20" height="18" aria-hidden="true"><path d="M12 1.5 L23 20.5 H1 Z" fill="#f5c400" stroke="#1b2433" stroke-width="2" stroke-linejoin="round"/><rect x="10.8" y="7" width="2.4" height="7.5" rx="1" fill="#1b2433"/><circle cx="12" cy="17.3" r="1.4" fill="#1b2433"/></svg>';
// v0.62 (R156) : les mêmes, vols ignorés compris (liste « Ignorées », corrections notées à l'enregistrement)
let cacheB = { cle: null, map: new Map() };
export function anomaliesBrutes() {
  const cle = `${etat.revision}|${etat.vols.length}|${etat.avions.size}`;
  // v1.03 : « Carnet N plein » (R230) aussi, exactement comme à l'affichage : sinon enregistrer un vol qui a ce « ! » notait une fausse
  // correction (l'anomalie semblait disparue alors que le « ! » restait)
  if (perime(cacheB)) cacheB = { cle, vols: etat.vols, map: avecCarnetPlein(anomaliesDuCarnet(etat.vols, etat.avions, c => terrain(c), { avecIgnorees: true })) };
  return cacheB.map;
}
