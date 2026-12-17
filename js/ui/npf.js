// Vols envoyés par NPF-Q400 TEST (v0.15, R33) : à l'ouverture de l'app (et au retour du réseau), si la copie NAS est
// configurée, l'app demande discrètement au NAS les vols en attente (carnet.php version 3, action vols-liste).
// Bandeau « N vols à importer depuis NPF-Q400 › » en haut du Carnet, liste, brouillon dans la saisie,
// « Ignorer ce vol » (confirmation), mise à jour d'un vol déjà enregistré. Jamais d'enregistrement automatique,
// jamais de message d'erreur intrusif (NAS éteint, pas de réseau, ancien carnet.php : rien ne s'affiche).
// v1.02 (R254) : sur TOUS les appareils synchronisés qui modifient (téléphone, PC, iPad ; pas en consultation). Un vol déposé
// n'entre qu'une fois dans le carnet : avant d'enregistrer un NOUVEAU vol déposé, l'appareil synchronise puis le RÉSERVE sur le
// NAS (vol-retirer : le fichier n'est effacé qu'une fois, un seul appareil reçoit « retire: true ») ; vols reçus par la synchro :
// retirés de la liste aussitôt (id stable npfId).

import { $, esc, toast, ouvrirOutil, fermerOutil } from './commun.js';
import { etat, avionDe, enConsultation, reglage, surChangement } from '../etat.js';
import { terrain } from '../terrains.js';
import { requete, configNas, nasRefuse, noterRefus } from './nas.js';
import { volNpfValide, resumeNpf, volDejaEnregistre, dejaAJour, brouillonNpf, differencesNpf, estFicheSuivi } from '../npf.js';

let attente = [];            // vols NPF en attente (valides, pas encore enregistrés à jour dans le carnet)
let ouvrirBrouillon = () => {};
let synchroniserCarnet = async () => ({ statut: 'inactif' }); // donné par app.js (ui/synchro.js)
let chercherAilleurs = async () => ({ statut: 'ok', vol: null }); // v1.10 (R266) : donné par app.js (ui/synchro.js volImporteAilleurs)
// v1.02 (R254) : synchro dans les deux sens active sur cet appareil (téléphone de référence, PC / iPad en modification)
const synchroActive = () => ['reference', 'modification'].includes(reglage('synchroRole'));
const avions = () => [...etat.avions.values()];

export const volsNpfEnAttente = () => attente;

function majBandeau() {
  const b = $('#npf-bandeau');
  if (!b) return;
  const n = attente.length;
  b.hidden = !n;
  // v1.01 (R253) : vols venus de la fiche de suivi de vol (même NAS, même dépôt) : provenance dans le bandeau
  const fiches = attente.filter(estFicheSuivi).length, depuis = !fiches ? 'NPF-Q400' : fiches === n ? 'la fiche de suivi de vol' : 'NPF-Q400 et la fiche de suivi';
  b.textContent = n ? `${n} vol${n > 1 ? 's' : ''} à importer depuis ${depuis} ›` : '';
  // v0.35 (R85) : vols de simulation (NPF-Q400-RUN) parmi eux : bandeau rouge
  const k = attente.filter(x => x.simulation === true).length;
  b.classList.toggle('avec-sim', k > 0);
  if (k) {
    const s = document.createElement('span');
    s.className = 'sim-bandeau sim-ligne';
    s.textContent = k === n ? 'SIMULATION VOL' : `SIMULATION VOL : ${k} sur ${n}`;
    b.append(s);
  }
}

