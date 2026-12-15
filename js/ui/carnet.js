// Écran Carnet (accueil) : TOTAL HdV, 3/7/30 jours, recherche, liste des vols par mois.
// La liste s'affiche par paquets de 40 cartes au fil du défilement (fluide avec 4000+ vols).
// v0.13 : la liste garde sa place quand on ouvre / referme un vol ; « Voir dans le carnet » sur un résultat de
// recherche ouvre la liste complète SUR ce vol (fenêtre qui commence à ce vol : les vols plus récents se chargent
// quand on remonte) ; bouton « ↑ Dernier vol » pour revenir en haut en un geste.

import { $, esc, codeAvecDrapeau, codeEcart, enchainerDates, toast, FLECHE, CHEVRON, fleches } from './commun.js';
import { ordrePapierRecent, refValide, racinePapier, orphelinsPapier, texteDoublePage } from '../papier.js';
import { paginationActuelle, texteLigne, ouvrirTotauxPage } from './papier.js';
import { etat, avionDe, reglage, enregistrerReglage, ecrireReglageDiscret, nomAfficheVol, enregistrerVol } from '../etat.js';
import { estAReporter, basculerReport, nbAReporter } from '../report.js';
import { anomaliesActuelles, TRIANGLE } from './anomalies.js';
import { activerGlisser } from './glisser.js';
import { instExamDuVol, ROLES_IE } from '../inst-exam.js';
import { ajusterSocle } from './socle.js';
import { demanderSuppression, initSuppression } from './suppression.js';
import { BANDE_GENERAL, choixParType, valeurBande, basculerChoix, deplacerChoix, normaliserBande } from '../bande.js';
import { hm, heureH, dateFr, aujourdhui, MOIS, arriveeLendemain, dateValide, dureeAffichee } from '../temps.js';
import { dixiemesAvion } from '../vols-groupes.js';
import { typeFraisCarte } from './frais.js';
import { heuresLocales } from '../fuseaux.js';
import { fuseau, terrain } from '../terrains.js';
import { coucherSoleil } from '../nuit.js'; // v0.86 (R225)
import { versLocal } from '../fuseaux.js';
import { FONCTIONS, COMPTEURS, identiteAvion, estSimulation, estRaye } from '../modele.js';
import { listeCompteurs } from '../compteurs.js';
const LARGAGES = new Set(COMPTEURS.filter(c => /^lrg/.test(c.court)).map(c => c.cle));
let memoBulles = null; // v0.56 (R144) : liste des compteurs recalculée seulement si leurs réglages changent
function compteursBulles() {
  const f = reglage('compteursFiches'), o = reglage('compteurs');
  if (!memoBulles || memoBulles.f !== f || memoBulles.o !== o) memoBulles = { f, o, l: listeCompteurs(f, o).filter(c => c.cle !== 'feux') };
  return memoBulles.l;
}
import { pastilleFeu, pastillesRegles, texteMissions, normaliser } from '../missions.js';
import { heuresDerniersJours, totalHdV, calculerTotaux } from '../totaux.js';
import { lireDate, filtreDate } from '../recherche.js';

const PAQUET = 40;
let resultats = [];
let debut = 0;        // premier vol affiché (> 0 quand la liste est ouverte sur un vol plus ancien)
let affiches = 0;     // fin (exclue) des vols affichés
let moisCourant = '';
let place = null;     // place dans la liste : { id du premier vol visible, sa position à l'écran, défilement }
let enRecherche = false;
let ouvrirVol = () => {};
const index = new WeakMap();

function texteRecherche(v) {
  let t = index.get(v);
  if (t === undefined) {
    const a = avionDe(v);
    t = normaliser([v.dep, v.arr, ...(v.escales || []).map(e => e.code), a && a.immat, a && a.nom, a && a.modele,
      v.indicatif, ...(v.missions || []), v.remarques, v.nomCdB, v.nomCopi, v.nomEleve, v.nomInstructeur, v.nomExaminateur, // v0.53 : + examinateur
      ...(v.etiquettes || [])].filter(Boolean).join(' '));
    index.set(v, t);
  }
  return t;
}

export function ligneHeures(v) {
  if (!v.hDep || !v.hArr) {
    if (v.hDep) return `${heureH(v.hDep)} UTC`;
    return 'Heures non renseignées';
  }
  if (v.mode === 'utc') {
    return `${heureH(v.hDep)} UTC → ${heureH(v.hArr)} UTC${arriveeLendemain(v.hDep, v.hArr) ? ' (J+1)' : ''}`;
  }
  const l = heuresLocales(v.date, v.hDep, v.hArr, fuseau(v.dep), fuseau(v.arr));
  return `${heureH(l.dep)} LOC → ${heureH(l.arr)} LOC${l.jPlus > 0 ? ` (J+${l.jPlus})` : ''}`;
}

// Date affichée : date locale du départ en mode LOC (gardée par vol : la période la relit pour chaque vol)
const datesAffichees = new WeakMap();
export function dateAffichee(v) {
  let d = datesAffichees.get(v);
  if (d === undefined) {
    d = v.mode !== 'utc' && v.hDep ? heuresLocales(v.date, v.hDep, v.hArr || v.hDep, fuseau(v.dep), fuseau(v.arr)).dateLocDep : v.date;
    datesAffichees.set(v, d);
  }
  return d;
}

// ---------- v0.86 (R225) : heure du coucher du Soleil (CS) au terrain d'arrivée, pour la date du vol (affichage seulement) ----------
// { date (UTC du vol), arr (code), arrPos ({ lat, lon } sans code), mode 'loc' | 'utc' } -> { h: '17h02', z: vrai en UTC } | null
// (arrivée absente ou position inconnue). LOC : heure du fuseau du terrain ; UTC, ou position sans terrain connu : « Z ».
const cacheCS = new Map();
export function heureCS({ date, arr, arrPos, mode }) {
  const t = arr ? terrain(arr) : null;
  const pos = t && Number.isFinite(t.lat) && Number.isFinite(t.lon) ? t : (!t && arrPos && Number.isFinite(arrPos.lat) && Number.isFinite(arrPos.lon) ? arrPos : null);
  if (!date || !pos || !dateValide(date)) return null;
  const k = `${date}|${pos.lat}|${pos.lon}|${mode}|${t ? t.tz : ''}`;
  if (cacheCS.has(k)) return cacheCS.get(k);
  const ms = coucherSoleil(date, pos.lat, pos.lon);
  let r = null;
  if (ms !== null) {
    const iso = new Date(ms).toISOString(), hU = iso.slice(11, 16);
    r = mode === 'utc' || !t ? { h: heureH(hU), z: true } : { h: heureH(versLocal(iso.slice(0, 10), hU, t.tz).heure), z: false };
  }
  if (cacheCS.size > 5000) cacheCS.clear();
  cacheCS.set(k, r);
  return r;
}
// petit soleil couchant dessiné par l'app (pas un emoji)
export const SOLEIL_COUCHANT = '<svg class="cs-ic" width="14" height="12" viewBox="0 0 14 12" aria-hidden="true"><path d="M1 10.3h12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M3.5 10a3.5 3.5 0 0 1 7 0z" fill="#f2a900"/><path d="M7 1.2v2M2.6 3.2l1.2 1.3M11.4 3.2l-1.2 1.3" stroke="#f2a900" stroke-width="1.3" stroke-linecap="round"/></svg>';
export const texteCS = r => (r ? `CS ${r.h}${r.z ? ' Z' : ' L'}` : ''); // v0.96 (R246) : « L » en heure locale (comme « Z » en UTC), cartes et fiche

