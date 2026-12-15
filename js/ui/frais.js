// v0.68 (R166) : frais d'escale : zone de la fiche du vol (v0.70 : VOL JOURNÉE / DÉTACHEMENT / J.1 / J.2), fenêtre « Détachement »,
// Plus › Frais d'escale (une ligne par année ; barème de l'année, liste, total, PDF). Calcul : js/frais.js.
// Ce n'est pas une donnée du carnet EASA : cocher une case n'écrit que vol.frais (sans changer « Modifié le », sans alerte R150,
// sans ligne « Anomalies traitées »).
import { $, esc, toast, ouvrirOutil, fermerOutil, proposerFichier, enchainerDates, fleches } from './commun.js';
import { etat, reglage, enregistrerReglage, enregistrerReglages, ecrireReglageDiscret, enregistrerVolsFrais, enConsultation } from '../etat.js';
import { lignesFrais, anneeFrais, anneesFrais, baremeDe, euros, lireMontant, detachementDe, detachementsActifs, nuitsDe, cleBareme, cleDetachement,
  PREFIXE_DETACHEMENT, PREFIXE_BAREME, PREFIXE_JOUR, cleJour, calculLignes, IDO_DEFAUT, REPAS_DEFAUT, titreLigne, typeLigne, lieuLigne, montantLigne, paysDuBareme, paysAuto, nomBareme, nomAuto, nuitsAilleurs, changerCase, j2DOffice, typeDuVol, dansNuitsDet, dansJoursRepas, auInclus, repasDefautDet, repasJourDet, REPAS_DET_DEFAUT, joursRepasParDefaut,
  aCorrigerJourRetour, ajouterJourRetour, montantsDetachements } from '../frais.js';
import { horsCalculs as estSimulationFrais } from '../modele.js'; // v1.08 (R263) : vol de simulation ou vol rayé : hors frais
import { terrain } from '../terrains.js';
import { nomPays, PAYS_DU_MONDE } from '../pays.js';
import { ajouterJours, dateFr, heureH, dureeAffichee, aujourdhui } from '../temps.js';
const norm = t => String(t || '').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
import { dixiemesAvion } from '../vols-groupes.js';
import { remarqueCarnet } from '../missions.js';
import { nomFichier } from '../sauvegarde.js';
import { nouvelId } from '../modele.js';
import { ligneHeures } from './carnet.js'; // v0.78 (R208) : heures des vols dans la liste de choix

// ---------- Données ----------
export function donneesFrais() {
  const detachements = [], baremes = new Map(), jours = new Map();
  for (const [k, v] of Object.entries(etat.reglages)) {
    if (!v) continue;
    if (k.startsWith(PREFIXE_DETACHEMENT)) detachements.push(v);
    else if (k.startsWith(PREFIXE_BAREME)) baremes.set(k.slice(PREFIXE_BAREME.length), v);
    else if (k.startsWith(PREFIXE_JOUR)) jours.set(k.slice(PREFIXE_JOUR.length), v); // v0.73 : IDO et repas de la journée
  }
  return { vols: etat.vols, detachements, baremes, paysDe, jours };
}
// v0.70 (R178) : code OACI -> nom du pays (même correspondance que les drapeaux ; outre-mer à part)
export const paysDe = code => nomPays((terrain(code) || {}).pays);
let cache = { cle: null, lignes: [] };
export function lignesActuelles() {
  const cle = `${etat.revision}|${etat.vols.length}`;
  if (cache.cle !== cle || cache.vols !== etat.vols) cache = { cle, vols: etat.vols, lignes: lignesFrais(donneesFrais()) };
  return cache.lignes;
}
// v0.69 (R170) : détachements (pour le cercle noir de l'accueil), recalculés seulement quand le carnet change
let cacheDet = { cle: null, dets: [] };
export function detachementsActuels() {
  if (cacheDet.cle !== etat.revision) cacheDet = { cle: etat.revision, dets: donneesFrais().detachements };
  return cacheDet.dets;
}
// v0.71 (R180) : le vol a des frais (sa propre case, ou sa date dans un détachement) : cercle noir de l'accueil
export const typeFraisCarte = v => (estSimulationFrais(v) ? null : typeDuVol(v, detachementsActuels()) || null); // v0.75 (R199)
export const aDesFrais = v => !!typeFraisCarte(v);

