// Écran de saisie / modification d'un vol (comme la maquette, de haut en bas).

import { paginationActuelle, cfgPapier, enregistrerPapier, texteLigne } from './papier.js';
import { cloturer, annulerCloture, avecCarnetSuivant, formatCarnet, texteDoublePage as dp, ordrePapierRecent, refPapier } from '../papier.js';
import { estAReporter } from '../report.js'; // v0.85 (R220) : rond « reporté sur le carnet papier »
import { $, $$, esc, segs, choisir, toast, toastAction, codeAvecDrapeau, PLUS, MOINS, CROIX, apresCalendrier, texteEcart, ecartUTC, fleches } from './commun.js';
import { lireJour, formaterJour, heureCS, texteCS, SOLEIL_COUCHANT } from './carnet.js'; // v0.86 (R225) : coucher du Soleil // v0.83 (R216) : JJ/MM/AAAA tapé au clavier, comme la période de la loupe
import { etat, reglage, enregistrerReglage, ecrireReglageDiscret, enregistrerVol, supprimerVol, enregistrerPersonne, supprimerPersonne,
  listeMissions, trouverPersonne, enregistrerAvion, enConsultation, enregistrerPersonneEtVols, nomAfficheVol, listeDesCompteurs } from '../etat.js';
import { compteursDuVol, compteursParDefaut, changerChoix, codeType, deplacer } from '../compteurs.js';
import { afficherPersonne, volsACorriger } from '../personnes.js';
import { ouvrirAjoutTerrain } from './terrain-perso.js';
import { estSimulation, volVide, FONCTIONS, TEMPS_FONCTION, COMPTEURS, colonnesAvion, personneVide, nomPersonne, ligneAvion,
  etiquettesDeLAvion, etiquettesPourAvion, basculerEtiquette, fonctionsPossibles, champPersonneVisible, BASE, arriveeParDefaut } from '../modele.js';
import { supprimerVolAvecAnnuler } from './suppression.js';
import { afficherCarteVol } from './carte.js';
import { changerFuseauProfil } from './profil.js';
import { lireDuree, lireHeure, minutesDuJour, ajouterJours, dateValide, aujourdhui, dateFr, heureH, arrondiDixieme, dureeAffichee } from '../temps.js';
import { versLocal, versUTC } from '../fuseaux.js';
import { terrain, fuseau } from '../terrains.js';
import { drapeau } from '../drapeaux.js';
import { minutesDeNuit, estNuit, repartitionAtterrissages } from '../nuit.js';
import { plusGrandFeu, ajouterFeu, enleverFeu, lignesPourSaisie, estLigneFeu, normaliser, estMasquee, numeroFeu, cleSuggestion,
  masquerSuggestion, remettreSuggestion } from '../missions.js';
import { activerGlisser } from './glisser.js';
import { initAvions, typesConnus } from './avions.js';
import { ouvrirRegles } from './regles.js';
import { brouillonNpf } from '../npf.js';
import { ignorerVolNpf, volNpfEnregistre, reserverVolNpf, rendreVolNpf, reservationSurNas } from './npf.js';
import { ROLES_IE, nomReel } from '../inst-exam.js';
import { volsGroupesAvion, alerteTemps, dixiemesAvion } from '../vols-groupes.js';
import { anomaliesDe } from './anomalies.js';
import { ignorer } from '../anomalies.js';
import { anomaliesAvant, noterCorrection } from './anomalies-traitees.js';
import { afficherFrais, fraisPourNouveauVol, fraisEnAttente, fraisAttenduPour, validerFrais, abandonnerFrais, majFraisNouveau, majPaysNuit, poserFraisNouveau, fraisNouveauActuel, j2DOfficePour, poserFraisRecu } from './frais.js';

let F = null;          // brouillon du vol en cours
let quitter = () => {};

// ---------- v0.67 (R164) : champs de durée ----------
// Avion du vol dont le TYPE a « Temps en dixièmes » (DH8D, CL2T d'office) : durées montrées et tapées en dixièmes (« 0.2 » = 12 min) ;
// sinon en heures et minutes. Le champ garde ses minutes exactes (data-min) : tant que son texte n'a pas été retouché, ce sont
// elles qui sont lues (un vol de 0h14 de nuit, ouvert puis enregistré, garde 14 min, pas 12). Les heures de bloc ne changent pas.
const dxSaisie = () => !!F && dixiemesAvion(avion(), reglage('dixiemesTypes'));
const D = m => dureeAffichee(m, dxSaisie());
const CHAMPS_DUREE = ['#c-nuit', '#c-ifr', '#c-col', '#c-fn', '#f-bloc-in'];
// avion changé : les champs non retouchés passent dans le format de son type
function reformaterDurees() {
  for (const sel of CHAMPS_DUREE) { const el = $(sel); if (el.dataset.txt !== undefined && el.value === el.dataset.txt) poser(sel, Number(el.dataset.min)); }
  if (F && !F.groupe) $('#f-bloc').textContent = D(F.bloc);
}
function poser(sel, minutes) {
  const el = $(sel);
  if (minutes === null || minutes === undefined) { el.value = ''; delete el.dataset.min; delete el.dataset.txt; return; }
  el.value = D(minutes); el.dataset.min = String(Math.round(Number(minutes) || 0)); el.dataset.txt = el.value;
}
function lireChamp(sel) {
  const el = $(sel);
  if (el.dataset.txt !== undefined && el.value === el.dataset.txt) return Number(el.dataset.min);
  return lireDuree(el.value);
}

// ---------- Terrains ----------
const nomTerrain = c => (c.length < 4 ? '' : (terrain(c)?.nom || 'Terrain inconnu : vérifie le code'));
function noms() {
  for (const [i, n] of [['#f-dep', '#n-dep'], ['#f-arr', '#n-arr']]) {
    const c = $(i).value.toUpperCase();
    const inconnu = c.length === 4 && !terrain(c);
    $(n).textContent = nomTerrain(c);
    $(n).classList.toggle('bad', inconnu);
    $(`[data-ajt="${i}"]`).hidden = !inconnu;
  }
  // v0.75 (R200) : ligne « Arrivée » : drapeau + code OACI du terrain d'arrivée (plus de code sous les compteurs)
  const arr = $('#f-arr').value.trim().toUpperCase();
  $('#ter-arr-fl').innerHTML = arr ? drapeau(terrain(arr)?.pays) : ''; // terrain absent de la table : drapeau neutre (comme les intermédiaires)
  $('#ter-arr-c').textContent = arr || (F && F.arrPos && F.arrPos.nom) || '—';
  if (F) majEcarts(); // v0.95 (R244)
  if (F) majPaysNuit(); // v1.04 (R256) : terrain d'arrivée connu -> pays de la nuit du J.1, quel que soit l'ordre
}
// v1.04 (R256) : vol de la fiche (date UTC, heures UTC si connues, arrivée tapée) pour le pays de la nuit du J.1
function volCourantFrais() {
  const i = instants();
  return { date: (i || {}).dateUTC || $('#f-date').value, hDep: i ? i.hDep : '', hArr: i ? i.hArr : '', arr: $('#f-arr').value.trim().toUpperCase() };
}
// R48 : bouton « LF » (réglage prefixeLF, mémorisé) : les cases terrain gardent « LF » et on ne tape que les 2 dernières
// lettres. Pour un terrain hors LF : effacer le « LF » (retour arrière) libère la case, ou désactiver le bouton ; un
// code complet de 4 caractères tapé ou collé est gardé tel quel.
// R47 : toucher une case terrain sélectionne le code (avec LF : les 2 lettres après « LF ») : on tape directement.
export const prefixeLF = () => reglage('prefixeLF') === true;
function selectionnerCode(el, valeur = el.value) {
  // Rien n'a été tapé entre-temps (sinon la sélection effacerait les lettres déjà tapées)
  if (document.activeElement !== el || el.value !== valeur) return;
  if (prefixeLF() && !el.dataset.horsLf && /^LF/.test(el.value)) el.setSelectionRange(2, el.value.length);
  else el.select();
}
// v0.58 (R148) : espace = code tapé d'office quand le champ est vide (« LF » seul du bouton LF compris). Lu dans l'événement
// « input » (et non au clavier) : le clavier d'Android n'envoie pas la touche, seulement le texte tapé.
function champOACI(sel, suivant, apres = () => {}, { espace = '' } = {}) {
  const el = $(sel);
  el.addEventListener('input', e => {
    const brut = el.value;
    let v = brut.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (espace && /\s/.test(brut) && (v === '' || (v === 'LF' && prefixeLF() && !el.dataset.horsLf))) {
      el.value = espace; el.setSelectionRange(espace.length, espace.length); apres();
      if (suivant) $(suivant).focus();
      return;
    }
    if (prefixeLF() && !el.dataset.horsLf) {
      const efface = String(e.inputType || '').startsWith('delete');
      if (efface && v.length < 2) { v = ''; el.dataset.horsLf = '1'; } // « LF » effacé : saisie libre (terrain hors LF)
      else if (!efface && v.length <= 2 && !v.startsWith('LF')) v = 'LF' + v;
    }
    el.value = v.slice(0, 4);
    if (prefixeLF() && /^LF/.test(el.value) && !el.dataset.horsLf) el.setSelectionRange(el.value.length, el.value.length);
    apres();
    if (el.value.length === 4 && suivant) $(suivant).focus();
  });
  el.addEventListener('focus', () => {
    delete el.dataset.horsLf;
    if (prefixeLF() && !el.value) { el.value = 'LF'; apres(); }
    const v = el.value;
    setTimeout(() => selectionnerCode(el, v), 0);
  });
  // Au toucher, le navigateur du téléphone place le curseur après le focus : on resélectionne
  el.addEventListener('pointerup', () => { const v = el.value; setTimeout(() => selectionnerCode(el, v), 0); });
  el.addEventListener('blur', () => { if (el.value === 'LF') { el.value = ''; apres(); } });
}
function majBoutonLF() {
  $('#tz-lf').setAttribute('aria-pressed', String(prefixeLF()));
}

// ---------- Heures « 0942 » -> 09h42 ----------
const heureValide = s => /^([01]\d|2[0-3])h[0-5]\d$/.test($(s).value);
const heureDe = s => (heureValide(s) ? $(s).value.replace('h', ':') : null);
function champHeure(sel, suivant) {
  const el = $(sel);
  el.addEventListener('input', () => {
    const d = el.value.replace(/\D/g, '').slice(0, 4);
    el.value = d.length > 2 ? d.slice(0, 2) + 'h' + d.slice(2) : d;
    el.classList.toggle('bad', d.length === 4 && !heureValide(sel));
    if (d.length === 4 && heureValide(sel)) heureAncienVol(sel);
    if (d.length === 4 && heureValide(sel)) { if (suivant) $(suivant).focus(); else el.blur(); }
  });
  el.addEventListener('focus', () => el.select());
}

// v0.32 (R76) : ancien vol (temps de vol saisi, sans heures bloc) : la dernière heure tapée donne l'autre,
// avec le temps de vol déjà saisi (qui ne change pas) ; passage de minuit compris ; LOC : fuseau de chaque terrain
function heureAncienVol(sel) {
  if (!F || !F.ancien || F.groupe) return; // v0.58 (R149) : vol groupé : les heures sont indépendantes du temps tapé
  const date = $('#f-date').value, h = heureDe(sel), dep = $('#f-dep').value, arr = $('#f-arr').value;
  if (!h || !dateValide(date)) return;
  const enUTC = (hh, code) => (F.mode === 'loc' ? versUTC(date, hh, fuseau(code)) : { date, heure: hh });
  const enAffiche = (ms, code) => {
    const iso = new Date(ms).toISOString();
    return F.mode === 'loc' ? versLocal(iso.slice(0, 10), iso.slice(11, 16), fuseau(code)).heure : iso.slice(11, 16);
  };
  const duree = F.ancien.temps * 60000;
  if (sel === '#f-t0') { const a = enUTC(h, dep); $('#f-t1').value = heureH(enAffiche(Date.parse(`${a.date}T${a.heure}:00Z`) + duree, arr)); }
  else { const b = enUTC(h, arr); $('#f-t0').value = heureH(enAffiche(Date.parse(`${b.date}T${b.heure}:00Z`) - duree, dep)); }
  $$('#f-t0, #f-t1').forEach(x => x.classList.remove('bad'));
}

// Instants UTC du vol à partir des champs (null si heures incomplètes)
function instants() {
  const date = $('#f-date').value, dep = $('#f-dep').value, arr = $('#f-arr').value;
  const t0 = heureDe('#f-t0'), t1 = heureDe('#f-t1');
  if (!dateValide(date) || !t0 || !t1) return null;
  let a, b;
  if (F.mode === 'loc') { a = versUTC(date, t0, fuseau(dep)); b = versUTC(date, t1, fuseau(arr)); }
  else { a = { date, heure: t0 }; b = { date, heure: t1 }; }
  const ms = x => Date.parse(`${x.date}T${x.heure}:00Z`);
  let ma = ms(a), mb = ms(b);
  while (mb <= ma) mb += 864e5; // arrivée le lendemain
  if (mb - ma > 864e5) mb -= 864e5;
  return { ma, mb, dateUTC: a.date, hDep: a.heure, hArr: new Date(mb).toISOString().slice(11, 16) };
}

// Points du trajet (départ, escales, arrivée) connus dans la table
function points() {
  const pos = e => terrain(e.code) || (e.lat != null && e.lon != null ? { lat: e.lat, lon: e.lon } : null);
  const arr = terrain($('#f-arr').value) || (F.arrPos ? { ...F.arrPos } : null); // v0.17 : arrivée sans code OACI
  const p = [terrain($('#f-dep').value), ...F.escales.map(pos), arr];
  return p.every(t => t && t.lat != null && t.lon != null) ? p : null; // terrain sans coordonnées : nuit à la main
}

// ---------- Recalculs automatiques (toujours modifiables ensuite) ----------
// v0.75 (R200 / R201 / R202) : F.s.attJour / F.s.attNuit = TOTAUX du vol (ce qui va au carnet) ; F.s.approches = approches de l'arrivée.
// Lignes affichées : chaque terrain intermédiaire (ses propres nombres) et l'arrivée = total − terrains intermédiaires (jamais sous 0).
// Totaux affichés (non modifiables) : jour / nuit = F.s ; approches = arrivée + terrains intermédiaires (+ écart d'un vol enregistré
// dont le total était plus petit que ses terrains intermédiaires : gardé tel quel tant qu'on ne touche pas aux approches).
const arrivee = () => { const e = sommeEsc(); return { attJour: Math.max(0, F.s.attJour - e.j), attNuit: Math.max(0, F.s.attNuit - e.n), approches: F.s.approches }; };
const totalApproches = () => F.s.approches + approchesEscales(F.escales) + (F.apprEcart || 0);
function afficherCompteurs() {
  if (!F) return;
  const a = arrivee();
  for (const k of ['attJour', 'attNuit', 'approches']) { const el = $('#s-' + k); if (el) el.textContent = a[k]; }
  $('#t-attJour').textContent = F.s.attJour; $('#t-attNuit').textContent = F.s.attNuit; $('#t-approches').textContent = totalApproches();
  F.escales.forEach((e, i) => { for (const k of ['attJour', 'attNuit', 'approches']) { const el = document.querySelector(`#via-list [data-ev="${i}-${k}"]`); if (el) el.textContent = Number(e[k]) || 0; } });
}
function sortie() { afficherCompteurs(); }
// v0.75 : − / + d'un terrain intermédiaire : ce terrain seulement (jamais sous 0) ; les totaux = somme des lignes, tout de suite
function changerEscale(i, k, d) {
  const e = F.escales[i]; if (!e) return;
  const a = arrivee(), n = Math.max(0, (Number(e[k]) || 0) + d);
  if (n === (Number(e[k]) || 0)) return;
  F.escales[i] = { ...e, [k]: n };
  if (k === 'approches') F.apprEcart = 0;
  else { const s2 = sommeEsc(); F.s.attJour = a.attJour + s2.j; F.s.attNuit = a.attNuit + s2.n; F.attEsc = s2; }
  afficherCompteurs(); recap(); apercu();
}

// v0.64 (R159) : un vol enregistré garde ses valeurs calculées (temps de vol, colonne avion, temps de fonction, IFR, nuit,
// jour / nuit des atterrissages de l'arrivée) tant que ce dont elles dépendent n'a pas changé : avant, valider un terrain
// intermédiaire (ou changer LOC / UTC) relançait tous les calculs, et la nuit FlyLog (0h12) devenait celle de l'app (0h14).
// Heures : la date et les heures bloc (instants UTC). Nuit : en plus, les terrains (départ, arrivée, intermédiaires, position).
// Revenu aux valeurs d'origine : les valeurs enregistrées reviennent. Nuit tapée à la main (ou vol.nuitManuelle) : jamais remplacée.
const sigHeures = i => JSON.stringify(i ? [i.ma, i.mb] : [$('#f-date').value]);
const sigNuit = i => JSON.stringify([sigHeures(i), $('#f-dep').value.trim().toUpperCase(), $('#f-arr').value.trim().toUpperCase(),
  F.escales.map(e => [e.code || '', e.nom || '', e.lat ?? null, e.lon ?? null]), F.arrPos]);
function recalculer() {
  const i = instants();
  if (F.groupe) return recalculerGroupe(i); // v0.58 (R149)
  if (F.ancien) return recalculerAncien(i);
  // vol enregistré en « vols groupés » puis éteint : ses valeurs (temps tapé) ne viennent pas des heures : tout est recalculé
  const g = F.garde && !F.garde.groupe ? F.garde : null, sH = sigHeures(i), sN = sigNuit(i);
  const memesHeures = !!g && sH === g.h;
  if (memesHeures) {
    if (F.sigH !== sH) { // retour aux heures enregistrées : les valeurs enregistrées reviennent
      F.bloc = g.bloc;
      poser('#c-col', F.avionId === g.avionId ? g.col : colonneAuto());
      poser('#c-fn', F.fonction === g.fonction ? g.fn : (avion()?.sim ? 0 : F.bloc));
      if (F.ifr) poser('#c-ifr', F.ifr === g.ifrRegle ? g.ifr : F.bloc);
    }
  } else {
    F.bloc = i ? Math.round((i.mb - i.ma) / 60000) : (F.heuresInconnues ? F.vol.tempsTotal || F.vol.simTemps || 0 : 0);
    if (F.ifr) poser('#c-ifr', F.bloc);
    poser('#c-col', colonneAuto());
    poser('#c-fn', avion()?.sim ? 0 : F.bloc);
  }
  F.sigH = sH;
  const bloc = F.bloc;
  $('#f-bloc').textContent = D(bloc);
  $('#f-j1').hidden = !(i && i.ma && new Date(i.mb).toISOString().slice(0, 10) > i.dateUTC && minutesDuJour(heureDe('#f-t1')) < minutesDuJour(heureDe('#f-t0')));
  const p = points();
  if (!F.nuitMain) {
    // v0.94 (R239) : vol enregistré : dès que l'heure, la date ou un terrain a changé une fois, la nuit est recalculée (règle R207), même si
    // on revient ensuite aux valeurs d'origine (retaper la même heure recalcule aussi) ; alerte jaune sous « Temps Nuit » jusqu'à Valider
    if (g && sN !== g.n && F.sigN !== undefined && sN !== F.sigN) F.nuitRecalc = true;
    if (g && sN === g.n && !F.nuitRecalc) { if (F.sigN !== sN) poser('#c-nuit', g.nuit); }
    // v0.64 (R160) : nuit calculée arrondie au dixième d'heure (multiple de 6 min), jamais plus que le temps de vol
    else if (i && p) poser('#c-nuit', Math.min(arrondiDixieme(minutesDeNuit(i.ma, bloc, p)), bloc));
    else if (i) poser('#c-nuit', 0);
  }
  F.sigN = sN;
  if (g && F.nuitRecalc && !F.nuitMain) alerteNuit(g.nuit, '(heures modifiées)');
  // v0.54 (R134) : atterrissages jour / nuit répartis par la règle quand les heures ou les terrains changent ; sinon la
  // répartition (corrigée à la main, ou celle du vol enregistré) est gardée. v0.64 (R159) : un nombre d'atterrissages changé
  // sur un terrain intermédiaire s'ajoute (ou s'enlève) seulement, sans répartir de nouveau ceux de l'arrivée.
  // v0.76 (R205) : cette répartition ne sert plus qu'à placer l'atterrissage d'un vol NEUF (ou reçu de NPF-Q400) tant qu'on n'a
  // touché à aucun compteur de l'arrivée (F.attAuto) ; un vol enregistré, ou des compteurs réglés à la main, ne sont jamais réécrits.
  const sig = signatureAtt(i);
  // v0.92 (R234) : vol enregistré en modification aussi : l'atterrissage d'arrivée suit l'heure (et la date / le terrain) tant que ses
  // compteurs n'ont pas été touchés dans cette fiche (jamais pendant l'ouverture : la répartition enregistrée est d'abord affichée)
  if (F.attAuto && sig !== F.attSig && (!F.vol || (!F.charge && F.attSig !== undefined))) { F.attSig = sig; repartirAtt(i, p); }
  else { F.attSig = sig; suivreEscales(); }
  recap(); apercu();
}

