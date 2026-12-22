/* =====================================================================
   RITMO COMERCIAL — faturamento semanal (aba "Visão Semanal do Setor"
   do Mapaecossistema), como no portal v168.
   • Cada vendedor vê o seu; administradores veem todos.
   • O consolidado do setor (Thiago Abreu) também aparece para quem tem a
     visão ampla "setor" (Thiago, Silvio e Talles).
   • A atualização vem do Mapaecossistema (modulos/mapa.js), junto com os
     indicadores do mês; a chave é vendedor + ano + mês + semana.
   • É a fonte do faturamento acumulado e da meta da Análise Mensal.
   • Acumulado e meta trimestrais só valem a partir de CONFIG.TRIMESTRE_INICIO.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { resolverNome } from '../comum.js';
import { esc, brl, brlCurto, pct, num, nomeMes, modal, opcoes } from '../util.js';
import { ICONES } from '../catalogo.js';

const triValido = (ref) => String(ref || '') >= (CONFIG.TRIMESTRE_INICIO || '0000-00');
const TRI_INFO = `Trimestre vale a partir de ${nomeMes(CONFIG.TRIMESTRE_INICIO || '2027-01')}`;
const acumTri = (x) => (triValido(x.referencia) ? brl(x.acumTri) : '—');
const pctTri = (x) => (!triValido(x.referencia) ? `<span class="muted" title="${TRI_INFO}">—</span>` : x.metaTrimestral > 0 ? pct((x.acumTri / x.metaTrimestral) * 100, 1) : 'Sem meta');

/** Status da semana: Meta atingida / Abaixo da meta / Sem meta. */
export const statusRitmo = (l) => (l.metaMensal > 0 ? (l.acumMes / l.metaMensal >= 1 ? ['Meta atingida', 'ok'] : ['Abaixo da meta', 'warn']) : ['Sem meta', '']);

/** Linhas do Ritmo visíveis ao perfil (o banco já filtra; aqui só achatamos). */
export async function linhasRitmo(referencia) {
  const bases = await db.bases('analise', { tipo: 'semanal', ...(referencia ? { referencia } : {}) });
  return bases.flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: b.responsavel, referencia: b.referencia })));
}

/** Última semana importada de um vendedor em um mês (fonte do acumulado e da meta). */
export function ultimaSemana(linhas, vendedor, referencia) {
  return linhas.filter((l) => l.vendedor === vendedor && l.referencia === referencia).sort((a, b) => b.semana - a.semana)[0] || null;
}

