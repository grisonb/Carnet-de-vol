// Service worker : met toute l'app en cache pour qu'elle marche sans réseau.
// Script « classique » (pas un module) : c'est le type d'enregistrement de la v0.1 déjà installée sur les
// téléphones. Un module (v0.2) ne pouvait pas être lu par cet enregistrement : la mise à jour échouait
// en silence et l'app restait bloquée en v0.1.
// Le numéro de version vient de js/numero-version.js (seul endroit où il est écrit) : changer la version
// change le nom du cache et le téléphone télécharge la nouvelle version.
// Portée = le dossier de l'app (/Carnet-de-vol/ ; avant v0.39 : /Carnet-de-vol-TEST/) : il ne voit jamais les pages
// des autres apps de grisonb.github.io et ne touche qu'à SES caches.
try { importScripts('js/numero-version.js'); } catch (e) { /* lu comme module (enregistrement v0.2) */ }
const VERSION = self.VERSION_CARNET;
const PORTEE = self.registration.scope; // ex. https://grisonb.github.io/Carnet-de-vol/
// v0.39 : un cache à part pour chaque adresse (les caches sont communs à tout le site). Ancienne adresse
// /Carnet-de-vol-TEST/ : noms d'avant (« carnet-de-vol-v0.39 ») ; nouvelle adresse : « carnet-app-v0.39 ». Chaque adresse
// n'efface que SES anciennes versions : la nouvelle app n'efface jamais le cache de l'ancienne, qui garde ainsi son écran
// « Le carnet a changé d'adresse » (et l'ancienne n'efface jamais celui de la nouvelle).
const PREFIXE = /\/Carnet-de-vol-TEST\/$/.test(PORTEE) ? 'carnet-de-vol-v' : 'carnet-app-v';
const CACHE = PREFIXE + VERSION;

const FICHIERS = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/polices.css',
  'js/app.js', 'js/csv.js', 'js/controle.js', 'js/db.js', 'js/drapeaux.js', 'js/etat.js', 'js/flylog.js',
  'js/fuseaux.js', 'js/missions.js', 'js/modele.js', 'js/nuit.js', 'js/pdf.js', 'js/sauvegarde.js',
  'js/temps.js', 'js/terrains.js', 'js/totaux.js', 'js/types-avion.js', 'js/version.js', 'js/numero-version.js',
  'js/ui/avions.js', 'js/ui/carnet.js', 'js/ui/commun.js', 'js/ui/plus.js', 'js/ui/regles.js',
  'js/ui/saisie.js', 'js/ui/totaux.js', 'js/ui/terrain-perso.js', 'js/ui/glisser.js', 'js/ui/suppression.js', 'js/bande.js', 'js/traces.js', 'js/ui/carte.js', 'js/recherche.js', 'js/ui/retour.js', 'js/copieur.js', 'js/ui/nas.js', 'js/npf.js', 'js/ui/npf.js', 'js/photos-web.js', 'js/ui/photo-web.js', 'js/synchro.js', 'js/ui/synchro.js', 'js/kml.js', 'js/demenagement.js', 'js/cadrage.js', 'js/ui/cadrage.js', 'js/socle.js', 'js/ui/socle.js', 'js/inst-exam.js', 'js/personnes.js', 'js/trace-import.js', 'js/compteurs.js', 'js/ui/compteurs.js', 'js/vols-groupes.js', 'js/profil.js', 'js/ui/profil.js', 'js/report.js', 'js/anomalies.js', 'js/ui/anomalies.js', 'js/anomalies-traitees.js', 'js/ui/anomalies-traitees.js', 'js/suivi.js', 'js/frais.js', 'js/ui/frais.js', 'js/baremes-officiels.js', 'js/pays.js', 'js/papier.js', 'js/ui/papier.js', 'js/totaux-papier.js',
  'vendor/leaflet/leaflet.js', 'vendor/leaflet/leaflet.css',
  'vendor/jspdf.umd.min.js', 'ressources/terrains.json',
  'icones/icon-192.png', 'icones/icon-512.png', 'icones/apple-touch-icon.png', 'icones/favicon-32.png', 'icones/favicon.ico',
  'polices/Barlow-400-latin.woff2', 'polices/Barlow-400-latin-ext.woff2',
  'polices/Barlow-500-latin.woff2', 'polices/Barlow-500-latin-ext.woff2',
  'polices/Barlow-600-latin.woff2', 'polices/Barlow-600-latin-ext.woff2',
  'polices/Barlow-700-latin.woff2', 'polices/Barlow-700-latin-ext.woff2',
  'polices/BarlowSemiCondensed-500-latin.woff2', 'polices/BarlowSemiCondensed-500-latin-ext.woff2',
  'polices/BarlowSemiCondensed-600-latin.woff2', 'polices/BarlowSemiCondensed-600-latin-ext.woff2',
  'polices/BarlowSemiCondensed-700-latin.woff2', 'polices/BarlowSemiCondensed-700-latin-ext.woff2',
];