// ---------- v0.31 (R71) : période de la loupe ----------
// « JJ/MM/AAAA » (ou JJMMAAAA, J/M/AAAA) -> « AAAA-MM-JJ » ; null si incomplète ou impossible
export function lireJour(t) {
  const s = String(t || '').trim();
  let m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/) || s.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return dateValide(iso) ? iso : null;
}
// Chiffres tapés -> « JJ/MM/AAAA » au fil de la frappe
export function formaterJour(t) {
  const s = String(t || '');
  // seulement des chiffres, avec les « / » déjà mis par l'app (JJ/MM/…) ; « 1/2/2025 » tapé à la main reste tel quel
  if (!/^\d{0,2}$|^\d{2}\/?\d{0,2}$|^\d{2}\/\d{2}\/?\d*$|^\d+$/.test(s)) return s;
  const c = s.replace(/\//g, '').slice(0, 8);
  return c.length > 4 ? `${c.slice(0, 2)}/${c.slice(2, 4)}/${c.slice(4)}` : c.length > 2 ? `${c.slice(0, 2)}/${c.slice(2)}` : c;
}
// v0.93 (R237) : « Du » / « Au » de la recherche en JJ/MM/AA (JJ/MM/AAAA toujours accepté) : AA > année en cours (sur 2 chiffres)
// -> 19AA, sinon 20AA. « 051226 », « 05/12/26 », « 05/12/2026 », « 5/12/26 » -> « 2026-12-05 » ; null si incomplète ou impossible.
export function lireJourCourt(t, auj = aujourdhui()) {
  const s = String(t || '').trim();
  const m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/) || s.match(/^(\d{2})(\d{2})(\d{2}|\d{4})$/);
  if (!m) return null;
  const a = m[3].length === 4 ? m[3] : `${Number(m[3]) > Number(auj.slice(2, 4)) ? '19' : '20'}${m[3]}`;
  const iso = `${a}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return dateValide(iso) ? iso : null;
}
export const jourCourt = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}`; // « 2026-12-05 » -> « 05/12/26 »
// Période voulue : null (aucune) | { du, au, texte } | { erreur }
export function periodeDe(duTexte, auTexte, auj = aujourdhui()) {
  const du = lireJourCourt(duTexte, auj), au = lireJourCourt(auTexte, auj); // v0.93 (R237)
  if (!du && !au) return null;
  if (du && au && au < du) return { erreur: 'La date « Au » est avant la date « Du » : rien n\'est filtré.' };
  const fin = au || auj;
  return { du: du || '0000-01-01', au: fin,
    texte: du ? `Période : du ${dateFr(du)} au ${dateFr(fin)}${au ? '' : ' (aujourd\'hui)'}` : `Période : jusqu'au ${dateFr(fin)}` };
}
let periode = null;
const dansPeriode = v => { const d = dateAffichee(v) || ''; return d >= periode.du && d <= periode.au; };
// v0.96 (R245) : croix de « Rechercher » (celle de l'appli) : visible si la recherche est ouverte et contient du texte
const majCroixQ = () => { $('[data-qx]').hidden = $('#q').hidden || !$('#q').value; };
function lirePeriode() {
  for (const id of ['p-du', 'p-au']) $(`[data-px="${id}"]`).hidden = !$(`#${id}`).value; // v0.95 (R241) : croix si le champ est rempli
  majCroixQ(); // v0.96 (R245)
  const p = periodeDe($('#p-du').value, $('#p-au').value);
  periode = p && !p.erreur ? p : null;
  $('#p-err').hidden = !(p && p.erreur);
  $('#p-err').textContent = p && p.erreur ? p.erreur : '';
  $('#periode-bandeau').hidden = !periode;
  $('#pb-txt').textContent = periode ? periode.texte : '';
}
export function effacerPeriode() {
  $('#p-du').value = ''; $('#p-au').value = '';
  lirePeriode();
}

// v0.28 (R66) : couleur de la pastille du temps de vol = couleur de l'étiquette qui donne le type du vol, avec les
// MÊMES règles que les étiquettes de la carte : feu (pastilleFeu), puis GAAR (v0.35, R87), puis Entraînement (règle de
// pastille « Entraînement », par défaut les missions qui commencent par « ENT. »), puis IFR (temps IFR), sinon sable.
export function couleurTemps(feu, regles, v) {
  if (feu) return 'feu'; // v0.29 (R68) : TOUT vol feu (« Feu n°… » plein ou « Feu » en contour) : pastille pleine, couleur « Feu n°… »
  // v0.35 (R87) : étiquette « GAAR » (même règle que l'étiquette : pastillesRegles) : framboise, avant Entraînement
  if (regles.some(p => p.toUpperCase() === 'GAAR')) return 'gaar';
  if (regles.some(p => p.toUpperCase() === 'ENTRAÎNEMENT')) return 'mi';
  if (v.tempsIFR) return 'ifr';
  return 'sable';
}

export function carteVol(v, voir = false) {
  const a = avionDe(v);
  // v0.67 (R164) : type avec « Temps en dixièmes » : temps encadré et bulles IFR / Nuit en dixièmes (1.4) ; sinon 1h24
  const dx = dixiemesAvion(a, reglage('dixiemesTypes')), D = m => dureeAffichee(m, dx);
  const esc0 = (v.escales || []).map(e => e.code || e.nom || '?');
  const taille = esc0.length > 2 ? ' xsmall' : esc0.length > 1 ? ' small' : '';
  // v0.95 (R244) : écart heure locale - UTC à la date du vol après chaque code (« LFKJ (+2) → LFTW (+2) »)
  const ms = Date.parse(`${v.date}T${/^\d\d:\d\d$/.test(v.hDep || '') ? v.hDep : '12:00'}:00Z`), ce = c => codeEcart(c, ms);
  const route = esc0.length
    ? `${ce(v.dep)} <span class="via">${CHEVRON} ${esc0.map(ce).join(` ${CHEVRON} `)} ${CHEVRON}</span> ${ce(v.arr)}` // v0.99 (R251) : signes centrés
    : `${ce(v.dep)} ${FLECHE} ${ce(v.arr)}`;
  const modele = a ? (a.sim ? 'Simulateur' + (a.fstd ? ' ' + a.fstd : '') : (a.modele || a.typeOACI)) : '';
  // Nom de l'avion (couleur Avion), immatriculation, modèle en petit gris coupé par « … » (R32)
  // v0.42 (R105) : la date n'est plus sur cette ligne : elle est en tête de la carte, en gros
  const id = identiteAvion(a);
  const ligne = (id.nom ? `<b class="fl-nm">${esc(id.nom)}</b>` : '') + (id.immat ? `<b class="fl-reg">${esc(id.immat)}</b>` : '')
    + (modele ? `<span class="fl-mod">${esc(modele)}</span>` : '');
  const f = FONCTIONS[v.fonction] || FONCTIONS.cdb;
  const autre = v[f.champ];
  // Couleurs : fonction violet, missions orange, IFR bleu, nuit foncé, feu rouge, largages jaune
  // v0.52 (R126) : bulle CdB (vert foncé) et Copi (vert clair) reconnaissables ; DC, Inst., Élève… gardent le violet
  const fnClasse = t => (/^cdb/i.test(t) ? ' fn-cdb' : /^copi/i.test(t) ? ' fn-copi' : '');
  const puces = [`<span class="chip fn${fnClasse(f.puce)}">${esc(f.puce)}</span>`];
  // v0.55 (R136) : nom selon la règle d'affichage (trigramme, sinon nom, sinon prénom) ; le vol garde son texte
  if (autre && autre !== 'SELF') puces.push(`<span class="chip fn${fnClasse(f.puceAutre)}">${esc(f.puceAutre)} ${esc(nomAfficheVol(autre))}</span>`);
  // v0.53 (R130) : instructeur / examinateur en plus, juste après l'autre pilote, couleur Copi
  for (const x of instExamDuVol(v)) puces.push(`<span class="chip fn fn-copi fn-ie">${ROLES_IE[x.role].puce} ${esc(nomAfficheVol(x.nom))}</span>`);
  const feu = pastilleFeu(v);
  if (feu) puces.push(`<span class="chip ${feu.plein ? 'feu' : 'feu2'}">${esc(feu.texte)}</span>`);
  const regles = pastillesRegles(v, reglage('regles'));
  // v0.31 (R70) : l'étiquette « Entraînement » a son orange franc (classe ent), comme la pastille du temps de vol
  // v0.35 (R86) : « GAAR » a sa couleur (framboise) ; les autres pastilles de règles gardent l'orange pâle commun
  // v0.54 (R132) : une pastille « MISSION » s'écrit « Mission »
  for (const p of regles) puces.push(`<span class="chip mi${p.toUpperCase() === 'ENTRAÎNEMENT' ? ' ent' : p.toUpperCase() === 'GAAR' ? ' gaar' : ''}">${esc(p.trim().toUpperCase() === 'MISSION' ? 'Mission' : p)}</span>`);
  // v0.38 (R96) : largages (« N lrg… ») : contour rouge sur un vol feu, orange sur un entraînement (feu d'abord), sinon jaune
  const entrainement = regles.some(p => p.toUpperCase() === 'ENTRAÎNEMENT');
  const lrg = feu ? ' lrg-feu' : entrainement ? ' lrg-ent' : '';
  // v0.56 (R144) : tous les compteurs qui ont une valeur (d'origine ou créés), avec leur nom choisi, dans l'ordre choisi
  for (const c of compteursBulles()) {
    const n = v.compteurs && v.compteurs[c.cle];
    if (n > 0) puces.push(`<span class="chip hl${LARGAGES.has(c.cle) ? lrg : ''}">${n} ${esc(c.court)}</span>`);
  }
  // v0.38 (R97 / R98) : « N att » = atterrissages de jour (contour noir) ; ceux de nuit à part : « N att nuit » (comme « Nuit »)
  // v0.96 (R248) : 2e ligne, dans un cadre fin ajusté au contenu : ce qui se reporte sur le carnet papier, dans l'ordre att. jour, att. nuit,
  // approches, temps de nuit, temps IFR (mêmes pastilles, mêmes couleurs) ; pas de cadre s'il n'y en a aucune
  const attJour = v.attJour || 0, attNuit = v.attNuit || 0, papier = [];
  if (attJour) papier.push(`<span class="chip att">${attJour} att</span>`);
  if (attNuit) papier.push(`<span class="chip nuit att-nuit">${attNuit} att nuit</span>`);
  if (v.approches > 0) papier.push(`<span class="chip appr">${v.approches} appr</span>`); // v0.28 (R65) : total (arrivée + terrains intermédiaires)
  if (v.tempsNuit) papier.push(`<span class="chip nuit">Nuit ${D(v.tempsNuit)}</span>`);
  if (v.tempsIFR) papier.push(`<span class="chip ifr">IFR ${D(v.tempsIFR)}</span>`);
  const mission = texteMissions(v);
  const duree = v.tempsTotal || v.simTemps || 0;
  const couleur = couleurTemps(feu, regles, v); // v0.38 (R94 / R95) : couleur du vol (pastille, barre de la remarque)
  // la carte se glisse vers la gauche pour faire apparaître « Supprimer » (avec confirmation)
  const anomalie = anomaliesActuelles().has(v.id); // v0.61 (R155)
  // v0.79 (R210) : écrit en retard sur le papier : cadre orange + « Écrit après le vol du JJ/MM/AAAA » (date du vol choisi)
  const refP = refValide(v, papierParId);
  // v1.08 (R262) : vol reporté plus loin : cadre et fond violets, pastille « ↓ Reporté » en haut (appui = descendre jusqu'à sa date)
  const tard = refP ? `<span class="fl-reporte" data-tard="${esc(v.id)}" role="link" aria-label="Reporté : écrit après le vol du ${esc(dateFr(dateAffichee(refP) || refP.date))}. Aller à sa date">↓ Reporté</span>` : '';
  // v1.08 (R263) : vol rayé : carte grisée, texte barré, pastille « Rayé · hors totaux »
  const raye = estRaye(v), tRaye = raye ? '<span class="fl-raye">Rayé · hors totaux</span>' : '';
  // v0.80 (R211) : « Carnet X · page N · ligne L » (petit, gris) pour les vols à partir du premier vol de la page en cours
  const qp = paginationActuelle().pos.get(v.id), cp = qp ? `<div class="fl-cp">${esc(texteLigne(qp))}${raye ? ' (rayée)' : ''}</div>` : '';
  return `<div class="swrow flrow"><button type="button" class="swdel" data-fdel="${esc(v.id)}" tabindex="-1">Supprimer</button><button type="button" class="flight swfront vol-${couleur}${estSimulation(v) ? ' sim' : ''}${anomalie ? ' avec-an' : ''}${refP ? ' tard' : ''}${raye ? ' raye' : ''}${!estSimulation(v) && typeFraisCarte(v) ? ' avec-ft' : ''}" data-id="${esc(v.id)}">
    ${estSimulation(v) ? '<div class="sim-bandeau fl-sim">SIMULATION VOL<small>hors totaux</small></div>' : ''}${tard}${tRaye}<div class="fl-top fl-tete"><b class="fl-date">${esc(dateFr(dateAffichee(v)))}</b>${(c => (c ? `<span class="fl-cs">${SOLEIL_COUCHANT}${esc(texteCS(c))}</span>` : ''))(heureCS({ date: v.date, arr: v.arr, arrPos: v.arriveePosition, mode: v.mode === 'utc' ? 'utc' : 'loc' }))}<span class="fl-route${taille}">${route}</span><span class="fl-bloc t-${couleur}">${D(duree)}</span></div>
    <div class="fl-id">${ligne}</div>
    <div class="fl-meta num">${fleches(esc(ligneHeures(v)).replace(/\b(LOC|UTC)\b/g, '<span class="fl-u">$1</span>'))}</div>
    <div class="chips">${puces.join('')}</div>${papier.length ? `<div class="chips chips-pap">${papier.join('')}</div>` : ''}
    ${mission ? `<div class="fl-rem">${esc(mission)}</div>` : ''}${cp}${voir ? `<span class="fl-voir" data-voir="${esc(v.id)}">Voir dans le carnet ›</span>` : ''}${anomalie ? `<span class="fl-an" role="img" aria-label="Anomalie à vérifier">${TRIANGLE}</span>` : ''}${rondReport(v)}</button></div>`;
}
// v0.61 (R154) : rond « reporté sur le carnet papier » en bas à droite (vert coché = reporté ; vide = à reporter).
// Zone d'appui 40 × 40 px ; un appui coche / décoche seulement (n'ouvre pas le vol). Pas pour un vol de simulation.
// dessiné en SVG : trait exact de 1,5 px (Chrome arrondit une bordure CSS de 1,5 px à 1 px)
// v0.69 (R170) : anneau noir (vol avec frais d'escale) : 2 px d'espace puis 2 px de trait, autour du rond (caché sinon)
const COCHE = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle class="fe-fond" cx="8" cy="8" r="9"/><circle class="fe-anneau" cx="8" cy="8" r="11"/><circle class="rond" cx="8" cy="8" r="7.25"/><path d="M4.6 8.3l2.3 2.3 4.5-4.9"/></svg>';
const LIB_FRAIS = { journee: { court: 'Jour.', long: 'vol journée' }, j1: { court: 'J.1', long: 'J.1' }, j2: { court: 'J.2', long: 'J.2' }, detachement: { court: 'Dét.', long: 'détachement' } };
function rondReport(v) {
  if (estSimulation(v)) return '';
  const fait = !estAReporter(v), frais = typeFraisCarte(v); // v0.69 (R170), v0.71 (R180) : case de ce vol
  // v0.75 (R199) : à gauche du rond cerclé : le type de frais en petit (« Jour. », « J.1 », « J.2 », « Dét. »)
  const ft = frais ? `<span class="fl-ft" aria-label="Frais : ${esc(LIB_FRAIS[frais].long)}">${LIB_FRAIS[frais].court}</span>` : '';
  return `${ft}<span class="fl-rep${fait ? ' on' : ''}${frais ? ' frais' : ''}" role="checkbox" aria-checked="${fait}" aria-label="${fait ? 'Reporté sur le carnet papier' : 'À reporter sur le carnet papier'}" data-rep="${esc(v.id)}">${COCHE}</span>`;
}
// v0.61 (R155) : bouton jaune « N vols à vérifier » (vols avec « ! ») ; appui : seulement ces vols, nouvel appui : tous.
// v0.66 (R162) : la ligne « À reporter sur le carnet : N vols » et son filtre sont supprimés (le rond de chaque carte reste).
// v0.79 (R210) : vol de référence supprimé : le vol revient à sa date ; un message, une seule fois par vol (réglage de cet appareil)
function annoncerOrphelinsPapier() {
  const cle = v => `${v.id}>${v.papierApres.id}`, vus = reglage('papierOrphelinsVus') || [], o = orphelinsPapier(etat.vols).filter(v => !vus.includes(cle(v)));
  if (!o.length) return;
  ecrireReglageDiscret('papierOrphelinsVus', [...vus, ...o.map(cle)].slice(-200)).catch(() => {});
  toast(o.length === 1 ? `Le vol après lequel le vol du ${dateFr(dateAffichee(o[0]) || o[0].date)} était écrit a été supprimé : ce vol revient à sa date.`
    : `${o.length} vols écrits en retard reviennent à leur date (le vol après lequel ils étaient écrits a été supprimé).`, 5000);
}
// v0.80 (R211) : trait « Fin page N · carnet X » entre le dernier vol d'une page et le vol suivant (au-dessus dans la liste)
function finDePage(v) {
  const f = paginationActuelle().fin.get(v.id);
  // v0.91 (R231) : à chaque changement de page (repère importé, clôture à la main ou toute seule) ; changement de carnet : « Fin carnet C »
  return f ? `<div class="fin-page${f.type === 'carnet' ? ' fin-carnet' : ''}" data-fin="${esc(v.id)}"><span role="button">${f.type === 'carnet' ? `Fin carnet ${f.carnet}` : `Fin page ${texteDoublePage(f.page)} · carnet ${f.carnet}`}</span></div>` : '';
}
let filtreAnomalies = false;
function majBoutonAnomalies() {
  const n = anomaliesActuelles().size, b = $('#an-btn');
  if (!n) filtreAnomalies = false;
  b.hidden = !n;
  b.setAttribute('aria-pressed', String(filtreAnomalies));
  document.body.classList.toggle('filtre-an', filtreAnomalies); // v0.94 (R238) : fond jaune pâle quand la liste est filtrée
  $('#an-n').textContent = `${n} vol${n > 1 ? 's' : ''} à vérifier`;
}

// v0.92 (R232) : en recherche (loupe ouverte) : bouton « Non reportés sur le papier N » (rond pas vert) ; appui = seulement ces vols
let filtreReportes = false;
// v0.93 (R235) : liste du filtre figée tant qu'on ne retouche pas le filtre, la recherche, les dates ou la loupe : un vol coché (ou
// validé) pendant ce temps reste affiché (rond vert, décochable). null = à recalculer.
let listeReportes = null;
const refiltrer = () => { listeReportes = null; };
function majBoutonReportes() {
  const n = nbAReporter(etat.vols), b = $('#nr-btn'), vu = !$('#q').hidden && (n > 0 || filtreReportes); // v0.93 (R235) : filtre actif : visible même à 0
  if (!vu) filtreReportes = false;
  b.hidden = !vu;
  b.setAttribute('aria-pressed', String(filtreReportes));
  $('#nr-n').textContent = String(n);
}

function afficherPaquet() {
  const fin = Math.min(resultats.length, affiches + PAQUET);
  let html = '';
  for (let i = affiches; i < fin; i++) {
    const v = resultats[i];
    const m = moisDe(v);
    // v0.91 (R231) : trait « Fin page » puis titre du mois (le titre reste juste au-dessus des vols de son mois)
    html += finDePage(v);
    if (m !== moisCourant) {
      moisCourant = m;
      html += enteteMois(m);
    }
    html += htmlFantomes(v); // v1.08 (R262)
    html += carteVol(v, enRecherche);
  }
  $('#list').insertAdjacentHTML('beforeend', html);
  ajusterTypes();
  affiches = fin;
}

// v0.45 (R115) : ligne avion des cartes sur UNE ligne : si le type (15 px) ne tient pas, il rapetisse par pas de 0,5 px
// jusqu'à 13 px, puis « … » (style). Seules les cartes pas encore ajustées sont mesurées (tout = après un changement de taille).
// v0.95 (R244) : route avec écarts UTC sur deux lignes (écran étroit) : écarts un peu plus petits, puis encore un peu
function ajusterEcarts(tout = false) {
  for (const r of document.querySelectorAll(tout ? '#list .fl-route' : '#list .fl-route:not([data-ec])')) {
    if (!r.clientWidth || !r.querySelector('.ecart')) continue;
    r.dataset.ec = '1'; r.classList.remove('ec-s', 'ec-xs');
    const lh = parseFloat(getComputedStyle(r).lineHeight) || 24, deux = () => r.getBoundingClientRect().height > lh * 1.5;
    if (deux()) { r.classList.add('ec-s'); if (deux()) { r.classList.remove('ec-s'); r.classList.add('ec-xs'); } }
  }
}
function ajusterTypes(tout = false) {
  ajusterEcarts(tout);
  const types = [...document.querySelectorAll(tout ? '#list .fl-mod' : '#list .fl-mod:not([data-aj])')];
  if (tout) for (const t of types) t.style.removeProperty('--mod');
  // carnet caché (largeur 0) : rien n'est marqué, l'ajustement se fera quand il réapparaîtra (montrer -> ajusterEntete)
  const tropLongs = types.filter(t => { if (!t.clientWidth) return false; t.dataset.aj = '1'; return t.scrollWidth > t.clientWidth + 0.5; });
  for (const t of tropLongs) {
    for (let k = 14.5; k >= 13; k -= 0.5) { t.style.setProperty('--mod', k + 'px'); if (t.scrollWidth <= t.clientWidth + 0.5) break; }
  }
}

// v0.71 (R179) : un seul titre par mois. Deux causes de titres en double : (1) les titres ajoutés en bas n'avaient pas de
// « data-mois » : quand la liste s'ouvrait sur un vol plus ancien (retour d'un vol, « Voir dans le carnet ») et que les vols plus
// récents étaient ajoutés au-dessus, le titre du même mois n'était pas reconnu ni retiré (titre au milieu du mois, même entre deux
// vols du même jour) ; (2) le mois venait de la date UTC alors que la carte montre la date locale (vol de soirée en heure locale).
const enteteMois = m => `<h3 class="month lbl" data-mois="${m}">${MOIS[Number(m.slice(5)) - 1] || ''} ${m.slice(0, 4)}</h3>`;
// v0.79 (R210) : un vol écrit en retard sur le papier est rangé dans le mois du vol après lequel il est écrit
let papierParId = new Map();
// v1.08 (R262) : lignes pointillées « ↑ Vol du JJ/MM · reporté plus haut » à la place de la date d'un vol reporté plus loin sur le papier :
// Map id du vol à sa date juste avant (plus ancien, pas lui-même reporté) -> [vols reportés]. Liste complète seulement (pas en recherche
// ni avec un filtre : on ne montre que ce qui est dans la liste).
let fantomes = new Map();
function calculerFantomes(parDate) {
  fantomes = new Map();
  parDate.forEach((v, i) => {
    if (!refValide(v, papierParId)) return;
    for (let j = i + 1; j < parDate.length; j++) {
      const p = parDate[j];
      if (refValide(p, papierParId)) continue;
      if (!fantomes.has(p.id)) fantomes.set(p.id, []);
      fantomes.get(p.id).push(v);
      return;
    }
  });
}
const htmlFantomes = v => (fantomes.get(v.id) || []).map(r => `<div class="fl-fantome" data-fant="${esc(r.id)}" role="link"><span>↑ Vol du ${esc(dateFr(dateAffichee(r) || r.date).slice(0, 5))} · reporté plus haut</span></div>`).join('');
// Aller à un élément de la liste (vol d'indice i dans resultats) : le charge au besoin, puis le met au milieu de l'écran
function allerA(i, sel) {
  if (i < 0) return;
  if (i < debut) rafraichirCarnet({ versVol: resultats[i].id });
  else while (affiches <= i + 1 && affiches < resultats.length) afficherPaquet();
  const el = document.querySelector(sel);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  el.classList.add('fl-vu'); setTimeout(() => el.classList.remove('fl-vu'), 1800);
}
function allerAuFantome(id) { // pastille « ↓ Reporté » -> ligne pointillée à sa date
  const k = [...fantomes].find(([, l]) => l.some(r => r.id === id));
  if (k) allerA(resultats.findIndex(v => v.id === k[0]), `.fl-fantome[data-fant="${CSS.escape(id)}"]`);
}
const allerAuReporte = id => allerA(resultats.findIndex(v => v.id === id), `.flight[data-id="${CSS.escape(id)}"]`); // ligne pointillée -> vol
const moisDe = v => { const r = refValide(v, papierParId) ? racinePapier(v, papierParId) : v; return (dateAffichee(r) || r.date || '').slice(0, 7); };

// Ajoute AU-DESSUS les vols plus récents (liste ouverte sur un vol ancien), sans faire bouger ce qu'on regarde
function afficherAvant() {
  if (debut <= 0) return;
  const de = Math.max(0, debut - PAQUET);
  let html = '', mois = '';
  for (let i = de; i < debut; i++) {
    const v = resultats[i], m = moisDe(v);
    html += finDePage(v); // v0.91 (R231) : trait puis titre du mois
    if (m !== mois) { mois = m; html += enteteMois(m); }
    html += htmlFantomes(v); // v1.08 (R262)
    html += carteVol(v, enRecherche);
  }
  const liste = $('#list'), repere = liste.querySelector('.flrow');
  const haut = repere ? repere.getBoundingClientRect().top : 0;
  let tete = liste.firstElementChild;
  if (tete && tete.matches('.fin-page')) tete = tete.nextElementSibling; // v0.91 : un trait peut précéder le titre
  if (tete && tete.matches('h3.month') && tete.dataset.mois === mois) tete.remove(); // même mois : un seul titre
  liste.insertAdjacentHTML('afterbegin', html);
  ajusterTypes();
  debut = de;
  if (repere) window.scrollBy(0, repere.getBoundingClientRect().top - haut);
  $('#list-debut').hidden = debut <= 0;
}

// Premier vol visible à l'écran (recherche par dichotomie : les cartes sont dans l'ordre)
function lirePlace() {
  const y = window.scrollY;
  if (y < 5) return null;
  const cartes = $('#list').querySelectorAll('.flight');
  let a = 0, b = cartes.length - 1, trouve = -1;
  while (a <= b) {
    const m = (a + b) >> 1;
    if (cartes[m].getBoundingClientRect().bottom > 0) { trouve = m; b = m - 1; } else a = m + 1;
  }
  if (trouve < 0) return { y };
  return { id: cartes[trouve].dataset.id, haut: cartes[trouve].getBoundingClientRect().top, y };
}

// Fait défiler pour que le vol « id » soit à « haut » pixels du haut de l'écran
function placerSur(id, haut) {
  const el = $('#list').querySelector(`.flight[data-id="${CSS.escape(id)}"]`);
  if (!el) return null;
  window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - haut));
  return el;
}

