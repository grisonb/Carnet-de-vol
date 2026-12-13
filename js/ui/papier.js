// v0.80 (R211 / R212) : carnet papier pour les écrans : réglage partagé « carnetPapier », numéros de carnet / page / ligne des vols
// (calculés à la demande, gardés tant que ni les vols ni le réglage ne changent).
import { etat, reglage, enregistrerReglage, enregistrerVolsFrais } from '../etat.js';
import { volsReels } from '../modele.js';
import { ordrePapier, pagination, configPapier, CLE_CARNET_PAPIER, texteDoublePage, pageGauche, formatCarnet } from '../papier.js';

export const cfgPapier = () => configPapier(reglage(CLE_CARNET_PAPIER));
let cache = null;
export function paginationActuelle() {
  const k = `${etat.revision}|${JSON.stringify(reglage(CLE_CARNET_PAPIER) || null)}`;
  if (cache && cache.k === k) return cache.r;
  const ordre = ordrePapier([...volsReels(etat.vols)].reverse()); // ordre du papier, du plus ancien
  const r = { ...pagination(ordre, cfgPapier()), ordre };
  cache = { k, r };
  return r;
}
export const enregistrerPapier = cfg => enregistrerReglage(CLE_CARNET_PAPIER, cfg);
export const texteLigne = p => `Carnet ${p.carnet} · page ${texteDoublePage(p.page)} · ligne ${p.ligne}`; // v0.81 (R213) : « page 42-43 »

// ---------- Plus › Format Carnet Papier (R212) ----------
import { $, esc, toast, ouvrirOutil } from './commun.js';
import { dateFr, heureH } from '../temps.js';
import { estSimulation } from '../modele.js';
import { analyserReperes, appliquerReperes } from '../papier.js';
const ligneVol = x => `${dateFr(x.date)} · ${[x.dep, ...(x.escales || []).map(e => e.code || e.nom), x.arr].filter(Boolean).join(' → ')}${x.hDep ? ' · ' + heureH(x.hDep) : ''}`;
const entier = v => { const n = Number(String(v).trim()); return Number.isInteger(n) && n > 0 ? n : null; };
const htmlCarnet = c => `<div class="cpf-r"><input class="cpf-n" inputmode="numeric" value="${c.n}" aria-label="N° du carnet"><input class="cpf-pr" inputmode="numeric" value="${c.premiere}" aria-label="1re page du carnet ${c.n}">`
  + `<input class="cpf-de" inputmode="numeric" value="${c.derniere}" aria-label="Dernière page du carnet ${c.n}"><input class="cpf-li" inputmode="numeric" value="${c.lignes}" aria-label="Lignes par page du carnet ${c.n}"></div>`;