// Demande discrète des vols en attente sur le NAS
// v0.47 (R121) : renvoie le résultat { statut: 'ok', n } (n = vols à importer), { statut: <échec> } ou { statut: 'inactif' }
// (pas de NAS, mot de passe refusé, PC). Une seule recherche à la fois : un 2e appel pendant la recherche reçoit la même.
// Échec (NAS injoignable, plus de 20 s, réponse illisible…) : UN nouvel essai automatique 1 min plus tard, sans message.
export const NPF_PERIODE = 2 * 60 * 1000; // recherche régulière, app ouverte et visible (comme la synchro)
export const NPF_REESSAI = 60 * 1000;
let recherche = null, reessai = null;
const SANS_REESSAI = ['ok', 'inactif', 'refuse', 'demenage'];
export function verifierVolsNpf({ essai = false } = {}) {
  // v0.22 : mot de passe refusé -> on n'insiste pas (chaque essai raté compte sur le NAS)
  // v0.24 : réservé au téléphone ; v1.02 (R254) : tout appareil qui peut écrire le carnet (pas en consultation), le double
  // import étant empêché par la réservation (reserverVolNpf)
  if (!configNas().configuree || nasRefuse() || enConsultation()) return Promise.resolve({ statut: 'inactif' });
  if (recherche) return recherche;
  recherche = chercher().catch(() => ({ statut: 'injoignable' })).finally(() => { recherche = null; });
  return recherche.then(res => {
    if (res.statut === 'ok' && reessai) { clearTimeout(reessai); reessai = null; }
    if (!SANS_REESSAI.includes(res.statut) && !essai && !reessai) {
      reessai = setTimeout(() => { reessai = null; verifierVolsNpf({ essai: true }); }, NPF_REESSAI);
    }
    return res;
  });
}
async function chercher() {
  const r = await requete('vols-liste', { delai: 20000 });
  if (r.statut === 'refuse') { await noterRefus(); return { statut: 'refuse' }; }
  if (r.statut !== 'ok') return { statut: r.statut };
  let j = null;
  try { j = await r.reponse.json(); } catch { return { statut: 'illisible' }; }
  if (!j || !Array.isArray(j.vols)) return { statut: 'illisible' };
  const restants = [];
  for (const n of j.vols.filter(volNpfValide)) {
    const v = volDejaEnregistre(etat.vols, n.id);
    // Déjà enregistré dans le carnet (et pas ré-exporté depuis) : on le retire du NAS sans rien demander
    if (dejaAJour(v, n)) retirerDuNas(n.id); else restants.push(n);
  }
  attente = restants;
  majBandeau();
  listeAJour();
  return { statut: 'ok', n: restants.length };
}
// Liste des vols affichée : redessinée si elle a changé (vol importé / ignoré ailleurs)
function listeAJour() {
  const l = document.getElementById('npf-l');
  if (!l || $('#outil').hidden) return;
  const ids = [...l.querySelectorAll('[data-npf]')].map(b => b.dataset.npf).join('|');
  if (ids !== attente.map(n => n.id).join('|')) ecranVolsNpf();
}
// v1.02 (R254) : vols arrivés par la synchro (importés sur un autre appareil) : ils quittent la liste tout de suite
function oterImportes() {
  const reste = attente.filter(n => !dejaAJour(volDejaEnregistre(etat.vols, n.id), n));
  if (reste.length === attente.length) return;
  attente = reste;
  majBandeau();
  listeAJour();
}

// v1.02 (R254) : avant d'enregistrer un NOUVEAU vol déposé. Résultat :
//   'libre'   : pas de synchro sur cet appareil (seul à importer) : comme avant (retiré du NAS après l'enregistrement) ;
//   'reserve' : cet appareil vient de le retirer du NAS (lui seul) : il peut l'enregistrer ;
//   'deja'    : déjà dans le carnet (importé ailleurs) ou déjà retiré du NAS (importé / ignoré ailleurs) : ne pas l'enregistrer ;
//   'reseau'  : NAS injoignable ou pas de réseau : rien n'est fait, le vol reste sur le NAS ; 'refuse' : mot de passe refusé.
// v1.10 (R266) : la réservation (vol-retirer) et la lecture de ce que le NAS a reçu depuis la dernière synchro d'ici partent EN MÊME
// TEMPS (avant : synchro complète PUIS réservation, deux allers-retours au NAS l'un après l'autre, plus la relecture de tout le carnet).
// Même garantie qu'en v1.02 : le vol n'est enregistré que si la réservation est obtenue (un seul appareil reçoit « retire: true ») ET
// qu'aucun autre appareil ne l'a déjà importé (ni ici, ni dans ce que le NAS a reçu) ; sinon pas enregistré (un dépôt « remplace » qu'on
// venait de réserver est remis sur le NAS tel quel). La synchro normale suit en arrière-plan. Le NAS ne répond pas dans le délai
// (10 s) : rien d'enregistré, rien de perdu.
export const DELAI_RESERVATION = 10000;
export const reservationSurNas = () => synchroActive();
const sommeil = ms => new Promise(ok => setTimeout(ok, ms));
export async function reserverVolNpf(id, depot = null, { delai = DELAI_RESERVATION } = {}) {
  if (!synchroActive()) return { statut: 'libre' };
  const fin = Date.now() + delai;
  const lecture = chercherAilleurs(id, { delai }).catch(() => ({ statut: 'injoignable' }));
  const r = await requete('vol-retirer', { extra: '&id=' + encodeURIComponent(id), delai });
  if (r.statut === 'refuse') { await noterRefus(); return { statut: 'refuse' }; }
  if (r.statut !== 'ok') return { statut: 'reseau' };
  let j = null;
  try { j = await r.reponse.json(); } catch { return { statut: 'reseau' }; }
  const l = await Promise.race([lecture, sommeil(Math.max(0, fin - Date.now())).then(() => ({ statut: 'delai' }))]);
  const deja = volDejaEnregistre(etat.vols, id) || (l.statut === 'ok' && l.vol) || null;
  const recevoir = () => { synchroniserCarnet().catch(() => null); }; // le vol importé ailleurs arrive ici (puis quitte la liste)
  if (j && j.retire === true) {
    if (!deja && l.statut === 'ok') return { statut: 'reserve' };
    if (depot) await rendreVolNpf(depot); // remis sur le NAS tel qu'il était
    if (deja) { recevoir(); oterImportes(); return { statut: 'deja', vol: deja }; }
    return { statut: 'reseau' }; // impossible de vérifier : on ne prend aucun risque de doublon
  }
  // Plus sur le NAS : un autre appareil l'a importé (ou ignoré)
  attente = attente.filter(n => n.id !== id);
  majBandeau();
  recevoir();
  return { statut: 'deja', vol: deja };
}
// Réservé mais pas enregistré (écriture refusée) : remis sur le NAS tel qu'il était (rien n'est perdu)
export async function rendreVolNpf(n) {
  const r = await requete('vol-depot', { corps: JSON.stringify(n), entetes: { 'Content-Type': 'application/json' }, delai: 20000 });
  return r.statut === 'ok';
}
// v0.47 (R121) : morceau du message du bouton d'actualisation (vide si rien à dire)
export function texteNpf(res) {
  if (!res || res.statut === 'inactif') return '';
  if (res.statut === 'ok') return res.n ? `${res.n} vol${res.n > 1 ? 's' : ''} NPF à importer` : '';
  if (res.statut === 'refuse') return 'Vols NPF : mot de passe refusé';
  const motif = { horsLigne: 'pas de réseau', bloque: 'trop d\'essais de mot de passe', stockage: 'erreur du NAS', illisible: 'réponse illisible du NAS' }[res.statut] || 'NAS injoignable';
  return `Vols NPF : ${motif}, nouvel essai dans 1 min`;
}