// Remet la liste à la place mémorisée (retour d'un vol, d'un autre onglet)
export function restaurerPlace() {
  if (!place) { window.scrollTo(0, 0); majBoutonHaut(); return; }
  if (!(place.id && placerSur(place.id, place.haut))) {
    while (affiches < resultats.length && document.documentElement.scrollHeight < place.y + innerHeight) afficherPaquet();
    window.scrollTo(0, place.y);
  }
  requestAnimationFrame(completer); requestAnimationFrame(completerAvant);
  majBoutonHaut();
}
// Avant de quitter l'écran Carnet
export function memoriserPlace() { if (!$('#v-carnet').hidden) place = lirePlace(); }
export function oublierPlace() { place = null; }

// Liste complète ouverte sur un vol (depuis un résultat de recherche)
export function voirDansCarnet(id) {
  $('#q').value = ''; $('#q').hidden = true; $('#periode').hidden = true; $('#q-open').setAttribute('aria-expanded', 'false');
  effacerPeriode(); // « Voir dans le carnet » : tout le carnet
  rafraichirCarnet({ versVol: id });
}

// « ↑ Dernier vol » : visible quand on est loin du haut de la liste
let bhEnAttente = false;
function majBoutonHaut() {
  const b = $('#top-btn');
  if (!b) return;
  const montrer = !$('#v-carnet').hidden && (debut > 0 || window.scrollY > innerHeight * 1.5);
  if (b.hidden === montrer) b.hidden = !montrer;
}
export function allerAuDernierVol() {
  place = null;
  if (debut > 0) rafraichirCarnet({ haut: true });
  window.scrollTo(0, 0);
  majBoutonHaut();
}