export function ecranPapier() {
  const cfg = cfgPapier(), e = cfg.enCours || {};
  const vols = etat.vols.filter(v => !estSimulation(v)).slice(0, 400); // les plus récents d'abord
  const c = ouvrirOutil('Format Carnet Papier', `
    <p class="hint" style="font-size:15px">Une ligne par carnet : n°, première page, dernière page, lignes par page. Un vol = une ligne (une séance de simulateur aussi).</p>
    <div class="sec"><div class="cpf-r cpf-t"><span>Carnet</span><span>1re page</span><span>Dernière</span><span>Lignes</span></div>
      <div id="cpf-l">${[...cfg.carnets].sort((a, b) => a.n - b.n).map(htmlCarnet).join('')}</div>
      <button type="button" class="linkbtn" id="cpf-add">+ Ajouter un carnet</button></div>
    <div class="sec"><h3>Page en cours</h3>
      <div class="cpf-ec"><div class="field"><label for="cpf-c">Carnet</label><input id="cpf-c" inputmode="numeric" value="${esc(e.carnet ?? '')}"></div>
        <div class="field"><label for="cpf-p">Page (double page)</label><div class="cpf-dp"><input id="cpf-p" inputmode="numeric" value="${esc(e.page ?? '')}"><span id="cpf-pd">${e.page ? '-' + (Number(e.page) + 1) : ''}</span></div></div></div>
      <div class="field"><label for="cpf-v">Premier vol de cette page</label><select id="cpf-v"><option value="">— choisir un vol —</option>
        ${vols.map(v => `<option value="${esc(v.id)}"${v.id === e.volId ? ' selected' : ''}>${esc(ligneVol(v))}</option>`).join('')}</select></div>
      <p class="hint">Point de départ des numéros de page (carnet · page · ligne sur l'accueil et dans la fiche du vol), tant que les repères du passé ne sont pas importés.</p></div>
    <p class="err" id="cpf-err"></p>
    <button type="button" class="bigbtn" id="cpf-ok">Enregistrer</button>
    <div class="sec"><h3>Repères du passé</h3>
      <p class="hint">${cfg.reperes.length ? `${cfg.reperes.length} début${cfg.reperes.length > 1 ? 's' : ''} de page importé${cfg.reperes.length > 1 ? 's' : ''} (carnet${new Set(cfg.reperes.map(x => x.carnet)).size > 1 ? 's' : ''} ${[...new Set(cfg.reperes.map(x => x.carnet))].sort((a, b) => a - b).join(', ')}).` : 'Aucun repère importé.'} Le fichier reste sur ce téléphone : seul le résultat va dans tes réglages (synchronisés).</p>
      <button type="button" class="bigbtn second" id="cpf-imp">Importer des repères</button>
      <input type="file" id="cpf-fichier" accept=".json,application/json" hidden></div>`);
  // v0.81 (R213) : « Page 42 » = double page 42-43 ; une page impaire est ramenée à la gauche (43 -> 42)
  const majDp = () => { const n = entier($('#cpf-p').value), cn = entier($('#cpf-c').value) || 1; $('#cpf-pd').textContent = n ? `= page ${texteDoublePage(pageGauche(n, formatCarnet(cfgPapier(), cn).premiere))}` : ''; };
  c.querySelector('#cpf-p').addEventListener('input', majDp); c.querySelector('#cpf-c').addEventListener('input', majDp); majDp();
  // v0.81 (R214) : importer les repères du passé (fichier JSON privé, lu ici seulement)
  c.querySelector('#cpf-imp').addEventListener('click', () => c.querySelector('#cpf-fichier').click());
  c.querySelector('#cpf-fichier').addEventListener('change', async ev => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return;
    let json;
    try { json = JSON.parse(await f.text()); } catch { $('#cpf-err').textContent = 'Fichier illisible : ce n\'est pas un fichier JSON.'; return; }
    const a = analyserReperes(json, volsReels(etat.vols), etat.avions);
    if (a.erreur) { $('#cpf-err').textContent = a.erreur; return; }
    ecranImport(a);
  });
  c.querySelector('#cpf-add').addEventListener('click', () => {
    const l = [...c.querySelectorAll('#cpf-l .cpf-r')], d = l.at(-1);
    const f = d ? { n: (entier(d.querySelector('.cpf-n').value) || l.length) + 1, premiere: d.querySelector('.cpf-pr').value, derniere: d.querySelector('.cpf-de').value, lignes: d.querySelector('.cpf-li').value }
      : { n: 1, premiere: 12, derniere: 159, lignes: 12 };
    c.querySelector('#cpf-l').insertAdjacentHTML('beforeend', htmlCarnet(f));
  });
  c.querySelector('#cpf-ok').addEventListener('click', async () => {
    const err = m => { $('#cpf-err').textContent = m; };
    const carnets = [];
    for (const r of c.querySelectorAll('#cpf-l .cpf-r')) {
      const x = { n: entier(r.querySelector('.cpf-n').value), premiere: entier(r.querySelector('.cpf-pr').value), derniere: entier(r.querySelector('.cpf-de').value), lignes: entier(r.querySelector('.cpf-li').value) };
      if (Object.values(x).some(v => v === null)) return err('Chaque carnet : des nombres entiers (ex. 5, 12, 159, 12).');
      if (x.derniere < x.premiere) return err(`Carnet ${x.n} : la dernière page doit être après la première.`);
      if (carnets.some(y => y.n === x.n)) return err(`Le carnet ${x.n} est écrit deux fois.`);
      carnets.push(x);
    }
    if (!carnets.length) return err('Il faut au moins un carnet.');
    const volId = $('#cpf-v').value, carnet = entier($('#cpf-c').value), page = entier($('#cpf-p').value);
    if (volId && (!carnet || !page)) return err('Page en cours : indique le n° du carnet et le n° de la page.');
    const enCours = volId ? { carnet, page: pageGauche(page, (carnets.find(x => x.n === carnet) || formatCarnet({ carnets }, carnet)).premiere), volId } : null;
    if (await enregistrerPapier({ ...cfg, carnets: carnets.sort((a, b) => a.n - b.n), enCours }) === false) return;
    toast('Format du carnet papier enregistré');
    $('#ou-x').click();
  });
}
// Résumé avant d'appliquer : rien n'est changé tant qu'on ne touche pas « Importer »
function ecranImport(a) {
  const trouves = a.reports.length + a.identiques.length;
  const c = ouvrirOutil('Importer des repères', `
    <div class="sec" id="ri-res"><p class="ri-n"><b>${a.pages.length}</b> page${a.pages.length > 1 ? 's' : ''} trouvée${a.pages.length > 1 ? 's' : ''}, <b>${trouves}</b> report${trouves > 1 ? 's' : ''} tardif${trouves > 1 ? 's' : ''} trouvé${trouves > 1 ? 's' : ''}, <b>${a.nonTrouves.length}</b> non trouvé${a.nonTrouves.length > 1 ? 's' : ''}</p>
      ${a.pages.some(p => p.simuAbsente) ? `<p class="hint">${a.pages.filter(p => p.simuAbsente).length} page(s) commencent par une séance de simulateur absente de l'appli : elles commencent au vol suivant.</p>` : ''}
      ${a.identiques.length ? `<p class="hint">${a.identiques.length} vol(s) déjà marqué(s) « écrit après » à l'identique : gardé(s).</p>` : ''}
      ${a.enCours ? `<p class="hint">Page en cours : carnet ${a.enCours.carnet}, page ${texteDoublePage(a.enCours.page)}.</p>` : ''}</div>
    ${a.conflits.length ? `<div class="sec"><h3>Déjà marqués autrement (non modifiés)</h3><ul class="ri-l" id="ri-conf">${a.conflits.map(x => `<li>${esc(dateFr(x.date))}</li>`).join('')}</ul></div>` : ''}
    ${a.nonTrouves.length ? `<div class="sec"><h3>Non trouvés</h3><ul class="ri-l" id="ri-nt">${a.nonTrouves.map(x => `<li><b>${esc(x.date && x.date !== '?' ? dateFr(x.date) : '?')}</b> · ${esc(x.quoi)}${x.indice ? ` · <i>${esc(x.indice)}</i>` : ''}</li>`).join('')}</ul></div>` : ''}
    <div class="row2"><button type="button" class="ghost annuler" id="ri-no">Annuler</button><button type="button" class="ghost primary vert" id="ri-ok">Importer</button></div>`);
  c.querySelector('#ri-no').addEventListener('click', () => ecranPapier());
  c.querySelector('#ri-ok').addEventListener('click', async () => {
    if (await enregistrerPapier(appliquerReperes(cfgPapier(), a)) === false) return;
    const t0 = Date.now(), parId = new Map(etat.vols.map(v => [v.id, v]));
    const vols = a.reports.map((r, i) => ({ ...parId.get(r.volId), papierApres: { id: r.apres, le: new Date(t0 + i).toISOString() } })).filter(v => v.id);
    if (vols.length) await enregistrerVolsFrais(vols);
    toast(`Repères importés : ${a.pages.length} page${a.pages.length > 1 ? 's' : ''}, ${vols.length} report${vols.length > 1 ? 's' : ''} tardif${vols.length > 1 ? 's' : ''}`);
    ecranPapier();
  });
}
export function initPapier() { $('#pl-papier').addEventListener('click', ecranPapier); }

// ---------- v1.06 (R260) : totaux de bas de page du carnet papier (bulle « Fin page » / « Fin carnet » de l'accueil) ----------
// Lecture seule : rien n'est enregistré. Même tableau pour toutes les bulles ; « Fin carnet » = dernière page de ce carnet.
import { totauxDePage, casesTemps } from '../totaux-papier.js';
import { dixiemesAvion } from '../vols-groupes.js';
const LIGNES_TP = [['TOTAL DE LA PAGE', 'Total this page'], ['TOTAL DES PAGES PRÉCÉDENTES', 'Total from previous pages'], ['TOTAL TEMPS', 'Total time']];
const nb = n => (n ? String(n) : '');
// Une case de temps coupée en deux : heures | dixièmes (ou minutes)
const tps = (c, k, rs = '') => `<td class="tp-h" data-k="${k}"${rs}>${c[0]}</td><td class="tp-m" data-k="${k}"${rs}>${c[1]}</td>`;
export function htmlTotauxPage(r) {
  const { page, precedentes } = r.totaux, dx = r.dixiemes;
  const col = k => casesTemps(page[k], precedentes[k], dx);
  const seMe = casesTemps(page.se + page.me, precedentes.se + precedentes.me, dx);
  const c = Object.fromEntries(['se', 'me', 'mp', 'total', 'nuit', 'ifr', 'cdb', 'copi', 'dc', 'inst', 'sim'].map(k => [k, col(k)]));
  const n = k => [page[k], precedentes[k], page[k] + precedentes[k]];
  const att = { j: n('attJour'), n: n('attNuit'), a: n('approches') };
  const rs = ' rowspan="2"';
  let g = `<table class="tp-t tp-g" data-cote="gauche"><thead><tr><th rowspan="2"></th><th colspan="4">5 · MONO-PILOTE</th><th colspan="2" rowspan="2">5 · MULTI-PILOTE</th>`
    + `<th colspan="2" rowspan="2">6 · TEMPS TOTAL</th><th colspan="2">8 · ATT.</th><th rowspan="2">9 · APP. IFR</th></tr>`
    + `<tr><th colspan="2">SE</th><th colspan="2">ME</th><th>JOUR</th><th>NUIT</th></tr></thead><tbody>`;
  LIGNES_TP.forEach(([fr, en], i) => {
    g += `<tr data-l="${i}"><td class="tp-lab"${rs}>${fr}<br><i>${en}</i></td>${tps(c.se[i], 'se')}${tps(c.me[i], 'me')}${tps(c.mp[i], 'mp', rs)}${tps(c.total[i], 'total', rs)}`
      + `<td class="tp-n" data-k="attJour"${rs}>${nb(att.j[i])}</td><td class="tp-n" data-k="attNuit"${rs}>${nb(att.n[i])}</td><td class="tp-n" data-k="approches"${rs}>${nb(att.a[i])}</td></tr>`
      + `<tr class="tp-seme" data-l="${i}"><td colspan="2" class="tp-se">SE + ME</td>${tps(seMe[i], 'seme')}</tr>`;
  });
  g += '</tbody></table>';
  let d = `<table class="tp-t tp-d" data-cote="droite"><thead><tr><th colspan="4">10 · CONDITIONS</th><th colspan="8">11 · FONCTION</th><th colspan="2">12 · SIMU</th></tr>`
    + `<tr><th colspan="2">NUIT</th><th colspan="2">IFR</th><th colspan="2">CDB</th><th colspan="2">COPI</th><th colspan="2">DC</th><th colspan="2">INSTR</th><th colspan="2">DURÉE</th></tr></thead><tbody>`;
  for (let i = 0; i < 3; i++) d += `<tr data-l="${i}">${['nuit', 'ifr', 'cdb', 'copi', 'dc', 'inst', 'sim'].map(k => tps(c[k][i], k)).join('')}</tr>`;
  d += `<tr><td colspan="14" class="tp-cert">Je certifie que les informations de ce carnet sont exactes.<br>I certify that the entries in this log are true.<span>Signature du pilote · Pilot's Signature</span></td></tr></tbody></table>`;
  return `<div class="tp-pages"><section class="tp-p"><h4>Page de gauche</h4><div class="tp-scroll">${g}</div></section>`
    + `<section class="tp-p"><h4>Page de droite</h4><div class="tp-scroll">${d}</div></section></div>`;
}
export function ouvrirTotauxPage(finId) {
  const pg = paginationActuelle(), f = pg.fin.get(finId);
  if (!f) return;
  const parType = reglage('dixiemesTypes');
  const r = totauxDePage(pg.ordre, pg.pos, finId, etat.avions, { estDixiemes: v => dixiemesAvion(etat.avions.get(v.avionId), parType) });
  if (!r) return;
  $('#tp-t').textContent = `Totaux · page ${texteDoublePage(r.page)} · carnet ${r.carnet}`;
  $('#tp-sub').textContent = `Bas de page du carnet papier. Heures | ${r.dixiemes ? 'dixièmes' : 'minutes'}, comme tu les écris.`;
  $('#tp-c').innerHTML = htmlTotauxPage(r);
  $('#tp-modal').dataset.dixiemes = String(r.dixiemes);
  $('#tp-modal').hidden = false;
  $('#tp-x').focus();
}
$('#tp-x') && $('#tp-x').addEventListener('click', () => { $('#tp-modal').hidden = true; });