// ---------- v0.54 (R134) : atterrissages jour / nuit ----------
// Règle, sur les atterrissages de l'ARRIVÉE (ceux des terrains intermédiaires gardent leur propre jour / nuit) :
// vol fini de jour : tous de jour ; commencé de jour et fini de nuit : 1 de nuit, les autres de jour ; entièrement de
// nuit : tous de nuit. « De nuit » = même règle que le temps de nuit (estNuit), à l'heure d'arrivée bloc au terrain
// d'arrivée (au départ pour le début). Heures ou terrains inconnus : rien n'est changé. Le total ne change jamais ici.
const sommeEsc = () => ({ j: F.escales.reduce((s, e) => s + (Number(e.attJour) || 0), 0), n: F.escales.reduce((s, e) => s + (Number(e.attNuit) || 0), 0) });
const signatureAtt = i => JSON.stringify([i ? [i.ma, i.mb] : null, $('#f-dep').value.trim().toUpperCase(), $('#f-arr').value.trim().toUpperCase(),
  F.escales.map(e => e.code || e.nom || ''), F.arrPos]); // v0.64 (R159) : sans les nombres d'atterrissages des terrains intermédiaires
function repartirAtt(i = instants(), p = points()) {
  const esc = sommeEsc(), avant = F.attEsc || esc; // escales déjà comptées dans les totaux affichés
  const n = Math.max(0, F.s.attJour + F.s.attNuit - avant.j - avant.n); // atterrissages à l'arrivée
  F.attEsc = esc;
  if (!i || !p) { F.s.attJour = esc.j + n; F.s.attNuit = esc.n; return majAtt(); } // nuit inconnue : comme avant (de jour)
  const deb = p[0], fin = p[p.length - 1];
  const r = repartitionAtterrissages(n, estNuit(i.ma, deb.lat, deb.lon), estNuit(i.mb, fin.lat, fin.lon));
  F.s.attJour = esc.j + r.jour; F.s.attNuit = esc.n + r.nuit;
  majAtt();
}
function majAtt() { afficherCompteurs(); recap(); }
// v0.76 (R205) : terrain intermédiaire ajouté ou retiré : l'arrivée garde ses nombres, les totaux = somme des lignes
function suivreEscales() {
  const esc = sommeEsc(), avant = F.attEsc || esc;
  if (esc.j === avant.j && esc.n === avant.n) return;
  const aj = Math.max(0, F.s.attJour - avant.j), an = Math.max(0, F.s.attNuit - avant.n);
  F.s.attJour = aj + esc.j; F.s.attNuit = an + esc.n; F.attEsc = esc; majAtt();
}

// v0.32 (R76) : ancien vol : le temps de vol, la nuit, l'IFR, les atterrissages et les colonnes déjà saisis ne sont
// JAMAIS remplacés par un calcul ; la nuit calculée (si les heures et les terrains la permettent) est seulement proposée
function recalculerAncien(i) {
  suivreEscales(); // v0.76 : terrain intermédiaire ajouté / retiré sur un ancien vol : totaux = somme des lignes
  F.bloc = F.ancien.temps;
  $('#f-bloc').textContent = D(F.bloc);
  $('#f-j1').hidden = !(i && new Date(i.mb).toISOString().slice(0, 10) > i.dateUTC && minutesDuJour(heureDe('#f-t1')) < minutesDuJour(heureDe('#f-t0')));
  const p = points();
  const calcul = i && p ? Math.min(arrondiDixieme(minutesDeNuit(i.ma, F.bloc, p)), F.bloc) : null, garde = lireChamp('#c-nuit'); // v0.64 (R160)
  F.nuitProposee = calcul !== null && calcul !== (Number.isNaN(garde) ? 0 : garde || 0) ? calcul : null;
  $('#nuit-calc').hidden = F.nuitProposee === null;
  if (F.nuitProposee !== null) $('#nuit-calc-t').textContent = `Calcul de nuit : ${D(calcul)} (gardé : ${$('#c-nuit').value || '0h00'})`;
  recap(); apercu();
}

// ---------- v0.58 (R149) : vols groupés ----------
// Case « Vols groupés » si l'avion (ou son type) le permet, ou si ce vol est déjà groupé. Allumée : le temps de vol est
// tapé à la main (#f-bloc-in), les heures bloc restent saisies et gardées telles quelles ; ni la nuit ni la répartition
// jour / nuit des atterrissages (R134) ne sont recalculées (les atterrissages des terrains intermédiaires s'ajoutent).
const vgPossible = () => volsGroupesAvion(avion(), reglage('volsGroupesTypes'));
const tempsTape = () => { const d = lireChamp('#f-bloc-in'); return Number.isNaN(d) ? null : d || 0; };
function rendreVG() {
  $('#vg-zone').hidden = !(F.groupe || vgPossible());
  $('#f-vg').setAttribute('aria-checked', String(!!F.groupe));
  $('#f-bloc').hidden = !!F.groupe; $('#f-bloc-in').hidden = !F.groupe;
}
function basculerVG() {
  if (!F) return;
  F.groupe = !F.groupe;
  if (F.groupe) poser('#f-bloc-in', F.bloc);
  $('#f-bloc-in').classList.remove('bad');
  rendreVG(); recalculer();
}
function recalculerGroupe(i) {
  const t = tempsTape();
  F.bloc = t ?? 0;
  $('#f-bloc-in').classList.toggle('bad', t === null);
  $('#f-j1').hidden = !(i && new Date(i.mb).toISOString().slice(0, 10) > i.dateUTC && minutesDuJour(heureDe('#f-t1')) < minutesDuJour(heureDe('#f-t0')));
  suivreEscales(); // v0.76
  if (F.ifr) poser('#c-ifr', F.bloc);
  poser('#c-col', colonneAuto());
  poser('#c-fn', avion()?.sim ? 0 : F.bloc);
  recap(); apercu();
}

const avion = () => etat.avions.get(F.avionId) || null;

// Valeur automatique de la colonne avion pour le total courant
function colonneAuto() {
  const a = avion();
  if (!a) return 0;
  if (a.sim) return F.bloc;
  const c = colonnesAvion({ tempsTotal: F.bloc, tempsMP: null, tempsSE: null, tempsME: null }, a);
  return c.mp || c.se || c.me;
}

// ---------- Escales ----------
// v0.27 (R63) : chaque terrain intermédiaire a ses approches ; le compteur « Appr » principal = celles de l'arrivée ;
// le vol garde le TOTAL (vol.approches = arrivée + terrains intermédiaires : Totaux, PDF, CSV inchangés).
const approchesEscales = escales => (escales || []).reduce((s, e) => s + (Number(e.approches) || 0), 0);
let vmEdit = -1, VM = { attJour: 1, attNuit: 0, approches: 0 };
const pastilleNombre = (n, lib) => `<span class="vc-p${n ? '' : ' zero'}"><b>${n}</b> ${lib}</span>`;
// v0.75 (R200) : une ligne par terrain intermédiaire, dans l'ordre du vol : drapeau + code (ou nom sans code) + « Intermédiaire »,
// trois compteurs − / + (Att. Jour, Att. Nuit, Appr.) réglés directement ; le titre ouvre la fenêtre du terrain (code, retirer)
const CPT_TER = [['attJour', 'Att. Jour', 'ms-jour', 'Atterrissages jour'], ['attNuit', 'Att. Nuit', 'ms-nuit', 'Atterrissages nuit'], ['approches', 'Appr.', 'ms-ifr', 'Approches']];
function rendreEscales() {
  $('#via-list').innerHTML = F.escales.map((v, i) => {
    const nom = v.code ? esc(v.code) : esc(nomSansCode(v) || 'Code ?'), ou = v.code || nomSansCode(v) || 'terrain';
    return `<div class="ter-ligne ter-esc"><button type="button" class="ter-t${v.code && formeCode(v.code) ? '' : ' sans-code'}" data-vi="${i}" aria-label="Terrain intermédiaire ${esc(ou)} : changer le code ou retirer">`
      + `${v.code ? drapeau(terrain(v.code)?.pays) : ''}<b>${nom}</b> <small>Intermédiaire</small></button><div class="condrow">`
      + CPT_TER.map(([k, lib, cls, aria]) => `<div class="mstep ${cls}"><span class="mlbl">${lib}</span><span class="ctl">`
        + `<button type="button" data-ei="${i}" data-ek="${k}" data-d="-1" aria-label="${aria} ${esc(ou)} moins">${MOINS}</button><output data-ev="${i}-${k}">${Number(v[k]) || 0}</output>`
        + `<button type="button" data-ei="${i}" data-ek="${k}" data-d="1" aria-label="${aria} ${esc(ou)} plus">${PLUS}</button></span></div>`).join('')
      + '</div></div>';
  }).join('');
  afficherCompteurs();
  majEcarts(); // v0.95 (R244)
}
// v0.64 (R158) : terrain intermédiaire sans code OACI (altisurface saisie par son nom, pélicandrome NPF) : ses atterrissages et
// approches se modifient comme les autres ; le nom reste tel quel (le code peut rester vide)
// v0.64b (R158b) : le nom peut être rangé dans « nom » (NPF-Q400) OU dans « code » (import FlyLog : la route « LFHM|LA TOVIÈRE|…|LFHM »
// donne code « LA TOVIÈRE ») : tout ce qui n'a pas la forme d'un code OACI (4 lettres / chiffres) est un nom, quels que soient accents,
// espaces, minuscules ou longueur. Champ du code laissé vide (ou seulement « LF ») : « Valider » garde le terrain tel quel.
const formeCode = c => /^[A-Z0-9]{4}$/.test(String(c || '').trim().toUpperCase());
const nomSansCode = e => (!e ? '' : e.code && !formeCode(e.code) ? String(e.code).trim() : !e.code && e.nom ? String(e.nom).trim() : '');
const sansCodeVM = () => vmEdit >= 0 && !!nomSansCode(F.escales[vmEdit]) && ['', 'LF'].includes($('#vm-icao').value.trim().toUpperCase());
function nomVM() {
  const c = $('#vm-icao').value.toUpperCase();
  if (sansCodeVM()) { $('#vm-name').textContent = `${nomSansCode(F.escales[vmEdit])} · Terrain sans code OACI`; $('#vm-name').classList.remove('bad'); $('#vm-ajt').hidden = true; return; }
  $('#vm-name').textContent = c.length < 4 ? 'Tape les 4 lettres du code' : (terrain(c)?.nom || 'Terrain inconnu : vérifie le code');
  $('#vm-name').classList.toggle('bad', c.length === 4 && !terrain(c));
  $('#vm-ajt').hidden = !(c.length === 4 && !terrain(c));
}
function ouvrirEscale(i) {
  vmEdit = i;
  const v = i >= 0 ? F.escales[i] : { code: '', attJour: 1, attNuit: 0, approches: 0 };
  VM = { attJour: v.attJour, attNuit: v.attNuit, approches: Number(v.approches) || 0 };
  const sansCode = i >= 0 && !!nomSansCode(v); // v0.64b (R158b) : le nom n'est pas mis dans le champ du code
  $('#vm-icao').value = sansCode ? '' : v.code || ''; $('#vm-attJour').textContent = VM.attJour; $('#vm-attNuit').textContent = VM.attNuit;
  $('#vm-approches').textContent = VM.approches;
  nomVM();
  $('#vm-ok').textContent = i >= 0 ? 'Valider' : 'Ajouter';
  $('#vm-del').hidden = i < 0;
  $('#via-modal').hidden = false;
  if (!sansCode) $('#vm-icao').focus(); // sans code : pas de clavier (ni « LF » ajouté) ; v0.95 (R242) : dans le geste (clavier iPad)
}

// ---------- Avion ----------
function afficherLigneAvion(a) {
  const l = ligneAvion(a);
  $('#ac-reg').textContent = l.debut; $('#ac-type').textContent = l.modele; $('#ac-sub').textContent = l.fin;
  // v0.32 (R77) : affiché « nom / immatriculation / type » (ordre et « / » par le style ; page d'accueil inchangée)
  $('#ac-cur').setAttribute('aria-label', `Avion : ${[l.debut, l.fin, l.modele].filter(Boolean).join(' / ')}. Toucher pour changer d'avion`);
  ajusterAvion();
}
// v0.37 (R90) : « nom / immatriculation / type » sur UNE ligne : la police se réduit par paliers jusqu'à ce que tout tienne
// (jamais sous 12 px) ; « … » sur le type seulement en dernier recours. Les boutons « i » et « + » ne bougent pas.
const AC_MIN = 12 / 22; // 22 px = taille du nom : en dessous, chaque partie est bloquée à 12 px
function ajusterAvion() {
  const t = document.querySelector('#ac-cur .t');
  if (!t || !t.clientWidth) return; // saisie cachée : refait quand elle s'affiche (ResizeObserver)
  t.classList.remove('coupe');
  for (let k = 1; ; k -= 0.03) {
    const kk = Math.max(k, AC_MIN);
    t.style.setProperty('--ac-k', kk.toFixed(3));
    if (t.scrollWidth <= t.clientWidth + 0.5) return;
    if (kk <= AC_MIN) break;
  }
  t.classList.add('coupe');
}
function ouvrirChoixAvion(o) {
  $('#ac-sz').hidden = !o; $('#ac-cur').setAttribute('aria-expanded', String(o));
  if (!o) { $('#ac-q').value = ''; $('#ac-res').hidden = true; }
}
// changement = l'utilisateur vient de choisir un autre avion (sinon : ouverture d'un vol)
function choisirAvion(a, changement = true) {
  if (!a) return;
  const autre = F.avionId !== a.id;
  F.avionId = a.id;
  if (changement) marquerRepris('avion', false); // v0.86 (R221)
  afficherLigneAvion(a);
  if (changement && (autre || !F.vol)) F.etiquettes = etiquettesPourAvion(F.etiquettes, a);
  ouvrirChoixAvion(false);
  appliquerEquipage();
  rendreEtiquettes();
  rendreCompteurs(); rendreVG();
  if (!F.charge) { poser('#c-col', colonneAuto()); poser('#c-fn', a.sim ? 0 : F.bloc); }
  if (!F.charge) reformaterDurees(); // v0.67 (R164) : type avec ou sans « Temps en dixièmes »
  recap();
}
// Fiche de l'avion courant modifiée (nom, étiquettes, monopilote…) : on remet la saisie à jour
function avionModifie(a) {
  if (!F || F.avionId !== a.id) return;
  afficherLigneAvion(a);
  F.etiquettes = F.etiquettes.filter(t => etiquettesProposees().includes(t));
  appliquerEquipage(); rendreEtiquettes(); rendreCompteurs(); rendreVG(); recap();
}

// ---------- Étiquettes ----------
// Étiquettes proposées : celles cochées dans la fiche de l'avion (+ celles déjà sur ce vol, pour ne rien perdre)
function etiquettesProposees() {
  const a = avion();
  const t = etiquettesDeLAvion(a);
  if (F.vol && F.vol.avionId === F.avionId) for (const x of F.vol.etiquettes || []) if (!t.includes(x)) t.push(x);
  return t;
}
function rendreEtiquettes() {
  $('#tg-val').innerHTML = etiquettesProposees().map(t =>
    `<button type="button" class="tgchip" data-tg3="${esc(t)}" aria-pressed="${F.etiquettes.includes(t)}">${esc(t)}</button>`).join('');
}

// ---------- Fonction et autre pilote ----------
function choisirFonction(r) {
  F.fonction = r;
  const f = FONCTIONS[r];
  choisir('#f-fn', ['cdb', 'copi', 'dc', 'inst'].indexOf(r));
  $('#f-copi-l').textContent = f.autre;
  $('#p-add').setAttribute('aria-label', 'Ajouter ' + f.ajout);
  $('#f-copi-z').hidden = !champPersonneVisible(avion(), r);
  rendreIE();
  recap();
}
// ---------- v0.53 (R130) : instructeur ou examinateur EN PLUS de l'autre pilote (facultatif ; aucune heure ne change) ----------
// F.ie = { role: 'inst' | 'exam', nom } ou null ; F.ieOrig = rôle chargé du vol (pour vider l'ancien champ si on change).
// En double commande, l'instructeur est déjà l'autre pilote : seul « Exam » est possible.
function rendreIE() {
  if (!F) return;
  if (F.ie && F.ie.role === 'inst' && F.fonction === 'dc') F.ie.role = 'exam';
  $('#ie-add').hidden = !!F.ie;
  $('#ie-z').hidden = !F.ie;
  $('#ie-inst').disabled = F.fonction === 'dc';
  if (F.ie) {
    $('#ie-inst').setAttribute('aria-pressed', String(F.ie.role === 'inst'));
    $('#ie-exam').setAttribute('aria-pressed', String(F.ie.role === 'exam'));
    if ($('#ie-nom').value !== F.ie.nom) $('#ie-nom').value = F.ie.nom;
  } else { $('#ie-nom').value = ''; $('#ie-res').hidden = true; }
}
function rendrePersonnesIE() {
  const q = normaliser($('#ie-nom').value), r = $('#ie-res');
  if (!q || etat.personnes.some(p => normaliser(afficherPersonne(p)) === q)) { r.hidden = true; return; }
  const m = etat.personnes.filter(p => normaliser(`${p.tri} ${p.prenom} ${p.nom}`).includes(q)).slice(0, 6);
  r.innerHTML = m.map(p => {
    return `<button type="button" class="pitem" data-p="${esc(afficherPersonne(p))}"><b>${esc(afficherPersonne(p))}</b><span>${esc(detailPersonne(p))}</span></button>`;
  }).join('');
  r.hidden = !m.length;
}
// Avion monopilote : pas de « Copi. » (CdB, DC, Inst.) et pas de champ de personne en CdB
function appliquerEquipage() {
  const possibles = fonctionsPossibles(avion());
  const copi = $('#f-fn [data-r="copi"]');
  copi.hidden = !possibles.includes('copi');
  $('#f-fn').classList.toggle('fn3', copi.hidden);
  choisirFonction(possibles.includes(F.fonction) ? F.fonction : 'cdb');
}
function rendrePersonnes() {
  const q = normaliser($('#f-copi').value), r = $('#p-res');
  if (!q || etat.personnes.some(p => normaliser(afficherPersonne(p)) === q)) { r.hidden = true; return; }
  const m = etat.personnes.filter(p => normaliser(`${p.tri} ${p.prenom} ${p.nom}`).includes(q)).slice(0, 6);
  r.innerHTML = m.map(p => {
    return `<button type="button" class="pitem" data-p="${esc(afficherPersonne(p))}"><b>${esc(afficherPersonne(p))}</b><span>${esc(detailPersonne(p))}</span></button>`;
  }).join('') || '<p class="hint">Personne de ce nom. Touche « + » pour l\'ajouter.</p>';
  r.hidden = false;
}
let personneEditee = null;
// v0.55 (R136) : règle d'affichage (trigramme, sinon nom, sinon prénom) ; le texte enregistré est retenu dans F.affOrig
function montrerNom(texte) {
  const vu = nomAfficheVol(texte);
  if (F && vu !== texte) F.affOrig.set(vu, texte);
  return vu;
}
const texteGarde = t => (F && F.affOrig && F.affOrig.has(t) ? F.affOrig.get(t) : t);
// Sous la personne dans les listes : ce qui n'est pas déjà affiché (prénom et nom sous un trigramme, prénom sous un nom)
const detailPersonne = p => (p.tri ? [p.prenom, p.nom].filter(Boolean).join(' ') : p.nom ? p.prenom || '' : '');
export function ouvrirPersonne(p = null, titre = null) {
  personneEditee = p;
  $('#pm-t').textContent = titre || (p ? 'Modifier ' + afficherPersonne(p) : 'Ajouter ' + FONCTIONS[F?.fonction || 'cdb'].ajout);
  $('#pm-pre').value = p ? p.prenom : ''; $('#pm-nom').value = p ? p.nom : ''; $('#pm-tri').value = p ? p.tri : '';
  if (!p && F && !$('#v-saisie').hidden) {
    const v = $('#f-copi').value.trim();
    if (/^[A-Za-z]{3,4}$/.test(v)) $('#pm-tri').value = v.toUpperCase(); else if (v) $('#pm-nom').value = v;
  }
  $('#pm-ok').textContent = p ? 'Enregistrer' : 'Ajouter';
  $('#pm-del').hidden = !p;
  verifierPersonne();
  $('#p-modal').hidden = false;
  $('#pm-nom').focus(); // v0.95 (R242) : dans le geste (clavier iPad)
}
function verifierPersonne() { $('#pm-ok').disabled = !['#pm-pre', '#pm-nom', '#pm-tri'].some(x => $(x).value.trim()); }