// ---------- Bande d'heures (mêmes calculs que l'écran Totaux) ----------
// v0.31 (R71) : avec une période, la bande d'heures et le TOTAL du haut ne comptent que ses vols
let cacheTotaux = { cle: '', t: null };
const cleTotaux = () => `${etat.revision}|${periode ? periode.du + '|' + periode.au : ''}|${aujourdhui()}`; // v0.52 : + le jour (« Année »)
const volsDuHaut = () => (periode ? etat.vols.filter(dansPeriode) : etat.vols);
function totauxCarnet() {
  if (cacheTotaux.cle !== cleTotaux()) cacheTotaux = { cle: cleTotaux(), t: calculerTotaux(volsDuHaut(), etat.avions) };
  return cacheTotaux.t;
}
// Totaux à jour : bande affichée tout de suite ; sinon calculée juste après l'affichage de la liste
let bandeEnAttente = false;
function rendreBande() {
  if (cacheTotaux.cle === cleTotaux()) return dessinerBande();
  if (bandeEnAttente) return;
  bandeEnAttente = true;
  setTimeout(() => { bandeEnAttente = false; dessinerBande(); }, 0);
}
// v0.46 (R120) : choix de la bande, anciens codes OACI convertis en noms de modèles (à l'affichage)
const bandeChoisie = () => normaliserBande(reglage('bandeHeures'), [...etat.avions.values()]);
function dessinerBande() {
  const t = totauxCarnet();
  const choix = bandeChoisie().map(c => valeurBande(c, t)).filter(Boolean);
  $('#h-strip').innerHTML = choix.length
    ? choix.map(v => `<div><b class="num">${esc(v.texte)}</b><span>${esc(v.lib)}</span></div>`).join('')
    : '<div class="empty">Touche ici pour choisir des heures à afficher</div>';
  ajusterEntete();
}
// v0.44 (R111) : la plus grande police qui tient sans retour à la ligne ni coupure. Repères (maximum) selon le nombre de
// cases : 1 -> 32 / 14 px, 2 -> 27 / 13, 3 -> 22 / 12,5, 4 et plus -> 18 / 11,5 (valeur / libellé) ; la police baisse par
// pas de 0,5 px tant qu'une valeur (ou un libellé) déborde de sa case. Total : 38 px au plus. Caché : refait à l'affichage.
const REPERES = [[32, 14], [27, 13], [22, 12.5], [18, 11.5]];
const deborde = el => el.scrollWidth > el.clientWidth + 0.5;
function ajusterTaille(conteneur, variable, elements, max, min) {
  for (let t = max; ; t -= 0.5) {
    conteneur.style.setProperty(variable, t + 'px');
    if (t <= min || !elements.some(deborde)) return t;
  }
}
function ajusterLigne(ligne) {
  if (!ligne || ligne.hidden || !ligne.clientWidth) return;
  const cases = [...ligne.children].filter(c => !c.classList.contains('empty'));
  if (!cases.length) return;
  const [v, l] = REPERES[Math.min(cases.length, 4) - 1];
  const valeurs = cases.map(c => c.querySelector('b')).filter(Boolean), libelles = cases.map(c => c.querySelector('span')).filter(Boolean);
  // v0.46 : une case ne descend jamais sous la largeur de ses textes (style) : c'est la BANDE qui doit tenir. Les
  // libellés rapetissent d'abord jusqu'à 10 px, puis les valeurs jusqu'à 14 px, puis les libellés jusqu'à 8 px et les
  // valeurs jusqu'à 9 px ; « … » (libellés) seulement en dernier recours
  const trop = els => () => deborde(ligne) || els.some(deborde);
  const reduire = (variable, depuis, jusqua, tropLong) => {
    let t = parseFloat(ligne.style.getPropertyValue(variable)) || depuis;
    while (tropLong() && t > jusqua) { t -= 0.5; ligne.style.setProperty(variable, t + 'px'); }
  };
  ligne.classList.remove('serre');
  ligne.style.setProperty('--bv', v + 'px'); ligne.style.setProperty('--bl', l + 'px');
  reduire('--bl', l, Math.min(l, 10), trop(libelles));
  reduire('--bv', v, Math.min(v, 14), trop(valeurs));
  reduire('--bl', l, 8, trop(libelles));
  reduire('--bv', v, 9, trop(valeurs));
  // puis la place libérée sert : valeurs, puis libellés, regrossissent tant que tout tient (jamais au-delà des repères)
  const agrandir = (variable, max, tropLong) => {
    let t = parseFloat(ligne.style.getPropertyValue(variable));
    while (t < max) { ligne.style.setProperty(variable, (t + 0.5) + 'px'); if (tropLong()) { ligne.style.setProperty(variable, t + 'px'); break; } t += 0.5; }
  };
  if (!deborde(ligne)) { agrandir('--bv', v, trop(valeurs)); agrandir('--bl', l, trop(libelles)); }
  if (deborde(ligne)) ligne.classList.add('serre'); // dernier recours : les cases peuvent rétrécir, « … » sur les libellés
}
export function ajusterEntete() {
  const tot = $('#h-total'), lab = document.querySelector('#h-carte .h-lab');
  if (tot && tot.clientWidth) {
    for (let t = 38; ; t -= 1) { tot.style.fontSize = t + 'px'; if (t <= 16 || !deborde(tot)) break; }
    lab.style.fontSize = '';
    for (let t = 11.5; deborde(lab) && t > 8; ) { t -= 0.5; lab.style.fontSize = t + 'px'; }
  }
  ajusterLigne($('#h-strip')); ajusterLigne($('#h-quick'));
  ajusterSocle(); // v0.51 (R125)
  ajusterTypes();
}
// « 5432h10 » : le « h » en plus petit (le texte lu reste « 5432h10 »)
function afficherTotal(texte) {
  const i = texte.lastIndexOf('h');
  $('#h-total').innerHTML = i < 0 ? esc(texte) : `${esc(texte.slice(0, i))}<small>h</small>${esc(texte.slice(i + 1))}`;
}
// v0.42 (R104) : cases 3 / 7 / 30 jours affichées (par défaut oui) ; réglage privé de l'appareil (ni synchro, ni NAS, ni sauvegarde)
const afficherJours = () => reglage('afficherJours') !== false;
function rendreChoixBande() {
  $('#hs-jours').setAttribute('aria-checked', String(afficherJours()));
  const t = totauxCarnet(), coches = bandeChoisie();
  const bouton = c => `<button type="button" data-hs="${esc(c.cle)}" aria-pressed="${coches.includes(c.cle)}">${esc(c.lib)}</button>`;
  // Ordre d'affichage : une ligne par valeur cochée, flèches ↑ ↓ à gauche, valeur à droite
  const lignes = coches.map(c => ({ c, v: valeurBande(c, t) })).filter(x => x.v);
  $('#hs-ordre').innerHTML = lignes.map(({ c, v }, i) => `<div class="prow"><span class="arrows">`
    + `<button type="button" data-hsmv="${i}" data-d="-1" aria-label="Monter ${esc(v.lib)}" ${i ? '' : 'disabled'}>↑</button>`
    + `<button type="button" data-hsmv="${i}" data-d="1" aria-label="Descendre ${esc(v.lib)}" ${i < lignes.length - 1 ? '' : 'disabled'}>↓</button>`
    + `</span><span class="pname">${esc(v.lib)}</span><b class="num">${esc(v.texte)}</b></div>`).join('')
    || '<p class="hint">Rien de coché pour l\'instant.</p>';
  $('#hs-gen').innerHTML = BANDE_GENERAL.map(bouton).join('');
  $('#hs-typ').innerHTML = choixParType(t, [...etat.avions.values()]).map(bouton).join('') || '<p class="hint">Aucun avion pour l\'instant.</p>';
}

