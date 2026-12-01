// v0.80 (R211 / R212) : carnet papier pour les écrans : réglage partagé « carnetPapier », numéros de carnet / page / ligne des vols
// (calculés à la demande, gardés tant que ni les vols ni le réglage ne changent).
import { etat, reglage, enregistrerReglage } from '../etat.js';
import { volsReels } from '../modele.js';
import { ordrePapier, pagination, configPapier, CLE_CARNET_PAPIER } from '../papier.js';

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
export const texteLigne = p => `Carnet ${p.carnet} · page ${p.page} · ligne ${p.ligne}`;

// ---------- Plus › Format Carnet Papier (R212) ----------
import { $, esc, toast, ouvrirOutil } from './commun.js';
import { dateFr, heureH } from '../temps.js';
import { estSimulation } from '../modele.js';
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
        <div class="field"><label for="cpf-p">Page</label><input id="cpf-p" inputmode="numeric" value="${esc(e.page ?? '')}"></div></div>
      <div class="field"><label for="cpf-v">Premier vol de cette page</label><select id="cpf-v"><option value="">— choisir un vol —</option>
        ${vols.map(v => `<option value="${esc(v.id)}"${v.id === e.volId ? ' selected' : ''}>${esc(ligneVol(v))}</option>`).join('')}</select></div>
      <p class="hint">Point de départ des numéros de page (carnet · page · ligne sur l'accueil et dans la fiche du vol), tant que les repères du passé ne sont pas importés.</p></div>
    <p class="err" id="cpf-err"></p>
    <button type="button" class="bigbtn" id="cpf-ok">Enregistrer</button>`);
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
    const enCours = volId ? { carnet, page, volId } : null;
    if (await enregistrerPapier({ ...cfg, carnets: carnets.sort((a, b) => a.n - b.n), enCours }) === false) return;
    toast('Format du carnet papier enregistré');
    $('#ou-x').click();
  });
}
export function initPapier() { $('#pl-papier').addEventListener('click', ecranPapier); }
