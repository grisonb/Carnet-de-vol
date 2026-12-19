// Outils des tests navigateur : petit serveur web local + lancement de Chromium (Playwright).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const RACINE = fileURLToPath(new URL('../../', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };

// Comme sur GitHub Pages, l'app est servie sous /Carnet-de-vol/ (avant v0.39 : /Carnet-de-vol-TEST/, son ANCIENNE
// adresse, que serveur({ dossiers }) peut servir aussi pour le test du déménagement). Le serveur imite aussi deux
// autres apps du même site (même origine), pour vérifier que Chrome ne les confond pas avec le Carnet.
// Leurs manifestes reprennent l'id / start_url / scope publiés par NPF-Q400-TEST et NPF-Q400.
export const DOSSIER = '/Carnet-de-vol/';
export const ANCIEN_DOSSIER = '/Carnet-de-vol-TEST/';
export const AUTRES_APPS = {
  '/NPF-Q400-TEST/': { name: 'NPF-Q400', short_name: 'NPF-Q400', id: './index.html?prod=1', start_url: './index.html?appv=test', scope: './' },
  '/NPF-Q400/': { name: 'NPF-Q400', short_name: 'NPF-Q400', id: './index.html?prod=1', start_url: './index.html?appv=prod', scope: './' },
};
function autreApp(chemin, res) {
  const dossier = Object.keys(AUTRES_APPS).find(d => chemin.startsWith(d));
  if (!dossier) return false;
  const reste = chemin.slice(dossier.length);
  if (reste === 'manifest.json') {
    const m = { ...AUTRES_APPS[dossier], display: 'standalone',
      icons: [{ src: DOSSIER + 'icones/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: DOSSIER + 'icones/icon-512.png', sizes: '512x512', type: 'image/png' }] };
    res.writeHead(200, { 'Content-Type': 'application/manifest+json' }); res.end(JSON.stringify(m));
  } else if (reste === 'sw.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript' });
    res.end("self.addEventListener('fetch', e => {});");
  } else {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><meta charset="utf-8"><link rel="manifest" href="manifest.json"><title>autre app</title><p>autre app</p>');
  }
  return true;
}

// dossiers : où l'app est servie (le 1er donne url) ; fermerDossier(d, oui) : ce dossier répond « introuvable » (404)
// v0.67 (R164) : dixiemesDefaut = types en dixièmes d'office. Les anciens tests ont été écrits en heures et minutes avec des Dash 8
// inventés : aucun type ICI ([]) ; null = départ de l'app (DH8D et CL2T allumés : test v067).
// v0.85 (R220) : questionAnterieur = question « vol antérieur au dernier vol » à la validation. Les anciens tests saisissent des vols
// anciens sans l'attendre : pas de question ICI (false) ; true = comportement réel de l'app (test v085).
// v1.11 (R267) : nasDefaut = adresse du NAS écrite dans l'app, remplacée ICI par un faux serveur. Par défaut : une adresse locale
// qui ne répond pas (jamais le vrai NAS, même pour un test qui n'enregistre que le mot de passe).
export function serveur({ dossiers = [DOSSIER], dixiemesDefaut = [], questionAnterieur = false, nasDefaut = 'http://127.0.0.1:9/carnet-api/' } = {}) {
  const fermes = new Set();
  const s = createServer(async (req, res) => {
    let chemin = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (autreApp(chemin, res)) return;
    const dossier = dossiers.find(d => chemin.startsWith(d));
    if (!dossier || fermes.has(dossier)) { res.writeHead(404); return res.end(); }
    chemin = '/' + chemin.slice(dossier.length);
    if (chemin.endsWith('/')) chemin += 'index.html';
    const f = normalize(join(RACINE, chemin));
    if (!f.startsWith(RACINE) || /node_modules|tests|outils|\.git/.test(f.slice(RACINE.length))) { res.writeHead(404); return res.end(); }
    try {
      let d = await readFile(f);
      if (dixiemesDefaut && chemin === '/index.html') d = d.toString().replace('<script', `<script>globalThis.CARNET_DIXIEMES_DEFAUT = ${JSON.stringify(dixiemesDefaut)};</script><script`);
      if (chemin === '/index.html') d = d.toString().replace('<script', `<script>globalThis.CARNET_NAS_DEFAUT = ${JSON.stringify(nasDefaut)};</script><script`);
      if (!questionAnterieur && chemin === '/index.html') d = d.toString().replace('<script', '<script>globalThis.CARNET_SANS_QUESTION_ANTERIEUR = true;</script><script');
      res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(d);
    }
    catch { res.writeHead(404); res.end(); }
  });
  return new Promise(ok => s.listen(0, '127.0.0.1', () => ok({ origine: `http://127.0.0.1:${s.address().port}`, url: `http://127.0.0.1:${s.address().port}${dossiers[0]}`,
    fermer: () => s.close(), fermerDossier: (d, oui = true) => (oui ? fermes.add(d) : fermes.delete(d)) })));
}

export function playwright() {
  return createRequire(import.meta.url)(join(RACINE, 'node_modules/playwright'));
}

// v1.11 (R267) : plus de case d'adresse du NAS. Les anciens tests y tapaient l'adresse du faux NAS : elle est posée ici comme une
// adresse déjà enregistrée sur l'appareil (réglage privé « nasAdresse », toujours utilisée par l'app).
export async function adresseNasTest(page, adresse) {
  await page.evaluate(async a => { const m = await import('./js/etat.js'); await m.ecrireReglageDiscret('nasAdresse', a); }, adresse);
}

export const verifier = (cond, message) => { if (!cond) throw new Error('ÉCHEC : ' + message); console.log('  ✓ ' + message); };

// v0.44 (R112) : un vol enregistré s'ouvre en LECTURE SEULE. Les anciens tests, écrits pour la modification, appuient sur
// le crayon juste après l'ouverture (modifierVol) ; fermerFiche ferme la fiche quel que soit son mode (« Annuler » d'une
// modification revient d'abord à la lecture seule, puis « Fermer » ; « Abandonner » si on le demande).
export async function modifierVol(p) {
  if (await p.isVisible('#f-edit')) await p.click('#f-edit');
}
export async function fermerFiche(p) {
  for (let i = 0; i < 4 && await p.isVisible('#v-saisie'); i++) {
    await p.click('#cancel');
    await p.waitForTimeout(80);
    if (await p.isVisible('#ab-yes')) await p.click('#ab-yes');
  }
  await p.waitForSelector('#v-saisie', { state: 'hidden' });
}