async function retirerDuNas(id) {
  const r = await requete('vol-retirer', { extra: '&id=' + encodeURIComponent(id), delai: 20000 });
  return r.statut === 'ok';
}

// Après « Enregistrer » dans la saisie : le vol quitte la liste et le NAS (s'il n'y a pas de réseau, il sera retiré
// à la prochaine vérification, puisqu'il est alors déjà enregistré dans le carnet)
export function volNpfEnregistre(id, { dejaRetire = false } = {}) {
  attente = attente.filter(n => n.id !== id);
  majBandeau();
  if (!dejaRetire) retirerDuNas(id); // v1.10 (R266) : déjà retiré par la réservation : pas de 2e demande
}

// « Ignorer ce vol » : confirmation, puis retrait du NAS sans rien enregistrer
export function ignorerVolNpf(n, apres = () => {}) {
  const r = resumeNpf(n, avions());
  const o = ouvrirOutil('Ignorer ce vol ?', `
    <div class="sec resume"><h3>Ignorer ce vol envoyé par ${r.provenance ? 'la fiche de suivi de vol' : 'NPF-Q400'} ?</h3>
      <p><b>${esc(r.date)}</b> · ${esc(r.avion)}</p><p>${esc(r.trajet)} · ${esc(r.bloc)}</p></div>
    <p class="hint">Il est retiré du NAS et n'entre pas dans le carnet. Ton carnet ne change pas.</p>
    <button type="button" class="bigbtn" id="ni-ok" style="background:var(--feu)">Oui, ignorer ce vol</button>
    <button type="button" class="bigbtn second annuler" id="ni-no">Annuler</button>
    <p class="prog" id="ni-res" role="status"></p>`);
  o.querySelector('#ni-no').addEventListener('click', () => { fermerOutil(); apres(false); });
  o.querySelector('#ni-ok').addEventListener('click', async () => {
    o.querySelector('#ni-ok').disabled = true;
    if (!(await retirerDuNas(n.id))) {
      o.querySelector('#ni-res').textContent = 'Pas de réseau ou NAS injoignable : réessaie plus tard.';
      o.querySelector('#ni-ok').disabled = false;
      return;
    }
    attente = attente.filter(x => x.id !== n.id);
    majBandeau();
    fermerOutil();
    toast('Vol ignoré');
    apres(true);
  });
}

