// v0.73 : R191 / R192 IDO et repas (retenues). Vols INVENTÉS ; barème 2025 = barème officiel intégré (public).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lignesFrais, anneeFrais, calculLignes, euros, baremeDe, cleJour, estCleFrais, IDO_DEFAUT, REPAS_DEFAUT } from '../../js/frais.js';
import { estReglagePartage } from '../../js/synchro.js';
import { creerSauvegarde } from '../../js/sauvegarde.js';
import { volVide } from '../../js/modele.js';

const vol = (id, date, type) => ({ ...volVide(), id, date, hDep: '08:00', dep: 'LFTW', arr: 'LFTW', avionId: 'a1', tempsTotal: 60, frais: { type, le: '2025-11-20T10:00:00Z' } });
const PAIRE = [vol('a', '2025-11-17', 'j1'), vol('b', '2025-11-18', 'j2')];
const L = (o = {}) => lignesFrais({ vols: [], baremes: new Map(), paysDe: () => 'France', ...o });
const e = c => euros(c).replace(/ /g, ' ');
const textes = x => calculLignes(x).map(l => l.t.replace(/ /g, ' '));

test('barème : IDO 50,00 et repas 20,00 par défaut (2022 à 2025 et autres années) ; modifiables', () => {
  for (const a of [2022, 2025, 2026]) { const b = baremeDe(new Map(), a); assert.equal(b.ido, IDO_DEFAUT); assert.equal(b.repas, REPAS_DEFAUT); }
  assert.equal(IDO_DEFAUT, 5000); assert.equal(REPAS_DEFAUT, 2000);
  const b = baremeDe(new Map([['2025', { ido: 5500 }]]), 2025);
  assert.equal(b.ido, 5500); assert.ok(b.idoModifie); assert.equal(b.repas, 2000); assert.equal(b.pays.find(p => p.nom === 'France').montant, 17400, 'le reste du bulletin ne change pas');
});

test('J.1 / J.2 France 2025, 1 IDO, 1 repas : 191,00 € ; IDO décochée : 241,00 €', () => {
  let x = L({ vols: PAIRE, jours: new Map([['2025-11-17', { repas: 1 }]]) })[0];
  assert.equal(e(x.montant), '191,00 €');
  assert.deepEqual(textes(x), ['(frais J.1 + J.2) 1,5 × 174,00 = 261,00 €', '− 1 IDO × 50,00 €', '− 1 repas × 20,00 €', '= 191,00 €']);
  assert.deepEqual(calculLignes(x).map(l => l.k), ['base', 'moins', 'moins', 'total']);
  x = L({ vols: PAIRE, jours: new Map([['2025-11-17', { repas: 1, ido: false }]]) })[0];
  assert.equal(e(x.montant), '241,00 €');
  // repas du J.2 aussi (chaque journée a son compteur)
  x = L({ vols: PAIRE, jours: new Map([['2025-11-17', { repas: 1 }], ['2025-11-18', { repas: 2 }]]) })[0];
  assert.equal(x.nRepas, 3); assert.equal(e(x.montant), '151,00 €');
});

test('reprise : sans réglage, IDO cochée et 0 repas (lignes déjà saisies)', () => {
  const x = L({ vols: PAIRE })[0];
  assert.equal(x.nIdo, 1); assert.equal(x.nRepas, 0); assert.equal(e(x.montant), '211,00 €');
});

test('vol journée 2025 : 2 repas = 47,00 € ; 5 repas : 0,00 € (jamais sous 0) ; total de l\'année et résumé avec les retenues', () => {
  let x = L({ vols: [vol('j', '2025-12-03', 'journee')], jours: new Map([['2025-12-03', { repas: 2 }]]) })[0];
  assert.equal(e(x.montant), '47,00 €'); assert.deepEqual(textes(x), ['frais ½ journée 87,00 €', '− 2 repas × 20,00 €', '= 47,00 €']);
  x = L({ vols: [vol('j', '2025-12-03', 'journee')], jours: new Map([['2025-12-03', { repas: 5 }]]) })[0];
  assert.equal(x.montant, 0); assert.ok(x.plancher); assert.equal(textes(x).at(-1), '= 0,00 € (jamais sous 0 €)');
  const l = L({ vols: [...PAIRE, vol('j', '2025-12-03', 'journee')], jours: new Map([['2025-11-17', { repas: 1 }], ['2025-12-03', { repas: 2 }]]) });
  const a = anneeFrais(l, 2025);
  assert.equal(a.total, 19100 + 4700); assert.equal(a.resume.j2.montant, 19100); assert.equal(a.resume.journee.montant, 4700);
});

test('détachement 3 nuits Euro-Europe 2025, une IDO décochée, 1 repas : (1 + 1 + 1,5) × 174,00 − 2 × 50,00 − 1 × 20,00 = 489,00 €', () => {
  const d = { id: 'd', du: '2025-07-06', au: '2025-07-09', pays: 'Espagne', nuits: {}, sansIdo: { '2025-07-07': true }, repas: { '2025-07-08': 1 } };
  let x = L({ detachements: [d] })[0];
  assert.equal(e(x.montant), '489,00 €');
  assert.deepEqual(textes(x), ['frais des nuits (1 + 1 + 1,5) × 174,00 = 609,00 €', '− 2 IDO × 50,00 €', '− 1 repas × 20,00 €', '= 489,00 €']);
  assert.deepEqual(x.nuits.map(n => n.ido), [true, false, true]);
  // barème : IDO changée à 55,00 -> 609 − 110 − 20 = 479
  x = L({ detachements: [d], baremes: new Map([['2025', { ido: 5500 }]]) })[0];
  assert.equal(e(x.montant), '479,00 €');
  // ancien détachement (sans IDO ni repas enregistrés) : 3 IDO cochées ; v0.75 (R198) : 2 repas par jour (jamais touchés) : 609 − 150 − 120
  x = L({ detachements: [{ ...d, sansIdo: undefined, repas: undefined }] })[0];
  assert.equal(x.nIdo, 3); assert.equal(x.nRepas, 6); assert.equal(e(x.montant), '339,00 €');
});

test('synchro et sauvegarde : IDO et repas de la journée partagés (réglage « fraisjour- »)', () => {
  const k = cleJour('2025-11-17');
  assert.equal(k, 'fraisjour-2025-11-17'); assert.ok(estCleFrais(k) && estReglagePartage(k));
  const s = creerSauvegarde({ vols: [], avions: [], personnes: [], reglages: [{ cle: k, valeur: { ido: false, repas: 2, le: 'x' } }] });
  assert.deepEqual(s.reglages.map(r => r.cle), [k]);
});