// ---------- Missions et feux ----------
// Règle inchangée : prochain n° = plus grand n° de feu de TOUT le carnet (toutes années) + 1, hors ce vol (missions.js).
// v0.32 (R79) : sans feu dans ce vol, un numéro choisi dans « Numéro du feu » sert au prochain « + » (F.feuChoisi).
function prochainFeu() { return F.feuChoisi ? F.feuChoisi - 1 : plusGrandFeu(etat.vols, F.vol?.id, F.simulation); } // v0.36 (R88)
function nbFeux() { return F.lignes.filter(l => l.nouveauFeu).length; }
const numerosFeuxDuVol = () => F.lignes.filter(l => l.nouveauFeu > 0).map(l => l.nouveauFeu).sort((a, b) => a - b);
function indicationFeu() {
  const n = nbFeux(), base = prochainFeu();
  $('#s-feu').textContent = n;
  const nums = numerosFeuxDuVol();
  // v0.32 (R79) : le numéro est souligné en pointillé et se touche (fenêtre « Numéro du feu »)
  const num = t => `<button type="button" class="feu-num" id="feu-num" aria-label="Changer le numéro du feu (${t})">${t}</button>`;
  $('#fire-next').innerHTML = n ? (nums.length ? `(${num(`n°${nums[0]}`)}${nums.length > 1 ? ' à n°' + nums[nums.length - 1] : ''})` : '')
    : `(prochain : ${num(`n°${base + 1}`)})`;
}