// Bandeau touché : liste des vols en attente
export function ecranVolsNpf() {
  if (!attente.length) { fermerOutil(); return; }
  const lignes = attente.map(n => {
    const r = resumeNpf(n, avions()), deja = volDejaEnregistre(etat.vols, n.id);
    return `<div class="npf-ligne"><button type="button" class="pitem npfv" data-npf="${esc(n.id)}">
        ${r.simulation ? '<span class="sim-bandeau sim-ligne">SIMULATION VOL</span>' : ''}${r.provenance ? `<span class="npf-prov">${esc(r.provenance)}</span>` : ''}<b>${esc(r.date)} · ${esc(r.avion)}</b><span>${esc(r.trajet)}</span><span class="num">${esc(r.bloc)}</span>
        ${r.mission ? `<span class="npf-mi">${esc(r.mission)}</span>` : ''}
        ${r.feux ? `<span class="npf-feux">${r.feux} feu${r.feux > 1 ? 'x' : ''}</span>` : ''}
        ${deja ? '<span class="npf-maj">Déjà dans le carnet : mise à jour</span>' : ''}
        ${r.avionConnu ? '' : `<span class="npf-inc">${r.avionsMemeNom ? 'Plusieurs avions de ce nom : à choisir' : 'Avion à choisir ou à ajouter'}</span>`}</button>
      <button type="button" class="linkbtn npf-ign" data-ign="${esc(n.id)}">Ignorer</button></div>`;
  }).join('');
  const o = ouvrirOutil('Vols NPF-Q400', `<p class="hint" style="font-size:15px">Vols envoyés depuis NPF-Q400 (iPad). Touche un vol pour l'ouvrir en brouillon : rien n'entre dans le carnet tant que tu n'as pas appuyé sur Enregistrer.</p>
    <div class="flist" id="npf-l">${lignes}</div>`);
  o.querySelector('#npf-l').addEventListener('click', e => {
    const ign = e.target.closest('[data-ign]');
    if (ign) { const n = attente.find(x => x.id === ign.dataset.ign); if (n) ignorerVolNpf(n, () => ecranVolsNpf()); return; }
    const b = e.target.closest('[data-npf]');
    if (b) choisir(attente.find(x => x.id === b.dataset.npf));
  });
}

function choisir(n) {
  // Un toucher = une seule ouverture : seulement depuis la liste encore affichée (jamais une 2e fois après sa fermeture)
  if (!n || !document.getElementById('npf-l') || $('#outil').hidden) return;
  const deja = volDejaEnregistre(etat.vols, n.id);
  if (!deja) { fermerOutil(); ouvrirBrouillon(n, null); return; }
  // Même vol déjà enregistré : mettre à jour plutôt que créer un second vol
  const b = brouillonNpf(n, { avions: avions(), vols: etat.vols.filter(v => v.id !== deja.id), personnes: etat.personnes, terrain });
  const d = differencesNpf(deja, b, avionDe(deja));
  const o = ouvrirOutil('Vol déjà dans le carnet', `
    <div class="sec resume"><h3>Ce vol est déjà dans ton carnet</h3>
      <p>NPF-Q400 l'a envoyé de nouveau. Tu peux mettre à jour le vol enregistré (aucun second vol n'est créé).</p></div>
    ${d.length ? `<div class="sec"><h3>Ce qui change</h3><div class="npf-diff">${d.map(x => `<div><span>${esc(x.champ)}</span><s>${esc(x.avant)}</s><b>${esc(x.apres)}</b></div>`).join('')}</div></div>`
      : '<p class="hint">Rien ne change par rapport au vol enregistré.</p>'}
    <button type="button" class="bigbtn" id="nu-ok">Mettre à jour ce vol</button>
    <button type="button" class="bigbtn second" id="nu-ign">Ignorer ce vol</button>`);
  o.querySelector('#nu-ok').addEventListener('click', () => { fermerOutil(); ouvrirBrouillon(n, deja); });
  o.querySelector('#nu-ign').addEventListener('click', () => ignorerVolNpf(n, fait => { if (!fait) choisir(n); else ecranVolsNpf(); }));
}

export function initNpf({ ouvrir, synchroniser, volImporteAilleurs }) {
  ouvrirBrouillon = ouvrir;
  if (synchroniser) synchroniserCarnet = synchroniser;
  if (volImporteAilleurs) chercherAilleurs = volImporteAilleurs;
  surChangement(oterImportes); // v1.02 (R254) : vol reçu par la synchro -> hors de la liste
  // v1.02 (R254) : liste ouverte : on regarde aussitôt au NAS (vol importé / ignoré sur un autre appareil entre-temps)
  $('#npf-bandeau').addEventListener('click', () => verifierVolsNpf());
  $('#npf-bandeau').addEventListener('click', ecranVolsNpf);
  addEventListener('online', () => setTimeout(verifierVolsNpf, 1500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(verifierVolsNpf, 2000); });
  // Adresse ou mot de passe du NAS enregistrés : on regarde tout de suite
  document.addEventListener('nas-etat', () => { if (!attente.length) verifierVolsNpf(); });
  // v0.47 (R121) : toutes les 2 min, seulement si l'app est ouverte ET visible (rien en arrière-plan, écran éteint)
  setInterval(() => { if (document.visibilityState === 'visible') verifierVolsNpf(); }, NPF_PERIODE);
}