// Mode « réparation » : si ce fichier est lu comme module (téléphone passé par la v0.2), importScripts
// est interdit et VERSION est inconnue. Il attend que l'app soit fermée (pour ne pas casser une page en
// cours), puis au lancement suivant il sert tout depuis le réseau : la nouvelle app réenregistre ce
// service worker en script classique, qui s'installe normalement et recharge la page.
const REPARATION = !VERSION;

self.addEventListener('install', e => {
  if (REPARATION) return;
  // Nouvelle version active tout de suite (sans attendre que toutes les fenêtres soient fermées)
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(cles => Promise.all(cles.filter(k => k.startsWith(PREFIXE) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// v1.12 (R268) : réparation du cache. Une autre app du site peut avoir effacé les caches du Carnet : à chaque ouverture, les fichiers de
// la liste absents du cache de CETTE version sont rechargés (et eux seuls ; rien ne manque : aucune demande au réseau). Chacun est
// demandé avec ?v=<version>. Avant de les ranger, on vérifie que le site publie toujours cette version : sinon rien n'est
// rangé (jamais deux versions mélangées), la nouvelle version s'installe d'elle-même. Seulement les caches « carnet-app-v… ».
const REPARABLE = !REPARATION && PREFIXE === 'carnet-app-v';
const LISTE = new Set(FICHIERS.map(f => new URL(f, PORTEE).href));
const charges = new Map(); // adresse -> chargement en cours, partagé entre la page et la réparation (un seul téléchargement)
function charger(url) {
  if (!charges.has(url)) charges.set(url, (async () => {
    const r = await fetch(`${url}?v=${VERSION}`, { cache: 'reload' });
    if (!r.ok || r.redirected) throw new Error(`${url} : ${r.status}`);
    return { corps: await r.blob(), type: r.headers.get('Content-Type') || '' };
  })());
  return charges.get(url);
}
const reponse = f => new Response(f.corps, { headers: { 'Content-Type': f.type } });
async function versionPubliee() {
  const r = await fetch(`${new URL('js/numero-version.js', PORTEE).href}?v=${VERSION}&t=${Date.now()}`, { cache: 'no-store' });
  return r.ok && (await r.text()).includes(`'${VERSION}'`);
}
let reparation = null; // une seule à la fois
function reparerCache() {
  if (!reparation) reparation = (async () => {
    const c = await caches.open(CACHE), presents = new Set((await c.keys()).map(q => q.url));
    const manquants = [...LISTE].filter(u => !presents.has(u));
    if (!manquants.length) return;
    const recus = (await Promise.all(manquants.map(u => charger(u).then(f => [u, f], () => null)))).filter(Boolean);
    if (!recus.length || !await versionPubliee()) return; // pas de réseau, ou une autre version est en ligne
    await Promise.all(recus.map(([u, f]) => c.put(u, reponse(f))));
  })().catch(() => {}).finally(() => { charges.clear(); reparation = null; });
  return reparation;
}

// Toujours le cache d'abord : l'app démarre instantanément, avec ou sans réseau.
self.addEventListener('fetch', e => {
  // Uniquement les fichiers du Carnet (même origine ET sous sa portée), et seulement
  // dans le cache du Carnet : jamais dans les caches des autres apps du même site.
  if (e.request.method !== 'GET' || !e.request.url.startsWith(PORTEE)) return;
  // Réparation : tout vient du réseau, sans le cache HTTP du navigateur (sinon il redonnerait l'ancienne app)
  if (REPARATION) return e.respondWith(fetch(e.request, { cache: 'reload' }));
  e.respondWith(caches.open(CACHE)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(r => {
      if (r) return r;
      const url = e.request.url.split(/[?#]/)[0];
      if (!REPARABLE || !LISTE.has(url)) return fetch(e.request);
      const recu = charger(url).then(reponse, () => fetch(e.request));
      e.waitUntil(reparerCache()); // range aussi ce fichier dans le cache (même téléchargement)
      return recu;
    }));
  if (REPARABLE && e.request.mode === 'navigate') e.waitUntil(reparerCache()); // ouverture de l'app
});