// ---------- Zone de la fiche du vol ----------
// ctx : { id (vol enregistré) | null, date: () => 'AAAA-MM-JJ', change: () => void } ; vol nouveau : sa case est gardée ici
// (fraisNouveau) et enregistrée avec le vol. v0.71 (R183) : les changements faits dans la fiche (cases, pays de la nuit) restent
// EN ATTENTE (attente : id -> vol avec sa nouvelle case) jusqu'à « Valider » (validerFrais) ; « Fermer » les abandonne.
const NOUVEAU = '__nouveau-vol__';
// v0.73 (R191 / R192) : IDO et repas de la journée changés dans la fiche : en attente aussi (attenteJours : date -> { ido, repas })
let ctx = null, fraisNouveau = null, attente = new Map(), attenteJours = new Map();
// v0.87 (R226) : case reprise par « Étape Suivante » tant qu'on n'a touché à aucune case : { f, date (jour du vol précédent) } | null
let reprise = null;
export function afficherFrais(c) { ctx = c; fraisNouveau = null; reprise = null; attente = new Map(); attenteJours = new Map(); rendreFrais(); }
export const fraisPourNouveauVol = () => fraisNouveau;
// v0.86 (R224) : vol neuf : J.2 coché d'office le lendemain d'un J.1 (date ou heures changées : revu ; décoché à la main : gardé)
// v0.87 (R226) : case reprise par l'étape et pas encore touchée : elle suit la date (lendemain d'un J.1 : J.2 de la règle R224, plus en
// vert ; date du vol précédent : la case reprise revient, en vert ; autre date : la case reprise reste)
export function majFraisNouveau() {
  if (!ctx || ctx.id) return;
  const date = dateCourante(), horsDet = date && !detachementDe(donneesFrais().detachements, date);
  if (reprise) {
    const j2 = horsDet && date !== reprise.date && j2DOffice(volsVus(), date, null);
    fraisNouveau = j2 ? { type: 'j2', auto: true, le: new Date().toISOString() } : { ...reprise.f };
    $('#fe-zone').classList.toggle('repris', !j2);
  } else if (horsDet && j2DOffice(volsVus(), date, fraisNouveau)) {
    if (!(fraisNouveau && fraisNouveau.type === 'j2')) fraisNouveau = { type: 'j2', auto: true, le: new Date().toISOString() };
  } else if (fraisNouveau && fraisNouveau.auto) fraisNouveau = null;
  rendreFrais();
}
// v0.86 (R221) : étape n°2 : case du vol précédent reprise (null : aucune) ; { reprise: true } : elle suivra la date (R226)
export function poserFraisNouveau(f, { reprise: suit = false } = {}) {
  if (!ctx || ctx.id) return;
  fraisNouveau = f ? { ...f } : null;
  reprise = suit && f ? { f: { ...f }, date: dateCourante() } : null;
  majFraisNouveau();
}
export const fraisNouveauActuel = () => fraisNouveau;
// v1.07 (R261) : case reçue avec un vol de la fiche de suivi de vol (brouillon ouvert) : posée EXACTEMENT comme un appui sur la case
// (changerCase : choix unique, recopie aux vols du même jour sans case sauf décochés à la main, J.2 tout seul le lendemain d'un J.1 ;
// pays du J.1 déduit de l'arrivée comme d'habitude), en attente jusqu'à « Enregistrer ». Marquée `depot` (vient de la fiche).
// Rien n'est posé : date dans un détachement (prioritaire) ; vol déjà enregistré dont la case a été choisie à la main (cochée sans
// `auto` ni `depot`, ou décochée à la main). Déjà la bonne case : gardée (jamais décochée par la reprise). Renvoie true si posée.
export function poserFraisRecu(t) {
  if (!ctx || enConsultation() || !['journee', 'j1', 'j2'].includes(t)) return false;
  const date = dateCourante();
  if (!date || detachementDe(donneesFrais().detachements, date)) return false;
  const v = volEnregistre(), f = v && v.frais;
  if (f && (f.decoche || (f.type && !f.auto && !f.depot))) return false;
  reprise = null;
  const cible = v ? v.id : NOUVEAU, cur = fraisCourant();
  const changes = cur && cur.type === t ? [{ ...(v || { id: NOUVEAU, date }), frais: { ...cur } }] : changerCase(volsAvecNouveau(), cible, t);
  mettreEnAttente(changes.map(x => { if (x.id !== cible) return x; const { auto: _a, decoche: _d, ...g } = x.frais; return { ...x, frais: { ...g, depot: true } }; }));
  return true;
}
// v0.86 (R224) : vol enregistré dont la date change : J.2 d'office à sa nouvelle date ? (hors détachement)
export const j2DOfficePour = (date, f, sauf) => !!date && !detachementDe(donneesFrais().detachements, date) && j2DOffice(etat.vols.filter(x => x.id !== sauf), date, f);
export const fraisEnAttente = () => attente.size > 0 || attenteJours.size > 0;
// Case en attente pour ce vol (undefined : rien en attente)
export const fraisAttenduPour = id => (attente.has(id) ? attente.get(id).frais : undefined);
export function abandonnerFrais() { attente = new Map(); attenteJours = new Map(); fraisNouveau = null; }
// Enregistre les cases en attente (sauf celle du vol `sauf`, enregistrée avec lui), « Modifié le » gardé
export async function validerFrais({ sauf = null } = {}) {
  const liste = [...attente.values()].filter(x => x.id !== sauf).map(x => { const v = etat.vols.find(y => y.id === x.id); return v ? { ...v, frais: x.frais } : null; }).filter(Boolean);
  const jours = [...attenteJours.entries()];
  attente = new Map(); attenteJours = new Map();
  if (liste.length && await enregistrerVolsFrais(liste) === false) return false;
  const le = new Date().toISOString();
  for (const [date, j] of jours) if (await enregistrerReglage(cleJour(date), { ...(etat.reglages[cleJour(date)] || {}), ...j, le }) === false) return false;
  return true;
}
const volsVus = () => (attente.size ? etat.vols.map(v => attente.get(v.id) || v) : etat.vols);
// IDO et repas d'une journée (en attente d'abord) : { ido (cochée d'office), repas (0) }
const joursVus = () => { const m = new Map(donneesFrais().jours); for (const [d, j] of attenteJours) m.set(d, { ...(m.get(d) || {}), ...j }); return m; };
export const jourFrais = date => { const j = joursVus().get(date) || {}; return { ido: j.ido !== false, repas: Math.max(0, Math.round(Number(j.repas) || 0)) }; };
const lignesVues = () => (fraisEnAttente() ? lignesFrais({ ...donneesFrais(), vols: volsVus(), jours: joursVus() }) : lignesActuelles());
function changerJour(date, patch) {
  attenteJours.set(date, { ...(attenteJours.get(date) || {}), ...patch });
  rendreFrais();
  if (ctx && ctx.change) ctx.change();
}
const volEnregistre = () => (ctx && ctx.id ? etat.vols.find(v => v.id === ctx.id) || null : null);
const dateCourante = () => { const v = volEnregistre(); return v ? v.date : (ctx && ctx.date()) || ''; };
const volsDuJour = date => volsVus().filter(v => v.date === date && !estSimulationFrais(v));
// v0.71 (R180) : la case de CE vol (en attente d'abord)
const fraisCourant = () => {
  const v = volEnregistre();
  if (!v) return fraisNouveau;
  const a = fraisAttenduPour(v.id);
  return a !== undefined ? a : v.frais || null;
};
// v0.69 (R169) : choix du pays = champ avec la liste des pays du barème de l'année (recherche en tapant les premières lettres)
function listePays(annee) {
  const id = `pays-${annee}`;
  let dl = document.getElementById(id);
  if (!dl) { dl = document.createElement('datalist'); dl.id = id; document.body.append(dl); }
  dl.innerHTML = baremeDe(donneesFrais().baremes, annee).pays.map(p => `<option value="${esc(p.nom)}"></option>`).join('');
  return id;
}
function poserPays(el, annee, valeur) { el.setAttribute('list', listePays(annee)); el.value = valeur || ''; el.dataset.avant = el.value; el.dataset.annee = annee; }
// Valeur tapée -> nom du barème (accents et majuscules ignorés) ; inconnu : message, l'ancienne valeur revient ; null si refusé
// v1.04 (R256) : pays de la nuit du J.1 (data-monde) : barème de l'année OU table mondiale (le montant reste « ? » hors barème)
const paysDuMonde = nom => { const n = norm(nom); const x = n && PAYS_DU_MONDE.find(m => norm(m) === n); return x ? { nom: x } : null; };
const paysConnuIci = el => paysDuBareme(baremeDe(donneesFrais().baremes, el.dataset.annee), el.value) || (el.dataset.monde ? paysDuMonde(el.value) : null);
function lirePays(el) {
  const b = paysDuBareme(baremeDe(donneesFrais().baremes, el.dataset.annee), el.value);
  const p = el.dataset.monde ? paysDuMonde(el.value) || b : b; // nom du monde d'abord : « Royaume-Uni » reste écrit ainsi
  if (p) { el.value = p.nom; el.dataset.avant = p.nom; return p.nom; }
  if (el.value.trim()) toast(el.dataset.monde ? `« ${el.value.trim()} » : pays inconnu, choisis-le dans la liste` : `« ${el.value.trim()} » n'est pas dans le barème ${el.dataset.annee} : ajoute-le dans Plus › Frais d'escale`, 3500);
  el.value = el.dataset.avant || '';
  return null;
}
// v0.70 (R178) : pays de la nuit du J.1 : choisi à la main (gardé) ; sinon celui du dernier atterrissage du jour ; inconnu : vide
// v1.04 (R256) : le vol EN COURS de saisie compte avec l'arrivée tapée dans la fiche (avant : seuls les vols déjà enregistrés du jour
// comptaient : vol neuf seul dans sa journée -> pays vide) ; sans heures, il est le dernier du jour (on l'ajoute après les autres).
function volsPourPays(date) {
  const id = (ctx && ctx.id) || NOUVEAU, c = ctx && ctx.courant ? ctx.courant() : null;
  const l = volsDuJour(date).filter(v => v.id !== id);
  if (c && c.date === date && c.arr) l.push({ id, date, arr: c.arr, hDep: c.hDep || '99:99', hArr: c.hArr || '' });
  else if (!c) return volsDuJour(date);
  return l;
}
function paysJ1(date, f) {
  const a = date.slice(0, 4), b = donneesFrais().baremes;
  if (f && f.paysManuel && f.pays) return { pays: nomBareme(b, a, f.pays), manuel: true };
  const auto = paysAuto(volsPourPays(date), date, paysDe);
  return { pays: (auto && auto.pays) || null, manuel: false, code: auto ? auto.code : '' }; // v1.04 (R256) : table des terrains, même hors barème
}
// v1.04 (R256) : arrivée, date ou heures changées dans la fiche : le pays de la nuit du J.1 suit (choix à la main gardé)
export function majPaysNuit() {
  if (!ctx || $('#fe-pays-z').hidden) return;
  const f = fraisCourant();
  if (f && f.type === 'j1') rendreFrais();
}
// v1.04 (R256) : liste des pays sous le champ dès les premières lettres (accents et majuscules ignorés), choisie au doigt ; le champ
// remonte sous le bandeau de la fiche pour que la liste reste lisible au-dessus du clavier (téléphone et iPad)
function paysProposes(annee, texte) {
  const t = norm(texte);
  if (!t) return [];
  const mots = n => norm(n).split(/[\s'’()\-–—]+/);
  const vus = new Set(), noms = [...PAYS_DU_MONDE, ...baremeDe(donneesFrais().baremes, annee).pays.map(p => p.nom)] // v1.04 : table mondiale + barème
    .filter(n => !vus.has(norm(n)) && vus.add(norm(n)));
  return noms
    .filter(n => mots(n).some(m => m.startsWith(t)) || norm(n).startsWith(t))
    .sort((x, y) => (Number(norm(y).startsWith(t)) - Number(norm(x).startsWith(t))) || x.localeCompare(y, 'fr'));
}
function cacherListePays() { const l = $('#fe-pays-l'); l.hidden = true; l.innerHTML = ''; document.body.classList.remove('pays-ouvert'); }
function montrerListePays() {
  const el = $('#fe-pays'), l = $('#fe-pays-l');
  const noms = document.activeElement === el ? paysProposes(el.dataset.annee, el.value) : [];
  if (!noms.length || (noms.length === 1 && norm(noms[0]) === norm(el.value))) { cacherListePays(); return; }
  l.innerHTML = noms.map(n => `<button type="button" role="option" class="pays-opt" data-pays="${esc(n)}">${esc(n)}</button>`).join('');
  l.hidden = false;
  document.body.classList.add('pays-ouvert');
  placerChampPays();
}
function placerChampPays() {
  const el = $('#fe-pays'), z = $('#fe-pays-z'), l = $('#fe-pays-l');
  if (document.activeElement !== el) return;
  const tete = document.querySelector('#v-saisie .formhead');
  z.style.scrollMarginTop = `${(tete ? tete.offsetHeight : 0) + 12}px`;
  z.scrollIntoView({ block: 'start' });
  const vv = window.visualViewport, haut = vv ? vv.height + vv.offsetTop : innerHeight;
  if (!l.hidden) l.style.maxHeight = `${Math.max(132, Math.floor(haut - el.getBoundingClientRect().bottom - 14))}px`;
}
// Ligne de frais de ce vol (pour un vol nouveau : celle de sa date et de sa case)
function ligneDuVol(date, type) {
  const l = lignesVues().filter(x => x.type !== 'detachement');
  if (ctx && ctx.id) { const x = l.find(y => y.vols.some(v => v.id === ctx.id)); if (x) return x; }
  if (type === 'journee') return l.find(x => x.id === `journee|${date}`) || null;
  if (type === 'j1') return l.find(x => (x.sorte === 'paire' || x.sorte === 'j1') && x.du === date) || null;
  return l.find(x => (x.sorte === 'paire' && x.au === date) || (x.sorte === 'j2' && x.du === date)) || null;
}
export function rendreFrais() {
  if (!ctx) return;
  const date = dateCourante(), d = donneesFrais(), det = date ? detachementDe(d.detachements, date) : null, f = fraisCourant();
  const type = det ? 'detachement' : (f && f.type) || null;
  document.querySelectorAll('#fe-zone [data-fe]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.fe === type)));
  $('#fe-pays-z').hidden = type !== 'j1';
  if (type === 'j1') {
    const p = paysJ1(date, f), el = $('#fe-pays');
    if (document.activeElement !== el) poserPays(el, date.slice(0, 4), p.pays); // jamais pendant qu'on tape dedans
    el.removeAttribute('list'); // v1.04 (R256) : liste de l'app (#fe-pays-l) à la place de celle du navigateur
    el.placeholder = 'Pays à choisir';
    el.classList.toggle('manque', !p.pays);
    $('#fe-pays-z').classList.toggle('manuel', p.manuel);
  }
  $('#fe-voir').hidden = !det;
  // v0.73 (R191 / R192) : IDO (nuit du J.1) et repas de la journée, sur la même ligne ; J.2 et vol journée : repas seul
  const ir = !det && date && ['journee', 'j1', 'j2'].includes(type);
  $('#fe-ir').hidden = !ir;
  if (ir) {
    const j = jourFrais(date);
    $('#fe-ido').hidden = type !== 'j1'; $('#fe-sans-ido').hidden = type === 'j1';
    $('#fe-ido').setAttribute('aria-checked', String(j.ido));
    $('#fe-rep').textContent = String(j.repas);
  }
  let info = '';
  const b = baremeDe(d.baremes, (date || aujourdhui()).slice(0, 4)), n = date && type ? volsDuJour(date).filter(v => (v.frais && v.frais.type) === type).length : 0;
  const tous = n > 1 ? ` (${n} vols cochés ce jour)` : '';
  const l = date && type && !det ? ligneDuVol(date, type) : null;
  if (det) info = `Fait partie du détachement du ${dateFr(det.du)} au ${dateFr(det.au)}`;
  else if (type === 'journee') info = (b.journee === null || b.journee === undefined ? `Vol journée : montant à saisir (Plus › Frais d'escale › ${b.annee})` : `Vol journée${tous} : ½ indemnité zone euro = ${euros(b.journee)}`);
  else if (type === 'j1' || type === 'j2') {
    if (!l || l.incomplet) info = type === 'j1' ? 'J.1 incomplet : coche aussi le J.2 du lendemain' : 'J.2 incomplet : coche aussi le J.1 de la veille';
    else if (l.manquant && !l.pays) info = 'Pays de la nuit à choisir sur le J.1';
    else info = `${type === 'j1' ? `Avec le J.2 du ${dateFr(l.au).slice(0, 5)}` : `Avec le J.1 du ${dateFr(l.du).slice(0, 5)}`} : 2 jours, nuit ${l.pays}, ${l.detail.replace(' indemnité', '')} = ${euros(l.brut ?? l.montant)}`;
  }
  // v0.73 (R191 / R192) : montant après les retenues IDO et repas
  if (info && l && l.retenue && !det) info += ` · après IDO et repas : ${montantLigne(l)}`;
  $('#fe-info').textContent = info;
  $('#fe-info').hidden = !info;
}
// v0.71 (R180 / R181 / R183) : changements mis en attente (vol nouveau : sa case gardée ici) ; le bouton Valider s'allume
function mettreEnAttente(changes) {
  for (const x of changes) { if (x.id === NOUVEAU) fraisNouveau = x.frais; else attente.set(x.id, x); }
  rendreFrais();
  if (ctx && ctx.change) ctx.change();
}
// Vols vus + le vol nouveau (pas encore enregistré) à sa date
function volsAvecNouveau() {
  const l = volsVus(), date = dateCourante();
  return volEnregistre() || !date ? l : [...l, { id: NOUVEAU, date, hDep: '', frais: fraisNouveau }];
}
function choisirCase(t) {
  if (!ctx || enConsultation()) return;
  reprise = null; // v0.87 (R226) : case touchée à la main : plus rien ne change tout seul
  const date = dateCourante(), d = donneesFrais(), det = date ? detachementDe(d.detachements, date) : null;
  if (det) { ouvrirDetachement(det); return; } // le vol fait partie d'un détachement : on le modifie (ou le supprime) là
  if (t === 'detachement') {
    if (!date) { toast('Choisis d\'abord la date du vol.'); return; }
    ouvrirDetachement(null, { du: date });
    return;
  }
  if (!date) { toast('Choisis d\'abord la date du vol.'); return; }
  mettreEnAttente(changerCase(volsAvecNouveau(), ctx.id || NOUVEAU, t));
}

// ---------- Fenêtre « Détachement » ----------
let dt = null, dtApres = null;
export function ouvrirDetachement(det, { du, apres } = {}) {
  if (enConsultation()) return;
  // v0.75 (R198) : 2 repas par jour par défaut (détachement neuf, ou d'avant sans repas saisis) ; figé ici pour que changer un jour ne change pas les autres
  dt = det ? { ...det, nuits: { ...(det.nuits || {}) }, sansIdo: { ...(det.sansIdo || {}) }, repas: { ...(det.repas || {}) }, repasDefaut: repasDefautDet(det) }
    : { id: nouvelId(), du, au: ajouterJours(du, 1), pays: 'France', nuits: {}, sansIdo: {}, repas: {}, repasDefaut: REPAS_DET_DEFAUT, auInclus: true, nouveau: true }; // v0.78 (R209) : jour « Au » inclus
  dtApres = apres || null;
  $('#dt-du').value = dt.du; $('#dt-au').value = dt.au;
  $('#dt-del').hidden = !!dt.nouveau;
  $('#dt-err').textContent = '';
  rendreDetachement();
  $('#dt-modal').hidden = false;
}
function rendreDetachement() {
  const annee = (dt.du || aujourdhui()).slice(0, 4);
  poserPays($('#dt-pays'), annee, dt.pays);
  // v0.71 : au plus un an (une date en cours de frappe, ex. année 0020, ne fait plus calculer des siècles de nuits)
  const valide = dt.du && dt.au && dt.du <= dt.au && dt.du >= '1900' && (Date.parse(dt.au) - Date.parse(dt.du)) / 864e5 <= 366;
  const d0 = donneesFrais(), n = valide ? nuitsDe(dt, { vols: etat.vols.filter(v => v.date >= dt.du && v.date <= dt.au && !estSimulationFrais(v)), paysDe: c => nomAuto(d0.baremes, annee, paysDe(c)) }) : [];
  // v0.70 (R178) : nuit = pays du dernier atterrissage du jour (code affiché) ; choisie à la main : gardée, en jaune
  $('#dt-nuits').innerHTML = n.map(x => `<div class="dt-nuit${x.manuel ? ' modifie' : ''}"><span>Nuit du ${dateFr(x.date).slice(0, 5)}${x.code ? ` <small class="dt-code">${esc(x.code)}</small>` : ''}</span><input class="pays-in" data-nuit="${x.date}" autocomplete="off" aria-label="Nuit du ${dateFr(x.date)}">`
    // v0.73 (R191 / R192) : à droite du pays : la case IDO de la nuit et le compteur Repas du jour
    + `<span class="dt-ir"><button type="button" class="cbox" role="checkbox" data-ido="${x.date}" aria-checked="${!dt.sansIdo[x.date]}" aria-label="IDO nuit du ${dateFr(x.date)}">IDO</button>`
    + `<span class="ctl"><span class="dt-rl">Repas</span><button type="button" data-rep="${x.date}" data-d="-1" aria-label="Repas du ${dateFr(x.date)} moins"><svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.75h16v2.5H4z"/></svg></button><output>${repasJourDet(dt, x.date)}</output>`
    + `<button type="button" data-rep="${x.date}" data-d="1" aria-label="Repas du ${dateFr(x.date)} plus"><svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.75 4h2.5v16h-2.5zM4 10.75h16v2.5H4z"/></svg></button></span></span></div>`).join('')
    || (auInclus(dt) ? '' : '<p class="hint">Aucune nuit (un seul jour).</p>');
  // v0.78 (R209) : le jour « Au » = jour du retour : affiché avec ses repas, sans nuit, sans IDO, sans pays
  if (valide && auInclus(dt)) $('#dt-nuits').insertAdjacentHTML('beforeend', `<div class="dt-retour" data-retour="${dt.au}"><span>Retour le ${dateFr(dt.au).slice(0, 5)} <small>pas de nuit</small></span>`
    + `<span class="dt-ir"><span class="ctl"><span class="dt-rl">Repas</span><button type="button" data-rep="${dt.au}" data-d="-1" aria-label="Repas du ${dateFr(dt.au)} moins"><svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.75h16v2.5H4z"/></svg></button><output>${repasJourDet(dt, dt.au)}</output>`
    + `<button type="button" data-rep="${dt.au}" data-d="1" aria-label="Repas du ${dateFr(dt.au)} plus"><svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.75 4h2.5v16h-2.5zM4 10.75h16v2.5H4z"/></svg></button></span></span></div>`);
  for (const el of document.querySelectorAll('#dt-nuits [data-nuit]')) { const p = n.find(x => x.date === el.dataset.nuit).pays; poserPays(el, el.dataset.nuit.slice(0, 4), p); el.dataset.avantNuit = p || ''; } // barème de l'année de la nuit
  const d = donneesFrais(), autres = d.detachements.filter(x => x.id !== dt.id);
  const ls = valide ? lignesFrais({ vols: etat.vols, detachements: [...autres, dt], baremes: d.baremes, paysDe }).filter(x => x.detachementId === dt.id) : [];
  const l = ls.length > 1 ? { ...ls[0], montant: ls.reduce((s2, x) => s2 + x.montant, 0), manquant: ls.some(x => x.manquant), vols: ls.flatMap(x => x.vols), detail: ls.map(x => x.detail).join(' + ') } : ls[0] || null;
  // v0.73 : retenues (IDO, repas) et total, retenues en rouge
  $('#dt-ret').innerHTML = ls.flatMap(x => calculLignes(x)).filter(c => c.k !== 'base').map(c => `<div class="${c.k}">${esc(c.t)}</div>`).join('');
  $('#dt-ret').hidden = !$('#dt-ret').innerHTML;
  const vols = l ? l.vols : [];
  $('#dt-vols').textContent = vols.length ? `Vols de la période : ${vols.map(v => dateFr(v.date).slice(0, 5)).join(', ')} (cochés « Détachement » tout seuls)` : 'Aucun vol à ces dates (les jours sans vol comptent aussi).';
  $('#dt-calc').textContent = l ? `${l.zone === 'monde' ? 'Zone Monde' : 'Zone euro'}, ${l.jours} jour${l.jours > 1 ? 's' : ''} : ${l.detail}` : '';
  $('#dt-montant').textContent = l ? montantLigne(l) : '—';
}
function erreurDetachement() {
  if (!dt.du || !dt.au) return 'Choisis les dates du détachement.';
  if (dt.du > dt.au) return 'La date « Au » doit être après la date « Du ».';
  if ((Date.parse(dt.au) - Date.parse(dt.du)) / 864e5 > 366) return 'Un détachement dure au plus un an.';
  const autre = detachementsActifs(donneesFrais().detachements).find(x => x.id !== dt.id && x.du <= dt.au && x.au >= dt.du);
  if (autre) return `Ces dates chevauchent le détachement du ${dateFr(autre.du)} au ${dateFr(autre.au)}.`;
  return '';
}
async function enregistrerDetachement() {
  const err = erreurDetachement();
  if (err) { $('#dt-err').textContent = err; return; }
  const nuits = Object.fromEntries(Object.entries(dt.nuits).filter(([d, p]) => dansNuitsDet(dt, d) && p)); // nuits seulement (pas le jour du retour) // v0.70 : un choix à la main est toujours gardé
  const dans = (o, garde0, dedans = dansNuitsDet) => Object.fromEntries(Object.entries(o || {}).filter(([d, v]) => dedans(dt, d) && (v || (garde0 && v === 0)))); // v0.73 : IDO / repas des nuits du détachement
  const { nouveau, ...val } = dt;
  // v0.75 (R198) : un repas saisi (même 0) est gardé ; les jours jamais touchés comptent repasDefaut (2)
  if (await enregistrerReglage(cleDetachement(dt.id), { ...val, nuits, sansIdo: dans(dt.sansIdo), repas: dans(dt.repas, true, dansJoursRepas), le: new Date().toISOString() }) === false) return;
  $('#dt-modal').hidden = true;
  const f = dtApres; dt = null; dtApres = null;
  if (f) await f();
  rendreFrais(); rafraichirEcran();
}
async function supprimerDetachement() {
  if (!dt || dt.nouveau) return;
  if (await enregistrerReglage(cleDetachement(dt.id), { id: dt.id, supprime: true, le: new Date().toISOString() }) === false) return;
  $('#dt-modal').hidden = true; dt = null;
  toast('Détachement supprimé');
  rendreFrais(); rafraichirEcran();
}

// ---------- Plus › Frais d'escale ----------
let anneeOuverte = null;
const rafraichirEcran = () => { if (!$('#outil').hidden && anneeOuverte && $('#fa-l')) ecranAnneeFrais(anneeOuverte); else if (!$('#outil').hidden && $('#fr-l')) ecranFrais(); };
export function ecranFrais() {
  anneeOuverte = null;
  const lignes = lignesActuelles(), annees = anneesFrais(lignes);
  const c = ouvrirOutil('Frais d\'escale', `
    <p class="hint" style="font-size:15px">Indemnités journalières (frais réels) : coche « Vol journée », « Détachement », « J.1 » ou « J.2 » dans la fiche d'un vol (la case vaut pour toute la journée). Une ligne par année.</p>
    <div class="flist" id="fr-l">${annees.map(a => `<button type="button" class="pitem fr-an" data-an="${a}"><b>${a}</b><span>${euros(anneeFrais(lignes, a).total)} ›</span></button>`).join('')
      || '<p class="hint">Aucun vol coché pour l\'instant.</p>'}</div>`);
  c.querySelector('#fr-l').addEventListener('click', e => { const b = e.target.closest('[data-an]'); if (b) ecranAnneeFrais(b.dataset.an); });
}
// v0.69 (R169) : lignes du barème : « bulletin » (barème officiel intégré), « modifié » (saisi à la main, passe avant), « ajouté »
const TAGS = { bulletin: 'bulletin', modifie: 'modifié', ajoute: 'ajouté' };
const montantTexte = c => (c === null || c === undefined ? '' : euros(c).replace(' €', ''));
function htmlBareme(b) {
  const ligne = (p, i) => {
    const off = p.officiel, france = p.nom.toUpperCase() === 'FRANCE', fixe = !!off || france;
    const per = (off && p.source === 'bulletin' ? off.periodes : []).map(x => `${x.du === '01-01' ? '' : `dès le ${x.du.slice(3)}/${x.du.slice(0, 2)}`}${x.au !== '12-31' ? `${x.du === '01-01' ? 'jusqu\'au' : ' au'} ${x.au.slice(3)}/${x.au.slice(0, 2)}` : ''} : ${euros(x.montant)}`);
    const info = [...per, off && p.note ? p.note : '', p.source === 'modifie' && off ? `bulletin : ${off.montant === null ? 'montant daté' : euros(off.montant)} (${off.zone === 'monde' ? 'Monde' : 'Euro-Europe'})` : ''].filter(Boolean).join(' · ');
    // ligne du bulletin : compacte (nom, montant ; zone et marque dessous) ; la zone suit le bulletin (modifiable : pays ajouté)
    if (off) return `<div class="fb-row fb-off fb-${p.source}" data-i="${i}" data-off="${off.montant ?? ''}" data-offz="${off.zone}">
      <input class="fb-nom" value="${esc(p.nom)}" aria-label="Pays" readonly>
      <input class="fb-m" value="${montantTexte(p.montant)}" inputmode="decimal" placeholder="${off.montant !== null ? montantTexte(off.montant) : 'Montant'}" aria-label="Montant ${esc(p.nom)}">
      <input type="hidden" class="fb-z" value="${p.zone}">
      <small class="fb-info"><span class="fb-tag fb-t-${p.source}">${TAGS[p.source]}</span>${p.zone === 'monde' ? 'Monde' : 'Euro-Europe'}${info ? ` · ${esc(info)}` : ''}</small></div>`;
    return `<div class="fb-row${b.officiel ? ` fb-${p.source}` : ''}" data-i="${i}">
      <input class="fb-nom" value="${esc(p.nom)}" placeholder="Pays" autocapitalize="words" aria-label="Pays" ${fixe ? 'readonly' : ''}>
      <input class="fb-m" value="${montantTexte(p.montant)}" inputmode="decimal" placeholder="${off && off.montant !== null ? montantTexte(off.montant) : 'Montant'}" aria-label="Montant ${esc(p.nom)}">
      <select class="fb-z" aria-label="Zone ${esc(p.nom)}"><option value="euro"${p.zone !== 'monde' ? ' selected' : ''}>Euro-Europe</option><option value="monde"${p.zone === 'monde' ? ' selected' : ''}>Monde</option></select>
      ${fixe ? '<span></span>' : '<button type="button" class="xbtn fb-x" aria-label="Retirer ce pays"><svg class="ix" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></button>'}
      ${b.officiel || info ? `<small class="fb-info">${b.officiel ? `<span class="fb-tag fb-t-${p.source}">${TAGS[p.source]}</span>` : ''}${esc(info)}</small>` : ''}</div>`;
  };
  const pays = [...b.pays].sort((x, y) => (x.nom.toUpperCase() === 'FRANCE' ? -1 : y.nom.toUpperCase() === 'FRANCE' ? 1 : 0));
  const nm = nbModifies(b);
  return `<div class="sec fb"><h3>Barème ${esc(b.annee)}</h3>
      ${b.officiel ? `<p class="hint fb-src">Barème du bulletin intégré (${esc(b.source)}). Un montant saisi passe avant ; laissé vide : celui du bulletin.</p>` : ''}
      <div class="fb-j"><label for="fb-j">Vol journée${b.officiel ? ` <span class="fb-tag fb-t-${b.journeeModifiee ? 'modifie' : 'bulletin'}">${b.journeeModifiee ? 'modifié' : 'bulletin'}</span>` : ''}</label>
        <input id="fb-j" inputmode="decimal" placeholder="${b.journeeOfficielle !== null ? montantTexte(b.journeeOfficielle) : 'Montant'}" value="${montantTexte(b.journee)}"></div>
      <!-- v0.73 (R191 / R192) : retenues de l'année (50,00 et 20,00 par défaut) -->
      <div class="fb-j"><label for="fb-ido">IDO (par nuit)${b.idoModifie ? ' <span class="fb-tag fb-t-modifie">modifié</span>' : ''}</label><input id="fb-ido" inputmode="decimal" placeholder="${montantTexte(IDO_DEFAUT)}" value="${montantTexte(b.ido)}"></div>
      <div class="fb-j"><label for="fb-repas">Repas (par repas)${b.repasModifie ? ' <span class="fb-tag fb-t-modifie">modifié</span>' : ''}</label><input id="fb-repas" inputmode="decimal" placeholder="${montantTexte(REPAS_DEFAUT)}" value="${montantTexte(b.repas)}"></div>
      <button type="button" class="fb-plier" id="fb-plier" aria-expanded="false" aria-controls="fb-plie"><span><b>Pays (${pays.length})</b>${nm ? `<small class="fb-nm">${nm} modifié${nm > 1 ? 's' : ''} par toi</small>` : ''}</span><span class="fb-fl" id="fb-fl">▼ Afficher</span></button>
      <div id="fb-plie" hidden>
      ${pays.length > 8 ? '<input class="search fb-q" id="fb-q" placeholder="Rechercher un pays" autocomplete="off" aria-label="Rechercher un pays">' : ''}
      <div id="fb-pays">${pays.map(ligne).join('')}</div>
      <button type="button" class="bigbtn second" id="fb-add">+ Pays</button>
      </div>
      <p class="apname bad" id="fb-err"></p>
      <button type="button" class="bigbtn" id="fb-ok">Enregistrer le barème</button></div>`;
}
// v0.70 (R171) : nombre de lignes modifiées par toi (bulletin : modifiées ou ajoutées ; année sans bulletin : pays avec un montant)
export const nbModifies = b => b.pays.filter(p => (b.officiel ? p.source === 'modifie' || p.source === 'ajoute' : p.montant !== null && p.montant !== undefined)).length;
// Ce qui est gardé : seulement ce qui diffère du bulletin (montant ou zone), et les pays ajoutés
function lireBareme(annee) {
  const b0 = baremeDe(donneesFrais().baremes, annee);
  const j = lireMontant($('#fb-j').value);
  if (Number.isNaN(j)) return { err: 'Vol journée : montant invalide (ex. 87,00)' };
  const pays = [], vus = new Set();
  for (const r of document.querySelectorAll('#fb-pays .fb-row')) {
    const nom = r.querySelector('.fb-nom').value.trim().replace(/\s+/g, ' '), m = lireMontant(r.querySelector('.fb-m').value), zone = r.querySelector('.fb-z').value;
    if (!nom) continue;
    if (Number.isNaN(m)) return { err: `${nom} : montant invalide (ex. 174,00)` };
    if (vus.has(nom.toUpperCase())) return { err: `${nom} : pays en double` };
    vus.add(nom.toUpperCase());
    if ('off' in r.dataset) {
      const off = r.dataset.off === '' ? null : Number(r.dataset.off);
      if ((m !== null && m !== off) || zone !== r.dataset.offz) pays.push({ nom, montant: m, zone });
    } else pays.push({ nom, montant: m, zone });
  }
  const journee = b0.officiel && j === b0.journeeOfficielle ? null : j;
  // v0.73 : IDO et repas : gardés seulement s'ils diffèrent des montants par défaut (vide : par défaut)
  const ido = lireMontant($('#fb-ido').value), repas = lireMontant($('#fb-repas').value);
  if (Number.isNaN(ido)) return { err: 'IDO : montant invalide (ex. 50,00)' };
  if (Number.isNaN(repas)) return { err: 'Repas : montant invalide (ex. 20,00)' };
  return { b: { annee: String(annee), journee, pays, ido: ido === null || ido === IDO_DEFAUT ? null : ido, repas: repas === null || repas === REPAS_DEFAUT ? null : repas } };
}
// v0.78 (R208) : vol ouvert depuis Frais d'escale : une ligne de plusieurs vols propose d'abord la liste (route + heures) ;
// un seul vol : ouvert directement. La fiche s'ouvre « depuis les frais » (frais en premier, le reste grisé).
const ouvrirDepuisFrais = (id, annee) => document.dispatchEvent(new CustomEvent('ouvrir-vol-retour', { detail: { id, retour: () => ecranAnneeFrais(annee), depuisFrais: true } }));
function choisirVolFrais(x, annee) {
  const vols = [...new Map(x.vols.map(v => [v.id, v])).values()];
  if (vols.length === 1) { ouvrirDepuisFrais(vols[0].id, annee); return; }
  const jours = [...new Set(vols.map(v => v.date))].sort();
  const c = ouvrirOutil(`${jours.map(j => dateFr(j)).join(' – ')} · ${vols.length} vols`,
    `<div class="fv-liste" id="fv-l">${vols.map(v => `<button type="button" class="fv-v" data-fv="${esc(v.id)}"><span><b>${fleches(esc([v.dep, ...(v.escales || []).map(e => e.code || e.nom), v.arr].filter(Boolean).join(' → ')))}</b>`
      + `<small>${jours.length > 1 ? esc(dateFr(v.date).slice(0, 5)) + ' · ' : ''}${fleches(esc(ligneHeures(v)))}</small></span><span class="pch" aria-hidden="true">›</span></button>`).join('')}</div>`);
  c.querySelector('#fv-l').addEventListener('click', e => { const b = e.target.closest('[data-fv]'); if (b) ouvrirDepuisFrais(b.dataset.fv, annee); });
}
export function ecranAnneeFrais(annee) {
  anneeOuverte = String(annee);
  const d = donneesFrais(), b = baremeDe(d.baremes, annee), a = anneeFrais(lignesActuelles(), annee);
  // v0.70 (R175 / R176 / R174) : en tête « date · type » et le montant ; trajet dans une bande ; J.1 + J.2 : deux lignes ; détachement :
  // son pays et les nuits passées ailleurs ; calcul en bas
  const ligne = x => { const b = blocsLigne(x); return `<div class="lv fr-l${x.incomplet ? ' incomplet' : ''}" role="button" tabindex="0" data-ligne="${esc(x.id)}">
      ${b.jours.map((j, i) => `${i ? `<div class="lv-h fr-j2"><span>${esc(j.titre)}</span></div>` : `<div class="lv-h"><span>${esc(j.titre)}</span><span class="fr-m${x.manquant ? ' manquant' : ''}">${esc(b.montant)}</span></div>`}
      ${j.etapes ? `<div class="traj">${esc(j.etapes)}</div>` : ''}`).join('')}
      ${b.pastilles.length ? `<div class="fr-nus">${b.pastilles.map(t => `<span class="nu">${esc(t)}</span>`).join('')}</div>` : ''}
      <div class="lv-q">${esc(b.bas)}</div>${htmlCalc(b.calc)}</div>`; };
  const c = ouvrirOutil(`Frais d'escale ${anneeOuverte}`, `${htmlBareme(b)}
    <div id="fa-l">${a.lignes.map(ligne).join('') || '<p class="hint">Aucune ligne cette année.</p>'}</div>
    <div class="tline fr-tot"><span>Total ${anneeOuverte}</span><b id="fa-tot">${euros(a.total)}</b></div>
    <button type="button" class="bigbtn" id="fa-pdf">Exporter ${anneeOuverte} en PDF</button>
    <button type="button" class="bigbtn second neutre" id="fa-ret">Toutes les années</button>`);
  // v0.70 (R171) : liste des pays repliée ; un appui la déplie (recherche comprise), un autre la replie
  const plier = ouvert => { $('#fb-plie').hidden = !ouvert; $('#fb-plier').setAttribute('aria-expanded', String(ouvert)); $('#fb-fl').textContent = ouvert ? '▲ Masquer' : '▼ Afficher'; };
  c.querySelector('#fb-plier').addEventListener('click', () => plier($('#fb-plie').hidden));
  c.querySelector('#fb-add').addEventListener('click', () => {
    const div = document.createElement('div'); div.innerHTML = htmlBareme({ annee, journee: null, pays: [{ nom: '', montant: null, zone: 'euro' }, { nom: '', montant: null, zone: 'euro' }] });
    const r = div.querySelectorAll('.fb-row')[1]; r.dataset.i = String(document.querySelectorAll('#fb-pays .fb-row').length);
    $('#fb-pays').append(r); r.querySelector('.fb-nom').focus();
  });
  c.querySelector('#fb-pays').addEventListener('click', e => { const x = e.target.closest('.fb-x'); if (x) x.closest('.fb-row').remove(); });
  const q = c.querySelector('#fb-q');
  if (q) q.addEventListener('input', () => { const t = norm(q.value); for (const r of document.querySelectorAll('#fb-pays .fb-row')) r.hidden = !!t && !norm(r.querySelector('.fb-nom').value).includes(t); });
  c.querySelector('#fb-ok').addEventListener('click', async () => {
    const r = lireBareme(annee);
    if (r.err) { $('#fb-err').textContent = r.err; return; }
    if (await enregistrerReglage(cleBareme(annee), { ...r.b, le: new Date().toISOString() }) === false) return;
    toast(`Barème ${annee} enregistré`);
    ecranAnneeFrais(annee);
  });
  c.querySelector('#fa-l').addEventListener('click', e => {
    const el = e.target.closest('[data-ligne]'); if (!el) return;
    const x = a.lignes.find(l => l.id === el.dataset.ligne); if (!x) return;
    if (x.detachementId) { ouvrirDetachement(d.detachements.find(t => t.id === x.detachementId)); return; }
    if (x.vols[0]) choisirVolFrais(x, annee);
  });
  c.querySelector('#fa-l').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-ligne]')) { e.preventDefault(); e.target.click(); } });
  c.querySelector('#fa-pdf').addEventListener('click', () => exporterPdf(annee));
  c.querySelector('#fa-ret').addEventListener('click', ecranFrais);
}

// ---------- PDF de l'année ----------
const FONCTIONS = { cdb: 'CdB', copi: 'Copi', dc: 'DC', inst: 'Inst' };
// Texte pour les polices du PDF (Latin-1 + « € »)
const pdfTexte = s => String(s ?? '').replace(/→/g, '->').replace(/[–—−]/g, '-').replace(/[‘’ʼ]/g, "'").replace(/[«»“”]/g, '"').replace(/[  ]/g, ' ')
  .replace(/[^\x00-\xFF€]/g, '?');
// Modèle du PDF (sans dessin : testé à part). Renvoie { titre, bareme, resume: [[libellé, nombre, montant]], lignes: [{ titre, montant, detail, vols: [[cellules]] }] }
export function modelePdf(annee, donnees = donneesFrais()) {
  const a = anneeFrais(lignesFrais(donnees), annee), b = baremeDe(donnees.baremes, annee);
  const r = a.resume;
  const bareme = [`vol journée ${b.journee === null || b.journee === undefined ? 'montant manquant' : euros(b.journee)}`, `IDO ${euros(b.ido)} par nuit`, `repas ${euros(b.repas)} par repas`,
    ...b.pays.map(p => `${p.nom} ${p.montant === null || p.montant === undefined ? 'montant manquant' : euros(p.montant)} (${p.zone === 'monde' ? 'Monde' : 'Euro-Europe'})`)].join(' · ');
  const vol = v => {
    const av = etat.avions.get(v.avionId), dx = dixiemesAvion(av, reglage('dixiemesTypes'));
    return [dateFr(v.date).slice(0, 6) + v.date.slice(2, 4), v.dep || '', heureH(v.hDep || ''), v.arr || '', heureH(v.hArr || ''), (av && (av.typeOACI || av.modele)) || '',
      (av && av.immat) || '', dureeAffichee(v.tempsTotal || v.simTemps || 0, dx), FONCTIONS[v.fonction] || v.fonction || '', remarqueCarnet(v) || ''];
  };
  const chrono = [...a.lignes].reverse();
  return {
    titre: `Frais d'escale ${a.annee}`, bareme: `Barème ${a.annee} utilisé : ${bareme}`,
    resume: [['Vols journée', String(r.journee.n), euros(r.journee.montant)], ['J.1 / J.2', String(r.j2.n), euros(r.j2.montant)],
      ['Détachements', r.detachement.n ? `${r.detachement.n} (${r.detachement.jours} jours, ${r.detachement.nuits} nuits)` : '0', euros(r.detachement.montant)],
      [`Total ${a.annee}`, '', euros(a.total)]],
    // v0.69 (R168) : toutes les étapes ; (R167) partie d'un détachement à cheval sur deux années : « début » / « suite »
    etapes: chrono.map(x => [titreLigne(x), x.jourVols && x.jourVols.length > 1 ? x.jourVols.map(j => j.etapes).join(' / ') : x.etapes || '', montantLigne(x)]),
    // v0.70 (R175 / R176) : même présentation que la liste ; les vols du carnet restent sous chaque ligne
    lignes: chrono.map(x => {
      const b = blocsLigne(x);
      return { titre: b.jours[0].titre, montant: b.montant, jours: b.jours, pastilles: b.pastilles, partie: b.partie,
        detail: [x.type === 'detachement' && x.nuits.length ? `Nuits : ${x.nuits.map(n => `${dateFr(n.date).slice(0, 5)} ${n.pays}${n.ido ? '' : ' (sans IDO)'}`).join(' · ')}` : '', b.bas].filter(Boolean).join(' — '),
        calc: b.calc, vols: x.vols.map(vol) };
    }),
  };
}
// v0.73 : calcul détaillé, retenues en rouge
const htmlCalc = c => (c.length ? `<div class="fr-calc">${c.map(l => `<div class="${l.k}">${esc(l.t)}</div>`).join('')}</div>` : '');
// Blocs d'une ligne (liste et PDF) : jours [{ titre, etapes }], montant, pastilles, texte du bas
export function blocsLigne(x) {
  const montant = montantLigne(x), pastilles = nuitsAilleurs(x);
  const partie = x.partie ? `${x.partie === 'debut' ? 'Début' : 'Suite'} du détachement du ${dateFr(x.detachementDu)} au ${dateFr(x.detachementAu)}` : '';
  // v0.73 (R191 / R192) : le calcul (frais, − IDO, − repas, total) est à part (calc) ; en bas : le lieu, et pourquoi 0 € s'il y a lieu
  const calc = calculLignes(x);
  const bas = [lieuLigne(x), calc.length ? '' : x.detail].filter(Boolean).join(' · ');
  if (x.type === 'detachement') return { jours: [{ titre: titreLigne(x), etapes: x.pays || '' }], montant, pastilles, partie, bas: partie ? `${partie} · ${bas}` : bas, calc };
  if (x.sorte === 'paire') return { jours: x.jourVols.map((j, i) => ({ titre: `${dateFr(j.date)} · ${i ? 'J.2' : 'J.1'}`, etapes: j.etapes })), montant, pastilles, partie, bas, calc };
  return { jours: [{ titre: titreLigne(x), etapes: x.etapes || '' }], montant, pastilles, partie, bas, calc };
}
const COLS = [['Date', 17], ['Dép.', 13], ['Heure', 12], ['Arr.', 13], ['Heure', 12], ['Type', 13], ['Immat.', 17], ['Tps vol', 13], ['Fonction', 15], ['Remarque', 0]];
export function dessinerPdf(jsPDF, m) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), G = 12, L = 210 - 2 * G;
  let y = 16;
  const page = h => { if (y + h > 285) { doc.addPage(); y = 14; } };
  const txt = (t, x, yy, o) => doc.text(pdfTexte(t), x, yy, o);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); txt(m.titre, G, y); y += 7;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(80);
  for (const l of doc.splitTextToSize(pdfTexte(m.bareme), L)) { txt(l, G, y); y += 4; }
  doc.setTextColor(0); y += 3;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); txt('RÉSUMÉ', G, y); y += 2;
  doc.setFontSize(9.5);
  for (const [lib, n, mt] of m.resume) {
    doc.setFont('helvetica', lib.startsWith('Total') ? 'bold' : 'normal');
    doc.rect(G, y, L, 6); txt(lib, G + 2, y + 4.2); txt(n, G + L - 45, y + 4.2, { align: 'right' }); txt(mt, G + L - 2, y + 4.2, { align: 'right' }); y += 6;
  }
  // v0.69 (R168) : chaque ligne avec toutes ses étapes
  doc.setFontSize(8);
  for (const [t, et, mt] of m.etapes || []) {
    const lignes = doc.splitTextToSize(pdfTexte(et), L - 95), h = Math.max(1, lignes.length) * 3.6 + 1.8;
    page(h); doc.setFont('helvetica', 'normal'); doc.rect(G, y, L, h);
    txt(doc.splitTextToSize(pdfTexte(t), 62)[0], G + 2, y + 3.6); lignes.forEach((l, i) => txt(l, G + 66, y + 3.6 + i * 3.6)); txt(mt, G + L - 2, y + 3.6, { align: 'right' }); y += h;
  }
  y += 4;
  const largeurs = COLS.map(c => c[1]), reste = L - largeurs.reduce((s, x) => s + x, 0);
  for (const l of m.lignes) {
    page(22);
    doc.setDrawColor(27, 36, 51); doc.setLineWidth(0.5); doc.line(G, y, G + L, y); doc.setLineWidth(0.2); doc.setDrawColor(150);
    y += 5; doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5); txt(l.montant, G + L, y, { align: 'right' });
    // v0.70 (R175 / R176) : « date · type », puis le trajet en gras dans une bande bleu clair avec un trait à gauche
    (l.jours || [{ titre: l.titre, etapes: l.etapes }]).forEach((j, i) => {
      if (i) { page(6); y += 1.5; }
      doc.setFont('helvetica', 'bold'); doc.setFontSize(10.5);
      for (const t of doc.splitTextToSize(pdfTexte(j.titre), L - 40)) { txt(t, G, y); y += 4.5; }
      if (!j.etapes) return;
      doc.setFontSize(9); const tl = doc.splitTextToSize(pdfTexte(j.etapes), L - 6), h = tl.length * 4 + 2.4;
      page(h); doc.setFillColor(232, 241, 251); doc.rect(G, y - 1.2, L, h, 'F'); doc.setFillColor(43, 108, 176); doc.rect(G, y - 1.2, 1.2, h, 'F');
      doc.setTextColor(27, 36, 51); tl.forEach((t, k) => txt(t, G + 4, y + 2.6 + k * 4)); doc.setTextColor(0); y += h + 1.2;
    });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    if (l.pastilles && l.pastilles.length) { page(5); txt(l.pastilles.join('   '), G, y + 1); y += 5; }
    doc.setTextColor(80);
    for (const d of doc.splitTextToSize(pdfTexte(l.detail), L)) { page(5); txt(d, G, y); y += 4; }
    doc.setTextColor(0);
    // v0.73 (R191 / R192) : calcul détaillé ligne par ligne, retenues en rouge, total en gras
    for (const c of l.calc || []) {
      page(5); doc.setFont('helvetica', c.k === 'total' ? 'bold' : 'normal');
      if (c.k === 'moins') doc.setTextColor(178, 59, 46);
      txt(c.t, G + 2, y); y += 4; doc.setTextColor(0);
    }
    doc.setFont('helvetica', 'normal');
    if (!l.vols.length) { y += 2; continue; }
    page(12);
    doc.setFontSize(7.5); doc.setFont('helvetica', 'bold');
    let x = G;
    COLS.forEach(([t], i) => { const w = largeurs[i] || reste; doc.setFillColor(238, 242, 247); doc.rect(x, y, w, 5, 'FD'); txt(t, x + w / 2, y + 3.5, { align: 'center' }); x += w; });
    y += 5; doc.setFont('helvetica', 'normal');
    for (const row of l.vols) {
      page(5); x = G;
      row.forEach((cel, i) => {
        const w = largeurs[i] || reste, t = doc.splitTextToSize(pdfTexte(cel), w - 1.5)[0] || '';
        doc.rect(x, y, w, 5); txt(t, i === COLS.length - 1 ? x + 1 : x + w / 2, y + 3.5, i === COLS.length - 1 ? undefined : { align: 'center' }); x += w;
      });
      y += 5;
    }
    y += 3;
  }
  return doc;
}
function exporterPdf(annee) {
  if (!window.jspdf) { toast('Module PDF pas encore chargé, réessaie.'); return; }
  const doc = dessinerPdf(window.jspdf.jsPDF, modelePdf(annee));
  proposerFichier(doc.output('blob'), nomFichier(`frais-escale-${annee}`, 'pdf'));
}