// ---------- v0.32 (R79) : fenêtre « Numéro du feu » ----------
const remplacerNumero = (t, n) => t.replace(/(\bFEU\b[^+]*?n°\s*)(\d+)/i, `$1${n}`);
// Vol (autre que celui-ci) qui a déjà ce numéro de feu
function volAvecNumero(n) {
  return etat.vols.find(v => v.id !== F.vol?.id && v.raye !== true && (F.simulation || !estSimulation(v)) && [...(v.missions || []), ...String(v.remarques || '').split(/\s+\+\s+|•/)].some(l => numeroFeu(l) === n)) || null;
}
let fnN = 0;
function rendreNumeroFeu() {
  const nums = numerosFeuxDuVol(), k = Math.max(1, nums.length);
  $('#fn-n').value = String(fnN);
  const lignes = F.lignes.filter(l => l.nouveauFeu > 0).sort((a, b) => a.nouveauFeu - b.nouveauFeu);
  $('#fn-apercu').innerHTML = (lignes.length
    ? `Ce vol : <b>${esc(remplacerNumero(lignes[0].t, fnN).trim())}</b>${lignes.length > 1 ? ` <span class="hint">(+ ${lignes.length - 1} autre${lignes.length > 2 ? 's' : ''} : jusqu'au n°${fnN + lignes.length - 1})</span>` : ''}`
    : `Ce vol : pas encore de feu · le prochain « + » prendra le <b>n°${fnN}</b>`)
    + `<br>Feu suivant : <b>n°${fnN + (lignes.length ? k : 0) + (lignes.length ? 0 : 1)}</b>`;
  let doublon = null;
  for (let i = 0; i < k && !doublon; i++) { const v = volAvecNumero(fnN + i); if (v) doublon = { n: fnN + i, v }; }
  $('#fn-alerte').hidden = !doublon;
  $('#fn-alerte').textContent = doublon ? `Le n°${doublon.n} est déjà dans le vol du ${dateFr(doublon.v.date)}. C'est possible si le même feu continue, sinon choisis un autre numéro.` : '';
  $('#fn-oui').disabled = !(fnN > 0);
}
function ouvrirNumeroFeu() {
  const nums = numerosFeuxDuVol();
  fnN = nums.length ? nums[0] : prochainFeu() + 1;
  rendreNumeroFeu();
  $('#fn-modal').hidden = false;
}
function validerNumeroFeu() {
  if (!(fnN > 0)) return;
  const lignes = F.lignes.filter(l => l.nouveauFeu > 0).sort((a, b) => a.nouveauFeu - b.nouveauFeu);
  if (lignes.length) {
    // la ligne de mission « FEU n°… » de ce vol prend le nouveau numéro (et ses autres feux, les suivants)
    const nouveaux = new Map(lignes.map((l, i) => [l, fnN + i]));
    F.lignes = F.lignes.map(l => (nouveaux.has(l) ? { ...l, t: remplacerNumero(l.t, nouveaux.get(l)), nouveauFeu: nouveaux.get(l) } : l));
  } else F.feuChoisi = fnN;
  $('#fn-modal').hidden = true;
  rendreLignes();
}
function rendreLignes() {
  $('#ml').innerHTML = F.lignes.map((m, i) =>
    `<div class="mline${estLigneFeu(m.t) ? ' feu' : ''}"><input data-mi="${i}" value="${esc(m.t)}" aria-label="Mission ${i + 1}" autocapitalize="characters"><button type="button" class="x" data-mx="${i}" aria-label="Enlever">${CROIX}</button></div>`).join('');
  indicationFeu(); apercu();
}
function rendreSuggestions() {
  const q = normaliser($('#m-q').value), r = $('#m-res');
  if (!q) { r.hidden = true; return; }
  const brut = $('#m-q').value.trim();
  const masquees = reglage('missionsMasquees');
  const m = [...new Set([...F.lignes.map(l => l.t), ...listeMissions()])]
    .filter(x => normaliser(x).includes(q) && !estMasquee(masquees, x)).slice(0, 7);
  // Chaque suggestion se glisse vers la gauche pour faire apparaître « Supprimer »
  r.innerHTML = m.map(x => `<div class="swrow"><button type="button" class="swdel" data-mdel="${esc(x)}" tabindex="-1">Supprimer</button><button type="button" class="mitem swfront${estLigneFeu(x) ? ' feu' : ''}" data-mv2="${esc(x)}">${esc(x)}</button></div>`).join('')
    + `<button type="button" class="linkbtn" data-mnew="1">+ Nouvelle mission « ${esc(brut.toUpperCase())} »</button>`;
  r.hidden = false;
}
function routeTexte() {
  const pts = [$('#f-dep').value, ...F.escales.map(v => v.code || v.nom), $('#f-arr').value].filter(Boolean);
  return F.escales.length ? pts.join('-') : '';
}
function apercu() {
  if (!F) return;
  const t = F.lignes.map(m => m.t.trim()).filter(Boolean).join(' + ');
  const r = routeTexte();
  $('#m-prev').innerHTML = t || r ? `Remarque du carnet : <b>${esc([r, t].filter(Boolean).join(' • '))}</b>` : '';
}

// Supprime SEULEMENT la suggestion (les vols enregistrés ne changent pas) ; « Annuler » la remet
async function supprimerSuggestion(t) {
  const rafraichir = () => { if (F && !$('#m-res').hidden) rendreSuggestions(); if (!$('#ml-modal').hidden) rendreLibelles(); };
  await enregistrerReglage('missionsMasquees', masquerSuggestion(reglage('missionsMasquees'), t));
  rafraichir();
  toastAction(`« ${t} » supprimée des suggestions`, 'Annuler', async () => {
    await enregistrerReglage('missionsMasquees', remettreSuggestion(reglage('missionsMasquees'), t));
    rafraichir();
  }, 4000);
}

// « Libellés missions › » : tous les libellés proposés, avec recherche ; glisser à gauche pour supprimer
export function ouvrirLibelles() { $('#mlm-q').value = ''; rendreLibelles(); $('#ml-modal').hidden = false; }
function rendreLibelles() {
  const q = normaliser($('#mlm-q').value);
  const tous = listeMissions();
  const m = tous.filter(x => !q || normaliser(x).includes(q));
  $('#mlm-n').textContent = `${m.length} libellé${m.length > 1 ? 's' : ''}${q ? ` sur ${tous.length}` : ''}`;
  $('#mlm-list').innerHTML = m.map(x => `<div class="swrow"><button type="button" class="swdel" data-mdel="${esc(x)}" tabindex="-1">Supprimer</button><button type="button" class="mitem swfront${estLigneFeu(x) ? ' feu' : ''}" data-ml="${esc(x)}">${esc(x)}</button></div>`).join('')
    || '<p class="hint">Aucun libellé.</p>';
}

// ---------- Compteurs métier ----------
// v0.56 (R144) : compteurs affichés = ceux par défaut de l'avion (sinon de son type), ceux ajoutés à ce vol, et toujours ceux
// qui ont une valeur sur ce vol (rien n'est perdu). « Compteurs › » : cases (ce vol / cet avion / le type) et ordre (tous les vols).
const ctxCompteurs = () => ({ liste: listeDesCompteurs(), parType: reglage('compteursTypes') || {}, ancien: reglage('compteurs') });
const volCompteurs = () => ({ feux: nbFeux(), compteurs: F.compteurs, compteursAjoutes: F.ajoutes });
function rendreCompteurs() {
  const aff = compteursDuVol({ avion: avion(), vol: volCompteurs(), ...ctxCompteurs() });
  const ligneFeu = $('#feu-row'), feu = aff.find(c => c.cle === 'feux');
  ligneFeu.hidden = !feu;
  if (feu) ligneFeu.firstElementChild.firstChild.textContent = feu.nom + ' '; // nom choisi (Plus › Compteurs)
  // la ligne « Feux » (ses boutons, son « prochain : n°… ») est déplacée telle quelle à sa place parmi les compteurs
  $('#ctrs').before(ligneFeu);
  const visibles = aff.filter(c => c.cle !== 'feux');
  const avantFeu = feu ? aff.indexOf(feu) : 0;
  $('#ctrs').innerHTML = visibles.map(c =>
    `<div class="step"><span>${esc(c.nom)}</span><span class="ctl"><button type="button" data-c="${esc(c.cle)}" data-d="-1" aria-label="${esc(c.nom)} moins">${MOINS}</button><output id="c-${esc(c.cle)}">${F.compteurs[c.cle] || 0}</output><button type="button" data-c="${esc(c.cle)}" data-d="1" aria-label="${esc(c.nom)} plus">${PLUS}</button></span></div>`).join('');
  // (cachée, pour un avion sans compteurs : elle reste hors de la liste, comme avant)
  const ici = $('#ctrs').children[avantFeu];
  if (feu) { if (ici) ici.before(ligneFeu); else $('#ctrs').append(ligneFeu); }
  if (!$('#cpt-modal').hidden) rendreFenetreCompteurs();
}
function rendreFenetreCompteurs() {
  const ctx = ctxCompteurs(), affiches = new Set(compteursDuVol({ avion: avion(), vol: volCompteurs(), ...ctx }).map(c => c.cle));
  const n = ctx.liste.length;
  $('#cptm-list').innerHTML = ctx.liste.map((c, i) => (c.masque && !affiches.has(c.cle) ? '' // masqué : plus proposé
    : `<div class="prow"><span class="arrows"><button type="button" data-mv="${i}" data-d="-1" aria-label="Monter ${esc(c.nom)}" ${i ? '' : 'disabled'}>↑</button><button type="button" data-mv="${i}" data-d="1" aria-label="Descendre ${esc(c.nom)}" ${i < n - 1 ? '' : 'disabled'}>↓</button></span><button type="button" class="cbox" role="checkbox" aria-checked="${affiches.has(c.cle)}" data-ck="${esc(c.cle)}">${esc(c.nom)}</button></div>`)).join('');
}
function ouvrirFenetreCompteurs() { if (!F) return; rendreFenetreCompteurs(); $('#cpt-modal').hidden = false; }
const nomDuType = a => {
  if (a.sim) return 'Simulateurs';
  const code = codeType(a), t = typesConnus().get(code);
  return `${code || '?'}${t && t.modele ? ` · ${t.modele}` : ''}`;
};
// Question posée en cochant / décochant : renvoie 'vol', 'avion', 'type' ou null (Annuler)
function demanderPortee(cocher, c, a) {
  const choix = [...(cocher ? [['vol', 'Juste pour ce vol']] : []),
    ...(a ? [['avion', `Pour cet avion (${a.immat})`], ['type', `Pour le type (${nomDuType(a)})`]] : []), ['', 'Annuler']];
  $('#cpc-t').textContent = `${cocher ? 'Afficher' : 'Ne plus afficher'} « ${c.nom} »`;
  $('#cpc-b').innerHTML = choix.map(([k, l]) => `<button type="button" class="ghost${k ? '' : ' neutre'}" data-po="${k}">${esc(l)}</button>`).join('');
  $('#cpc-modal').hidden = false;
  return new Promise(ok => {
    $('#cpc-b').onclick = e => { const b = e.target.closest('[data-po]'); if (!b) return; $('#cpc-modal').hidden = true; $('#cpc-b').onclick = null; ok(b.dataset.po || null); };
  });
}
async function cocherCompteur(cle) {
  const ctx = ctxCompteurs(), a = avion(), c = ctx.liste.find(x => x.cle === cle);
  if (!c) return;
  const cocher = !compteursDuVol({ avion: a, vol: volCompteurs(), ...ctx }).some(x => x.cle === cle);
  const parDefaut = compteursParDefaut(a, ctx.parType, ctx.ancien).includes(cle);
  // décocher un compteur ajouté seulement à ce vol (ou sans avion choisi) : rien à demander
  const portee = !cocher && (!a || !parDefaut) ? 'vol' : await demanderPortee(cocher, c, a);
  if (!portee) return;
  const r = changerChoix({ cocher, portee, cle, avion: a, ajoutes: F.ajoutes, parType: ctx.parType, ancien: ctx.ancien });
  F.ajoutes = r.ajoutes;
  if (r.typeListe) await enregistrerReglage('compteursTypes', { ...ctx.parType, [codeType(a)]: r.typeListe });
  if (r.propres) await enregistrerAvion({ ...etat.avions.get(a.id), compteursPropres: r.propres });
  rendreCompteurs(); rendreFenetreCompteurs();
  const valeur = cle === 'feux' ? nbFeux() > 0 : F.compteurs[cle] > 0;
  if (!cocher && valeur) toast(`« ${c.nom} » reste affiché sur ce vol : il a une valeur.`, 2500);
  else if (portee !== 'vol') toast(cocher ? `« ${c.nom} » ajouté${portee === 'avion' ? ` pour ${a.immat}` : ' pour le type'}` : `« ${c.nom} » retiré pour les prochains vols`, 2000);
}

// ---------- Temps du carnet (récapitulatif EASA) ----------
function recap() {
  if (!F) return;
  majCS(); // v0.86 (R225)
  majEcarts(); // v0.95 (R244)
  const a = avion(), f = FONCTIONS[F.fonction];
  $('#r-tot').textContent = D(a && a.sim ? 0 : F.bloc);
  $('#r-col-l').textContent = !a ? 'Colonne avion' : a.sim ? 'Simulateur (FSTD)' : a.equipage === 'SP' ? 'Mono-pilote ' + (a.moteurs === 'ME' ? 'ME' : 'SE') : 'Multi-pilote';
  $('#r-fn-l').textContent = f.libelle;
  const rows = [];
  const n = lireChamp('#c-nuit'), i = lireChamp('#c-ifr');
  if (n) rows.push(['Nuit', D(n)]);
  if (i) rows.push(['IFR', D(i)]);
  rows.push(['Atterrissages', `${F.s.attJour} jour · ${F.s.attNuit} nuit`]);
  const qui = $('#f-copi').value.trim();
  rows.push(['Nom du CdB', F.fonction === 'cdb' || F.fonction === 'inst' ? 'SELF' : (qui || 'à remplir')]);
  if (F.fonction !== 'copi' && champPersonneVisible(a, F.fonction)) rows.push([f.autre, qui || 'à remplir']);
  const totalAppr = totalApproches();
  if (totalAppr) rows.push(['Approches', F.escales.some(e => e.approches) ? `${totalAppr} (arrivée ${F.s.approches} + terrains intermédiaires ${totalAppr - F.s.approches})` : String(totalAppr)]);
  $('#rec-x').innerHTML = rows.map(r => `<div class="tline"><span>${esc(r[0])}</span><b class="rv">${esc(r[1])}</b></div>`).join('');
}

// ---------- IFR ----------
function choisirIFR(v) {
  F.ifr = v;
  $('#f-ifr').setAttribute('aria-checked', String(v));
  $('#lbl-vfr').classList.toggle('on', !v); $('#lbl-ifr').classList.toggle('on', v);
  $('#ms-regles').classList.toggle('ifr', !!v); // v0.74 (R196) : Règles turquoise en IFR
  if (v) poser('#c-ifr', F.bloc);
  recap();
}
// v0.75 (R197) : bascule à la main (appui sur VFR / IFR) : en IFR le temps IFR = temps de vol (comme avant) ; retour en VFR :
// temps IFR remis à 0h00. Seulement au moment de l'appui (l'ouverture d'un vol ne change rien ; un temps IFR tapé ensuite reste)
function basculerIFR() {
  const v = !F.ifr;
  choisirIFR(v);
  if (!v) { poser('#c-ifr', 0); recap(); }
}

// ---------- LOC / UTC ----------
function changerMode(m) {
  if (m === F.mode) return;
  const date = $('#f-date').value;
  const conv = (sel, code) => {
    const h = heureDe(sel);
    if (!h || !dateValide(date)) return null;
    const r = m === 'utc' ? versUTC(date, h, fuseau(code)) : versLocal(date, h, fuseau(code));
    $(sel).value = heureH(r.heure);
    return r.date;
  };
  const nd = conv('#f-t0', $('#f-dep').value);
  conv('#f-t1', $('#f-arr').value);
  if (nd) $('#f-date').value = nd;
  F.mode = m;
  choisir('.seg.mini', m === 'loc' ? 0 : 1);
  changerFuseauProfil(m, fuseau($('#f-dep').value)); // v0.59 (R151) : heures du profil dans le fuseau choisi
  recalculer();
  majBoutons(); // v0.88 (R227) : en lecture, LOC / UTC changé : Valider apparaît tout de suite
}

// ---------- Brouillon d'un vol envoyé par NPF-Q400 (v0.15) ----------
// Les champs reçus remplacent ceux du formulaire (heures en UTC, converties ensuite selon le mode d'affichage).
// Un vol déjà enregistré (même id NPF) est mis à jour : ses lignes de mission sont gardées, les feux en plus ajoutés.
function appliquerNpf(n, vol) {
  const b = brouillonNpf(n, { avions: [...etat.avions.values()], vols: vol ? etat.vols.filter(v => v.id !== vol.id) : etat.vols,
    personnes: etat.personnes, terrain });
  F.arrPos = b.arriveePosition && !b.arr ? b.arriveePosition : null; // arrivée sans code : position GPS envoyée par NPF
  F.simulation = b.simulation === true; // v0.35 (R85) : vol de simulation NPF-Q400-RUN
  F.npf = { id: b.npf.id, exporteLe: b.npf.exporteLe, feux: b.npf.feux, vol: n, avionInconnu: b.avion ? '' : b.rechercheAvion,
    copiInconnu: b.copilote && !b.copilotePersonne ? b.copilote : '' };
  F.mode = 'utc';
  F.arrAuto = false; // R58 : l'arrivée vient de NPF-Q400, elle ne suit pas le départ
  $('#f-date').value = b.date; $('#f-t0').value = heureH(b.hDep); $('#f-t1').value = heureH(b.hArr);
  F.heuresInconnues = false; F.ancien = null; // vol NPF : ses heures arrivent avec lui
  if (b.dep || !vol) $('#f-dep').value = b.dep;
  if (b.arr || !vol) $('#f-arr').value = b.arr;
  if (b.escales.length || !vol) {
    // R63 : NPF ne transmet pas d'approches ; celles déjà saisies sur le même terrain intermédiaire sont gardées
    const avant = F.escales || [];
    F.escales = b.escales.map((e, i) => ({ ...e, approches: avant[i] && avant[i].code === e.code ? Number(avant[i].approches) || 0 : 0 }));
  }
  F.avionId = b.avion ? b.avion.id : null;
  if (vol) {
    const deja = F.lignes.filter(l => l.nouveauFeu).length;
    let lignes = F.lignes;
    for (const f of b.npf.feuxTous.slice(deja)) lignes = ajouterFeu(lignes, plusGrandFeu(etat.vols, vol.id, F.simulation), f.commune || f.nom).lignes;
    F.lignes = lignes;
  } else F.lignes = b.lignes;
  if (b.remarques) $('#f-rem').value = b.remarques;
  // Atterrissages : ceux des escales (jour / nuit d'après leurs heures) + 1 à l'arrivée, comme avant ; v0.54 (R134) :
  // celui de l'arrivée est réparti par la règle (de nuit si le vol finit de nuit)
  const e = sommeEsc();
  F.s.attJour = e.j + 1; F.s.attNuit = e.n; F.attEsc = e; F.attSig = undefined; F.attAuto = true; // v0.76 : vol reçu, réparti une fois
  // Copilote : la personne retrouvée par son trigramme ; trigramme inconnu : proposé à l'ajout (rien n'est créé seul)
  if (b.copilote) { F.fonction = 'cdb'; $('#f-copi').value = b.copilotePersonne ? afficherPersonne(b.copilotePersonne) : b.copilote; }
  // v1.01 (R253) : champs de la fiche de suivi de vol (absents pour NPF-Q400 : rien ne change)
  if (b.fonction) F.fonction = b.fonction;                       // CDB -> CdB, INST -> Inst. (le copilote reste à sa place)
  if (b.regleIFR !== null) F.ifr = b.regleIFR;                    // IFR : Temps IFR = temps bloc (recalculer) ; VFR : 0
  if (b.approches !== null) { F.s.approches = Math.max(0, b.approches - approchesEscales(F.escales)); F.apprEcart = 0; }
  let missionNouvelle = '';
  if (b.mission) {
    const k = cleSuggestion(b.mission), connue = listeMissions().find(m => cleSuggestion(m) === k);
    // libellé connu : écrit comme dans mes missions (pas de variante de casse) ; jamais utilisé : proposé comme nouvelle
    // mission (il n'existera dans mes missions qu'une fois le vol enregistré)
    if (!F.lignes.some(l => cleSuggestion(l.t) === k)) F.lignes = [...F.lignes, { t: connue || b.mission, nouveauFeu: null }];
    if (!connue) missionNouvelle = b.mission;
  }
  const qui = b.source ? 'la fiche de suivi de vol' : 'NPF-Q400';
  $('#npf-copi-add').hidden = !F.npf.copiInconnu;
  $('#npf-copi-add').textContent = `+ Ajouter ${F.npf.copiInconnu} à mes personnes`;
  // v0.31 (R72) : flammes déplacées ou supprimées à la main sur ce vol : gardées, sauf si on demande de reprendre celles de NPF
  F.npf.feuxRetouches = !!(vol && vol.feuxRetouches);
  F.npf.reprendreFeux = false;
  majBoutonFeuxNpf();
  $('#f-title').textContent = vol ? 'Mettre à jour le vol' : b.source ? 'Vol de la fiche de suivi à vérifier' : 'Vol NPF-Q400 à vérifier';
  $('#f-sub').textContent = 'Brouillon : rien n\'est enregistré tant que tu n\'appuies pas sur Valider.';
  $('#npf-zone').hidden = false;
  const sansCode = b.escales.filter(e => !e.code).length, aVerifier = b.escales.some(e => e.aVerifier);
  $('#npf-txt').textContent = `Vol envoyé par ${qui}${b.npf.nbFeux ? ` · ${b.npf.nbFeux} feu${b.npf.nbFeux > 1 ? 'x' : ''}` : ''}`
    + (b.escales.length ? ` · ${b.escales.length} escale${b.escales.length > 1 ? 's' : ''}` : '')
    + (b.avion ? '' : b.avionsMemeNom ? ` · ${b.avionsMemeNom} avions s'appellent ${b.rechercheAvion} : choisis le bon ci-dessous`
      : ` · avion ${b.rechercheAvion} introuvable : choisis-le ou ajoute-le ci-dessous`)
    + (sansCode ? ` · ${sansCode} pélicandrome${sansCode > 1 ? 's' : ''} sans code OACI : touche l'escale pour le compléter` : '')
    + (aVerifier ? ' · terrain sans position : vérifie jour / nuit de ses atterrissages' : '')
    + (F.npf.copiInconnu ? ` · copilote ${F.npf.copiInconnu} inconnu` : '')
    + (F.npf.feuxRetouches ? ' · tu as déplacé ou supprimé des flammes sur ce vol : tes positions sont gardées' : '')
    + (!b.arr ? (F.arrPos ? ' · arrivée sans code OACI : complète-la (sa position GPS sert au jour / nuit en attendant)' : ' · arrivée à compléter') : '')
    + (missionNouvelle ? ` · nouvelle mission « ${missionNouvelle} » (ajoutée à tes missions quand tu enregistres)` : '')
    + '. Complète ce qui manque (fonction, atterrissages…).';
  return b;
}

function majBoutonFeuxNpf() {
  const b = $('#npf-feux');
  b.hidden = !(F.npf && F.npf.feuxRetouches);
  b.textContent = F.npf && F.npf.reprendreFeux ? 'Garder mes positions des feux' : 'Reprendre les positions des feux envoyées par NPF-Q400';
}
// Positions des feux du brouillon NPF : celles du vol si on les a retouchées (et qu'on ne demande pas celles de NPF)
const feuxDuBrouillon = (vol, feuxNpf) => (F.npf && F.npf.feuxRetouches && !F.npf.reprendreFeux && vol ? vol.feuxPositions || [] : feuxNpf);

// ---------- Ouverture ----------
// opts.npf : vol reçu de NPF-Q400 (format « carnet-vol-npf ») à ouvrir en brouillon ; vol = le vol déjà enregistré
// avec le même id NPF (mise à jour) ou null.
export function ouvrirSaisie(vol, opts = {}) {
  attenteNpf(''); // v1.10 (R266)
  // v0.35 (R85) : valeurs par défaut d'un nouveau vol : jamais tirées d'un vol de simulation
  const dernier = etat.vols.find(x => !estSimulation(x) && x.raye !== true); // v1.08 (R263) : jamais tiré d'un vol rayé
  const v = vol ? structuredClone(vol) : volVide();
  // v0.75 (R200) : terrain intermédiaire avec un seul compteur « att » (sans jour / nuit) : en Att. Jour
  F = { vol: vol || null, mode: vol ? (vol.mode || 'loc') : 'loc', escales: (v.escales || []).map(e => (e.attJour === undefined && e.attNuit === undefined && e.att !== undefined ? { ...e, attJour: Number(e.att) || 0, attNuit: 0 } : { ...e })),
    avionId: v.avionId, etiquettes: [...(v.etiquettes || [])], fonction: v.fonction || 'cdb',
    lignes: lignesPourSaisie(v), compteurs: { ...v.compteurs }, ajoutes: [...(v.compteursAjoutes || [])], // v0.56 (R144)
    s: { approches: Math.max(0, (v.approches || 0) - approchesEscales(v.escales)), attJour: v.attJour, attNuit: v.attNuit },
    ifr: !!v.regleIFR, bloc: v.tempsTotal || v.simTemps || 0, heuresInconnues: !!vol && !(vol.hDep && vol.hArr), charge: true, npf: null,
    // v0.32 (R76) : ancien vol = enregistré avec un temps de vol mais sans heures bloc
    feuChoisi: 0, simulation: estSimulation(vol), // v0.35 (R85)
    ancien: vol && !(vol.hDep && vol.hArr) && (vol.tempsTotal || vol.simTemps) > 0 ? { temps: vol.tempsTotal || vol.simTemps } : null, nuitProposee: null,
    arrPos: v.arriveePosition ? { ...v.arriveePosition } : null,
    groupe: !!(vol && vol.volsGroupes), // v0.58 (R149)
    raye: !!(vol && vol.raye === true) }; // v1.08 (R263) : vol rayé (changé par « Rayer ce vol » / « Annuler la rature », enregistré par Valider)
  F.etape = null; viderRepris(); // v0.86 (R221 / R222)
  F.attSig = undefined; F.attEsc = sommeEsc(); // v0.54 (R134) : atterrissages des escales à l'ouverture
  F.attAuto = !vol || !(vol.hDep && vol.hArr) ? !vol : true; // v0.76 (R205) ; v0.92 (R234) : vol enregistré (avec heures) aussi, tant qu'on ne touche pas à ses compteurs
  F.apprEcart = Math.min(0, (v.approches || 0) - approchesEscales(F.escales)); // v0.75 : total plus petit que les terrains intermédiaires : gardé
  // v0.53 (R130) : instructeur / examinateur du vol (jamais repris d'un vol précédent)
  const ieInst = vol && v.fonction !== 'dc' && nomReel(v.nomInstructeur), ieExam = vol && nomReel(v.nomExaminateur);
  // v0.55 (R136) : nom montré selon la règle d'affichage ; tant qu'on n'y touche pas, le texte enregistré reste tel quel
  F.affOrig = new Map();
  F.ie = ieInst ? { role: 'inst', nom: montrerNom(ieInst) } : ieExam ? { role: 'exam', nom: montrerNom(ieExam) } : null;
  F.ieOrig = F.ie ? F.ie.role : null;
  $('#npf-zone').hidden = true;
  // v0.27 (R64) : TOUTES les cases repartent de zéro (le formulaire sert à chaque vol : sans cela, « Temps IFR » et
  // « Temps nuit » tapés dans le vol précédent restaient affichés, et étaient enregistrés avec le vol suivant)
  for (const c of CHAMPS) $(c).value = '';
  poser('#c-ifr', 0); poser('#c-nuit', 0); poser('#c-col', 0); poser('#c-fn', 0);
  $('#f-bloc').textContent = D(0); $('#f-j1').hidden = true; $('#nuit-calc').hidden = true;
  if (F.groupe) poser('#f-bloc-in', F.bloc); else poser('#f-bloc-in', null); $('#tv-modal').hidden = true; // v0.58 (R149, R150)
  $$('#v-saisie input.bad').forEach(el => el.classList.remove('bad'));
  majBoutonLF();
  $('#f-err').textContent = '';
  $('#cpt-modal').hidden = true; $('#cpc-modal').hidden = true; // v0.56 : fenêtre des compteurs fermée à l'ouverture d'un vol
  $('#p-res').hidden = true; $('#m-res').hidden = true; ouvrirChoixAvion(false);
  $('#m-q').value = '';
  choisir('.seg.mini', F.mode === 'loc' ? 0 : 1);

  if (vol) {
    $('#f-title').textContent = enConsultation() ? 'Vol' : 'Modifier le vol';
    $('#f-sub').innerHTML = fleches(esc(`du ${dateFr(vol.date)} · ${[vol.dep, ...F.escales.map(e => e.code), vol.arr].join(' › ')}`
      + (enConsultation() ? ' · se modifie sur le téléphone' : ''))); // v0.99 (R251) : signes centrés
    $('#del-zone').hidden = false; $('#del-confirm').hidden = true;
    $('#ray-zone').hidden = !!opts.npf || estSimulation(vol); $('#ray-modal').hidden = true; // v1.08 (R263)
    let date = vol.date, t0 = vol.hDep, t1 = vol.hArr;
    if (F.mode === 'loc' && vol.hDep) {
      const d = versLocal(vol.date, vol.hDep, fuseau(vol.dep)); date = d.date; t0 = d.heure;
      if (vol.hArr) {
        const dArr = minutesDuJour(vol.hArr) < minutesDuJour(vol.hDep) ? ajouterJours(vol.date, 1) : vol.date;
        t1 = versLocal(dArr, vol.hArr, fuseau(vol.arr)).heure;
      }
    }
    $('#f-date').value = date; $('#f-dep').value = vol.dep; $('#f-arr').value = vol.arr;
    $('#f-t0').value = heureH(t0); $('#f-t1').value = heureH(t1);
    $('#f-copi').value = v[FONCTIONS[F.fonction].champ] === 'SELF' ? '' : montrerNom(v[FONCTIONS[F.fonction].champ] || '');
    $('#f-rem').value = vol.remarques || '';
  } else {
    $('#f-sub').textContent = '';
    $('#del-zone').hidden = true;
    $('#ray-zone').hidden = true; $('#ray-modal').hidden = true; // v1.08 (R263) : un vol neuf ne se raye pas
    $('#f-date').value = dateParDefaut(); // v0.86 (R223)
    // R46 / R58 : départ = arrivée du dernier vol enregistré (sinon la base) ; arrivée = LFTW, ou FMEP si le départ
    // est FMEP. Tant que le pilote n'a pas touché à l'arrivée, elle suit le départ (F.arrAuto) ; toujours modifiable
    $('#f-dep').value = (dernier && dernier.arr) || BASE; $('#f-arr').value = arriveeParDefaut($('#f-dep').value);
    F.arrAuto = true;
    $('#f-t0').value = ''; $('#f-t1').value = '';
    F.avionId = dernier ? dernier.avionId : ([...etat.avions.values()][0]?.id || null);
    F.etiquettes = dernier ? [...(dernier.etiquettes || [])] : [];
    $('#f-copi').value = dernier && dernier.nomCopi && dernier.nomCopi !== 'SELF' ? montrerNom(dernier.nomCopi) : '';
    $('#f-rem').value = '';
    F.s = { approches: 0, attJour: 1, attNuit: 0 };
  }
  // Mode d'affichage voulu : celui du vol (mise à jour), sinon celui du dernier vol saisi, sinon LOC
  let modeVoulu = vol ? (vol.mode || 'loc') : (dernier && dernier.mode) || 'loc';
  const brouillon = opts.npf ? appliquerNpf(opts.npf, vol) : null;
  if (brouillon && brouillon.saisie === 'loc') modeVoulu = 'loc'; // v1.08 (R264) : heures tapées en LOC dans la fiche de suivi : brouillon en LOC
  $$('#f-t0, #f-t1').forEach(el => el.classList.remove('bad'));
  const a = avion();
  afficherLigneAvion(a);
  if (a && !vol) F.etiquettes = etiquettesPourAvion(F.etiquettes, a);
  appliquerEquipage();
  noms(); rendreEscales(); rendreEtiquettes(); rendreCompteurs(); rendreLignes(); rendreVG();
  afficherCompteurs();
  choisirIFR(F.ifr);
  if (vol && !brouillon) {
    // On montre exactement ce qui est enregistré (aucun recalcul tant qu'on ne touche à rien)
    $('#f-bloc').textContent = D(F.bloc);
    $('#f-j1').hidden = !(vol.hDep && vol.hArr && minutesDuJour(vol.hArr) < minutesDuJour(vol.hDep));
    poser('#c-nuit', vol.tempsNuit); poser('#c-ifr', vol.tempsIFR);
    const c = colonnesAvion(vol, a);
    poser('#c-col', a && a.sim ? vol.simTemps : (c.mp || c.se || c.me));
    poser('#c-fn', vol[FONCTIONS[F.fonction].temps]);
  } else recalculer();
  if (brouillon) {
    choisir('.seg.mini', 1);
    // Heures en LOC seulement si les deux terrains sont connus (sinon le fuseau de l'heure locale serait inconnu)
    if (modeVoulu === 'loc' && terrain($('#f-dep').value) && terrain($('#f-arr').value)) changerMode('loc');
    if (!a) { ouvrirChoixAvion(true); $('#ac-q').value = brouillon.rechercheAvion; $('#ac-q').dispatchEvent(new Event('input')); }
  }
  // v0.54 (R134) : vol déjà enregistré : sa répartition jour / nuit est gardée tant que ni les heures, ni les terrains, ni le
  // total ne changent (aucun rattrapage des anciens vols)
  if (vol && !brouillon) { F.attSig = signatureAtt(instants()); F.attEsc = sommeEsc(); }
  // v0.64 (R159) : valeurs enregistrées et ce dont elles dépendent (voir recalculer)
  F.nuitMain = false; F.nuitRecalc = false; $('#nuit-al').hidden = true; // v0.94 (R239) : « touchée à la main » compte dans CETTE fiche
  if (vol && !brouillon) {
    const i0 = instants();
    F.garde = { h: sigHeures(i0), n: sigNuit(i0), bloc: F.bloc, nuit: lireChamp('#c-nuit') || 0, ifr: lireChamp('#c-ifr') || 0, ifrRegle: F.ifr,
      col: lireChamp('#c-col') || 0, fn: lireChamp('#c-fn') || 0, avionId: F.avionId, fonction: F.fonction, groupe: !!vol.volsGroupes }; // minutes
    F.sigH = F.garde.h; F.sigN = F.garde.n;
  } else F.garde = null;
  F.charge = false;
  $('#f-ancien').hidden = !(F.ancien && !brouillon);
  $('#f-sim').hidden = !F.simulation;
  rendreRature(); // v1.08 (R263)
  rendreAnomalies(brouillon ? null : vol); // v0.61 (R155)
  afficherFrais({ id: vol ? vol.id : null, date: () => (instants() || {}).dateUTC || $('#f-date').value, change: majBoutons,
    courant: volCourantFrais }); // v1.04 (R256) : arrivée tapée dans la fiche -> pays de la nuit du J.1 // v0.68 (R166) ; v0.71 (R183) : Valider
  if (!vol) majFraisNouveau(); // v0.86 (R224) : J.2 d'office le lendemain d'un J.1
  if (brouillon && brouillon.frais) poserFraisRecu(brouillon.frais); // v1.07 (R261) : case de frais envoyée par la fiche de suivi de vol
  poserTitre(vol, brouillon); // v0.86 (R222)
  recap(); apercu();
  F.empreinte = empreinte();
  // carte du vol enregistré (sans jamais toucher aux heures) ; brouillon NPF : positions des feux reçues
  afficherCarteVol(brouillon ? { ...(vol || {}), date: brouillon.date, hDep: brouillon.hDep, hArr: brouillon.hArr, dep: brouillon.dep || (vol && vol.dep) || '',
    arr: brouillon.arr || (vol && vol.arr) || '', escales: F.escales, avionId: F.avionId, feuxPositions: feuxDuBrouillon(vol, brouillon.npf.feux),
    arriveePosition: F.arrPos, brouillon: true, simulation: F.simulation } : (vol || null));
  // v0.44 (R112) : un vol enregistré s'ouvre en LECTURE SEULE (crayon -> modification) ; nouveau vol, brouillon NPF : modification
  fixerLecture(!!vol && !brouillon && !opts.modifier);
  // v0.78 (R208) : ouvert depuis Plus › Frais d'escale : frais en premier (encadrés), le reste grisé ; le crayon ne débloque que
  // les terrains intermédiaires. Depuis l'accueil (ou tout autre chemin) : fiche inchangée.
  // v0.79 (R210) : carnet papier (vol choisi absent : décoché, le vol est à sa date)
  const pa = vol && vol.papierApres && etat.vols.some(x => x.id === vol.papierApres.id) ? vol.papierApres : null;
  F.papier = { coche: !!pa, id: pa ? pa.id : null, le: pa ? pa.le : null, jour: null, change: false }; // v0.82 (R215) : jour cherché
  rendrePapier(); rendreCloture(); // v0.80 (R211)
  F.empreinte = empreinte();
  modeFrais = vol && !brouillon && opts.depuisFrais ? 'lecture' : null;
  appliquerModeFrais();
  requestAnimationFrame(ajusterDate); // v0.46 (R118)
}

// ---------- v0.79 (R210) / v0.82 (R215) : vol écrit en retard sur le carnet papier ----------
// Case « Écrit en retard sur le papier » + « Après le vol du » : une DATE (à partir du jour de ce vol, aucune limite de page),
// puis le vol de ce jour (« date · route · heure », « simu »). Un seul vol ce jour-là : choisi d'office. Enregistré dans
// vol.papierApres { id, le } (le : moment où il a été marqué, gardé si le choix ne change pas). Vol choisi supprimé : la case
// s'affiche décochée (le vol est revenu à sa date).
const jourSoi = () => $('#f-date').value || (F.vol && F.vol.date) || '';
function texteVolPapier(x) {
  const a = x.avionId ? etat.avions.get(x.avionId) : null;
  const route = [x.dep, ...(x.escales || []).map(e => e.code || e.nom), x.arr].filter(Boolean).join(' → ');
  return [dateFr(x.date), route, x.hDep ? heureH(x.hDep) : '', a && a.sim ? 'simu' : ''].filter(Boolean).join(' · ');
}
// Vols d'un jour (dans l'ordre de la journée), sans ce vol ni les vols de simulation NPF (hors carnet)
const volsDuJourPapier = d => etat.vols.filter(x => x.date === d && (!F.vol || x.id !== F.vol.id) && !estSimulation(x))
  .sort((a, b) => String(a.hDep || '').localeCompare(String(b.hDep || '')));
// ---------- v1.08 (R263) : vol rayé (ligne rayée sur le carnet papier) ----------
// « Rayer ce vol » (avec confirmation) / « Annuler la rature » : changement de la fiche, enregistré par Valider comme le reste.
function rendreRature() {
  if (!F) return;
  $('#f-raye').hidden = !F.raye;
  $('#v-saisie').classList.toggle('vol-raye', !!F.raye);
  $('#ray').textContent = F.raye ? 'Annuler la rature' : 'Rayer ce vol';
  $('#ray').classList.toggle('annule', !!F.raye);
  const change = !!F.vol && !!F.raye !== (F.vol.raye === true);
  $('#ray-info').hidden = !change;
  $('#ray-info').textContent = F.raye ? 'Vol rayé : touche Valider pour l\'enregistrer.' : 'Rature annulée : touche Valider pour l\'enregistrer.';
}
function basculerRature() {
  if (!F || !F.vol || enConsultation()) return;
  if (F.raye) { F.raye = false; rendreRature(); majBoutons(); return; }
  $('#ray-modal').hidden = false;
  $('#ray-no').focus();
}
// ---------- v0.80 (R211) : clôturer la page (ou le carnet) après ce vol ----------
const ICONE_PAGE = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M3 2.5h9a2 2 0 0 1 2 2v11H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 6h5M6 9h5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
function rendreCloture() {
  const z = $('#clo-zone'), v = F && F.vol;
  const pg = paginationActuelle(), q = v ? pg.pos.get(v.id) : null;
  z.hidden = !q;
  if (!q) { z.innerHTML = ''; return; }
  const c = pg.courante, f = pg.fin.get(v.id), surPageEnCours = c && q.carnet === c.carnet && q.page === c.page;
  let h = `<p class="clo-cp">${esc(texteLigne(q))}</p>`;
  if (f && v.id === pg.derniereFin) {
    h += `<p class="clo-ok">✓ ${f.type === 'carnet' ? `Carnet ${f.carnet} clôturé` : `Page ${dp(f.page)} clôturée`} après ce vol</p>`
      + `<button type="button" class="clo-b clo-annuler" id="clo-annuler">Annuler la clôture ${f.type === 'carnet' ? 'du carnet' : 'de la page'}</button>`
      + `<p class="clo-info">Le vol suivant commencera ${f.type === 'carnet' ? `le carnet ${c.carnet}, page ${dp(c.page)}` : `la page ${dp(c.page)}`}.</p>`;
  } else if (f && f.auto) h += `<p class="clo-ok">${f.type === 'carnet' ? `Carnet ${f.carnet} plein : clôturé tout seul` : `Page ${dp(f.page)} pleine : clôturée toute seule`} après ce vol</p>`; // v0.90 (R230)
  else if (f && f.repere) h += `<p class="clo-ok">${f.type === 'carnet' ? `Fin du carnet ${f.carnet}` : `Fin de la page ${dp(f.page)}`} (repère importé)</p>`; // v0.91 (R231)
  else if (f) h += `<p class="clo-ok">${f.type === 'carnet' ? `Carnet ${f.carnet} clôturé` : `Page ${dp(f.page)} clôturée`} après ce vol</p>`;
  else if (surPageEnCours) {
    h += `<button type="button" class="clo-b" id="clo-page">${ICONE_PAGE}Clôturer la page ${dp(q.page)} après ce vol</button>`;
    if (q.page >= c.derniere) {
      const suivant = formatCarnet(cfgPapier(), q.carnet + 1);
      h += `<button type="button" class="clo-b clo-carnet" id="clo-carnet">${ICONE_PAGE}Clôturer le carnet ${q.carnet} après ce vol</button>`
        + `<p class="clo-info">Dernière page du carnet ${q.carnet}. Le vol suivant commencera le carnet ${q.carnet + 1}, page ${dp(suivant.premiere)}.</p>`;
    }
    h += `<p class="clo-info${c.n > c.lignes ? ' trop' : ''}">Page ${dp(q.page)} : ${c.n} ligne${c.n > 1 ? 's' : ''} / ${c.lignes}</p>`;
  }
  z.innerHTML = h;
}
async function actionCloture(type) {
  const v = F && F.vol; if (!v) return;
  let cfg = cfgPapier();
  if (type === 'annuler') cfg = annulerCloture(cfg, v.id);
  else { const q = paginationActuelle().pos.get(v.id); cfg = cloturer(cfg, v.id, type); if (type === 'carnet' && q) cfg = avecCarnetSuivant(cfg, q.carnet); }
  if (await enregistrerPapier(cfg) === false) return;
  toast(type === 'annuler' ? 'Clôture annulée' : type === 'carnet' ? 'Carnet clôturé après ce vol' : 'Page clôturée après ce vol');
  rendreCloture();
}
// v0.83 (R216) : le champ date (texte JJ/MM/AAAA + bouton calendrier) n'est JAMAIS caché ni redessiné pendant qu'on s'en sert : seules
// la ligne du vol choisi et la liste des vols du jour, placées dessous, changent. `champ` : remettre la date affichée (ouverture,
// case cochée, date du vol changée, « Changer ») — jamais pendant une frappe ou avec le calendrier ouvert.
function rendrePapier({ champ = true } = {}) {
  if (!F) return;
  const soi = jourSoi(), P = F.papier;
  const choisi = P.id ? etat.vols.find(x => x.id === P.id) : null;
  if (P.id && (!choisi || (soi && choisi.date < soi))) { P.id = null; P.change = false; } // date du vol passée après le vol choisi
  $('#pa-tard').setAttribute('aria-checked', String(!!P.coche));
  $('#pa-z').hidden = !P.coche;
  if (!P.coche) { $('#pa-l').innerHTML = ''; $('#pa-choix').hidden = true; return; }
  const cal = $('#pa-cal'), txt = $('#pa-date');
  if (champ && document.activeElement !== txt && document.activeElement !== cal) {
    const j = P.jour || (P.id && choisi ? choisi.date : '');
    txt.value = j ? dateFr(j) : '';
    if (cal.value !== j) cal.value = j;
  }
  if (cal.min !== (soi || '')) cal.min = soi || '';
  const montrerChoix = !!P.id && !P.change;
  $('#pa-choix').hidden = !montrerChoix;
  if (montrerChoix) { $('#pa-choix-t').innerHTML = fleches(esc(texteVolPapier(etat.vols.find(x => x.id === P.id)))); /* v0.99 (R251) */ $('#pa-l').innerHTML = ''; return; }
  let h = '';
  if (P.jour && soi && P.jour < soi) h = `<p class="pa-vide">Choisis une date à partir du ${esc(dateFr(soi))}</p>`;
  else if (P.jour) {
    const l = volsDuJourPapier(P.jour);
    h = l.length ? l.map(x => `<button type="button" class="pa-v${x.id === P.id ? ' on' : ''}" data-pa="${esc(x.id)}">${fleches(esc(texteVolPapier(x)))}</button>`).join('')
      : `<p class="pa-vide">Aucun vol le ${esc(dateFr(P.jour))}</p>`;
  }
  $('#pa-l').innerHTML = h;
}
// Date complète et valide (tapée ou choisie dans le calendrier refermé) -> vols de ce jour ; un seul : choisi d'office. Date incomplète
// (d = null) : rien n'est proposé (le choix déjà fait n'est pas effacé).
function jourPapierChoisi(d) {
  const P = F.papier; P.jour = d || null; P.change = true;
  const soi = jourSoi();
  if (P.jour && !(soi && P.jour < soi)) { const l = volsDuJourPapier(P.jour); if (l.length === 1) { P.id = l[0].id; P.change = false; } }
  rendrePapier({ champ: false });
}

// ---------- v0.78 (R208) : fiche ouverte depuis Frais d'escale ----------
let modeFrais = null, feAncre = null; // null | 'lecture' | 'escales'
const AUTORISES_ESCALES = '#cancel, #f-ok, #fe-zone, #via-list, #via-add2';
export const modeFiche = () => modeFrais;
function appliquerModeFrais() {
  const s = $('#v-saisie'), fe = $('#fe-zone');
  if (!feAncre) { feAncre = document.createComment('place des frais d\'escale'); fe.before(feAncre); }
  s.classList.toggle('depuis-frais', !!modeFrais);
  s.classList.toggle('frais-escales', modeFrais === 'escales');
  if (modeFrais) $('#v-saisie .sec.c-vol').before(fe); // tout en premier, avant la date
  else feAncre.after(fe);
}
// crayon depuis les frais : seuls les terrains intermédiaires (ajout, retrait, code, compteurs) ; les champs restent en lecture seule
function modifierEscalesSeules() {
  modeFrais = 'escales';
  fixerLecture(false);
  for (const el of $('#v-saisie').querySelectorAll('input, textarea')) if (!el.closest('#fe-zone') && !el.readOnly) { el.readOnly = true; el.dataset.lecture = '1'; }
  appliquerModeFrais();
}

// ---------- v0.61 (R155) : anomalies du vol (l'app ne corrige rien) ----------
function rendreAnomalies(vol) {
  const l = vol && vol.id ? anomaliesDe(vol.id) : [];
  $('#an-cadre').hidden = !l.length;
  if (!l.length) return;
  $('#an-l').innerHTML = l.map(a => `<li>${esc(a.texte)}</li>`).join('');
  $('#an-ign').textContent = l.length > 1 ? 'Ignorer ces anomalies' : 'Ignorer cette anomalie';
  // v0.94 (R240) : « Arrivée de nuit : 0 atterrissage de nuit » : correction calculée proposée (règle R207), seulement si elle change quelque chose
  const pr = l.some(a => a.type === 'b') ? propositionNuit() : null;
  $('#an-corr').hidden = !pr;
  $('#an-corr').textContent = pr ? pr.texte : '';
}
// v0.94 (R240) : arrivée de nuit selon la règle R207 (coucher + 30 min) au terrain d'arrivée : 1 atterrissage de l'arrivée de jour -> nuit
// (total inchangé) et temps de nuit calculé ; null si R207 ne voit pas de nuit à l'arrivée (anomalie venue de l'ancienne règle −6°)
function propositionNuit() {
  const i = instants(), p = points();
  if (!i || !p || !i.ma) return null;
  const fin = p[p.length - 1];
  if (!estNuit(i.mb, fin.lat, fin.lon)) return null;
  const a = arrivee(), att = a.attNuit === 0 && a.attJour > 0;
  const nuit = Math.min(arrondiDixieme(minutesDeNuit(i.ma, F.bloc, p)), F.bloc), n0 = lireChamp('#c-nuit') || 0, dn = nuit !== n0;
  if (!att && !dn) return null;
  return { att, nuit, dn, texte: `Corriger : ${[att && '1 att de nuit', dn && `${D(nuit)} de nuit`].filter(Boolean).join(', ')}` };
}
function corrigerNuit() {
  if (!F || !F.vol || enConsultation()) return;
  const pr = propositionNuit();
  if (!pr) return;
  if (lecture) fixerLecture(false); // la correction se fait en modification : Valider apparaît, rien n'est enregistré avant
  const n0 = lireChamp('#c-nuit') || 0;
  if (pr.att) { F.s.attJour -= 1; F.s.attNuit += 1; F.attAuto = false; afficherCompteurs(); }
  if (pr.dn) { poser('#c-nuit', pr.nuit); F.nuitRecalc = true; alerteNuit(n0, ''); }
  $('#an-corr').hidden = true;
  recap(); majBoutons();
}
// v0.94 (R239) : « Temps de nuit recalculé : 0.0 -> 0.2 (heures modifiées) » sous Temps Nuit (caché si rien n'a changé)
function alerteNuit(avant, raison) {
  const apres = lireChamp('#c-nuit') || 0, el = $('#nuit-al');
  el.hidden = apres === avant;
  if (!el.hidden) el.textContent = `⚠ Temps de nuit recalculé : ${D(avant)} → ${D(apres)}${raison ? ' ' + raison : ''}`;
}
// « Ignorer » : enlève le « ! » sans toucher aux données du vol (ni « Modifié le », ni alerte R150)
async function ignorerAnomalies() {
  const v = F && F.vol ? etat.vols.find(x => x.id === F.vol.id) : null;
  if (!v) return;
  if (await enregistrerVol(ignorer(v), { garderDate: true }) === false) return;
  $('#an-cadre').hidden = true;
  toast('Anomalie ignorée');
}

// ---------- v0.44 (R112) : lecture seule ----------
// Rien n'est modifiable : champs en lecture seule, et tout appui / frappe / saisie bloqué dans la fiche, sauf : Fermer,
// le crayon, LF / LOC / UTC, la carte (flammes figées : voir carte.js), la fiche de l'avion (« i », sans son crayon) et
// l'ouverture du détail des compteurs. Ni « Enregistrer » ni « Supprimer » (style).
let lecture = false;
const AUTORISES_LECTURE = '#cancel, #f-edit, #f-ok, .tz-groupe, #carte-zone, #ac-fiche, #an-cadre, #fe-zone, #clo-zone'; // v0.80 : clôture de page (pas une donnée du vol) // v0.68 : frais d'escale (pas une donnée du carnet) // v0.61 : « Ignorer » ne change aucune donnée // v0.56 : « Compteurs › » bloqué en lecture
export const enLecture = () => lecture;
function fixerLecture(oui) {
  lecture = oui;
  const s = $('#v-saisie');
  s.classList.toggle('lecture', oui);
  document.body.classList.toggle('vol-lecture', oui);
  for (const el of s.querySelectorAll('input, textarea')) {
    if (el.closest('#fe-zone')) continue; // v0.69 : frais d'escale utilisables en lecture (pays de la nuit)
    if (oui && !el.readOnly) { el.readOnly = true; el.dataset.lecture = '1'; }
    else if (!oui && el.dataset.lecture) { el.readOnly = false; delete el.dataset.lecture; }
  }
  majBoutons();
}
// v0.71 (R182 / R183) : bandeau : Fermer (rouge) ; à droite le crayon (bleu, lecture) ou Valider (vert : modification avec le crayon,
// ou changement fait dans la fiche sans le crayon : cases des frais d'escale, pays de la nuit). Titre « Modifier le vol » dans ce cas.
// v0.88 (R227) : vol ouvert en lecture : LOC / UTC changé (le vol garde ce choix : `mode`) = changement à enregistrer
const modeChange = () => !!(lecture && F && F.vol && !F.npf && F.mode !== (F.vol.mode || 'loc'));
function majBoutons() {
  const attente = lecture && (fraisEnAttente() || modeChange()), consult = enConsultation();
  $('#f-edit').hidden = !lecture || attente || consult;
  $('#f-ok').hidden = consult || !(attente || !lecture);
  if (F && F.vol && !F.npf) $('#f-title').textContent = lecture && !attente ? 'Vol' : 'Modifier le vol';
}
// « Valider » : en lecture, enregistre les cases en attente (le vol reste ouvert en lecture) ; sinon enregistre le vol et revient en lecture
// v1.10 (R266) : vol déposé (Fiche de suivi de vol, NPF-Q400) : dès l'appui, bouton grisé (double appui sans effet) et message ;
// la réservation sur le NAS peut prendre quelques secondes. Vols saisis à la main : inchangé.
let enregistrementNpf = false, minuterieAttente = null;
function attenteNpf(texte, erreur = false) {
  const b = $('#f-attente');
  clearTimeout(minuterieAttente);
  b.hidden = !texte; b.classList.toggle('erreur', erreur); b.querySelector('span').textContent = texte || '';
  if (erreur) minuterieAttente = setTimeout(() => { b.hidden = true; }, 8000);
}
async function valider() {
  if (!F || enConsultation() || enregistrementNpf) return;
  if (!lecture && F.npf && !F.vol) {
    enregistrementNpf = true;
    const ok = $('#f-ok'); ok.disabled = true;
    attenteNpf(reservationSurNas() ? 'Enregistrement… vérification sur le NAS' : 'Enregistrement…');
    try { await enregistrer(); } finally {
      enregistrementNpf = false; ok.disabled = false;
      if (!$('#f-attente').classList.contains('erreur')) attenteNpf('');
    }
    return;
  }
  // v0.72 (R185) : Valider enregistre puis ferme la fiche (retour à l'accueil, à la même place) ; enregistrement refusé : la fiche
  // reste ouverte avec le message
  if (lecture) {
    // v0.88 (R227) : LOC / UTC changé en lecture : enregistré avec le vol (le reste du vol ne change pas)
    const mode = modeChange();
    if (mode) { const v = structuredClone(etat.vols.find(x => x.id === F.vol.id) || F.vol); v.mode = F.mode; if (await enregistrerVol(v) === false) return; }
    const frais = fraisEnAttente();
    if (await validerFrais() === false) return;
    toast(frais ? 'Frais d\'escale enregistrés' : 'Vol enregistré');
    F = null; fixerLecture(false); quitter();
    return;
  }
  await enregistrer();
}
function bloquerEnLecture(e) {
  if (modeFrais === 'escales') { if (!e.target.closest || e.target.closest(AUTORISES_ESCALES)) return; } // v0.78 (R208)
  else if (!lecture || !e.target.closest || e.target.closest(AUTORISES_LECTURE)) return;
  if (e.type === 'keydown' && (e.key === 'Tab' || e.key === 'Escape')) return;
  if (e.type !== 'touchstart' && e.type !== 'pointerdown') e.preventDefault(); // le défilement de la page reste libre
  e.stopImmediatePropagation();
}

// ---------- Changements non enregistrés (flèche retour : « Abandonner la saisie ? ») ----------
const CHAMPS = ['#f-date', '#f-dep', '#f-arr', '#f-t0', '#f-t1', '#f-copi', '#f-rem', '#c-ifr', '#c-nuit', '#c-col', '#c-fn', '#f-bloc-in'];
function empreinte() {
  return JSON.stringify([CHAMPS.map(c => $(c).value), F.mode, F.escales, F.avionId, F.etiquettes, F.fonction,
    F.lignes.map(l => l.t), F.compteurs, F.ajoutes, F.s, F.ifr, F.ie, F.groupe, F.papier && [F.papier.coche, F.papier.id], !!F.raye]); // v1.08 (R263) : rature
}
export const saisieModifiee = () => !!F && !lecture && F.empreinte !== undefined && empreinte() !== F.empreinte;
export function abandonnerSaisie() { F = null; abandonnerFrais(); quitter(); }

// ---------- Enregistrement ----------
async function enregistrer() {
  const err = m => { $('#f-err').textContent = m; toast(m, 2500); };
  const date = $('#f-date').value, dep = $('#f-dep').value.trim(), arr = $('#f-arr').value.trim();
  if (!dateValide(date)) return err('Choisis la date du vol.');
  if (!dep || !arr) return err('Indique les terrains de départ et d\'arrivée.');
  const a = avion();
  if (!a) return err('Choisis un avion.');
  const t0 = $('#f-t0').value, t1 = $('#f-t1').value;
  const i = instants();
  if ((t0 || t1) && !i) return err('Heures bloc incomplètes : tape 4 chiffres, ex. 0942.');
  if (!i && !F.heuresInconnues) return err('Indique les heures bloc (départ et arrivée).');
  const lire = (sel, nom) => { const d = lireChamp(sel); if (Number.isNaN(d)) throw new Error(`${nom} : format attendu ${dxSaisie() ? '1.5' : '1h30'}`); return d || 0; };
  let nuit, ifr, col, fn;
  try {
    nuit = lire('#c-nuit', 'Temps nuit'); ifr = lire('#c-ifr', 'Temps IFR');
    col = lire('#c-col', 'Colonne avion'); fn = lire('#c-fn', 'Temps de fonction');
  } catch (e) { return err(e.message); }
  if (F.groupe) { // v0.58 (R149) : le temps tapé compte partout à la place de « fin − début »
    const t = tempsTape();
    if (!t) return err('Vols groupés : tape le temps de vol, ex. 1h45.');
    F.bloc = t;
  }

  const v = F.vol ? structuredClone(F.vol) : volVide();
  if (F.groupe) v.volsGroupes = true; else delete v.volsGroupes;
  if (i) { v.date = i.dateUTC; v.hDep = i.hDep; v.hArr = i.hArr; }
  else if (!F.vol || !F.vol.hDep) v.date = date;
  v.mode = F.mode; v.dep = dep; v.arr = arr; v.escales = F.escales.map(e => ({ ...e }));
  // v0.79 (R210) : écrit en retard sur le papier (le moment où il a été marqué est gardé tant que le vol choisi ne change pas)
  if (F.papier && F.papier.coche && F.papier.id) v.papierApres = { id: F.papier.id, le: F.vol && F.vol.papierApres && F.vol.papierApres.id === F.papier.id && F.vol.papierApres.le ? F.vol.papierApres.le : new Date().toISOString() };
  else delete v.papierApres;
  // v1.08 (R263) : vol rayé (garde la date de la rature tant qu'elle ne change pas)
  if (F.raye) { v.raye = true; v.rayeLe = F.vol && F.vol.raye === true && F.vol.rayeLe ? F.vol.rayeLe : new Date().toISOString(); }
  else { delete v.raye; delete v.rayeLe; }
  // Indicatif radio : celui de la fiche avion (on garde celui déjà enregistré si l'avion n'a pas changé)
  v.indicatif = F.vol && F.vol.avionId === a.id ? (F.vol.indicatif || '') : (a.indicatif || '');
  v.avionId = a.id; v.etiquettes = [...F.etiquettes];
  const total = a.sim ? 0 : F.bloc;
  if (a.sim) { v.tempsTotal = 0; v.simTemps = col || F.bloc; v.tempsSE = v.tempsME = v.tempsMP = null; }
  else {
    v.tempsTotal = total; v.simTemps = 0;
    // Colonne avion : null = déduite de la fiche avion ; une valeur différente = saisie à la main
    if (!F.vol || F.vol.avionId !== a.id) v.tempsSE = v.tempsME = v.tempsMP = null;
    const champ = a.equipage === 'MP' ? 'tempsMP' : a.moteurs === 'ME' ? 'tempsME' : 'tempsSE';
    const cle = { tempsMP: 'mp', tempsME: 'me', tempsSE: 'se' }[champ];
    const auto = colonnesAvion({ ...v, [champ]: null }, a)[cle];
    v[champ] = col === auto ? null : col;
    // v0.32 : colonne inchangée (même avion, même valeur comptée) : on garde exactement ce qui était enregistré
    // (un vol importé de FlyLog a souvent la valeur écrite au lieu de « déduite de la fiche avion » : même total)
    if (F.vol && F.vol.avionId === a.id && colonnesAvion(F.vol, a)[cle] === col && F.vol.tempsTotal === v.tempsTotal) v[champ] = F.vol[champ] ?? null;
  }
  // Fonction : le temps va dans la colonne de MA fonction
  const f = FONCTIONS[F.fonction];
  const changee = !F.vol || F.vol.fonction !== F.fonction;
  for (const k of TEMPS_FONCTION) if (changee) v[k] = 0;
  v[f.temps] = a.sim ? 0 : fn;
  v.fonction = F.fonction;
  const qui = texteGarde(champPersonneVisible(a, F.fonction) ? $('#f-copi').value.trim() : '');
  if (F.fonction === 'cdb') { v.nomCdB = 'SELF'; v.nomCopi = qui; }
  if (F.fonction === 'copi') { v.nomCdB = qui; }
  if (F.fonction === 'dc') { v.nomInstructeur = qui; v.nomCdB = qui; }
  if (F.fonction === 'inst') { v.nomEleve = qui; v.nomCdB = 'SELF'; }
  // v0.53 (R130) : instructeur / examinateur en plus (le champ de l'autre rôle, s'il était celui chargé, est vidé)
  const ie = F.ie && nomReel(F.ie.nom) ? F.ie : null;
  for (const [role, { champ }] of Object.entries(ROLES_IE)) {
    if (role === 'inst' && F.fonction === 'dc') continue; // en double commande, nomInstructeur = l'autre pilote
    if (role === F.ieOrig || (ie && ie.role === role)) v[champ] = ie && ie.role === role ? texteGarde(ie.nom.trim()) : '';
  }
  v.tempsNuit = nuit; v.tempsIFR = ifr; v.regleIFR = F.ifr;
  if (F.nuitMain || (F.vol && F.vol.nuitManuelle && !F.nuitRecalc)) v.nuitManuelle = true; else delete v.nuitManuelle; // v0.64 (R159) ; v0.94 (R239) : marque gardée si la nuit n'a pas été recalculée
  v.approches = totalApproches(); v.attJour = F.s.attJour; v.attNuit = F.s.attNuit; // R63 : total
  v.missions = F.lignes.map(l => l.t.trim()).filter(Boolean);
  v.feux = nbFeux();
  v.compteurs = { ...v.compteurs, ...F.compteurs };
  if (F.ajoutes.length) v.compteursAjoutes = [...F.ajoutes]; else delete v.compteursAjoutes; // v0.56 (R144) : « Juste pour ce vol »
  v.remarques = $('#f-rem').value.trim();
  if (!F.vol) v.source = 'saisie';
  // v0.61 (R154) : un vol créé (saisi ou importé de NPF-Q400) arrive « à reporter » sur le carnet papier (pas une simulation)
  if (!F.vol && !F.simulation) v.aReporter = true;
  if (!F.vol) { const fr = fraisPourNouveauVol(); if (fr) v.frais = fr; } // v0.68 (R166) : case cochée avant le premier enregistrement
  // Vol reçu de NPF-Q400 : son id (pas de doublon), la date de l'export et les positions des feux (Carte du vol)
  const npf = F.npf;
  // v0.31 (R72) : feux déplacés / supprimés sur la Carte du vol pendant que ce vol était ouvert : la dernière version enregistrée
  const actuel = F.vol && etat.vols.find(x => x.id === F.vol.id);
  if (actuel) {
    if (actuel.feuxPositions) v.feuxPositions = structuredClone(actuel.feuxPositions); else delete v.feuxPositions;
    if (actuel.feuxRetouches) v.feuxRetouches = true;
    // v0.55 (R139) : trace importée (ou retirée) pendant que ce vol était ouvert : celle de la dernière version enregistrée
    if (actuel.traceImportee) v.traceImportee = actuel.traceImportee; else delete v.traceImportee;
    // v0.61 (R154, R155) : rond et « ! » ignoré changés pendant que ce vol était ouvert : ceux de la dernière version enregistrée
    // v0.68 (R166) : et la case « frais d'escale » (enregistrée dès l'appui)
    for (const k of ['aReporter', 'reporteLe', 'anomaliesIgnorees', 'frais']) if (k in actuel) v[k] = actuel[k]; else delete v[k];
  }
  // v0.71 (R183) : case changée dans la fiche, en attente : enregistrée avec le vol
  if (F.vol) { const fa = fraisAttenduPour(F.vol.id); if (fa !== undefined) { if (fa) v.frais = fa; else delete v.frais; } }
  // v0.86 (R224) : vol dont la date change : le lendemain d'un J.1, sans autre case : J.2 d'office (décochable ensuite)
  if (F.vol && v.date !== F.vol.date && fraisAttenduPour(F.vol.id) === undefined && j2DOfficePour(v.date, v.frais, v.id)) v.frais = { type: 'j2', auto: true, le: new Date().toISOString() };
  if (npf) {
    v.npfId = npf.id; v.npfExporteLe = npf.exporteLe;
    // Flammes retouchées à la main : gardées, sauf si on a demandé de reprendre celles envoyées par NPF-Q400
    if (!(npf.feuxRetouches && !npf.reprendreFeux)) { v.feuxPositions = npf.feux.map(f => ({ ...f })); delete v.feuxRetouches; }
  }
  // Position GPS de l'arrivée (NPF) : gardée seulement si le code tapé n'est pas un terrain connu (Carte du vol)
  if (F.arrPos && !terrain(arr)) v.arriveePosition = { ...F.arrPos }; else delete v.arriveePosition;
  // v0.35 (R85) : la marque « simulation » est gardée ; un vrai vol n'a pas ce champ
  if (F.simulation) v.simulation = true; else delete v.simulation;
  // v0.58 (R150) : vol déjà enregistré dont le temps de vol change : alerte AVANT d'enregistrer (Annuler = retour à la saisie)
  if (F.vol && !npf) {
    const al = alerteTemps(etat.vols, actuel || F.vol, v);
    if (al && !(await confirmerTemps(al.texte))) return;
  }
  // v0.85 (R220) : vol neuf (ou date changée) plus ancien que le dernier vol : écrit en retard sur le papier ? Pas pour NPF-Q400.
  if (!npf && !F.simulation && !v.papierApres) {
    const r = await questionAnterieur(v);
    if (r === null) return; // Annuler / flèche retour : retour à la fiche, rien d'enregistré
    if (r) v.papierApres = { id: r, le: new Date().toISOString() };
  }
  // v1.02 (R254) : NOUVEAU vol déposé, appareil synchronisé : réservé sur le NAS juste avant d'enregistrer (un seul appareil
  // l'obtient) ; sinon rien n'est enregistré et la fiche reste ouverte avec le message. Mise à jour d'un vol déjà dans le
  // carnet (même id) : comme avant (même vol, aucun doublon possible).
  let reserve = false;
  if (npf && !F.vol) {
    const r = await reserverVolNpf(npf.id, npf.vol); // v1.10 (R266) : bouton grisé et message posés par valider()
    if (!F) { if (r.statut === 'reserve') rendreVolNpf(npf.vol); return; } // fiche fermée pendant l'attente : rien d'enregistré, vol remis
    if (r.statut === 'deja') {
      return err(r.vol ? `Ce vol est déjà dans le carnet (importé sur un autre appareil, vol du ${dateFr(r.vol.date)}) : il n'est pas enregistré une 2e fois. Ferme cette fiche.`
        : 'Ce vol a déjà été importé ou ignoré sur un autre appareil : il n\'est pas enregistré une 2e fois. Ferme cette fiche.');
    }
    if (r.statut === 'refuse') return err('Mot de passe du NAS refusé : ce vol n\'est pas enregistré (il reste sur le NAS).');
    if (r.statut === 'reseau') { attenteNpf('Le NAS ne répond pas : le vol n\'est pas enregistré (il reste sur le NAS, rien n\'est perdu). Réessaie.', true); return err('Le NAS ne répond pas : le vol n\'est pas enregistré (il reste sur le NAS, rien n\'est perdu). Réessaie « Valider ».'); }
    reserve = r.statut === 'reserve';
  }
  const avantAn = anomaliesAvant(actuel && actuel.id); // v0.62 (R156) : « ! » affiché avant d'enregistrer
  let ecrit;
  try { ecrit = await enregistrerVol(v); } catch (e) { if (reserve) rendreVolNpf(npf.vol); throw e; }
  if (ecrit === false) { if (reserve) rendreVolNpf(npf.vol); return; } // écriture refusée : le vol réservé est remis sur le NAS
  await validerFrais({ sauf: v.id }); // v0.71 (R180 / R181 / R183) : cases des autres vols changées dans la fiche
  if (actuel) await noterCorrection(avantAn, actuel, v); // anomalie disparue : ligne « Corrigées » (le vol ne change pas)
  if (npf) volNpfEnregistre(npf.id, { dejaRetire: reserve });
  // nouvelle personne tapée sans passer par « + » : on l'ajoute à la liste
  const copiNpfRefuse = npf && npf.copiInconnu && qui.toUpperCase() === npf.copiInconnu;
  if (qui && !trouverPersonne(qui) && !copiNpfRefuse) {
    const p = personneVide();
    if (/^[A-Z]{3}$/i.test(qui)) p.tri = qui.toUpperCase(); else p.nom = qui;
    await enregistrerPersonne(p);
  }
  toast(npf ? (F.vol ? 'Vol mis à jour' : F.simulation ? 'Vol de simulation enregistré (hors totaux)' : (npf.vol && npf.vol.source === 'fiche-suivi-vol' ? 'Vol de la fiche de suivi enregistré' : 'Vol NPF-Q400 enregistré')) : F.vol ? 'Vol modifié' : 'Vol enregistré');
  await ecrireReglageDiscret('derniereDateValidee', $('#f-date').value); // v0.86 (R223) : réglage de cet appareil (aucune synchro)
  F = null;
  quitter();
}

// ---------- v0.95 (R244) : écart heure locale - UTC à côté des codes de la fiche (date du vol) ----------
function majEcarts() {
  const i = instants(), ms = (i && i.ma) || Date.parse(`${$('#f-date').value}T12:00:00Z`);
  for (const [c, e] of [['#f-dep', '#e-dep'], ['#f-arr', '#e-arr']]) {
    const t = texteEcart($(c).value.trim().toUpperCase(), ms);
    $(e).textContent = t ? `(${t})` : '';
  }
  placeEcarts();
  const arr = $('#f-arr').value.trim().toUpperCase();
  $('#ter-arr-c').innerHTML = `${esc(arr || (F && F.arrPos && F.arrPos.nom) || '—')}${ecartUTC(arr, ms)}`;
  for (const b of document.querySelectorAll('#via-list .ter-t[data-vi]')) {
    const v = F.escales[Number(b.dataset.vi)], el = b.querySelector('b');
    if (v && el) el.innerHTML = `${esc(v.code || nomSansCode(v) || 'Code ?')}${v.code ? ecartUTC(v.code, ms) : ''}`;
  }
}

// Le code se décale à gauche de la place de l'écart (jamais l'un sur l'autre). v1.03 : fiche encore cachée (vol qu'on ouvre) : largeur 0,
// la place est posée dès que l'écart a sa largeur (ResizeObserver de initSaisie) ; avant, seulement si on retapait le terrain.
function placeEcarts() {
  for (const [c, e] of [['#f-dep', '#e-dep'], ['#f-arr', '#e-arr']]) {
    const w = $(e).textContent ? $(e).getBoundingClientRect().width : 0;
    $(c).style.paddingRight = w ? `${Math.ceil(w) + 12}px` : '';
  }
}

// ---------- v0.86 (R223) : date d'un vol neuf ----------
// Dernier vol validé daté après aujourd'hui (vol pré-saisi pour demain) : le « + » suivant propose cette date ; sinon aujourd'hui.
function dateParDefaut() {
  const d = reglage('derniereDateValidee'), auj = aujourdhui();
  return typeof d === 'string' && dateValide(d) && d > auj ? d : auj;
}

// ---------- v0.86 (R225) : coucher du Soleil au terrain d'arrivée (sous la date, affichage seulement) ----------
function majCS() {
  const el = $('#f-cs');
  if (!F || !el) return;
  const arr = $('#f-arr').value.trim(), i = instants();
  const r = arr || F.arrPos ? heureCS({ date: (i && i.dateUTC) || $('#f-date').value, arr, arrPos: F.arrPos, mode: F.mode }) : null;
  el.hidden = !r;
  el.innerHTML = r ? SOLEIL_COUCHANT + esc(texteCS(r)) : ''; // v0.96 (R246) : « L » / « Z »
}

// ---------- v0.86 (R222 / R221) : « Nouveau Vol » / « Étape Suivante » (v0.89, R228 : « Étape n°2 » avant) ----------
// Vol neuf : le titre bascule entre « Nouveau Vol » (vol neuf normal) et « Étape Suivante » (données du vol précédent = le plus récent :
// date, avion, fonction et autre pilote, règles, missions (sans les lignes de feu numérotées), étiquettes, case de frais ; départ =
// son arrivée ; arrivée vidée). Champs repris : fond vert tant qu'on n'y touche pas. Retour à « Nouveau Vol » : seuls les champs
// encore repris reviennent à la valeur d'un vol neuf. Aucun vol : pas de bascule.
const ICONE_BASCULE = '<svg class="ti-ic" width="20" height="20" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 5h9l-2.5-2.5M13 11H4l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const REPRIS = { date: '#f-date', avion: '#ac-cur', fonction: '#f-fn', copi: '#f-copi', dep: '#f-dep', regles: '#ms-regles', missions: '#ml', etiquettes: '#tg-val', frais: '#fe-zone' };
// ce qui « touche » un champ repris (input : frappe ; click : boutons)
const TOUCHE = { date: ['#f-date'], fonction: ['#f-fn'], copi: ['#f-copi', '#p-res'], dep: ['#f-dep'], regles: ['#ms-regles'], missions: ['#ml', '#m-res'], etiquettes: ['#tg-val'], frais: ['#fe-zone [data-fe]'] };
const precedent = () => etat.vols.find(x => !estSimulation(x) && x.raye !== true) || null; // v1.08 (R263)
function marquerRepris(k, oui) {
  const el = $(REPRIS[k]);
  if (el) el.classList.toggle('repris', !!oui);
  if (!oui && F && F.etape) F.etape.repris.delete(k);
}
function viderRepris() { for (const k of Object.keys(REPRIS)) $(REPRIS[k]).classList.remove('repris'); }
function poserTitre(vol, brouillon) {
  const t = $('#f-title'), neuf = !vol && !brouillon && F && !F.npf, ok = neuf && !!precedent();
  t.classList.toggle('bascule', ok);
  t.classList.toggle('neuf', neuf); // v0.89 (R229) : titre d'un vol neuf en grand
  if (ok) { t.setAttribute('role', 'button'); t.tabIndex = 0; } else { t.removeAttribute('role'); t.removeAttribute('tabindex'); }
  if (neuf) t.innerHTML = `${F.etape ? 'Étape Suivante' : 'Nouveau Vol'}${ok ? ICONE_BASCULE : ''}`; // v0.89 (R228)
}
function etatChamps() {
  return { date: $('#f-date').value, avionId: F.avionId, fonction: F.fonction, copi: $('#f-copi').value, dep: $('#f-dep').value, arr: $('#f-arr').value,
    arrAuto: F.arrAuto, ifr: F.ifr, lignes: F.lignes.map(l => ({ ...l })), etiquettes: [...F.etiquettes], frais: fraisNouveauActuel() };
}
function basculerEtape() {
  if (!F || F.vol || F.npf || lecture || !$('#f-title').classList.contains('bascule')) return;
  const p = precedent();
  if (!p) return;
  if (F.etape) revenirNouveau(); else passerEtape(p);
  poserTitre(null, null);
}
function passerEtape(p) {
  F.etape = { avant: etatChamps(), repris: new Set(), arrVidee: false };
  let date = p.date;
  if (F.mode === 'loc' && p.hDep) date = versLocal(p.date, p.hDep, fuseau(p.dep)).date;
  $('#f-date').value = date;
  F.fonction = p.fonction || 'cdb';
  const a = etat.avions.get(p.avionId);
  if (a) choisirAvion(a, false); else appliquerEquipage();
  const autre = p[FONCTIONS[F.fonction].champ];
  $('#f-copi').value = autre && autre !== 'SELF' ? montrerNom(autre) : '';
  F.etiquettes = [...(p.etiquettes || [])];
  $('#f-dep').value = p.arr || '';
  if (F.arrAuto) { $('#f-arr').value = ''; F.arrAuto = false; F.etape.arrVidee = true; }
  choisirIFR(!!p.regleIFR);
  F.lignes = (p.missions || []).filter(t => !estLigneFeu(t)).map(t => ({ t, nouveauFeu: null }));
  const f = p.frais && ['journee', 'j1', 'j2'].includes(p.frais.type) ? { type: p.frais.type, ...(p.frais.paysManuel && p.frais.pays ? { pays: p.frais.pays, paysManuel: true } : {}), le: new Date().toISOString() } : null;
  noms(); rendreEtiquettes(); rendreLignes(); recalculer();
  poserFraisNouveau(f, { reprise: true }); // v0.87 (R226) : la case reprise suit la date tant qu'on n'y touche pas
  for (const k of Object.keys(REPRIS)) { if (k === 'frais' && !f) continue; if (k === 'missions' && !F.lignes.length) continue; if (k === 'copi' && !$('#f-copi').value) continue; F.etape.repris.add(k); marquerRepris(k, true); }
}
function revenirNouveau() {
  const av = F.etape.avant, r = F.etape.repris;
  if (r.has('date')) $('#f-date').value = av.date;
  if (r.has('fonction')) F.fonction = av.fonction;
  const a = r.has('avion') ? etat.avions.get(av.avionId) : null;
  if (a) choisirAvion(a, false); else appliquerEquipage();
  if (r.has('copi')) $('#f-copi').value = av.copi;
  if (r.has('etiquettes')) F.etiquettes = av.etiquettes;
  if (r.has('dep')) $('#f-dep').value = av.dep;
  if (F.etape.arrVidee && !$('#f-arr').value.trim()) { $('#f-arr').value = av.arr; F.arrAuto = av.arrAuto; }
  if (r.has('regles')) { choisirIFR(av.ifr); if (!av.ifr) poser('#c-ifr', 0); }
  if (r.has('missions')) F.lignes = av.lignes;
  F.etape = null; viderRepris();
  noms(); rendreEtiquettes(); rendreLignes(); recalculer();
  if (r.has('frais')) poserFraisNouveau(av.frais); else majFraisNouveau();
}

// ---------- v0.85 (R220) : vol antérieur au dernier vol ----------
// Vol neuf, ou vol dont la date a changé, daté d'un jour AVANT le dernier vol de l'appli (même jour : pas de question), « Écrit en
// retard » non coché : « L'as-tu écrit en retard sur le carnet papier ? ». Non -> undefined (rangé à sa date) ; Oui -> id du vol après
// lequel il est écrit (dernier vol reporté sur le papier = rond vert, conseillé ; dernier vol saisi ; autre date) ; Annuler -> null.
// Anciens tests (CARNET_SANS_QUESTION_ANTERIEUR, posé par leur serveur) : jamais de question.
function questionAnterieur(v) {
  if (globalThis.CARNET_SANS_QUESTION_ANTERIEUR) return Promise.resolve(undefined);
  if (F.vol && F.vol.date === v.date) return Promise.resolve(undefined);
  const autres = etat.vols.filter(x => x.id !== v.id && !estSimulation(x));
  const dernier = autres[0]; // etat.vols : plus récent d'abord
  if (!dernier || !(v.date < dernier.date)) return Promise.resolve(undefined);
  const papier = ordrePapierRecent(autres).filter(x => (!v.id || refPapier(x) !== v.id) && x.date >= v.date); // jamais avant le jour du vol (R215) ; vol neuf : pas encore d'id
  const saisi = papier[0] || null, reporte = papier.find(x => !estAReporter(x)) || null;
  const soi = v.date;
  return new Promise(ok => {
    let choix = reporte ? 'rep' : 'der', autre = { jour: null, id: null };
    const vue = n => { for (const k of ['q', 'c', 'a']) $(`#ar-${k}`).hidden = k !== n; };
    const fin = r => { $('#ar-modal').hidden = true; for (const id of ['#ar-x', '#ar-qann', '#ar-non', '#ar-oui', '#ar-ann', '#ar-ok', '#ar-ret', '#ar-ok2', '#ar-cal-b']) $(id).onclick = null;
      $('#ar-l').onclick = $('#ar-vl').onclick = $('#ar-date').oninput = $('#ar-cal').onchange = null; ok(r); };
    const ligne = (k, titre, sous, rec) => `<button type="button" class="ar-ch${choix === k ? ' on' : ''}" data-ch="${k}"><b>${esc(titre)}${rec ? '<span class="ar-rec">conseillé</span>' : ''}</b><small>${fleches(esc(sous))}</small></button>`;
    const rendreChoix = () => {
      $('#ar-l').innerHTML = (reporte ? ligne('rep', 'Dernier vol reporté sur le papier', `${texteVolPapier(reporte)} (rond vert)`, true) : '')
        + (saisi ? ligne('der', 'Dernier vol saisi', texteVolPapier(saisi)) : '')
        + ligne('autre', 'Autre date…', autre.id ? texteVolPapier(etat.vols.find(x => x.id === autre.id)) : 'choisir une date puis le vol');
    };
    const rendreAutre = () => {
      let h = '';
      if (autre.jour && autre.jour < soi) h = `<p class="pa-vide">Choisis une date à partir du ${esc(dateFr(soi))}</p>`;
      else if (autre.jour) {
        const l = autres.filter(x => x.date === autre.jour).sort((a, b) => String(a.hDep || '').localeCompare(String(b.hDep || '')));
        h = l.length ? `<p class="ar-jl">Vols du ${esc(dateFr(autre.jour))} :</p>` + l.map(x => `<button type="button" class="pa-v${x.id === autre.id ? ' on' : ''}" data-pa="${esc(x.id)}">${fleches(esc(texteVolPapier(x)))}</button>`).join('')
          : `<p class="pa-vide">Aucun vol le ${esc(dateFr(autre.jour))}</p>`;
      }
      $('#ar-vl').innerHTML = h;
    };
    const jour = d => { autre.jour = d || null; autre.id = null;
      if (autre.jour && autre.jour >= soi) { const l = autres.filter(x => x.date === autre.jour); if (l.length === 1) autre.id = l[0].id; }
      rendreAutre(); };
    $('#ar-txt').innerHTML = `Ce vol du <b>${esc(dateFr(v.date))}</b> est antérieur au dernier vol saisi (${esc(dateFr(dernier.date))}).<br>L'as-tu écrit en retard sur le carnet papier ?`;
    $('#ar-date').value = ''; $('#ar-cal').value = ''; $('#ar-cal').min = soi; $('#ar-vl').innerHTML = '';
    vue('q'); $('#ar-modal').hidden = false;
    $('#ar-x').onclick = () => fin(null);
    $('#ar-qann').onclick = () => fin(null); // v0.92 (R233) : retour à la fiche, rien d'enregistré
    $('#ar-non').onclick = () => fin(undefined);
    $('#ar-oui').onclick = () => { rendreChoix(); vue('c'); };
    $('#ar-ann').onclick = () => fin(null);
    $('#ar-l').onclick = e => { const b = e.target.closest('[data-ch]'); if (!b) return; choix = b.dataset.ch;
      if (choix === 'autre') { vue('a'); if (autre.jour) { $('#ar-date').value = dateFr(autre.jour); rendreAutre(); } } else rendreChoix(); };
    $('#ar-ok').onclick = () => { const id = choix === 'rep' ? reporte && reporte.id : choix === 'der' ? saisi && saisi.id : autre.id;
      if (!id) { vue('a'); return; } fin(id); };
    $('#ar-ret').onclick = () => { if (!autre.id && choix === 'autre') choix = reporte ? 'rep' : 'der'; rendreChoix(); vue('c'); };
    $('#ar-ok2').onclick = () => { if (!autre.id) { toast('Choisis le vol de ce jour'); return; } choix = 'autre'; fin(autre.id); };
    $('#ar-vl').onclick = e => { const b = e.target.closest('[data-pa]'); if (!b) return; autre.id = b.dataset.pa; rendreAutre(); };
    $('#ar-date').oninput = e => { const f = formaterJour(e.target.value); if (f !== e.target.value) e.target.value = f; jour(lireJour(f)); };
    $('#ar-cal-b').onclick = () => { const c = $('#ar-cal'); try { c.showPicker(); } catch { c.focus(); c.click(); } };
    $('#ar-cal').onchange = () => apresCalendrier(() => { const d = $('#ar-cal').value; if (!dateValide(d)) return; $('#ar-date').value = dateFr(d); jour(d); }); // R216 : date finale seulement
  });
}

// v0.58 (R150) : « Enregistrer quand même » -> true ; « Annuler » (ou flèche retour) -> false
function confirmerTemps(texte) {
  return new Promise(ok => {
    $('#tv-txt').textContent = texte; $('#tv-modal').hidden = false;
    const fin = r => { $('#tv-modal').hidden = true; $('#tv-ok').onclick = $('#tv-no').onclick = null; ok(r); };
    $('#tv-ok').onclick = () => fin(true); $('#tv-no').onclick = () => fin(false);
  });
}

// v0.46 (R118) : date de la fiche à la plus grande taille qui tient dans sa case (gras), sans changer la case : largeur du
// texte « JJ/MM/AAAA » mesurée (canvas) contre la place libre, icône du calendrier comprise (Chrome / Android / PC ;
// Safari n'en affiche pas). De 24 px au plus à 14 px au moins.
const DATE_MAX = 24, DATE_MIN = 14;
let toileDate = null;
function ajusterDate() {
  const el = $('#f-date');
  if (!el || !el.clientWidth) return; // fiche cachée : refait quand elle s'affiche (ResizeObserver de la ligne avion)
  const st = getComputedStyle(el);
  const icone = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Android/.test(navigator.userAgent) ? 4 : 28;
  const dispo = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight) - icone;
  const texte = (el.value && dateFr(el.value)) || '00/00/0000';
  toileDate = toileDate || document.createElement('canvas').getContext('2d');
  let t = DATE_MAX;
  for (; t > DATE_MIN; t -= 0.5) {
    toileDate.font = `700 ${t}px ${st.fontFamily}`;
    if (toileDate.measureText(texte).width <= dispo) break;
  }
  el.style.setProperty('--date-t', t + 'px');
}