/** Painel do Ritmo Comercial (início e Análise Mensal). */
export async function painelRitmo(el, ctx, { compacto = false } = {}) {
  if (ctx.aprendiz) { el.innerHTML = ''; return []; } // aprendizes não veem valores
  const todas = await linhasRitmo();
  const refs = [...new Set(todas.map((l) => l.referencia))].sort().reverse();
  let ref = refs[0] || '';
  const desenhar = () => {
    let l = todas.filter((x) => x.referencia === ref);
    l.sort((a, b) => (a.vendedor === CONFIG.CONSOLIDADO_SETOR ? -1 : b.vendedor === CONFIG.CONSOLIDADO_SETOR ? 1 : a.vendedor.localeCompare(b.vendedor)) || b.semana - a.semana);
    if (compacto) { // no início: só a última semana de cada vendedor
      const vistos = new Set(); l = l.filter((x) => !vistos.has(x.vendedor) && vistos.add(x.vendedor));
    }
    el.querySelector('#rt').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
      <th>Vendedor</th><th class="num">Semana</th><th class="num">Faturamento semanal</th><th class="num">Acumulado (mês)</th><th class="num">% meta mensal</th>
      <th class="num">Acumulado (trimestre)</th><th class="num">% meta trimestral</th><th class="num">Previsibilidade</th><th>Situação</th></tr></thead><tbody>
      ${l.map((x, i) => { const [t, c] = statusRitmo(x); return `<tr class="clickable" data-i="${i}"><td data-label="Vendedor">${esc(x.vendedor)}${x.vendedor === CONFIG.CONSOLIDADO_SETOR ? ' <span class="badge lime">consolidado do setor</span>' : ''}</td>
        <td class="num" data-label="Semana">${num(x.semana)}</td><td class="num" data-label="Semanal">${brl(x.semanal)}</td><td class="num" data-label="Acum. mês">${brl(x.acumMes)}</td>
        <td class="num" data-label="% mensal">${x.metaMensal > 0 ? pct((x.acumMes / x.metaMensal) * 100, 1) : 'Sem meta'}</td><td class="num" data-label="Acum. trimestre">${acumTri(x)}</td>
        <td class="num" data-label="% trimestral">${pctTri(x)}</td><td class="num" data-label="Previsibilidade">${brl(x.previsibilidade)}</td>
        <td data-label="Situação"><span class="badge ${c}">${t}</span></td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="empty">Nenhum registro para os filtros selecionados. Períodos sem dados importados não são preenchidos automaticamente.</p>';
    el.querySelectorAll('tr[data-i]').forEach((tr) => (tr.onclick = () => detalhe(l[Number(tr.dataset.i)])));
  };
  el.innerHTML = `<div class="card"><div class="card-head"><div><div class="eyebrow">Ritmo Comercial</div><h3>Faturamento semanal</h3>
      <p class="small muted">Histórico por vendedor, mês e semana. ${esc(CONFIG.CONSOLIDADO_SETOR)} representa o consolidado oficial do setor. Selecione uma linha para consultar os indicadores daquela semana.</p></div>
      <div class="row no-print"><select class="input" id="rref" aria-label="Mês">${opcoes(refs.map((r) => [r, nomeMes(r)]), ref, refs.length ? undefined : 'Sem dados')}</select>
      ${ctx.responsavelDados ? `<a class="btn sm" id="rimp" href="#/dados">${ICONES.upload} Atualização de Dados</a>` : ''}</div></div><div id="rt"></div></div>`;
  el.querySelector('#rref').onchange = (e) => { ref = e.target.value; desenhar(); };
  desenhar();
  return todas;
}

/** Meta do mês na faixa de boas-vindas: a mesma linha do Ritmo que o perfil já vê no fim da página
 *  (consolidado do setor para quem tem essa visão; a própria meta para os demais). */
export function metaNoTopo(el, ctx, linhas = []) {
  if (!el || ctx.aprendiz || !linhas.length) return;
  const ref = linhas.map((l) => l.referencia).sort().pop();
  const x = ultimaSemana(linhas, CONFIG.CONSOLIDADO_SETOR, ref) || ultimaSemana(linhas, ctx.perfil.nome, ref);
  if (!x || !(x.metaMensal > 0)) return;
  const p = (x.acumMes / x.metaMensal) * 100;
  el.innerHTML = `<div class="meta-lbl">Meta de ${nomeMes(ref)}${x.vendedor === CONFIG.CONSOLIDADO_SETOR ? ' · consolidado do setor' : ''}</div>
    <div class="meta-num">${pct(p, 1)}</div>
    <div class="progress" aria-label="Meta do mês"><div style="width:${Math.max(0, Math.min(100, p))}%"></div></div>
    <div class="meta-lbl">${brlCurto(x.acumMes)} de ${brlCurto(x.metaMensal)}</div>`;
}

function detalhe(x) {
  const [t, c] = statusRitmo(x);
  const linha = (rot, v) => `<div class="kpi"><div class="lbl">${rot}</div><div class="val" style="font-size:1.1rem">${v}</div></div>`;
  modal({
    titulo: `${x.vendedor} · ${nomeMes(x.referencia)} · semana ${x.semana}`, largo: true,
    corpo: `<p><span class="badge ${c}">${t}</span></p><div class="grid grid-3">
      ${linha('Faturamento semanal', brl(x.semanal))}${linha('Acumulado do mês', brl(x.acumMes))}${linha('Meta mensal', brl(x.metaMensal))}
      ${linha('% da meta mensal', x.metaMensal > 0 ? pct((x.acumMes / x.metaMensal) * 100, 1) : 'Sem meta')}${linha('Acumulado do trimestre', triValido(x.referencia) ? brl(x.acumTri) : TRI_INFO)}${linha('Meta trimestral', !triValido(x.referencia) ? '—' : x.metaTrimestral > 0 ? brl(x.metaTrimestral) : 'Sem meta')}
      ${linha('Previsibilidade', brl(x.previsibilidade))}${linha('Passivo', brl(x.passivo))}${linha('Meta total', brl(x.metaTotal))}</div>`,
  });
}