export function ouvrirChoixBande() { rendreChoixBande(); $('#hs-modal').hidden = false; }

// options : haut = repartir du haut (nouvelle recherche…) ; versVol = ouvrir la liste sur ce vol ;
// retour = l'écran réapparaît (place mémorisée) ; sinon (modification pendant qu'on regarde) : on garde la place.
export function rafraichirCarnet({ haut = false, versVol = null, retour = false } = {}) {
  const auj = aujourdhui();
  if (haut) place = null;
  else if (!versVol && !retour && !$('#v-carnet').hidden) place = lirePlace();
  lirePeriode();
  const base = volsDuHaut();
  rendreBande();
  afficherTotal(hm(totalHdV(base)));
  // v0.31 (R71) : 3 / 7 / 30 jours comptent à partir d'aujourd'hui : masqués pendant une période
  // v0.42 (R104) : et masqués si l'interrupteur « Afficher 3, 7 et 30 jours » est éteint (réglage de cet appareil)
  $('#h-quick').hidden = !!periode || !afficherJours();
  if (!periode) $('#h-quick').innerHTML = [3, 7, 30].map(n =>
    `<div><span class="lbl">${n} jours</span><b>${hm(heuresDerniersJours(etat.vols, n, auj))}</b></div>`).join('');
  ajusterEntete();
  // Une date (06/05/25, 05/2025, 2025…) : les vols de cette date (date affichée sur la carte) ; sinon recherche texte
  const brut = $('#q').value, parDate = filtreDate(lireDate(brut)), q = normaliser(brut);
  resultats = parDate ? base.filter(v => parDate(dateAffichee(v) || '')) : q ? base.filter(v => texteRecherche(v).includes(q)) : base;
  majBoutonAnomalies();
  if (filtreAnomalies) { const m = anomaliesActuelles(); resultats = resultats.filter(v => m.has(v.id)); } // v0.61 (R155)
  majBoutonReportes();
  if (filtreReportes) { // v0.92 (R232) : avec le texte recherché ; v0.93 (R235) : liste figée
    if (!listeReportes) listeReportes = new Set(resultats.filter(estAReporter).map(v => v.id));
    resultats = resultats.filter(v => listeReportes.has(v.id));
  } else listeReportes = null;
  // v0.79 (R210) : ordre du carnet papier (un vol écrit en retard juste après le vol choisi) ; les totaux ci-dessus restent par date
  const parDateDesc = resultats;
  resultats = ordrePapierRecent(resultats); papierParId = new Map(resultats.map(v => [v.id, v]));
  if (!parDate && !q && !filtreAnomalies && !filtreReportes) calculerFantomes(parDateDesc); else fantomes = new Map(); // v1.08 (R262)
  annoncerOrphelinsPapier();
  enRecherche = !!(parDate || q); // « Voir dans le carnet » : seulement pour une recherche (pas pour une période seule)
  // Fenêtre : commence au vol visé (ou au vol mémorisé) s'il est loin dans la liste, sinon au début
  const cible = versVol || (place && place.id);
  const i = cible ? resultats.findIndex(v => v.id === cible) : -1;
  debut = i >= PAQUET ? i - 2 : 0;
  affiches = debut; moisCourant = '';
  $('#list').innerHTML = resultats.length ? ''
    : `<p class="hint">${etat.vols.length ? (periode ? 'Aucun vol ne correspond sur cette période.' : 'Aucun vol ne correspond.') : 'Aucun vol pour l\'instant. Touche « + Nouveau vol », ou importe FlyLog depuis l\'écran Plus.'}</p>`;
  $('#list-debut').hidden = debut <= 0;
  afficherPaquet();
  if (!$('#v-carnet').hidden) {
    if (versVol) {
      place = null;
      while (affiches < resultats.length && affiches < i + 6) afficherPaquet();
      const el = placerSur(versVol, 76);
      if (el) { el.classList.add('fl-vu'); setTimeout(() => el.classList.remove('fl-vu'), 1800); }
      requestAnimationFrame(completerAvant);
    } else if (!retour) restaurerPlace();
  }
  requestAnimationFrame(completer);
  majBoutonHaut();
}