// ---------- Branchements ----------
export function initSaisie({ fermer }) {
  // v0.67 (R164) : une frappe dans un champ de durée compte comme une valeur tapée (même si le texte redevient celui affiché)
  for (const sel of CHAMPS_DUREE) $(sel).addEventListener('input', () => { delete $(sel).dataset.txt; });
  // v0.37 (R90) : la ligne Avion se réajuste quand sa largeur change (saisie affichée, rotation, PC) et quand la police est prête
  // v0.44 : seulement quand la LARGEUR change, ajusté à l'image suivante (jamais de boucle « ResizeObserver loop » sur Safari)
  if (window.ResizeObserver) {
    let largeur = -1;
    new ResizeObserver(es => { const l = es[0].contentRect.width; if (l === largeur) return; largeur = l; requestAnimationFrame(() => { ajusterAvion(); ajusterDate(); }); }).observe($('#ac-cur'));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { ajusterAvion(); ajusterDate(); });
  // v1.03 (R244) : place de l'écart UTC posée quand il prend sa largeur (fiche affichée, police arrivée), à l'image suivante
  if (window.ResizeObserver) {
    const l = new Map();
    const ro = new ResizeObserver(es => { let ch = false; for (const x of es) { if (l.get(x.target) !== x.contentRect.width) { l.set(x.target, x.contentRect.width); ch = true; } } if (ch) requestAnimationFrame(placeEcarts); });
    ro.observe($('#e-dep')); ro.observe($('#e-arr'));
  }
  $('#f-date').addEventListener('input', ajusterDate);
  // v0.86 (R222) : titre d'un vol neuf : « Nouveau Vol » <-> « Étape Suivante » (v0.89)
  $('#f-title').addEventListener('click', basculerEtape);
  $('#f-title').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); basculerEtape(); } });
  // v0.86 (R221) : champ repris touché : plus « repris » (fond vert retiré)
  const toucher = e => {
    if (!F || !F.etape || !e.target.closest) return;
    if (e.type === 'click' && e.target.closest('input, textarea')) return; // un appui dans un champ n'est pas une modification
    for (const [k, sels] of Object.entries(TOUCHE)) if (F.etape.repris.has(k) && sels.some(x => e.target.closest(x))) marquerRepris(k, false);
  };
  $('#v-saisie').addEventListener('input', toucher);
  $('#v-saisie').addEventListener('click', toucher);
  // v0.86 (R224) : vol neuf : date ou heures changées -> J.2 d'office revu
  for (const x of ['#f-date', '#f-t0', '#f-t1']) $(x).addEventListener('input', () => { if (F && !F.vol) majFraisNouveau(); });
  for (const x of ['#f-date', '#f-t0', '#f-t1', '#f-arr']) for (const t of ['input', 'change']) $(x).addEventListener(t, () => { if (F) majPaysNuit(); }); // v1.04 (R256)
  $('#f-date').addEventListener('change', () => { if (F && !F.vol) majFraisNouveau(); });
  quitter = (...x) => { attenteNpf(''); return fermer(...x); }; // v1.10 (R266) : message d'attente retiré avec la fiche
  champOACI('#f-dep', '#f-arr'); champOACI('#f-arr', '#f-t0');
  champHeure('#f-t0', '#f-t1'); champHeure('#f-t1', null);
  // R58 : arrivée touchée par le pilote -> on ne la change plus ; départ changé -> l'arrivée par défaut suit (FMEP / LFTW)
  $('#f-arr').addEventListener('input', () => { if (F) F.arrAuto = false; });
  $('#f-dep').addEventListener('input', () => {
    if (!F || !F.arrAuto) return;
    const arr = $('#f-arr'), v = arriveeParDefaut($('#f-dep').value);
    if (arr.value === v) return;
    arr.value = v;
    // Départ complet : le curseur est déjà passé sur l'arrivée -> son code reste sélectionné (on tape directement)
    if (document.activeElement === arr) setTimeout(() => selectionnerCode(arr, v), 0);
  });
  for (const s of ['#f-dep', '#f-arr']) $(s).addEventListener('input', () => { noms(); recalculer(); });
  for (const s of ['#f-t0', '#f-t1', '#f-date']) $(s).addEventListener('input', recalculer);
  $('#tz-loc').addEventListener('click', () => changerMode('loc'));
  $('#tz-utc').addEventListener('click', () => changerMode('utc'));
  // v0.44 (R112) : « Fermer » (lecture) quitte ; « Annuler » d'un vol enregistré revient à la lecture seule sans rien changer
  // v0.71 (R182 / R183) : « Fermer » quitte le vol ; ce qui a été changé dans la fiche sans le crayon (frais) est abandonné sans
  // question ; une modification faite avec le crayon : « Abandonner la saisie ? » comme avec la flèche retour
  $('#cancel').addEventListener('click', () => {
    if (modeFrais === 'escales') { modeFrais = null; appliquerModeFrais(); F = null; abandonnerFrais(); fixerLecture(false); quitter(); return; } // v0.78 (R208) : Fermer abandonne
    if (F && F.vol && !F.npf && !lecture && saisieModifiee()) { $('#ab-modal').hidden = false; return; }
    F = null; abandonnerFrais(); fixerLecture(false); quitter();
  });
  $('#f-edit').addEventListener('click', () => { if (!F || !lecture || enConsultation()) return; if (modeFrais) modifierEscalesSeules(); else fixerLecture(false); });
  $('#f-ok').addEventListener('click', () => valider().catch(e => { $('#f-err').textContent = 'Erreur : ' + e.message; }));
  for (const t of ['click', 'dblclick', 'mousedown', 'pointerdown', 'keydown', 'beforeinput', 'input', 'change'])
    $('#v-saisie').addEventListener(t, bloquerEnLecture, true);
  $('#v-saisie').addEventListener('touchstart', bloquerEnLecture, { capture: true, passive: true });
  // Brouillon NPF : « Ignorer ce vol » (confirmation) le retire du NAS sans rien enregistrer
  // Brouillon NPF : copilote inconnu -> « + Ajouter ZZY à mes personnes » (fiche pré-remplie avec le trigramme)
  $('#npf-copi-add').addEventListener('click', () => { $('#f-copi').value = F.npf.copiInconnu; ouvrirPersonne(null); });
  $('#npf-feux').addEventListener('click', () => {
    if (!F || !F.npf) return;
    F.npf.reprendreFeux = !F.npf.reprendreFeux;
    majBoutonFeuxNpf();
    afficherCarteVol({ ...(F.vol || {}), date: $('#f-date').value, dep: $('#f-dep').value, arr: $('#f-arr').value, escales: F.escales, avionId: F.avionId,
      feuxPositions: feuxDuBrouillon(F.vol, F.npf.feux), arriveePosition: F.arrPos, brouillon: true, simulation: F.simulation, id: undefined });
  });
  document.addEventListener('personnes-modifiees', () => {
    if (F && F.npf && F.npf.copiInconnu && trouverPersonne(F.npf.copiInconnu)) { F.npf.copiInconnu = ''; $('#npf-copi-add').hidden = true; }
  });
  $('#npf-ign').addEventListener('click', () => {
    if (!F || !F.npf) return;
    ignorerVolNpf(F.npf.vol, fait => { if (fait) { F = null; quitter(); } });
  });

  // − / + (approches, atterrissages)
  $('#v-saisie').addEventListener('click', e => {
    const b = e.target.closest('[data-s]');
    if (b) {
      // v0.75 (R200) : compteurs de la ligne « Arrivée » (jamais sous 0) ; les totaux suivent (= somme des lignes)
      // v0.76 (R205) : chaque compteur de l'arrivée ne change que lui-même (comme les lignes « Intermédiaire »), jamais sous 0 ;
      // totaux = somme des lignes. Avant : règle R134 (v0.54) : + Att. Nuit prenait l'atterrissage sur Att. Jour, et + Att. Jour
      // changeait le total puis faisait répartir de nouveau TOUS les atterrissages de l'arrivée en jour / nuit d'après l'heure d'arrivée.
      const k = b.dataset.s, d = Number(b.dataset.d), a = arrivee(), e2 = sommeEsc();
      if (k === 'approches') { F.s.approches = Math.max(0, F.s.approches + d); F.apprEcart = 0; afficherCompteurs(); recap(); return; }
      a[k] = Math.max(0, a[k] + d);
      F.s.attJour = a.attJour + e2.j; F.s.attNuit = a.attNuit + e2.n; F.attEsc = e2;
      F.attAuto = false; // réglé à la main : plus jamais réparti tout seul
      return majAtt();
    }
    const ec = e.target.closest('[data-ei]');
    if (ec) changerEscale(Number(ec.dataset.ei), ec.dataset.ek, Number(ec.dataset.d)); // v0.75 (R200)
    const c = e.target.closest('[data-c]');
    if (c) { const k = c.dataset.c; F.compteurs[k] = Math.max(0, (F.compteurs[k] || 0) + Number(c.dataset.d)); $('#c-' + k).textContent = F.compteurs[k]; }
  });
  $('#f-ifr').addEventListener('click', basculerIFR);
  for (const s of ['#c-nuit', '#c-ifr', '#f-copi']) $(s).addEventListener('input', recap);
  // v0.32 (R76) : appliquer la nuit calculée (seulement si on le demande)
  $('#nuit-appl').addEventListener('click', () => {
    if (!F || F.nuitProposee === null) return;
    poser('#c-nuit', F.nuitProposee); F.nuitProposee = null; $('#nuit-calc').hidden = true; recap();
  });
  $('#c-nuit').addEventListener('input', () => {
    if (F) { F.nuitMain = true; $('#nuit-al').hidden = true; } // v0.64 (R159) : tapée à la main : plus jamais remplacée par un calcul ; v0.94 : dans cette fiche
    if (F && F.ancien && !F.groupe) recalculerAncien(instants());
  });
  // v0.58 (R149) : vols groupés : interrupteur et temps tapé (« 145 » -> 1h45)
  $('#f-vg').addEventListener('click', basculerVG);
  $('#an-ign').addEventListener('click', ignorerAnomalies); // v0.61 (R155)
  $('#an-corr').addEventListener('click', corrigerNuit); // v0.94 (R240)
  const vgIn = $('#f-bloc-in');
  vgIn.addEventListener('input', () => {
    // v0.67 (R164) : en dixièmes, « 1.4 » (ou « 1,4 ») tel quel ; en heures, « 145 » -> 1h45 (comme avant)
    if (dxSaisie()) { if (vgIn.value.includes(',')) vgIn.value = vgIn.value.replace(',', '.'); }
    else if (/^\d+$/.test(vgIn.value.replace('h', '')) || /^\d*h?\d*$/.test(vgIn.value)) {
      const d = vgIn.value.replace(/\D/g, '').replace(/^0+(?=\d{3})/, '').slice(0, 4);
      vgIn.value = d.length > 2 ? Number(d.slice(0, -2)) + 'h' + d.slice(-2) : d;
    }
    if (F && F.groupe) recalculer();
  });
  vgIn.addEventListener('focus', () => vgIn.select());

  // escales
  $('#via-add').addEventListener('click', () => ouvrirEscale(-1));
  $('#via-add2').addEventListener('click', () => ouvrirEscale(-1)); // v0.78 (R208)
  // v0.79 (R210) : carnet papier
  $('#pa-tard').addEventListener('click', () => { if (!F) return; F.papier.coche = !F.papier.coche; rendrePapier(); });
  $('#clo-zone').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || enConsultation()) return; actionCloture({ 'clo-page': 'page', 'clo-carnet': 'carnet', 'clo-annuler': 'annuler' }[b.id]).catch(x => toast('Erreur : ' + x.message)); });
  // v0.82 (R215) / v0.83 (R216) : date puis vol de ce jour ; « Changer » rouvre la liste du jour du vol choisi. Le calendrier : on ne
  // réagit qu'à la date FINALE (« change », calendrier refermé), jamais aux « input » qui arrivent pendant qu'on change de mois / d'année.
  $('#pa-date').addEventListener('input', e => {
    if (!F || !F.papier || lecture) return;
    const f = formaterJour(e.target.value);
    if (f !== e.target.value) e.target.value = f;
    jourPapierChoisi(lireJour(f));
  });
  $('#pa-date').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
  $('#pa-cal-b').addEventListener('click', () => {
    if (!F || lecture) return;
    const c = $('#pa-cal');
    try { c.showPicker(); } catch { c.focus(); c.click(); }
  });
  $('#pa-cal').addEventListener('change', () => apresCalendrier(() => {
    if (!F || !F.papier || lecture) return;
    const v = $('#pa-cal').value;
    if (!dateValide(v)) return;
    $('#pa-date').value = dateFr(v);
    jourPapierChoisi(v);
  }));
  $('#pa-l').addEventListener('click', e => { const b = e.target.closest('[data-pa]'); if (!b || !F || lecture) return; F.papier.id = b.dataset.pa; F.papier.change = false; rendrePapier({ champ: false }); });
  $('#pa-choix').addEventListener('click', () => { if (!F || lecture) return; const c = etat.vols.find(x => x.id === F.papier.id); F.papier.change = true; F.papier.jour = c ? c.date : F.papier.jour; rendrePapier(); });
  $('#f-date').addEventListener('change', () => { if (F && F.papier && F.papier.coche) rendrePapier(); });
  $('#via-list').addEventListener('click', e => { const b = e.target.closest('[data-vi]'); if (b) ouvrirEscale(Number(b.dataset.vi)); });
  champOACI('#vm-icao', null, nomVM, { espace: 'LFML' }); // v0.58 (R148)
  $('#tz-lf').addEventListener('click', async () => { await ecrireReglageDiscret('prefixeLF', !prefixeLF()); majBoutonLF(); });
  $('#via-modal').addEventListener('click', e => {
    const b = e.target.closest('[data-vm]');
    if (b) { const k = b.dataset.vm; VM[k] = Math.max(0, VM[k] + Number(b.dataset.d)); $('#vm-' + k).textContent = VM[k]; }
  });
  $('#vm-cancel').addEventListener('click', () => { $('#via-modal').hidden = true; });
  $('#vm-del').addEventListener('click', () => { F.escales.splice(vmEdit, 1); $('#via-modal').hidden = true; rendreEscales(); recalculer(); });
  $('#vm-ok').addEventListener('click', () => {
    const c = $('#vm-icao').value.toUpperCase();
    if (c.length !== 4 && !sansCodeVM()) { nomVM(); return; }
    const garde = sansCodeVM(); // terrain sans code OACI : nom et code d'origine gardés tels quels
    const v = { ...(vmEdit >= 0 ? F.escales[vmEdit] : {}), ...(garde ? {} : { code: c }), attJour: VM.attJour, attNuit: VM.attNuit, approches: VM.approches };
    delete v.aVerifier;
    if (vmEdit >= 0) F.escales[vmEdit] = v; else F.escales.push(v);
    $('#via-modal').hidden = true; rendreEscales(); recalculer();
  });

  initAvions({ choix: a => choisirAvion(a), courant: () => F && F.avionId, modifie: a => avionModifie(a) });
  $('#ac-cur').addEventListener('click', () => {
    const o = $('#ac-sz').hidden;
    ouvrirChoixAvion(o);
    if (o) $('#ac-q').focus(); // v0.95 (R242) : focus PENDANT l'appui (Safari iPad n'ouvre le clavier que dans le geste lui-même)
  });

  // terrains absents de la table
  $('#v-saisie').addEventListener('click', e => {
    const b = e.target.closest('[data-ajt]');
    if (b) ouvrirAjoutTerrain($(b.dataset.ajt).value, () => { noms(); recalculer(); });
  });
  $('#vm-ajt').addEventListener('click', () => ouvrirAjoutTerrain($('#vm-icao').value, () => { nomVM(); rendreEscales(); recalculer(); }));

  // étiquettes (pastilles à cocher ; BOMBING et TRANSPORT s'excluent)
  $('#tg-val').addEventListener('click', e => {
    const b = e.target.closest('[data-tg3]');
    if (!b) return;
    F.etiquettes = basculerEtiquette(F.etiquettes, b.dataset.tg3);
    rendreEtiquettes();
  });
  $('#tg-add').addEventListener('click', () => { $('#pm2-v').value = ''; $('#pm2-ok').disabled = true; $('#tg-modal').hidden = false; $('#pm2-v').focus(); }); // v0.95 (R242)
  $('#pm2-v').addEventListener('input', () => { $('#pm2-ok').disabled = !$('#pm2-v').value.trim(); });
  $('#pm2-x').addEventListener('click', () => { $('#tg-modal').hidden = true; });
  // Nouvelle étiquette : ajoutée à la liste générale ET à la fiche de l'avion choisi, puis cochée
  $('#pm2-ok').addEventListener('click', async () => {
    const t = $('#pm2-v').value.trim().toUpperCase();
    const et = reglage('etiquettes');
    if (!et.includes(t)) await enregistrerReglage('etiquettes', [...et, t]);
    const a = F && avion();
    if (a && !(a.etiquettes || []).includes(t)) await enregistrerAvion({ ...a, etiquettes: [...(a.etiquettes || []), t] });
    if (F) { F.etiquettes = basculerEtiquette(F.etiquettes.filter(x => x !== t), t); rendreEtiquettes(); }
    $('#tg-modal').hidden = true;
  });

  // fonction et personnes
  segs('#f-fn', b => choisirFonction(b.dataset.r));
  $('#f-copi').addEventListener('input', rendrePersonnes);
  // v0.53 (R130)
  $('#ie-add').addEventListener('click', () => { if (!F) return; F.ie = { role: F.fonction === 'dc' ? 'exam' : 'inst', nom: '' }; rendreIE(); $('#ie-nom').focus(); }); // v0.95 (R242)
  $('#ie-x').addEventListener('click', () => { if (!F) return; F.ie = null; rendreIE(); });
  $('#ie-inst').addEventListener('click', () => { if (F && F.ie && F.fonction !== 'dc') { F.ie.role = 'inst'; rendreIE(); } });
  $('#ie-exam').addEventListener('click', () => { if (F && F.ie) { F.ie.role = 'exam'; rendreIE(); } });
  $('#ie-nom').addEventListener('input', () => { if (F && F.ie) F.ie.nom = $('#ie-nom').value; rendrePersonnesIE(); });
  $('#ie-res').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b && F && F.ie) { F.ie.nom = b.dataset.p; $('#ie-nom').value = b.dataset.p; $('#ie-res').hidden = true; } });
  $('#p-res').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { $('#f-copi').value = b.dataset.p; $('#p-res').hidden = true; recap(); } });
  $('#p-add').addEventListener('click', () => ouvrirPersonne(null));
  for (const x of ['#pm-pre', '#pm-nom', '#pm-tri']) $(x).addEventListener('input', verifierPersonne);
  $('#pm-x').addEventListener('click', () => { $('#p-modal').hidden = true; });
  $('#pm-del').addEventListener('click', async () => {
    if (!personneEditee) return;
    await supprimerPersonne(personneEditee.id);
    $('#p-modal').hidden = true;
    document.dispatchEvent(new CustomEvent('personnes-modifiees'));
  });
  $('#pm-ok').addEventListener('click', async () => {
    const p = personneEditee ? { ...personneEditee } : personneVide();
    p.prenom = $('#pm-pre').value.trim(); p.nom = $('#pm-nom').value.trim(); p.tri = $('#pm-tri').value.trim().toUpperCase();
    // v0.55 (R136) : fiche corrigée : tous les vols avec cette personne reçoivent son nouveau nom (ces champs seulement)
    if (personneEditee) await enregistrerPersonneEtVols(p, volsACorriger(etat.vols, personneEditee, p, etat.personnes));
    else await enregistrerPersonne(p);
    $('#p-modal').hidden = true;
    if (F && !$('#v-saisie').hidden && !personneEditee) { $('#f-copi').value = afficherPersonne(p); $('#p-res').hidden = true; recap(); }
    document.dispatchEvent(new CustomEvent('personnes-modifiees'));
  });

  // missions
  $('#m-q').addEventListener('input', rendreSuggestions);
  $('#m-q').addEventListener('keydown', e => { if (e.key === 'Enter') $('#m-add').click(); });
  activerGlisser($('#m-res'));
  $('#m-res').addEventListener('click', async e => {
    const d = e.target.closest('[data-mdel]');
    if (d) { await supprimerSuggestion(d.dataset.mdel); return; }
    const b = e.target.closest('[data-mv2]');
    if (b) { F.lignes.push({ t: b.dataset.mv2, nouveauFeu: null }); $('#m-q').value = ''; rendreSuggestions(); rendreLignes(); return; }
    if (e.target.closest('[data-mnew]')) $('#m-add').click();
  });
  $('#m-add').addEventListener('click', async () => {
    const v = $('#m-q').value.trim().toUpperCase();
    if (!v) { $('#m-q').focus(); return; }
    const aj = reglage('missionsAjoutees');
    // retapée à la main : une suggestion masquée redevient une suggestion
    const masq = reglage('missionsMasquees');
    if (estMasquee(masq, v)) await enregistrerReglage('missionsMasquees', remettreSuggestion(masq, v));
    if (!listeMissions().some(x => x.toUpperCase() === v)) await enregistrerReglage('missionsAjoutees', [v, ...aj]);
    F.lignes.push({ t: v, nouveauFeu: null }); $('#m-q').value = ''; rendreSuggestions(); rendreLignes();
  });
  $('#ml').addEventListener('input', e => { const i = e.target.dataset.mi; if (i != null) { F.lignes[i].t = e.target.value; apercu(); e.target.parentElement.classList.toggle('feu', estLigneFeu(e.target.value)); } });
  $('#ml').addEventListener('click', e => {
    const x = e.target.closest('[data-mx]');
    if (x) { F.lignes.splice(Number(x.dataset.mx), 1); rendreLignes(); }
  });
  $('#feu-p').addEventListener('click', () => {
    const q = $('#m-q').value.trim();
    F.lignes = ajouterFeu(F.lignes, prochainFeu(), q).lignes;
    $('#m-q').value = ''; $('#m-res').hidden = true;
    rendreLignes();
    if (!q) { const ins = $$('#ml input'); const el = ins[ins.length - 1]; el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  $('#feu-m').addEventListener('click', () => { F.lignes = enleverFeu(F.lignes); rendreLignes(); });
  // v0.32 (R79) : toucher le numéro souligné -> « Numéro du feu »
  $('#fire-next').addEventListener('click', e => { if (e.target.closest('#feu-num')) ouvrirNumeroFeu(); });
  $('#fn-m').addEventListener('click', () => { if (fnN > 1) { fnN--; rendreNumeroFeu(); } });
  $('#fn-p').addEventListener('click', () => { fnN++; rendreNumeroFeu(); });
  $('#fn-n').addEventListener('input', e => {
    const d = e.target.value.replace(/\D/g, '').slice(0, 5);
    if (d !== e.target.value) e.target.value = d;
    fnN = Number(d) || 0; rendreNumeroFeu(); e.target.value = d;
  });
  $('#fn-n').addEventListener('focus', e => e.target.select());
  $('#fn-non').addEventListener('click', () => { $('#fn-modal').hidden = true; });
  $('#fn-oui').addEventListener('click', validerNumeroFeu);

  // v0.56 (R144) : « Compteurs › » : cases du vol et ordre (réglage « compteurs », pour tous les vols)
  $('#ctr-open').addEventListener('click', ouvrirFenetreCompteurs);
  $('#cptm-x').addEventListener('click', () => { $('#cpt-modal').hidden = true; });
  $('#cptm-list').addEventListener('click', async e => {
    const k = e.target.closest('[data-ck]'), m = e.target.closest('[data-mv]');
    if (k) return cocherCompteur(k.dataset.ck);
    if (!m) return;
    await enregistrerReglage('compteurs', deplacer(reglage('compteurs'), listeDesCompteurs(), Number(m.dataset.mv), Number(m.dataset.d)));
    rendreCompteurs(); rendreFenetreCompteurs();
  });
  $('#rules-open2').addEventListener('click', ouvrirRegles);
  $('#mlm-open').addEventListener('click', ouvrirLibelles);
  $('#mlm-q').addEventListener('input', rendreLibelles);
  $('#mlm-x').addEventListener('click', () => { $('#ml-modal').hidden = true; });
  activerGlisser($('#mlm-list'));
  $('#mlm-list').addEventListener('click', async e => {
    const d = e.target.closest('[data-mdel]');
    if (d) await supprimerSuggestion(d.dataset.mdel);
  });

  // suppression
  $('#del').addEventListener('click', () => { $('#del-confirm').hidden = false; });
  // v1.08 (R263) : rayer le vol / annuler la rature
  $('#ray').addEventListener('click', basculerRature);
  $('#ray-no').addEventListener('click', () => { $('#ray-modal').hidden = true; });
  $('#ray-ok').addEventListener('click', () => { $('#ray-modal').hidden = true; if (!F) return; F.raye = true; rendreRature(); majBoutons(); });
  $('#del-no').addEventListener('click', () => { $('#del-confirm').hidden = true; });
  $('#del-yes').addEventListener('click', async () => { const v = F.vol; F = null; quitter(); await supprimerVolAvecAnnuler(v); });
  // v0.72 (R186) : plus de grand bouton « Enregistrer » en bas : seul le bouton vert Valider du bandeau enregistre
}

export const saisieEnCours = () => F !== null;
// v0.24 : vol ouvert dans la saisie (la synchro ne le change jamais sous les yeux du pilote : conflit à la place)
// v0.60 : un vol seulement REGARDÉ (lecture seule) n'est pas « ouvert » pour la synchro : il est mis à jour comme les autres,
// et la fiche se rafraîchit (rafraichirVolLu) ; un vol en MODIFICATION reste protégé (conflit, à choisir)
export const cleVolOuvert = () => (F && F.vol && !lecture ? `vols/${F.vol.id}` : null);
export function rafraichirVolLu() {
  if (!F || !F.vol || !lecture || $('#v-saisie').hidden) return;
  const v = etat.vols.find(x => x.id === F.vol.id);
  if (!v) return;
  if (JSON.stringify(v) !== JSON.stringify(F.vol)) { const y = scrollY; ouvrirSaisie(v); scrollTo(0, y); }
}
export { codeAvecDrapeau };
