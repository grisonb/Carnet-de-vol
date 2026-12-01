// v0.81 : R213 doubles pages (de 2 en 2, « 42-43 ») ; R214 rapprochement d'un fichier de repères. Vols et repères INVENTÉS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configPapier, pagination, cloturer, pageGauche, pageDerniere, texteDoublePage, formatCarnet, trouverVol, analyserReperes, appliquerReperes, FORMAT_REPERES } from '../../js/papier.js';

const V = Array.from({ length: 6 }, (_, i) => ({ id: `v${i + 1}`, date: `2026-11-0${i + 1}` }));

test('doubles pages : 42-43, clôture 42 -> 44, dernière double page 158-159, page impaire ramenée au pair', () => {
  assert.equal(texteDoublePage(42), '42-43');
  assert.equal(pageGauche(43, 12), 42); assert.equal(pageGauche(42, 12), 42); assert.equal(pageGauche(7, 6), 6);
  const cfg = configPapier({ enCours: { carnet: 5, page: 43, volId: 'v1' } });
  assert.equal(cfg.enCours.page, 42, 'page en cours impaire saisie en v0.80 : 43 -> 42');
  const r = pagination(V, cloturer(cfg, 'v2', 'page'));
  assert.deepEqual([...r.pos.values()].map(q => q.page), [42, 42, 44, 44, 44, 44]);
  assert.equal(pageDerniere(formatCarnet(cfg, 5)), 158); assert.equal(pageDerniere(formatCarnet(cfg, 1)), 156);
});

const avions = new Map([['a1', { id: 'a1', immat: 'F-XZZA' }], ['s1', { id: 's1', immat: 'FSTD', sim: true }]]);
const vol = (id, date, hDep, x = {}) => ({ id, date, hDep, dep: 'LFTW', arr: 'LFTH', avionId: 'a1', tempsTotal: 60, ...x });
const VOLS = [vol('x1a', '2019-03-01', '08:00'), vol('x1b', '2019-03-01', '11:00', { arr: 'LFML' }), vol('x1c', '2019-03-01', '15:00'), vol('x2a', '2019-03-02', '09:00'),
  vol('x5a', '2019-03-05', '09:00'), vol('x5b', '2019-03-05', '13:00'), vol('x8a', '2019-03-08', '09:00'),
  vol('t1', '2018-12-24', '10:00', { tempsTotal: 96 }), vol('t2', '2018-12-20', '10:00', { papierApres: { id: 'x5a', le: 'a' } }), vol('t3', '2018-12-10', '10:00', { papierApres: { id: 'x1a', le: 'b' } })];
const jours = vs => { const m = new Map(); for (const v of vs) { if (!m.has(v.date)) m.set(v.date, []); m.get(v.date).push(v); } for (const l of m.values()) l.sort((a, b) => a.hDep.localeCompare(b.hDep)); return m; };
const FICHIER = { format: FORMAT_REPERES, carnets: [
  { carnet: 4, premierePage: 12, dernierePage: 159, lignes: 12, pages: [
    { page: 40, premierVol: { date: '2019-03-01', rangDansLeJour: 2 } },
    { page: 42, premierVol: { date: '2019-03-05', rangDansLeJour: 1, simu: true, indice: 'séance simu' } },
    { page: 44, premierVol: { date: '2019-03-07', indice: 'page sans vol connu' } }] },
  { carnet: 5, premierePage: 12, dernierePage: 159, lignes: 12, pageEnCours: 12, pages: [{ page: 12, premierVol: { date: '2019-03-08' } }] }],
reportsTardifs: [
  { vol: { date: '2018-12-24', immat: 'F-XZZA', duree: '1:36' }, apres: { date: '2019-03-02' }, carnet: 4, page: 40 },
  { vol: { date: '2018-12-20' }, apres: { date: '2019-03-05', rangDansLeJour: 1 } },
  { vol: { date: '2018-12-10' }, apres: { date: '2019-03-08' } },
  { vol: { date: '2018-11-11', immat: 'F-XZZA' }, apres: { date: '2019-03-08' } }] };

test('rapprochement : rang dans le jour, dep / arr, immatriculation, durée', () => {
  const j = jours(VOLS);
  assert.equal(trouverVol({ date: '2019-03-01', rangDansLeJour: 2 }, j, avions).id, 'x1b');
  assert.equal(trouverVol({ date: '2019-03-01', arr: 'LFML' }, j, avions).id, 'x1b');
  assert.equal(trouverVol({ date: '2018-12-24', immat: 'F-XZZA', duree: '1:36' }, j, avions).id, 't1');
  assert.equal(trouverVol({ date: '2018-12-24', duree: '1:35' }, j, avions), null);
});

test('analyse : pages trouvées (dont simu absente), reports (appliqué / identique / conflit), non trouvés, page en cours ; réimport sans doublon', () => {
  const a = analyserReperes(FICHIER, VOLS, avions);
  assert.deepEqual(a.pages.map(p => `${p.carnet}.${p.page}:${p.volId}${p.simuAbsente ? '*' : ''}`), ['4.40:x1b', '4.42:x5a*', '5.12:x8a']);
  assert.deepEqual(a.reports, [{ volId: 't1', apres: 'x2a', date: '2018-12-24' }]);
  assert.deepEqual(a.identiques, [{ volId: 't2', apres: 'x5a' }]);
  assert.deepEqual(a.conflits.map(c => [c.volId, c.deja, c.apres]), [['t3', 'x1a', 'x8a']]);
  assert.deepEqual(a.nonTrouves.map(x => [x.date, x.indice]), [['2019-03-07', 'page sans vol connu'], ['2018-11-11', 'vol non trouvé']]);
  assert.deepEqual(a.enCours, { carnet: 5, page: 12, volId: 'x8a' });
  let cfg = appliquerReperes(configPapier({ fins: [{ apres: 'x8a', type: 'page', le: 'c' }] }), a);
  cfg = appliquerReperes(cfg, a);
  assert.equal(cfg.reperes.length, 3, 'réimport : pas de doublon'); assert.equal(cfg.fins.length, 1, 'clôtures à la main gardées');
  assert.equal(analyserReperes({ format: 'autre' }, VOLS).erreur.includes('reperes-carnet-papier-v1'), true);
});