// ---------- Démarrage ----------
// v0.75 (R198) : une seule fois : combien de jours de détachement (jamais touchés) passent à 2 repas
async function annoncerRepasDetachement() {
  if (reglage('annonceRepasDet')) return;
  const n = joursRepasParDefaut(donneesFrais().detachements);
  await ecrireReglageDiscret('annonceRepasDet', { n, le: new Date().toISOString() }); // réglage du téléphone : ne déclenche aucune synchro
  if (!n) return;
  // v0.76 : n'efface jamais un autre message en cours (il attend que l'écran soit libre)
  const montrer = (essais = 0) => { if (!$('#toast').hidden && essais < 20) { setTimeout(() => montrer(essais + 1), 1000); return; }
    toast(`Détachements : ${n} jour${n > 1 ? 's passent' : ' passe'} à 2 repas (compteur Repas modifiable)`, 5000); };
  montrer();
}
// v0.84 (R217) : détachements d'avant la v0.78 : jour de retour ajouté une seule fois (synchro normale : le détachement corrigé
// part sur le NAS ; marqué `jourRetourAjoute`, il n'est jamais recorrigé, ici ou ailleurs). Jamais en consultation (le PC reçoit).
// Message unique sur cet appareil (réglage local `annonceJourRetour`) : nombre, écart total, liste repliable (Du -> Au, écart).
export async function corrigerJourRetour() {
  if (enConsultation()) return null;
  const d = donneesFrais(), liste = aCorrigerJourRetour(d.detachements);
  if (!liste.length) return null;
  const le = new Date().toISOString(), corriges = liste.map(x => ajouterJourRetour(x, le)), ids = new Set(corriges.map(x => x.id));
  const avant = montantsDetachements(d);
  const apres = montantsDetachements({ ...d, detachements: [...d.detachements.filter(x => !ids.has(x.id)), ...corriges] });
  if (await enregistrerReglages(corriges.map(x => ({ cle: cleDetachement(x.id), valeur: x }))) === false) return null;
  const res = corriges.map(x => ({ id: x.id, du: x.du, au: x.au, ecart: (apres[x.id] || 0) - (avant[x.id] || 0) })).sort((a, b) => a.du.localeCompare(b.du));
  if (!reglage('annonceJourRetour')) {
    await ecrireReglageDiscret('annonceJourRetour', { n: res.length, ecart: res.reduce((t, x) => t + x.ecart, 0), le }); // réglage du téléphone : aucune synchro
    annoncerJourRetour(res);
  }
  return res;
}
function annoncerJourRetour(res) {
  const n = res.length, total = res.reduce((t, x) => t + x.ecart, 0);
  const html = `<p class="jr-txt" id="jr-txt">${n} détachement${n > 1 ? 's' : ''} enregistré${n > 1 ? 's' : ''} avant la v0.78 ${n > 1 ? 'ont' : 'a'} reçu leur jour de retour. Écart total : ${esc(euros(total))}</p>`
    + `<details class="jr-det" id="jr-det"><summary>Voir ${n > 1 ? `les ${n} détachements` : 'le détachement'}</summary><ul class="jr-l">`
    + res.map(x => `<li data-jr="${esc(x.id)}"><span>${esc(dateFr(x.du))} ${fleches('→')} ${esc(dateFr(x.au))}</span><b>${esc(euros(x.ecart))}</b></li>`).join('') + '</ul></details>'
    + '<button type="button" class="bigbtn vert" id="jr-ok">OK</button>';
  // n'efface jamais un écran ou un message en cours : attend que l'écran soit libre
  const montrer = (essais = 0) => {
    if ((!$('#outil').hidden || !$('#toast').hidden) && essais < 60) { setTimeout(() => montrer(essais + 1), 1000); return; }
    const c = ouvrirOutil('Jour de retour des détachements', html);
    c.querySelector('#jr-ok').addEventListener('click', fermerOutil);
  };
  setTimeout(montrer, 800);
}
export function initFrais() {
  corrigerJourRetour().catch(() => {}); // v0.84 (R217)
  setTimeout(() => { annoncerRepasDetachement().catch(() => {}); }, 2500);
  $('#pl-frais').addEventListener('click', ecranFrais);
  $('#fe-zone').addEventListener('click', e => { const b = e.target.closest('[data-fe]'); if (b) choisirCase(b.dataset.fe); });
  // v0.70 (R178) : pays du J.1 changé à la main : gardé (paysManuel), sur tous les vols du jour
  // v0.88 (R227) : pays choisi dans la liste ou tapé en entier : pris tout de suite (Valider apparaît sans quitter le champ)
  $('#fe-pays').addEventListener('input', e => {
    const el = $('#fe-pays');
    if (e.isComposing || !el.value.trim() || !paysConnuIci(el)) return;
    el.dispatchEvent(new Event('change'));
  });
  // v1.04 (R256) : liste de l'app sous le champ
  $('#fe-pays').addEventListener('input', montrerListePays);
  $('#fe-pays').addEventListener('focus', () => { placerChampPays(); montrerListePays(); setTimeout(placerChampPays, 350); }); // 350 ms : le clavier est ouvert
  $('#fe-pays').addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== $('#fe-pays')) cacherListePays(); }, 200));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', placerChampPays);
  $('#fe-pays-l').addEventListener('pointerdown', e => e.preventDefault()); // le champ garde le doigt : la liste ne se ferme pas avant le choix
  $('#fe-pays-l').addEventListener('mousedown', e => e.preventDefault());
  $('#fe-pays-l').addEventListener('click', e => {
    const b = e.target.closest('[data-pays]'); if (!b) return;
    const el = $('#fe-pays');
    el.value = b.dataset.pays;
    cacherListePays();
    el.dispatchEvent(new Event('change'));
    el.blur();
  });
  $('#fe-pays').addEventListener('change', async () => {
    const f = fraisCourant(), avant = $('#fe-pays').dataset.avant, p = lirePays($('#fe-pays'));
    if (!p || !f || f.type !== 'j1' || (p === avant && f.paysManuel)) return;
    // v0.70 (R178) : choisi à la main : gardé (paysManuel), sur tous les vols du jour cochés J.1 (en attente, R183)
    const le = new Date().toISOString(), date = dateCourante();
    mettreEnAttente(volsAvecNouveau().filter(v => v.date === date && ((v.id === (ctx.id || NOUVEAU)) || (v.frais && v.frais.type === 'j1'))).map(v => ({ ...v, frais: { ...(v.id === NOUVEAU ? fraisNouveau : v.frais), pays: p, paysManuel: true, le } })));
  });
  // v0.73 (R191 / R192) : IDO et repas (en attente jusqu'à Valider, R183)
  $('#fe-ido').addEventListener('click', () => { if (!ctx || enConsultation()) return; const d = dateCourante(); if (d) changerJour(d, { ido: !jourFrais(d).ido }); });
  for (const [sel, pas] of [['#fe-rep-m', -1], ['#fe-rep-p', 1]]) $(sel).addEventListener('click', () => {
    if (!ctx || enConsultation()) return; const d = dateCourante(); if (!d) return;
    const n = Math.max(0, jourFrais(d).repas + pas); if (n !== jourFrais(d).repas) changerJour(d, { repas: n });
  });
  $('#fe-voir').addEventListener('click', () => { const det = detachementDe(donneesFrais().detachements, dateCourante()); if (det) ouvrirDetachement(det); });
  $('#dt-no').addEventListener('click', () => { $('#dt-modal').hidden = true; dt = null; dtApres = null; });
  $('#dt-ok').addEventListener('click', enregistrerDetachement);
  $('#dt-del').addEventListener('click', supprimerDetachement);
  enchainerDates($('#dt-du'), $('#dt-au')); // v0.71 (R184)
  for (const k of ['du', 'au']) $(`#dt-${k}`).addEventListener('change', () => { if (!dt) return; dt[k] = $(`#dt-${k}`).value; $('#dt-err').textContent = ''; rendreDetachement(); });
  // (rien n'est redessiné si le pays ne change pas : sinon la nuit qu'on vient de toucher serait remplacée)
  $('#dt-pays').addEventListener('change', () => { if (!dt) return; const p = lirePays($('#dt-pays')); if (!p || p === dt.pays) return; dt.pays = p; rendreDetachement(); });
  $('#dt-nuits').addEventListener('click', e => {
    if (!dt) return;
    const i = e.target.closest('[data-ido]'), r = e.target.closest('[data-rep]');
    if (i) { if (dt.sansIdo[i.dataset.ido]) delete dt.sansIdo[i.dataset.ido]; else dt.sansIdo[i.dataset.ido] = true; rendreDetachement(); }
    else if (r) { dt.repas[r.dataset.rep] = Math.max(0, repasJourDet(dt, r.dataset.rep) + Number(r.dataset.d)); rendreDetachement(); } // v0.75 : 0 gardé
  });
  $('#dt-nuits').addEventListener('change', e => {
    const s = e.target.closest('[data-nuit]'); if (!s || !dt) return;
    const p = lirePays(s); if (!p || p === s.dataset.avantNuit) return;
    dt.nuits[s.dataset.nuit] = p; // v0.70 (R178) : choisi à la main : gardé, jamais remplacé ensuite
    rendreDetachement();
  });
}
// réglages reçus (synchro) : la zone se met à jour
export const paysConnu = (annee, nom) => !!paysDuBareme(baremeDe(donneesFrais().baremes, annee), nom);
