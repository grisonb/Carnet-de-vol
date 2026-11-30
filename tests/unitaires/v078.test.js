// v0.78 : R209 détachement : le jour « Au » est le jour du RETOUR : affiché avec ses 2 repas, sans nuit, sans IDO ; nuits = du « Du »
// à la veille du « Au » ; zone euro : 1 par nuit, 1,5 sur la dernière ; zone Monde : 1 par jour, « Au » compris ; coupure d'année.
// Détachements d'avant la v0.78 (sans auInclus) : inchangés. Détachements INVENTÉS ; barèmes officiels intégrés (publics).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lignesFrais, nuitsDe, anneeFrais, detachementsSansJourRetour, repasJourDet, euros } from '../../js/frais.js';

const L = d => lignesFrais({ vols: [], detachements: [d], baremes: new Map(), paysDe: () => d.pays });
const e = c => euros(c).replace(/[\s ]/g, ' ');
const NEUF = { id: 'n', du: '2025-07-01', au: '2025-07-15', pays: 'France', nuits: {}, sansIdo: {}, repas: {}, repasDefaut: 2, auInclus: true };

test('01 -> 15 zone euro : 15 jours, 14 nuits, 14 IDO, 30 repas (le 15 compris), 14,5 indemnités', () => {
  const n = nuitsDe(NEUF);
  assert.equal(n.length, 14); assert.equal(n.at(-1).date, '2025-07-14', 'pas de nuit le jour du retour');
  assert.equal(repasJourDet(NEUF, '2025-07-15'), 2, 'jour du retour : 2 repas par défaut');
  const [x] = L(NEUF);
  assert.equal(x.jours, 15); assert.equal(x.nuits.length, 14); assert.equal(x.nIdo, 14); assert.equal(x.nRepas, 30);
  // 13 × 174,00 + 1,5 × 174,00 = 2 523,00 brut ; − 14 × 50,00 − 30 × 20,00 = 1 223,00
  assert.equal(x.brut, 252300); assert.equal(e(x.montant), '1 223,00 €');
  assert.equal(anneeFrais(L(NEUF), 2025).total, x.montant);
});

test('01 -> 15 zone Monde : 15 indemnités (1 par jour, « Au » compris), 14 IDO, 30 repas', () => {
  const [x] = L({ ...NEUF, pays: 'Afghanistan' });
  assert.equal(x.zone, 'monde'); assert.equal(x.detail, '15 indemnités × 253,20 €');
  assert.equal(x.brut, 15 * 25320); assert.equal(x.nIdo, 14); assert.equal(x.nRepas, 30);
  assert.equal(e(x.montant), '2 498,00 €', '3 798,00 − 700,00 − 600,00');
});

test('détachement d\'avant la v0.78 (sans auInclus) : inchangé (pas de repas le jour du retour) ; écart avec la règle corrigée : 2 repas', () => {
  const vieux = { ...NEUF, auInclus: undefined };
  const [x] = L(vieux), [y] = L(NEUF);
  assert.equal(x.nRepas, 28); assert.equal(x.brut, y.brut); assert.equal(x.nIdo, y.nIdo);
  assert.equal(x.montant - y.montant, 4000, 'règle corrigée : − 40,00 € (2 repas du jour du retour)');
  const [mx] = L({ ...vieux, pays: 'Afghanistan' }), [my] = L({ ...NEUF, pays: 'Afghanistan' });
  assert.equal(mx.brut, my.brut, 'Monde : le jour « Au » comptait déjà');
  assert.equal(detachementsSansJourRetour([vieux, NEUF]).length, 1);
});

test('28/12/2024 -> 03/01/2025 : coupé au 31/12 ; 6 nuits (28 au 02), 1,5 sur la nuit du 02 ; repas jusqu\'au 03', () => {
  const l = L({ ...NEUF, id: 'c', du: '2024-12-28', au: '2025-01-03' }).sort((a, b) => a.annee.localeCompare(b.annee));
  assert.deepEqual(l.map(x => [x.annee, x.du, x.au, x.nuits.map(n => n.date.slice(5))]),
    [['2024', '2024-12-28', '2024-12-31', ['12-28', '12-29', '12-30', '12-31']], ['2025', '2025-01-01', '2025-01-03', ['01-01', '01-02']]]);
  assert.deepEqual(l.map(x => [x.nIdo, x.nRepas]), [[4, 8], [2, 6]]);
  assert.deepEqual(l.map(x => x.partie), ['debut', 'suite']);
  assert.equal(l[0].brut, 4 * 17300, '2024 : 4 nuits à 1 (France 2024 : 173,00)');
  assert.equal(l[1].brut, 17400 + 1.5 * 17400, '2025 : 1 + 1,5');
});
