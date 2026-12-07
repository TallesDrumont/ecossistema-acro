/* =====================================================================
   RITMO COMERCIAL — faturamento semanal (aba "Visão Semanal do Setor"
   do Mapaecossistema), como no portal v168.
   • Cada vendedor vê o seu; administradores veem todos.
   • O consolidado do setor (Thiago Abreu) também aparece para quem tem a
     visão ampla "setor" (Thiago, Silvio e Talles).
   • A importação usa o ano informado e o Mês de cada linha; a chave é
     vendedor + ano + mês + semana (inclusões e atualizações na prévia).
   • É a fonte do faturamento acumulado e da meta da Análise Mensal.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { resolverNome } from '../comum.js';
import { esc, norm, brl, brlCurto, pct, num, paraNumero, nomeMes, lerExcel, modal, opcoes, toast, erro, MESES } from '../util.js';
import { ICONES } from '../catalogo.js';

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
  if (ctx.aprendiz) { el.innerHTML = ''; return; } // aprendizes não veem valores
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
        <td class="num" data-label="% mensal">${x.metaMensal > 0 ? pct((x.acumMes / x.metaMensal) * 100, 1) : 'Sem meta'}</td><td class="num" data-label="Acum. trimestre">${brl(x.acumTri)}</td>
        <td class="num" data-label="% trimestral">${x.metaTrimestral > 0 ? pct((x.acumTri / x.metaTrimestral) * 100, 1) : 'Sem meta'}</td><td class="num" data-label="Previsibilidade">${brl(x.previsibilidade)}</td>
        <td data-label="Situação"><span class="badge ${c}">${t}</span></td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="empty">Nenhum registro para os filtros selecionados. Períodos sem dados importados não são preenchidos automaticamente.</p>';
    el.querySelectorAll('tr[data-i]').forEach((tr) => (tr.onclick = () => detalhe(l[Number(tr.dataset.i)])));
  };
  el.innerHTML = `<div class="card"><div class="card-head"><div><div class="eyebrow">Ritmo Comercial</div><h3>Faturamento semanal</h3>
      <p class="small muted">Histórico por vendedor, mês e semana. ${esc(CONFIG.CONSOLIDADO_SETOR)} representa o consolidado oficial do setor. Selecione uma linha para consultar os indicadores daquela semana.</p></div>
      <div class="row no-print"><select class="input" id="rref" aria-label="Mês">${opcoes(refs.map((r) => [r, nomeMes(r)]), ref, refs.length ? undefined : 'Sem dados')}</select>
      ${ctx.gestao ? `<button class="btn sm" id="rimp">${ICONES.upload} Atualizar Ritmo Comercial</button>` : ''}</div></div><div id="rt"></div></div>`;
  el.querySelector('#rref').onchange = (e) => { ref = e.target.value; desenhar(); };
  el.querySelector('#rimp')?.addEventListener('click', () => importarRitmo(ctx, () => painelRitmo(el, ctx, { compacto })));
  desenhar();
}

function detalhe(x) {
  const [t, c] = statusRitmo(x);
  const linha = (rot, v) => `<div class="kpi"><div class="lbl">${rot}</div><div class="val" style="font-size:1.1rem">${v}</div></div>`;
  modal({
    titulo: `${x.vendedor} · ${nomeMes(x.referencia)} · semana ${x.semana}`, largo: true,
    corpo: `<p><span class="badge ${c}">${t}</span></p><div class="grid grid-3">
      ${linha('Faturamento semanal', brl(x.semanal))}${linha('Acumulado do mês', brl(x.acumMes))}${linha('Meta mensal', brl(x.metaMensal))}
      ${linha('% da meta mensal', x.metaMensal > 0 ? pct((x.acumMes / x.metaMensal) * 100, 1) : 'Sem meta')}${linha('Acumulado do trimestre', brl(x.acumTri))}${linha('Meta trimestral', x.metaTrimestral > 0 ? brl(x.metaTrimestral) : 'Sem meta')}
      ${linha('Previsibilidade', brl(x.previsibilidade))}${linha('Passivo', brl(x.passivo))}${linha('Meta total', brl(x.metaTotal))}</div>`,
  });
}

// --------------------------------------------------------------------- importação
const CAMPOS = {
  mes: ['mes'], semana: ['semana'], semanal: ['faturamento semanal'], acumMes: ['faturamento acumulado (mes)'],
  acumTri: ['faturamento acumulado (trimestre)'], previsibilidade: ['previsibilidade'], metaTrimestral: ['meta trimestral'],
  metaMensal: ['meta mensal'], passivo: ['passivo'], metaTotal: ['meta total', 'meta total mensal'], ano: ['ano'],
};
const OBRIGATORIOS = ['mes', 'semana', 'semanal', 'acumMes', 'acumTri', 'previsibilidade', 'metaTrimestral', 'metaMensal'];

export function importarRitmo(ctx, aoConcluir) {
  const m = modal({
    titulo: 'Atualizar Ritmo Comercial', largo: true,
    corpo: `<p class="muted">Anexe o Mapaecossistema atualizado para distribuir os dados da aba <strong>Visão Semanal do Setor</strong> aos perfis dos vendedores. O mês vem da coluna Mês de cada linha; informe o ano de referência.</p>
      <form id="f" class="form-grid"><label class="field"><span>Ano de referência</span><input class="input" type="number" name="ano" min="2024" max="2100" value="${new Date().getFullYear()}" required></label>
      <label class="field"><span>Planilha (.xlsx)</span><input class="input" type="file" name="arq" accept=".xlsx,.xls,.xlsm" required></label></form><div id="prev"></div>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn secondary" data-gerar>Gerar prévia</button><button class="btn" data-ok disabled>Confirmar importação</button>',
  });
  const f = m.el.querySelector('#f'), prev = m.el.querySelector('#prev'), ok = m.el.querySelector('[data-ok]');
  let pronto = null;
  f.onchange = () => { ok.disabled = true; };
  m.el.querySelector('[data-gerar]').onclick = async () => {
    try {
      if (!f.reportValidity()) return;
      const anoPadrao = Number(f.ano.value);
      const { abas, nomes } = await lerExcel(f.arq.files[0]);
      const nome = nomes.find((n) => norm(n) === 'VISAO SEMANAL DO SETOR');
      if (!nome) throw new Error('A planilha deve conter a aba Visão Semanal do Setor.');
      const linhas = abas[nome];
      const hi = linhas.findIndex((r) => r.some((v) => ['REPRESENTANTE', 'VENDEDOR'].includes(norm(v))) && r.some((v) => norm(v) === 'SEMANA'));
      if (hi < 0) throw new Error('Cabeçalhos de vendedor e semana não encontrados.');
      const cab = linhas[hi].map((v) => norm(v).toLowerCase());
      const col = {};
      for (const [k, rots] of Object.entries(CAMPOS)) {
        let i = cab.findIndex((h) => rots.includes(h));
        if (i < 0) i = cab.findIndex((h) => rots.some((r) => h.startsWith(r))); // "Previsibilidade Dezembro" → Previsibilidade
        col[k] = i;
      }
      const faltam = OBRIGATORIOS.filter((k) => col[k] < 0);
      if (faltam.length) throw new Error(`Colunas ausentes: ${faltam.join(', ')}.`);
      const cv = cab.findIndex((h) => ['representante', 'vendedor'].includes(h));
      const erros = [], avisos = [], novos = [];
      for (let i = hi + 1; i < linhas.length; i++) {
        const r = linhas[i];
        if (!r || r.every((v) => v === null || String(v).trim() === '') || /^(TOTAL|SUBTOTAL)/.test(norm(r[cv]))) continue;
        try {
          const vendedor = resolverNome(r[cv], ctx.perfis);
          if (!vendedor) throw new Error(`vendedor "${r[cv]}" não reconhecido; revise o nome cadastrado`);
          const mv = norm(r[col.mes]);
          const mes = /^\d{1,2}$/.test(mv) ? Number(mv) : MESES.findIndex((x) => norm(x) === mv || norm(x).slice(0, 3) === mv) + 1;
          const semana = paraNumero(r[col.semana]);
          const ano = col.ano >= 0 && r[col.ano] ? Number(r[col.ano]) : anoPadrao;
          if (!(mes >= 1 && mes <= 12) || !Number.isInteger(semana) || semana < 1 || semana > 6) throw new Error('período inválido');
          const vals = {};
          for (const k of ['semanal', 'acumMes', 'acumTri', 'previsibilidade', 'metaTrimestral', 'metaMensal']) {
            const n = paraNumero(r[col[k]]);
            if (n === null) { avisos.push(`${vendedor}, semana ${semana}: "${linhas[hi][col[k]]}" vazio ou inválido; considerado zero.`); vals[k] = 0; } else vals[k] = n;
          }
          if (vals.metaTrimestral === 0) avisos.push(`${vendedor}: meta trimestral zero; percentual exibido como Sem meta.`);
          novos.push({ vendedor, referencia: `${ano}-${String(mes).padStart(2, '0')}`, semana, ...vals,
            passivo: col.passivo >= 0 ? paraNumero(r[col.passivo]) : null, metaTotal: col.metaTotal >= 0 ? paraNumero(r[col.metaTotal]) : null });
        } catch (e) { erros.push(`Linha ${i + 1}: ${e.message}.`); }
      }
      const chave = (x) => `${x.vendedor}|${x.referencia}|${x.semana}`;
      const rep = novos.filter((x, i) => novos.findIndex((y) => chave(y) === chave(x)) !== i);
      rep.forEach((x) => erros.push(`${x.vendedor}: período repetido ${nomeMes(x.referencia)}, semana ${x.semana}; registro rejeitado.`));
      const validos = novos.filter((x) => !rep.some((y) => chave(y) === chave(x)));
      const atuais = await linhasRitmo();
      const mapa = new Map(atuais.map((x) => [chave(x), x]));
      let inc = 0, atu = 0, igual = 0;
      for (const x of validos) { const a = mapa.get(chave(x)); if (!a) inc++; else if (['semanal', 'acumMes', 'acumTri', 'previsibilidade', 'metaMensal', 'metaTrimestral'].some((k) => a[k] !== x[k])) atu++; else igual++; }
      pronto = { validos, atuais, arquivo: f.arq.files[0].name };
      ok.disabled = !validos.length;
      prev.innerHTML = (erros.length ? `<div class="alert danger"><strong>Linhas rejeitadas:</strong><br>${erros.slice(0, 12).map(esc).join('<br>')}</div>` : '')
        + (avisos.length ? `<div class="alert warn">${[...new Set(avisos)].slice(0, 12).map(esc).join('<br>')}</div>` : '')
        + `<div class="alert info">${validos.length} linhas válidas · <strong>${inc} inclusões</strong>, <strong>${atu} atualizações</strong>, ${igual} sem alteração. Meses: ${[...new Set(validos.map((x) => nomeMes(x.referencia)))].join(', ')}.</div>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th>Mês</th><th class="num">Semana</th><th class="num">Acumulado</th><th class="num">Meta mensal</th><th class="num">Previsibilidade</th></tr></thead><tbody>
        ${validos.map((x) => `<tr><td>${esc(x.vendedor)}</td><td>${nomeMes(x.referencia)}</td><td class="num">${x.semana}</td><td class="num">${brlCurto(x.acumMes)}</td><td class="num">${brlCurto(x.metaMensal)}</td><td class="num">${brlCurto(x.previsibilidade)}</td></tr>`).join('')}</tbody></table></div>`;
    } catch (e) { prev.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  };
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = 'Gravando…';
    try {
      const { validos, atuais, arquivo } = pronto;
      for (const ref of [...new Set(validos.map((x) => x.referencia))]) {
        const grupos = {};
        for (const a of atuais.filter((x) => x.referencia === ref)) (grupos[a.vendedor] ||= new Map()).set(a.semana, a);
        for (const n of validos.filter((x) => x.referencia === ref)) (grupos[n.vendedor] ||= new Map()).set(n.semana, n);
        await db.substituirBase('analise', 'semanal', ref, Object.entries(grupos).map(([responsavel, mp]) => ({
          responsavel, linhas: [...mp.values()].map(({ vendedor, referencia, ...l }) => l).sort((a, b) => a.semana - b.semana),
        })), arquivo);
      }
      toast('Ritmo Comercial atualizado.'); m.fechar(); aoConcluir();
    } catch (e) { erro(e, 'Falha na importação.'); ok.disabled = false; ok.textContent = 'Confirmar importação'; }
  };
}