export function initCarnet(ouvrir) {
  ouvrirVol = ouvrir;
  let attente = null;
  $('#q').addEventListener('input', () => {
    refiltrer(); // v0.93 (R235)
    // v0.93 (R236) : une date tapée dans « Rechercher » remplace la période Du / Au (les deux ne se mélangent pas)
    if (filtreDate(lireDate($('#q').value)) && ($('#p-du').value || $('#p-au').value)) { $('#p-du').value = ''; $('#p-au').value = ''; }
    clearTimeout(attente); attente = setTimeout(() => rafraichirCarnet({ haut: true }), 120);
  });
  // Touche loupe / Entrée du clavier : ferme le clavier pour laisser voir les résultats (le texte reste) (R39)
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#q').blur(); } });
  $('#q').addEventListener('input', majCroixQ);
  const qx = $('[data-qx]');
  qx.addEventListener('pointerdown', e => e.preventDefault()); qx.addEventListener('mousedown', e => e.preventDefault());
  qx.addEventListener('click', e => { e.preventDefault(); $('#q').value = ''; majCroixQ(); refiltrer(); rafraichirCarnet({ haut: true }); });
  // v0.31 (R71) : période (Du / Au) : chiffres mis en forme JJ/MM/AAAA au fil de la frappe
  for (const id of ['#p-du', '#p-au']) {
    $(id).addEventListener('input', e => {
      const f = formaterJour(e.target.value);
      if (f !== e.target.value) e.target.value = f;
      refiltrer(); // v0.93 (R235)
      // v0.93 (R236) : une date dans Du / Au vide « Rechercher » s'il contient une date (un texte sans date, LFTW, FEU…, reste)
      if (e.target.value && filtreDate(lireDate($('#q').value))) $('#q').value = '';
      clearTimeout(attente); attente = setTimeout(() => rafraichirCarnet({ haut: true }), 120);
    });
    // v0.93 (R237) : date complète affichée JJ/MM/AA (JJ/MM/AAAA tapé : raccourci en quittant le champ)
    $(id).addEventListener('change', e => { const d = lireJourCourt(e.target.value); if (d && e.target.value !== jourCourt(d)) e.target.value = jourCourt(d); });
    $(id).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  }
  enchainerDates($('#p-du'), $('#p-au')); // v0.71 (R184)
  // v0.95 (R241) : croix de « Du » / « Au » : vide le champ, sans clavier ni calendrier (le libellé ne donne pas le focus au champ)
  for (const b of document.querySelectorAll('[data-px]')) {
    b.addEventListener('pointerdown', e => e.preventDefault()); b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); const el = $(`#${b.dataset.px}`); el.value = ''; b.hidden = true; refiltrer(); rafraichirCarnet({ haut: true }); });
  }
  for (const id of ['#p-du', '#p-au']) $(id).addEventListener('input', () => { $(`[data-px="${id.slice(1)}"]`).hidden = !$(id).value; });
  $('#pb-x').addEventListener('click', () => { effacerPeriode(); refiltrer(); rafraichirCarnet({ haut: true }); });
  // Loupe : ouvre la recherche ; la refermer efface la recherche (la période reste, bandeau avec sa croix)
  $('#q-open').addEventListener('click', () => {
    const ouvrir = $('#q').hidden;
    refiltrer(); // v0.93 (R235)
    $('#q').hidden = !ouvrir;
    $('#periode').hidden = !ouvrir;
    $('#q-open').setAttribute('aria-expanded', String(ouvrir));
    majCroixQ(); // v0.96 (R245)
    if (ouvrir) { $('#q').focus(); majBoutonReportes(); }
    else if ($('#q').value || filtreReportes) { $('#q').value = ''; filtreReportes = false; rafraichirCarnet({ haut: true }); }
    else majBoutonReportes();
  });
  activerGlisser($('#list'), { largeur: 110, mode: 'decaler' });
  initSuppression();
  $('#list').addEventListener('click', e => {
    // v0.61 (R154) : le rond coche / décoche seulement (le vol ne s'ouvre pas)
    const r = e.target.closest('[data-rep]');
    if (r) {
      e.preventDefault();
      const v = etat.vols.find(x => x.id === r.dataset.rep);
      if (v) enregistrerVol(basculerReport(v), { garderDate: true });
      return;
    }
    const d = e.target.closest('[data-fdel]');
    if (d) {
      const v = etat.vols.find(x => x.id === d.dataset.fdel);
      d.closest('.swrow').classList.remove('ouvert');
      if (v) demanderSuppression(v, dateFr(dateAffichee(v)));
      return;
    }
    // v1.06 (R260) : appui sur la bulle « Fin page » / « Fin carnet » : totaux de bas de page du carnet papier
    // v1.08 (R262) : « ↓ Reporté » -> descendre à la date du vol ; ligne pointillée -> remonter au vol
    const rt = e.target.closest('[data-tard]');
    if (rt) { e.preventDefault(); return allerAuFantome(rt.dataset.tard); }
    const fa = e.target.closest('[data-fant]');
    if (fa) return allerAuReporte(fa.dataset.fant);
    const fp = e.target.closest('.fin-page[data-fin] span');
    if (fp) return ouvrirTotauxPage(fp.parentElement.dataset.fin);
    const voir = e.target.closest('[data-voir]');
    if (voir) return voirDansCarnet(voir.dataset.voir);
    const b = e.target.closest('.flight');
    if (b) ouvrirVol(etat.vols.find(v => v.id === b.dataset.id));
  });
  // Bande d'heures : toucher = choisir les valeurs affichées
  const ouvrirChoix = ouvrirChoixBande;
  $('#h-strip').addEventListener('click', ouvrirChoix);
  $('#h-strip').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ouvrirChoix(); } });
  $('#hs-modal').addEventListener('click', async e => {
    const m = e.target.closest('[data-hsmv]');
    if (m) {
      const coches = bandeChoisie().filter(c => valeurBande(c, totauxCarnet()));
      await enregistrerReglage('bandeHeures', deplacerChoix(coches, Number(m.dataset.hsmv), Number(m.dataset.d)));
      dessinerBande(); rendreChoixBande();
      return;
    }
    const b = e.target.closest('[data-hs]');
    if (!b) return;
    await enregistrerReglage('bandeHeures', basculerChoix(bandeChoisie(), b.dataset.hs));
    dessinerBande();
    rendreChoixBande();
  });
  $('#hs-x').addEventListener('click', () => { $('#hs-modal').hidden = true; });
  $('#hs-jours').addEventListener('click', async () => {
    await ecrireReglageDiscret('afficherJours', !afficherJours()); // discret : ne lance ni copie NAS ni synchro
    $('#hs-jours').setAttribute('aria-checked', String(afficherJours()));
    $('#h-quick').hidden = !!periode || !afficherJours();
    ajusterEntete();
  });
  // v0.44 (R111) : tailles refaites quand la fenêtre change de taille (rotation, PC), quand le carnet réapparaît (app.js,
  // montrer) et quand la police est prête. (Pas de ResizeObserver : Safari signalait une « boucle » ResizeObserver.)
  let ajustementPrevu = false;
  const prevoirAjustement = () => { if (ajustementPrevu) return; ajustementPrevu = true; requestAnimationFrame(() => { ajustementPrevu = false; ajusterEntete(); ajusterTypes(true); }); };
  addEventListener('resize', prevoirAjustement);
  addEventListener('orientationchange', prevoirAjustement);
  if (window.visualViewport) visualViewport.addEventListener('resize', prevoirAjustement);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ajusterEntete(); ajusterTypes(true); });
  // v0.97 (R249) : « fonts.ready » peut se résoudre au démarrage, avant que les polices des cartes ne commencent à charger : chaque police
  // arrivée ensuite refait les tailles (types d'avion, écarts UTC) mesurées avec la police de secours
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', prevoirAjustement);
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) completer(); }, { rootMargin: '800px' })
    .observe($('#list-fin'));
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) completerAvant(); }, { rootMargin: '600px' })
    .observe($('#list-debut'));
  $('#list-debut').addEventListener('click', afficherAvant);
  $('#an-btn').addEventListener('click', () => { filtreAnomalies = !filtreAnomalies; rafraichirCarnet({ haut: true }); });
  $('#nr-btn').addEventListener('click', () => { filtreReportes = !filtreReportes; refiltrer(); rafraichirCarnet({ haut: true }); }); // v0.92 (R232)
  $('#top-btn').addEventListener('click', allerAuDernierVol);
  addEventListener('scroll', () => {
    if (bhEnAttente) return;
    bhEnAttente = true;
    requestAnimationFrame(() => { bhEnAttente = false; majBoutonHaut(); });
  }, { passive: true });
}

// Ajoute des vols plus récents tant que le haut de la fenêtre est proche de l'écran
function completerAvant() {
  if ($('#v-carnet').hidden || debut <= 0) return;
  if ($('#list-debut').getBoundingClientRect().bottom > -600) {
    afficherAvant();
    requestAnimationFrame(completerAvant);
  }
}

// Ajoute des paquets tant que la fin de la liste est proche de l'écran
function completer() {
  if ($('#v-carnet').hidden || affiches >= resultats.length) return;
  if ($('#list-fin').getBoundingClientRect().top < innerHeight + 800) {
    afficherPaquet();
    requestAnimationFrame(completer);
  }
}
