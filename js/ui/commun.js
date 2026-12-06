// Petits outils partagés par les écrans.

import { terrain } from '../terrains.js';
import { drapeau } from '../drapeaux.js';
import { decalage } from '../fuseaux.js'; // v0.95 (R244)

// Signes « + » et « − » dessinés (parfaitement centrés dans les boutons ronds)
export const PLUS = '<svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M10.75 4h2.5v16h-2.5zM4 10.75h16v2.5H4z"/></svg>';
export const MOINS = '<svg class="ip" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.75h16v2.5H4z"/></svg>';
// Croix des boutons « fermer / enlever » : dessinée (rond rouge, croix blanche en gras, voir .xbtn et .x)
export const CROIX = '<svg class="ix" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>';
// v0.33 (R83) : icône « partager » dessinée (trois points reliés)
export const PARTAGE = '<svg class="ipart" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 10.5l6.8-4M8.6 13.5l6.8 4"/></svg>';
export const CRAYON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17.25V21h3.75L17.8 9.94l-3.75-3.75zM20.7 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z"/></svg>';

export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];

export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let minuterie = null;
// Message avec un bouton (ex. « Annuler ») pendant quelques secondes
export function toastAction(texte, libelle, action, duree = 4000) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(texte)} — </span><button type="button" class="tbtn${libelle === 'Annuler' ? ' annuler' : ''}">${esc(libelle)}</button>`;
  t.querySelector('.tbtn').addEventListener('click', () => { clearTimeout(minuterie); t.hidden = true; action(); }, { once: true });
  t.hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { t.hidden = true; }, duree);
}

export function toast(texte, duree = 1800) {
  const t = $('#toast');
  t.textContent = texte;
  t.hidden = false;
  clearTimeout(minuterie);
  minuterie = setTimeout(() => { t.hidden = true; }, duree);
}

// Code OACI avec son drapeau, toujours collés
// v0.95 (R244) : écart heure locale - UTC d'un terrain à un instant (ms) : « +1 », « +2 », « −3 », « +5:30 », « 0 » ; '' si terrain inconnu
// ou sans fuseau (même fuseau / heure d'été que la bascule LOC / UTC). Affichage seulement.
export function texteEcart(code, ms) {
  const t = code ? terrain(code) : null;
  if (!t || !t.tz || (t.perso && t.tz === 'UTC') || !Number.isFinite(ms)) return '';
  const m = decalage(ms, t.tz), a = Math.abs(m);
  return m === 0 ? '0' : `${m < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + String(a % 60).padStart(2, '0') : ''}`;
}
export const ecartUTC = (code, ms) => { const e = texteEcart(code, ms); return e ? `<span class="ecart">(${e})</span>` : ''; };
// code + drapeau + écart, insécables (la route d'une carte ne se coupe qu'entre deux terrains)
export const codeEcart = (code, ms) => codeAvecDrapeau(code).replace(/<\/span>$/, `${ecartUTC(code, ms)}</span>`);
// v0.99 (R251) : flèche « → » et chevron « › » dessinés par l'app, hauts comme les majuscules (posés sur la ligne de base) : leur milieu tombe
// sur le milieu du texte, quelle que soit la police (Barlow n'a pas « → » : le téléphone la prenait dans une autre police, trop basse ; son « › »
// est bas aussi). Le caractère reste dans le texte (caché à l'œil : lecteurs d'écran, copier, recherche).
export const FLECHE = '<span class="fleche"><span class="sr">→</span><svg viewBox="0 0 20 14" aria-hidden="true"><path d="M1.5 7h16M12.5 2l5 5-5 5"/></svg></span>';
export const CHEVRON = '<span class="fleche chevron"><span class="sr">›</span><svg viewBox="0 0 8 14" aria-hidden="true"><path d="M2 2l4.5 5L2 12"/></svg></span>';
// texte DÉJÀ échappé (esc) : « → » et « › » remplacés par les signes dessinés
export const fleches = html => String(html).replace(/→/g, FLECHE).replace(/›/g, CHEVRON);
export function codeAvecDrapeau(code) {
  const t = terrain(code);
  return `<span class="ap">${drapeau(t ? t.pays : '')}${esc(code)}</span>`;
}

// Groupe de boutons à choix unique
export function segs(sel, cb) {
  const g = $(sel);
  g.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    cb && cb(b, [...g.querySelectorAll('button')].indexOf(b));
  });
}
export function choisir(sel, i) {
  $$(`${sel} button`).forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
}
export function choisi(sel) {
  return $$(`${sel} button`).findIndex(b => b.getAttribute('aria-pressed') === 'true');
}

// Enregistre un fichier : partage Android (Drive, Fichiers…) si possible, sinon Téléchargements.
export async function proposerFichier(blob, nom, { partager = false } = {}) {
  const fichier = new File([blob], nom, { type: blob.type });
  if (partager && navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier], title: nom }); return 'partage'; } catch (e) {
      if (e.name === 'AbortError') return 'annule';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'telechargement';
}

export function lireFichierTexte(input) {
  return new Promise((ok, ko) => {
    const f = input.files[0];
    if (!f) return ok(null);
    const r = new FileReader();
    r.onload = () => ok({ nom: f.name, texte: r.result });
    r.onerror = () => ko(r.error);
    r.readAsText(f, 'utf-8');
  });
}

// Plein écran générique
export function ouvrirOutil(titre, html) {
  $('#ou-t').textContent = titre;
  $('#ou-c').innerHTML = html;
  $('#outil').hidden = false;
  $('#outil').scrollTop = 0;
  return $('#ou-c');
}
export function fermerOutil() { $('#outil').hidden = true; $('#ou-c').innerHTML = ''; }

export const pause = () => new Promise(r => setTimeout(r, 0));

// v0.71 (R184) : deux dates « Du / Au » qui se suivent : dès que « Du » est complète et valide (JJ/MM/AAAA, année à 4 chiffres),
// le curseur passe tout seul dans « Au » (clavier ouvert ; champ date du téléphone : son calendrier s'ouvre). Date incomplète ou
// invalide (ex. 01/01/20) : le curseur reste. Seulement quand on tape ou choisit dans « Du » : on peut toujours y revenir corriger.
export function dateDuComplete(el) {
  const v = el.value || '';
  // v0.93 (R237) : champ JJ/MM/AA (data-court) : complet à 2 chiffres d'année, sauf « 19 » / « 20 » (début possible de JJ/MM/AAAA : on attend)
  const court = el.dataset && el.dataset.court && /^\d{2}\/\d{2}\/\d{2}$/.test(v) && !/^(19|20)$/.test(v.slice(6))
    ? `${Number(v.slice(6)) > Number(new Date().getFullYear() % 100) ? '19' : '20'}${v.slice(6)}` : null;
  const iso = el.type === 'date' ? v : court ? `${court}-${v.slice(3, 5)}-${v.slice(0, 2)}` : /^\d{2}\/\d{2}\/\d{4}$/.test(v) ? `${v.slice(6)}-${v.slice(3, 5)}-${v.slice(0, 2)}` : '';
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, j] = iso.split('-').map(Number), d = new Date(Date.UTC(y, m - 1, j));
  return d.getUTCFullYear() === y && d.getUTCMonth() === m - 1 && d.getUTCDate() === j;
}
// v0.83 (R216) : agir seulement une fois le calendrier du téléphone REFERMÉ. Sur Android, le calendrier est une fenêtre à part : tant
// qu'il est ouvert, la page n'a plus la main (document.hasFocus() faux) ; elle la reprend à sa fermeture (événement « focus »).
// Ailleurs (PC, calendrier déjà fermé) : tout de suite. La valeur est lue au moment d'agir : c'est la date finale.
export function apresCalendrier(fn) {
  if (typeof document.hasFocus !== 'function' || document.hasFocus()) { fn(); return; }
  const go = () => { window.removeEventListener('focus', go); fn(); };
  window.addEventListener('focus', go);
}
// v0.71 (R184) : « Du » complet -> curseur (et calendrier) dans « Au ». v0.83 (R216) : champ calendrier (type date) : seulement à la
// date FINALE (« change », calendrier refermé) ; plus jamais sur « input » (Chrome Android en envoie quand on change de mois ou d'année :
// on sautait alors dans « Au », ce qui refermait le calendrier de « Du »). Champ texte JJ/MM/AAAA (loupe) : à la frappe, inchangé.
export function enchainerDates(du, au) {
  if (!du || !au) return;
  const aller = () => {
    if (!dateDuComplete(du)) return;
    au.focus();
    if (au.type === 'date' && matchMedia('(pointer: coarse)').matches) try { au.showPicker(); } catch { /* calendrier refusé : le curseur est quand même dans « Au » */ }
  };
  if (du.type === 'date') du.addEventListener('change', e => { if (e.isTrusted) apresCalendrier(() => { if (document.activeElement === du || document.activeElement === document.body) aller(); }); });
  else du.addEventListener('input', e => { if (e.isTrusted) aller(); });
}
