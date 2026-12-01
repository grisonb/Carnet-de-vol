// v0.80 : R211 / R212 carnets, pages et lignes du carnet papier (calcul). v0.81 (R213) : doubles pages, de 2 en 2. Vols INVENTÉS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configPapier, CARNETS_DEFAUT, formatCarnet, pagination, cloturer, annulerCloture, avecCarnetSuivant, ordrePapier } from '../../js/papier.js';

const V = Array.from({ length: 10 }, (_, i) => ({ id: `v${i + 1}`, date: `2026-11-${String(i + 1).padStart(2, '0')}` }));
const pos = r => [...r.pos].map(([k, q]) => `${k}:${q.carnet}.${q.page}.${q.ligne}`).join(' ');

test('formats par défaut : carnets 1 à 3 (pages 6 à 157, 14 lignes), 4 et 5 (pages 12 à 159, 12 lignes) ; un carnet absent reprend le précédent', () => {
  assert.deepEqual(configPapier(undefined).carnets, CARNETS_DEFAUT);
  assert.deepEqual(CARNETS_DEFAUT.map(c => [c.n, c.premiere, c.derniere, c.lignes]), [[1, 6, 157, 14], [2, 6, 157, 14], [3, 6, 157, 14], [4, 12, 159, 12], [5, 12, 159, 12]]);
  assert.deepEqual(formatCarnet(configPapier(undefined), 6), { n: 6, premiere: 12, derniere: 159, lignes: 12 });
  assert.deepEqual(configPapier(undefined).reperes, [], 'repères du passé : prévus, vides');
});

test('sans page en cours : aucun numéro ; avec : une ligne par vol à partir du premier vol de la page', () => {
  assert.equal(pagination(V, configPapier({})).pos.size, 0);
  const cfg = configPapier({ enCours: { carnet: 5, page: 158, volId: 'v3' } });
  const r = pagination(V, cfg);
  assert.equal(pos(r), 'v3:5.158.1 v4:5.158.2 v5:5.158.3 v6:5.158.4 v7:5.158.5 v8:5.158.6 v9:5.158.7 v10:5.158.8');
  assert.deepEqual(r.courante, { carnet: 5, page: 158, lignes: 12, n: 8, derniere: 158 }); // dernière double page : 158-159
});

test('clôturer la page après un vol (pas forcément le dernier) : les suivants passent sur la page d\'après ; annuler', () => {
  let cfg = configPapier({ enCours: { carnet: 5, page: 156, volId: 'v3' } });
  cfg = cloturer(cfg, 'v5', 'page');
  let r = pagination(V, cfg);
  assert.equal(pos(r), 'v3:5.156.1 v4:5.156.2 v5:5.156.3 v6:5.158.1 v7:5.158.2 v8:5.158.3 v9:5.158.4 v10:5.158.5', 'v0.81 : 156-157 -> 158-159');
  assert.equal(r.derniereFin, 'v5'); assert.deepEqual(r.fin.get('v5'), { type: 'page', carnet: 5, page: 156 });
  // dernière page du carnet 5 : clôturer le carnet -> carnet 6, page 12 (créé avec le format du 5)
  cfg = avecCarnetSuivant(cloturer(cfg, 'v8', 'carnet'), 5);
  r = pagination(V, cfg);
  assert.equal(pos(r).split(' ').slice(-2).join(' '), 'v9:6.12.1 v10:6.12.2');
  assert.deepEqual(cfg.carnets.at(-1), { n: 6, premiere: 12, derniere: 159, lignes: 12 });
  assert.equal(r.derniereFin, 'v8');
  r = pagination(V, annulerCloture(cfg, 'v8'));
  assert.equal(pos(r).split(' ').at(-1), 'v10:5.158.5');
});

test('un vol écrit en retard prend sa ligne à sa place sur le papier', () => {
  const vols = V.map(v => (v.id === 'v1' ? { ...v, papierApres: { id: 'v9', le: 'x' } } : v));
  const r = pagination(ordrePapier(vols), configPapier({ enCours: { carnet: 5, page: 158, volId: 'v3' } }));
  assert.equal(pos(r).split(' ').slice(-3).join(' '), 'v9:5.158.7 v1:5.158.8 v10:5.158.9');
});
