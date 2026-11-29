// v0.75 : R198 détachement : 2 repas par jour par défaut. Détachements INVENTÉS ; barème 2025 = barème officiel intégré (public).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lignesFrais, repasJourDet, repasDefautDet, joursRepasParDefaut, REPAS_DET_DEFAUT, euros } from '../../js/frais.js';

const L = d => lignesFrais({ vols: [], detachements: [d], baremes: new Map(), paysDe: () => 'France' })[0];
const e = c => euros(c).replace(/ /g, ' ');
const D = { id: 'd', du: '2025-07-06', au: '2025-07-09', pays: 'Espagne', nuits: {}, sansIdo: {} };

test('détachement neuf (repasDefaut 2) : 2 repas par jour (jours des nuits), modifiables, 0 gardé', () => {
  assert.equal(REPAS_DET_DEFAUT, 2);
  const d = { ...D, repas: {}, repasDefaut: 2 };
  assert.deepEqual(['2025-07-06', '2025-07-07', '2025-07-08', '2025-07-09'].map(j => repasJourDet(d, j)), [2, 2, 2, 0], 'le jour du retour n\'a pas de compteur');
  let x = L(d);
  assert.equal(x.nRepas, 6); assert.equal(e(x.montant), '339,00 €', '609 − 3 × 50 − 6 × 20');
  x = L({ ...d, repas: { '2025-07-07': 0, '2025-07-08': 3 } });
  assert.equal(x.nRepas, 5, 'un jour à 0, un jour à 3, le dernier à 2 par défaut');
});

test('détachement d\'avant la v0.75 : jamais touché -> 2 par jour ; repas modifiés à la main -> inchangé', () => {
  assert.equal(repasDefautDet({ ...D }), 2); assert.equal(repasDefautDet({ ...D, repas: {} }), 2);
  assert.equal(L({ ...D }).nRepas, 6);
  const touche = { ...D, repas: { '2025-07-08': 1 } };
  assert.equal(repasDefautDet(touche), 0); assert.equal(L(touche).nRepas, 1); assert.equal(e(L(touche).montant), '439,00 €', '609 − 150 − 20 : comme en v0.73');
});

test('nombre de jours qui passent à 2 repas (message unique)', () => {
  const dets = [{ ...D }, { ...D, id: 'e', du: '2025-08-01', au: '2025-08-03', repas: {} }, { ...D, id: 'f', repas: { '2025-07-07': 2 } },
    { ...D, id: 'g', repasDefaut: 2 }, { ...D, id: 'h', supprime: true }, { ...D, id: 'i', du: '2025-09-01', au: '2025-09-01' }];
  assert.equal(joursRepasParDefaut(dets), 3 + 2);
});
