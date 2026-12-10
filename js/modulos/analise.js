/* =====================================================================
   ANÁLISE MENSAL — acompanhamento da carteira, indicadores e planos de ação.
   Regras do portal v168 (lib/monthly-goals.ts e monthly-performance.ts):
   • Faturamento registrado e meta do mês = última semana importada do
     Ritmo Comercial (aba Visão Semanal do Setor) naquele mês.
   • Ticket médio, taxa de conversão e projeção vêm da aba "Análise
     Mensal" do Mapaecossistema (importada por mês de referência).
   • A projeção exibida (e usada no PDF) é a Previsão de Faturamento
     registrada pelo vendedor; sem ela, a projeção da planilha.
   • Visitas contadas no mês (até hoje); planos 5W2H ligados ao cliente;
     histórico mensal consolidado por vendedor.
   • Jovem Aprendiz: vê carteiras e planos de ação, sem valores.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho, abrirImportador, resolverNome, seletorVendedor, abrirHistorico, tabelaPrevia, vendedores } from '../comum.js';
import {
  esc, norm, brl, brlCurto, pct, num, paraNumero, nomeMes, mesAtual, MESES, lerExcel, hojeISO,
  modal, lerForm, toast, erro, confirmar, opcoes, debounce, paginar, barras, dataBR, dataHoraBR,
} from '../util.js';
import { ICONES } from '../catalogo.js';
import { painelRitmo, importarRitmo, linhasRitmo, ultimaSemana } from './ritmo.js';
import { importarCarteiraERP, indicadoresERP, erpDaConta, situacaoERP, exportarCarteira, FAIXAS, faixaDe, carregarQuarentena, verQuarentena, temIndicadorCliente } from './carteira.js';
import { importarPortalAntigo } from './carteira-antiga.js';

const ABAS = [['mes', 'Desempenho do mês'], ['semanal', 'Faturamento semanal'], ['carteira', 'Carteira de clientes'], ['planos', 'Planos de ação'], ['anual', 'Faturamento anual']];
const ABAS_APRENDIZ = ['carteira', 'planos'];
const estado = { aba: 'mes', ref: null, vendedor: null, paginaCart: 1 };
/** Vendedor a filtrar nas listas: o consolidado do setor e a visão geral mostram todas as carteiras. */
const filtroV = () => (estado.vendedor === CONFIG.CONSOLIDADO_SETOR ? null : estado.vendedor);

export async function render(el, ctx) {
  // Troca de usuário na mesma aba do navegador: recomeça a navegação da área.
  if (estado.usuario !== ctx.perfil.id) Object.assign(estado, { usuario: ctx.perfil.id, aba: 'mes', ref: null, vendedor: null, paginaCart: 1 });
  const ritmo = ctx.aprendiz ? [] : await linhasRitmo();
  const refsMensal = ctx.aprendiz ? [] : await db.referencias('analise', 'mensal');
  const refs = [...new Set([...refsMensal, ...ritmo.map((l) => l.referencia), mesAtual()])].sort().reverse();
  estado.ref ||= refs[0];
  const verTodos = ctx.veTudo('analise') || ctx.aprendiz;
  if (!verTodos) estado.vendedor = ctx.perfil.nome;
  else if (estado.vendedor === undefined || estado.vendedor === null) estado.vendedor = ctx.aprendiz ? '' : CONFIG.CONSOLIDADO_SETOR;
  const abas = ctx.aprendiz ? ABAS.filter(([id]) => ABAS_APRENDIZ.includes(id)) : ABAS;
  if (!abas.some(([id]) => id === estado.aba)) estado.aba = abas[0][0];

  el.innerHTML = cabecalho(CONFIG.FILIAL.toUpperCase(), 'Análise Mensal', 'Acompanhamento da carteira, indicadores e planos de ação.',
    `${ctx.aprendiz ? '' : `<button class="btn secondary" id="pdf">${ICONES.download} Gerar PDF</button>`}
     ${ctx.gestao ? `<button class="btn secondary" id="imp-ritmo">${ICONES.upload} Ritmo Comercial</button><button class="btn" id="imp-mes">${ICONES.upload} Importar Análise Mensal</button>` : ''}`) + `
    ${ctx.aprendiz ? '<div class="alert info">Perfil Jovem Aprendiz: carteiras e planos de ação dos vendedores, sem valores de faturamento. Você pode registrar planos 5W2H e marcar a conclusão.</div>' : ''}
    <div class="card no-print" style="margin-bottom:16px"><div class="toolbar" style="margin:0">
      ${ctx.aprendiz ? '' : `<label class="small"><strong>Mês da análise e do PDF</strong><br>
        <select class="input" id="ref">${opcoes(refs.map((r) => [r, nomeMes(r)]), estado.ref)}</select></label>`}
      ${verTodos ? `<label class="small"><strong>Base visualizada</strong><br>${seletorVendedor(ctx.perfis, estado.vendedor, { todos: 'Visão geral (todos)' })}</label>` : ''}
    </div></div>
    <div class="tabs no-print" role="tablist" aria-label="Áreas da análise mensal">${abas.map(([id, t]) => `<button role="tab" data-aba="${id}" class="${estado.aba === id ? 'active' : ''}">${t}</button>`).join('')}</div>
    <div id="painel"></div>`;

  el.querySelector('#ref')?.addEventListener('change', (e) => { estado.ref = e.target.value; desenharAba(); });
  el.querySelector('[data-vendedor]')?.addEventListener('change', (e) => { estado.vendedor = e.target.value || ''; estado.paginaCart = 1; desenharAba(); });
  el.querySelectorAll('[data-aba]').forEach((b) => (b.onclick = () => {
    estado.aba = b.dataset.aba; el.querySelectorAll('[data-aba]').forEach((x) => x.classList.toggle('active', x === b)); desenharAba();
  }));
  el.querySelector('#pdf')?.addEventListener('click', () => window.print());
  el.querySelector('#imp-mes')?.addEventListener('click', () => importarMensal(ctx, () => render(el, ctx)));
  el.querySelector('#imp-ritmo')?.addEventListener('click', () => importarRitmo(ctx, () => render(el, ctx)));

  const painel = el.querySelector('#painel');
  const desenharAba = async () => {
    painel.innerHTML = '<p class="muted">Carregando…</p>';
    try {
      const f = { mes: abaMes, semanal: (p, c) => painelRitmo(p, c), carteira: abaCarteira, planos: abaPlanos, anual: abaAnual }[estado.aba];
      await f(painel, ctx, desenharAba);
    } catch (e) { console.error(e); painel.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  };
  desenharAba();
}

// =====================================================================
// ABA 1 — DESEMPENHO DO MÊS
// =====================================================================
/** Junta, por vendedor e mês, os dados da Análise Mensal, do Ritmo e da previsão. */
async function indicadores() {
  const mensais = await db.bases('analise', { tipo: 'mensal' });
  const ritmo = await linhasRitmo();
  const previsoes = await db.registros('analise', { tipo: 'previsao' });
  const chaves = new Set([...mensais.map((b) => `${b.responsavel}|${b.referencia}`), ...ritmo.map((l) => `${l.vendedor}|${l.referencia}`)]);
  return [...chaves].map((k) => {
    const [vendedor, ref] = k.split('|');
    const m = mensais.find((b) => b.responsavel === vendedor && b.referencia === ref)?.linhas[0] || {};
    const sem = ultimaSemana(ritmo, vendedor, ref);
    const prev = previsoes.find((r) => r.responsavel === vendedor && r.dados.referencia === ref);
    return {
      vendedor, ref, previsaoReg: prev || null,
      faturamento: sem ? sem.acumMes : null, meta: sem ? sem.metaMensal : null, semana: sem?.semana ?? null,
      previsibilidade: sem?.previsibilidade ?? null, metaTotal: sem?.metaTotal ?? null, passivo: sem?.passivo ?? null,
      acumTri: sem?.acumTri ?? null, metaTrimestral: sem?.metaTrimestral ?? null,
      faturamentoInformado: m.faturamentoInformado ?? null, ticket: m.ticket ?? null, conversao: m.conversao ?? null,
      projecao: prev ? prev.dados.valor : (m.projecao ?? null), projecaoMes: prev ? prev.dados.mesPrevisto : (m.projecao != null ? ref : null),
    };
  });
}

async function abaMes(p, ctx, redesenhar) {
  const todos = await indicadores();
  const doMes = todos.filter((x) => x.ref === estado.ref);
  const alvo = estado.vendedor;
  if (!alvo) { p.innerHTML = tabelaGeral(doMes); return; }
  const d = doMes.find((x) => x.vendedor === alvo);
  const historico = todos.filter((x) => x.vendedor === alvo).sort((a, b) => b.ref.localeCompare(a.ref));
  const anterior = historico.find((x) => x.ref < estado.ref) || null;
  const visitas = await contarVisitas(alvo, estado.ref);
  if (!d) {
    p.innerHTML = `<div class="card"><h3>${esc(alvo)}</h3><p class="muted">Não há desempenho registrado para este vendedor no mês escolhido.</p>
      <p class="small muted">Meta ou faturamento do mês não disponível. Solicite a Talles a atualização para calcular o atingimento e o valor restante.</p></div>${historicoMensal(historico)}${ctx.veTudo('analise') ? tabelaGeral(doMes) : ''}`;
    return;
  }
  const L = leitura(d, anterior);
  const restante = L.gap;
  p.innerHTML = `
    <div class="card" style="margin-bottom:16px"><div class="card-head"><div>
      <div class="eyebrow">${alvo === CONFIG.CONSOLIDADO_SETOR ? 'Consolidado do setor' : 'Desempenho da carteira'}</div>
      <h2>${esc(alvo)} · ${nomeMes(estado.ref)}</h2></div>
      <span class="badge ${L.attainment === null ? '' : L.attainment >= 100 ? 'ok' : 'warn'}">${L.attainment === null ? 'Sem meta' : L.attainment >= 100 ? 'Meta atingida' : 'Abaixo da meta'}</span></div>
      <div class="progress" aria-label="Atingimento da meta"><div style="width:${Math.min(100, L.attainment || 0)}%"></div></div>
      <p class="small muted" style="margin-top:6px">${brlCurto(d.faturamento)} de ${brlCurto(d.meta)}${d.semana ? ` · acumulado até a semana ${d.semana} do Ritmo Comercial` : ''}</p>
    </div>
    <div class="grid grid-4">
      <div class="kpi accent"><div class="lbl">Faturamento registrado</div><div class="val">${brl(d.faturamento)}</div><div class="sub">Acumulado mensal do Ritmo Comercial</div></div>
      <div class="kpi"><div class="lbl">Meta do mês</div><div class="val">${brl(d.meta)}</div></div>
      <div class="kpi"><div class="lbl">Atingimento da meta</div><div class="val">${L.attainment === null ? 'Percentual indisponível' : pct(L.attainment, 1)}</div></div>
      <div class="kpi"><div class="lbl">${restante !== null && restante < 0 ? 'Meta superada · excedente no mês' : 'Valor restante para a meta'}</div><div class="val">${restante === null ? 'Valor restante indisponível' : brl(Math.abs(restante))}</div><div class="sub">Meta mensal menos faturamento registrado</div></div>
      <div class="kpi"><div class="lbl">Ticket médio</div><div class="val">${brl(d.ticket)}</div></div>
      <div class="kpi"><div class="lbl">Taxa de conversão</div><div class="val">${d.conversao == null ? 'Conversão não informada' : pct(d.conversao * 100, 1)}</div></div>
      <div class="kpi"><div class="lbl">Visitas no mês</div><div class="val">${num(visitas)}</div><div class="sub">Relatórios de visita registrados até hoje</div></div>
      <div class="kpi"><div class="lbl">Previsão de faturamento</div><div class="val">${brl(d.projecao)}</div>
        <div class="sub">${d.previsaoReg ? `Mês previsto: ${nomeMes(d.projecaoMes)} · por ${esc(d.previsaoReg.dados.por || '')}` : d.projecao != null ? 'Projeção da planilha Análise Mensal' : 'Clique no lápis para editar valor e mês.'}
        ${podeEditarPrevisao(ctx, alvo) ? `<button class="btn ghost sm no-print" id="ed-prev" title="Editar previsão de faturamento">${ICONES.editar}</button>` : ''}</div></div>
    </div>
    <div class="grid grid-4" style="margin-top:16px">
      <div class="kpi"><div class="lbl">Previsibilidade (Ritmo)</div><div class="val">${brl(d.previsibilidade)}</div><div class="sub">Sincronizada à previsibilidade consolidada do Mapaecossistema</div></div>
      <div class="kpi"><div class="lbl">Acumulado trimestral</div><div class="val">${brl(d.acumTri)}</div><div class="sub">${d.metaTrimestral > 0 ? `${pct((d.acumTri / d.metaTrimestral) * 100, 1)} da meta trimestral` : 'Meta trimestral: sem meta'}</div></div>
      <div class="kpi"><div class="lbl">Meta total (com passivo)</div><div class="val">${brl(d.metaTotal)}</div></div>
      <div class="kpi"><div class="lbl">Faturamento informado (planilha)</div><div class="val">${brl(d.faturamentoInformado)}</div><div class="sub">Coluna da aba Análise Mensal</div></div>
    </div>
    <div class="grid grid-3" style="margin-top:16px">
      <div class="card"><h3>Pontos fortes</h3>${lista(L.strengths, 'Ainda não há evidência suficiente nos dados para destacar um ponto forte. Isso não indica ausência de qualidades comerciais.')}</div>
      <div class="card"><h3>Oportunidades de melhoria</h3>${lista(L.improvements, 'Não foi identificado um desvio mensurável com os dados disponíveis. Continue acompanhando os indicadores e a meta.')}</div>
      <div class="card"><h3>Próximas ações para a meta</h3>${lista(L.actions, '')}${L.missing.length ? `<h4 style="margin-top:10px">Dados necessários para completar a análise</h4>${lista(L.missing, '')}` : ''}</div>
    </div>
    <p class="small muted" style="margin-top:10px">Leitura automática dos indicadores registrados${anterior ? `, comparada com ${nomeMes(anterior.ref)}` : ''}.</p>
    ${await planosDoVendedor(alvo)}
    ${historicoMensal(historico)}
    ${ctx.veTudo('analise') ? tabelaGeral(doMes) : ''}`;

  p.querySelector('#ed-prev')?.addEventListener('click', () => {
    const prev = d.previsaoReg;
    const m = modal({
      titulo: `Previsão de faturamento · ${alvo}`,
      corpo: `<form id="f" class="form-grid">
        <label class="field"><span>Valor pretendido (R$)</span><input class="input" name="valor" inputmode="decimal" value="${esc(prev?.dados.valor ?? d.projecao ?? '')}" required></label>
        <label class="field"><span>Mês previsto para faturamento</span><input class="input" type="month" name="mesPrevisto" value="${esc(prev?.dados.mesPrevisto || estado.ref)}" required></label></form>
        <p class="small muted">A previsão é usada no PDF da Análise Mensal.</p>`,
      rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar projeção</button>',
    });
    m.el.querySelector('[data-ok]').onclick = async () => {
      const f = m.el.querySelector('#f'); if (!f.reportValidity()) return;
      const v = lerForm(f); const valor = paraNumero(v.valor);
      if (valor === null || valor < 0) return toast('Informe um valor válido.', 'erro');
      const dados = { referencia: estado.ref, valor, mesPrevisto: v.mesPrevisto, por: ctx.perfil.nome };
      try {
        if (prev) await db.atualizar(prev.id, { dados: { ...prev.dados, ...dados } });
        else await db.criar('analise', { tipo: 'previsao', dados, responsavel: alvo, visibilidade: 'responsavel' });
        toast('Projeção salva.'); m.fechar(); redesenhar();
      } catch (e) { erro(e, 'Não foi possível salvar a projeção.'); }
    };
  });
}

const podeEditarPrevisao = (ctx, alvo) => ctx.gestao || alvo === ctx.perfil.nome;
const lista = (itens, vazio) => itens.length ? `<ul style="padding-left:18px;margin:0">${itens.map((i) => `<li style="margin-bottom:6px">${esc(i)}</li>`).join('')}</ul>` : `<p class="muted small">${esc(vazio)}</p>`;

/** Visitas do vendedor no mês, até hoje (regra do portal v168). */
async function contarVisitas(vendedor, ref) {
  try {
    const bs = await db.bases('visitas', { referencia: ref });
    const hoje = hojeISO();
    return bs.filter((b) => b.responsavel === vendedor).flatMap((b) => b.linhas).filter((l) => (l.data || '') <= hoje).length;
  } catch { return 0; }
}

async function planosDoVendedor(vendedor) {
  const planos = (await db.registros('analise', { tipo: 'plano' })).filter((r) => r.responsavel === vendedor && !r.dados.concluido);
  if (!planos.length) return '';
  return `<div class="card" style="margin-top:16px"><h3>Planos de ação em andamento</h3><div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Cliente</th><th>O quê</th><th>Quem</th><th>Quando</th><th>Como</th></tr></thead><tbody>
    ${planos.map((r) => `<tr><td data-label="Cliente">${esc(r.dados.clienteNome || '—')}</td><td data-label="O quê">${esc(r.dados.oque)}</td><td data-label="Quem">${esc(r.dados.quem)}</td><td data-label="Quando">${esc(r.dados.quando)}</td><td data-label="Como" class="small">${esc(r.dados.como || '')}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

function historicoMensal(h) {
  if (!h.length) return '';
  return `<div class="card" style="margin-top:16px"><h3>Histórico mensal</h3><p class="small muted">Consulte os indicadores importados por mês. O PDF usa o registro salvo do período selecionado.</p>
    <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Mês</th><th class="num">Faturamento</th><th class="num">Meta</th><th class="num">Atingimento</th><th class="num">Ticket médio</th><th class="num">Conversão</th><th class="num">Previsão</th></tr></thead><tbody>
    ${h.map((x) => `<tr><td data-label="Mês">${nomeMes(x.ref)}</td><td class="num" data-label="Faturamento">${brl(x.faturamento)}</td><td class="num" data-label="Meta">${brl(x.meta)}</td>
      <td class="num" data-label="Atingimento">${x.meta > 0 && x.faturamento != null ? pct((x.faturamento / x.meta) * 100, 1) : 'Sem meta'}</td><td class="num" data-label="Ticket">${brl(x.ticket)}</td>
      <td class="num" data-label="Conversão">${x.conversao == null ? '—' : pct(x.conversao * 100, 1)}</td><td class="num" data-label="Previsão">${brl(x.projecao)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

function tabelaGeral(linhas) {
  if (!linhas.length) return `<div class="card" style="margin-top:16px"><p class="empty">Nenhuma análise mensal importada para ${nomeMes(estado.ref)}.</p></div>`;
  const ord = [...linhas].sort((a, b) => (a.vendedor === CONFIG.CONSOLIDADO_SETOR ? -1 : b.vendedor === CONFIG.CONSOLIDADO_SETOR ? 1 : (b.faturamento || 0) - (a.faturamento || 0)));
  return `<div class="card" style="margin-top:16px"><h3>Vendas, metas e atingimento por vendedor · ${nomeMes(estado.ref)}</h3>
    <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Vendedor</th><th class="num">Faturamento</th><th class="num">Meta</th><th class="num">Atingimento</th><th class="num">Ticket médio</th><th class="num">Conversão</th><th class="num">Projeção do mês</th></tr></thead><tbody>
    ${ord.map((l) => `<tr><td data-label="Vendedor">${esc(l.vendedor)}${l.vendedor === CONFIG.CONSOLIDADO_SETOR ? ' <span class="badge lime">consolidado</span>' : ''}</td>
      <td class="num" data-label="Faturamento">${brl(l.faturamento)}</td><td class="num" data-label="Meta">${brl(l.meta)}</td>
      <td class="num" data-label="Atingimento">${l.meta > 0 && l.faturamento != null ? pct((l.faturamento / l.meta) * 100, 1) : 'Sem meta'}</td>
      <td class="num" data-label="Ticket">${brl(l.ticket)}</td><td class="num" data-label="Conversão">${l.conversao == null ? '—' : pct(l.conversao * 100, 1)}</td><td class="num" data-label="Projeção">${brl(l.projecao)}</td></tr>`).join('')}
    </tbody></table></div></div>`;
}

/** Leitura automática — porte de lib/monthly-performance.ts (v168). */
function leitura(m, previous) {
  const numeric = (v) => typeof v === 'number' && Number.isFinite(v);
  const money = (v) => brl(v);
  const percent = (v) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
  const label = (ref) => ref.split('-').reverse().join('/');
  const billing = numeric(m.faturamento) ? m.faturamento : null;
  const target = numeric(m.meta) && m.meta >= 0 ? m.meta : null;
  const gap = target !== null && billing !== null ? Math.round(target * 100 - billing * 100) / 100 : null;
  const attainment = target !== null && target > 0 && billing !== null ? (billing / target) * 100 : null;
  const strengths = [], improvements = [], actions = [], missing = [];
  if (attainment !== null) {
    if (attainment >= 100) strengths.push(`O faturamento registrado atingiu ${percent(attainment)} da meta de ${label(m.ref)}. Revise quais contas e abordagens contribuíram para repetir os resultados.`);
    else improvements.push(`O faturamento registrado corresponde a ${percent(attainment)} da meta; faltam ${money(gap)}. Priorize oportunidades com decisão prevista para o período.`);
  } else missing.push(target === 0 ? 'Meta do mês igual a zero: o valor restante é calculado, mas não é possível dividir por zero para obter o atingimento.' : 'Meta ou faturamento do mês não disponível. Solicite a Talles a atualização para calcular o atingimento e o valor restante.');
  if (billing === null) missing.push('Faturamento não informado para o mês escolhido.');
  if (!numeric(m.ticket) || m.ticket <= 0) missing.push('Ticket médio positivo não disponível para estimar o volume de vendas necessário.');
  if (!numeric(m.conversao) || m.conversao < 0 || m.conversao > 1) missing.push('Taxa de conversão não informada ou inválida. Ela é necessária para avaliar a eficiência das propostas.');
  if (previous) {
    const comps = [
      ['faturamento', 'Faturamento', 'Investigue quais clientes contribuíram para o aumento e trabalhe a recompra.', 'Revise oportunidades adiadas, perdas e recompra dos clientes ativos.'],
      ['ticket', 'Ticket médio', 'Verifique quais combinações de produtos elevaram o valor das vendas e podem ser repetidas.', 'Revise o mix vendido e oportunidades de complementar pedidos, preservando a margem.'],
      ['conversao', 'Conversão', 'Identifique abordagens e acompanhamentos que podem ter contribuído para mais fechamentos.', 'Revise qualificação, objeções e acompanhamento das propostas em aberto.'],
    ];
    for (const [campo, titulo, up, down] of comps) {
      const v = m[campo], b = previous[campo];
      if (!numeric(v) || !numeric(b) || b <= 0 || v < 0 || (campo === 'conversao' && (v > 1 || b > 1))) continue;
      const delta = v - b;
      if (Math.abs(delta) < 0.000001) continue;
      const change = campo === 'conversao' ? `${Math.abs(delta * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pontos percentuais` : percent(Math.abs((delta / b) * 100));
      (delta > 0 ? strengths : improvements).push(`${titulo} ${delta > 0 ? 'aumentou' : 'diminuiu'} ${change} em relação a ${label(previous.ref)}. ${delta > 0 ? up : down}`);
    }
  }
  if (gap !== null && gap > 0) {
    if (numeric(m.ticket) && m.ticket > 0) {
      const closings = Math.ceil(gap / m.ticket);
      actions.push(`Como referência, seriam necessárias cerca de ${closings.toLocaleString('pt-BR')} vendas adicionais com ticket médio de ${money(m.ticket)} para cobrir ${money(gap)}. É uma estimativa, sem garantia de fechamento.`);
      if (numeric(m.conversao) && m.conversao > 0 && m.conversao <= 1) actions.push(`Mantendo a conversão informada de ${percent(m.conversao * 100)}, isso equivaleria a aproximadamente ${Math.ceil(closings / m.conversao).toLocaleString('pt-BR')} oportunidades qualificadas. Confira se a taxa utiliza essa mesma base de cálculo.`);
    }
    const projection = m.projecaoMes === m.ref && numeric(m.projecao) ? m.projecao : null;
    if (projection !== null && projection < target) improvements.push(`A projeção registrada está ${money(target - projection)} abaixo da meta. Revise valores e datas esperadas de fechamento para identificar o que falta no funil.`);
  }
  if (!actions.length) actions.push(target === null || target === 0 ? 'Confirme a meta mensal com Talles e registre o andamento das oportunidades para orientar as prioridades.' : gap !== null && gap <= 0 ? 'Mantenha o acompanhamento das contas ativas e planeje a próxima carteira de oportunidades.' : 'Liste as oportunidades com valor e data prevista de fechamento para definir as ações prioritárias.');
  return { gap, attainment, strengths, improvements, actions, missing };
}

// =====================================================================
// IMPORTAÇÃO — aba "Análise Mensal" do Mapaecossistema (porte do parser v168)
// =====================================================================
function importarMensal(ctx, aoConcluir) {
  const m = modal({
    titulo: 'Importar Análise Mensal', largo: true,
    corpo: `<p class="muted">Envie a planilha mensal, confira a prévia e confirme. Lê a aba <strong>Análise Mensal</strong> (Vendedor, Faturamento Informado, Ticket Médio, Taxa de Conversão, Projeção, MÊS). Vendedores ausentes não são alterados. O faturamento acumulado e a meta vêm do Ritmo Comercial.</p>
      <form id="f" class="form-grid">
        <label class="field"><span>Mês e ano de referência</span><input class="input" type="month" name="ref" value="${mesAtual()}" required></label>
        <label class="field"><span>Planilha (.xlsx)</span><input class="input" type="file" name="arq" accept=".xlsx,.xls,.xlsm" required></label></form>
      <div id="prev"></div>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn secondary" data-gerar>Gerar prévia</button><button class="btn" data-ok disabled>Confirmar importação</button>',
  });
  const f = m.el.querySelector('#f'), prev = m.el.querySelector('#prev'), ok = m.el.querySelector('[data-ok]');
  let pronto = null;
  f.onchange = () => { ok.disabled = true; };
  m.el.querySelector('[data-gerar]').onclick = async () => {
    try {
      if (!f.reportValidity()) return;
      const ref = f.ref.value;
      const { abas, nomes } = await lerExcel(f.arq.files[0]);
      const nome = nomes.find((n) => norm(n) === 'ANALISE MENSAL');
      if (!nome) throw new Error('A aba Análise Mensal não foi encontrada.');
      const linhas = abas[nome];
      const hi = linhas.findIndex((r) => r.some((v) => norm(v) === 'VENDEDOR'));
      if (hi < 0) throw new Error('Cabeçalho Vendedor não encontrado.');
      const h = linhas[hi].map((v) => norm(v).toLowerCase());
      const req = ['vendedor', 'faturamento informado', 'ticket medio', 'taxa de conversao', 'projecao', 'mes'];
      const faltam = req.filter((x) => !h.includes(x));
      if (faltam.length) throw new Error(`Colunas ausentes: ${faltam.join(', ')}.`);
      const registros = {}, erros = [], avisos = [];
      for (let i = hi + 1; i < linhas.length; i++) {
        const r = linhas[i];
        if (!r || r.every((v) => v === null || v === '')) continue;
        const val = (k) => r[h.indexOf(k)];
        try {
          const vendedor = resolverNome(val('vendedor'), ctx.perfis);
          if (!vendedor) throw new Error(`vendedor "${val('vendedor')}" não reconhecido`);
          if (registros[vendedor]) throw new Error(`vendedor repetido: ${vendedor}`);
          const mv = norm(val('mes'));
          const mes = /^\d{1,2}$/.test(mv) ? Number(mv) : MESES.findIndex((x) => norm(x) === mv || norm(x).slice(0, 3) === mv) + 1;
          if (mes !== Number(ref.slice(5))) throw new Error(`mês da linha difere de ${nomeMes(ref)}`);
          if (h.includes('ano') && Number(val('ano')) !== Number(ref.slice(0, 4))) throw new Error('ano da linha difere do ano informado');
          const n = (k, obrig = false) => {
            const v = val(k);
            if (v === null || v === undefined || v === '') { if (obrig) throw new Error(`${k} vazio`); return null; }
            if (String(v).startsWith('#')) { if (obrig) throw new Error(`${k}: erro de fórmula`); avisos.push(`${vendedor}: ${k} contém ${v}; ficará sem dado.`); return null; }
            let x = paraNumero(v);
            if (x === null) throw new Error(`${k} inválido`);
            if (k === 'taxa de conversao') { if (String(v).includes('%')) x /= 100; if (x < 0 || x > 1) throw new Error('taxa de conversão deve ser percentual entre 0% e 100%'); }
            return x;
          };
          registros[vendedor] = { faturamentoInformado: n('faturamento informado', true), ticket: n('ticket medio'), conversao: n('taxa de conversao'), projecao: n('projecao') };
        } catch (e) { erros.push(`Linha ${i + 1}: ${e.message}.`); }
      }
      if (!Object.keys(registros).length) erros.push('Nenhum vendedor válido encontrado.');
      pronto = { ref, registros, arquivo: f.arq.files[0].name };
      ok.disabled = !Object.keys(registros).length;
      prev.innerHTML = (erros.length ? `<div class="alert danger"><strong>Linhas rejeitadas:</strong><br>${erros.map(esc).join('<br>')}</div>` : '')
        + (avisos.length ? `<div class="alert warn">${avisos.map(esc).join('<br>')}</div>` : '')
        + `<div class="alert info">Referência: <strong>${nomeMes(ref)}</strong> · ${Object.keys(registros).length} vendedores. Campos vazios ficam sem dado.</div>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th class="num">Faturamento informado</th><th class="num">Ticket médio</th><th class="num">Conversão</th><th class="num">Projeção</th></tr></thead><tbody>
        ${Object.entries(registros).map(([v, d]) => `<tr><td>${esc(v)}</td><td class="num">${brl(d.faturamentoInformado)}</td><td class="num">${brl(d.ticket)}</td><td class="num">${d.conversao == null ? '—' : pct(d.conversao * 100, 1)}</td><td class="num">${brl(d.projecao)}</td></tr>`).join('')}
        </tbody></table></div>`;
    } catch (e) { prev.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  };
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = 'Gravando…';
    try {
      const { ref, registros, arquivo } = pronto;
      const atuais = await db.bases('analise', { tipo: 'mensal', referencia: ref });
      const grupos = Object.fromEntries(atuais.map((b) => [b.responsavel, b.linhas]));
      for (const [v, d] of Object.entries(registros)) grupos[v] = [d];
      await db.substituirBase('analise', 'mensal', ref, Object.entries(grupos).map(([responsavel, linhas]) => ({ responsavel, linhas })), arquivo);
      estado.ref = ref; toast(`Análise de ${nomeMes(ref)} importada.`); m.fechar(); aoConcluir();
    } catch (e) { erro(e, 'Falha na importação.'); ok.disabled = false; ok.textContent = 'Confirmar importação'; }
  };
}

// =====================================================================
// ABA 3 — CARTEIRA DE CLIENTES E PROSPECTS
// =====================================================================
// Atualização pelo modelo do ERP (Carteira.xlsx): ver modulos/carteira.js.
async function abaCarteira(p, ctx, redesenhar) {
  const todos = await db.registros('analise', { tipo: 'carteira' });
  const planos = await db.registros('analise', { tipo: 'plano' });
  const anual = (await db.bases('analise', { tipo: 'anual', referencia: 'atual' })).flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: b.responsavel })));
  const { mapa: erp, atualizado } = await indicadoresERP(ctx);
  const quar = await carregarQuarentena(ctx);
  const comValores = !ctx.aprendiz;
  const taPor = new Map(anual.map((a) => [`${a.vendedor}|${a.codigo}`, a.ta]));
  let itens = filtroV() ? todos.filter((r) => r.responsavel === filtroV()) : todos;
  const comPlano = new Set(planos.map((pl) => pl.dados.clienteId));
  const classif = (r) => r.dados.classificacao || taPor.get(`${r.responsavel}|${r.dados.codigo}`) || '';
  const tipoDe = (r) => r.dados.tipo || 'Cliente';
  const e = (r) => erpDaConta(erp, r);
  const verVendedor = ctx.veTudo('analise') || ctx.aprendiz;

  const clientes = itens.filter((r) => tipoDe(r) === 'Cliente');
  const prospects = itens.filter((r) => tipoDe(r) === 'Prospect');
  const porStatus = CONFIG.STATUS_CARTEIRA.map((s) => ({ rotulo: s, valor: itens.filter((r) => r.dados.status === s).length }));
  porStatus.push({ rotulo: 'Sem status', valor: itens.filter((r) => !r.dados.status).length });
  // Só clientes cujo arquivo trouxe indicadores entram nas contas de faturamento (coluna ausente ≠ sem faturamento).
  const comIndCli = clientes.filter((r) => temIndicadorCliente(e(r)));
  const porFaixa = FAIXAS.map(([id, rot]) => ({ rotulo: rot, valor: comIndCli.filter((r) => faixaDe(e(r).diasSemFat) === id).length }));
  const ativos = comIndCli.filter((r) => ['ate90', '91a180'].includes(faixaDe(e(r).diasSemFat))).length;
  const restritos = comIndCli.filter((r) => e(r).restricao).length;
  const comOrc = prospects.filter((r) => e(r)?.qtOrc > 0);
  const valorOrc = comOrc.reduce((s, r) => s + (Number(e(r).valorOrc) || 0), 0);

  p.innerHTML = `
    <div class="grid grid-2" style="margin-bottom:16px">
      <div class="card"><div class="eyebrow">Distribuição da carteira</div>
        <div class="grid" style="grid-template-columns:repeat(3,1fr);margin:8px 0 12px">
          <div class="kpi"><div class="lbl">Contas</div><div class="val">${num(itens.length)}</div></div>
          <div class="kpi"><div class="lbl">Clientes</div><div class="val">${num(clientes.length)}</div></div>
          <div class="kpi"><div class="lbl">Prospects</div><div class="val">${num(prospects.length)}</div></div></div>
        ${comValores && erp.size ? `<div class="grid" style="grid-template-columns:repeat(3,1fr);margin:0 0 12px">
          ${comIndCli.length ? `<div class="kpi"><div class="lbl">Clientes ativos (até 180 dias)</div><div class="val">${num(ativos)}</div></div>
          <div class="kpi"><div class="lbl">Restrição de crédito</div><div class="val">${num(restritos)}</div></div>` : `<div class="kpi" style="grid-column:span 2"><div class="lbl">Faturamento dos clientes</div><div class="val">—</div><div class="small muted">A última planilha não trouxe os indicadores de faturamento dos clientes.</div></div>`}
          <div class="kpi"><div class="lbl">Prospects com orçamento</div><div class="val">${num(comOrc.length)}</div><div class="small muted">${brlCurto(valorOrc)}</div></div></div>` : ''}
        ${barras(porStatus)}</div>
      <div class="card"><h3>Carteira de clientes e prospects</h3>
        <p class="small muted">${verVendedor ? 'Consulta a todas as carteiras. Registre planos de ação pelas empresas.' : 'Visão restrita aos seus clientes e prospects.'}<br>
        Vendedores alteram Status e Observação. Administradores podem editar todos os campos.</p>
        ${atualizado ? `<p class="small">Carteira atualizada em <strong>${dataHoraBR(atualizado.em)}</strong> por ${esc(atualizado.por || '—')} (${esc(atualizado.arquivo || '')}).${atualizado.indicadoresEm ? ` Indicadores do ERP de ${dataBR(atualizado.indicadoresEm)}.` : ''}</p>` : comValores ? '<p class="small muted">Os indicadores do ERP aparecem depois da primeira atualização pela planilha Carteira.</p>' : ''}
        ${quar.linhas.length ? `<div class="alert warn small">${num(quar.linhas.length)} registros da última atualização estão em quarentena, fora das carteiras. <button class="btn ghost sm" id="ver-quar">Ver quarentena</button></div>` : ''}
        <div class="row">${ctx.admin ? `<button class="btn" id="imp-cart">${ICONES.upload} Atualizar carteira (planilha do ERP)</button>
          <button class="btn secondary" id="imp-antigo">${ICONES.upload} Status e planos do portal antigo</button>` : ''}
          <button class="btn secondary" id="exp-cart">${ICONES.download} Exportar lista</button>
          <button class="btn secondary" id="hist-cart">Ver histórico</button></div>
        ${comValores && comIndCli.length ? `<div class="eyebrow" style="margin-top:14px">Clientes por tempo sem faturar</div>${barras(porFaixa)}` : ''}</div>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input search" id="busca" placeholder="Buscar empresa, código, telefone ou observação">
        <select class="input" id="ftp">${opcoes(['Cliente', 'Prospect'], '', 'Clientes e prospects')}</select>
        <select class="input" id="fst">${opcoes([...CONFIG.STATUS_CARTEIRA, ['__sem', 'Sem status']], '', 'Filtrar por status')}</select>
        <select class="input" id="fcl">${opcoes([...CONFIG.CLASSIFICACOES, ['__sem', 'Não classificado']], '', 'Filtrar por classificação')}</select>
        ${comValores ? `<select class="input" id="ffx">${opcoes(FAIXAS.map(([id, rot]) => [id, rot]), '', 'Tempo sem faturar')}</select>
        <select class="input" id="ord">${opcoes([['nome', 'Ordenar por nome'], ['dias', 'Mais tempo sem faturar'], ['valor', 'Maior valor (fat./orç.)']], 'nome')}</select>
        <label class="small row" style="gap:6px"><input type="checkbox" id="frc"> Com restrição de crédito</label>` : ''}
        <label class="small row" style="gap:6px"><input type="checkbox" id="fpl"> Somente com plano de ação</label>
      </div><div id="tab"></div></div>`;

  const v = (s) => p.querySelector(s)?.value || '';
  const filtrar = () => {
    const q = norm(v('#busca'));
    const tp = v('#ftp'), st = v('#fst'), cl = v('#fcl'), fx = v('#ffx'), ord = v('#ord') || 'nome';
    const pl = p.querySelector('#fpl').checked, rc = p.querySelector('#frc')?.checked;
    const valor = (r) => { const x = e(r); return x ? Number(tipoDe(r) === 'Prospect' ? x.valorOrc : x.valorUltFat) || 0 : 0; };
    const dias = (r) => { const x = e(r); return x && x.diasSemFat !== null && x.diasSemFat !== undefined ? x.diasSemFat : -1; };
    return itens.filter((r) => (!q || norm(`${r.dados.nome} ${r.dados.codigo} ${r.dados.telefone || ''} ${r.dados.observacao}`).includes(q))
      && (!tp || tipoDe(r) === tp)
      && (!st || (st === '__sem' ? !r.dados.status : r.dados.status === st))
      && (!cl || (cl === '__sem' ? !classif(r) : classif(r) === cl)) && (!pl || comPlano.has(r.id))
      && (!fx || (tipoDe(r) === 'Cliente' && temIndicadorCliente(e(r)) && faixaDe(e(r).diasSemFat) === fx))
      && (!rc || e(r)?.restricao))
      .sort((a, b) => (ord === 'dias' ? dias(b) - dias(a) : ord === 'valor' ? valor(b) - valor(a) : 0) || (a.dados.nome || '').localeCompare(b.dados.nome || ''));
  };
  const desenhar = () => {
    const l = filtrar();
    const pg = paginar(l, estado.paginaCart);
    p.querySelector('#tab').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
      ${verVendedor ? '<th>Vendedor</th>' : ''}<th>Código</th><th>Empresa</th><th>Tipo</th>${comValores ? '<th>Situação no ERP</th>' : ''}<th>Classificação</th><th>Status</th><th>Observação</th><th></th></tr></thead><tbody>
      ${pg.itens.map((r) => { const x = e(r); return `<tr>${verVendedor ? `<td data-label="Vendedor">${esc(r.responsavel)}</td>` : ''}<td data-label="Código">${esc(r.dados.codigo || '—')}</td>
        <td data-label="Empresa"><strong>${esc(r.dados.nome)}</strong>${comPlano.has(r.id) ? ' <span class="badge lime">plano</span>' : ''}${x?.restricao ? ' <span class="badge danger">restr. crédito</span>' : ''}
          ${r.dados.telefone ? `<div class="small muted">${r.dados.ddd ? `(${esc(r.dados.ddd)}) ` : ''}${esc(r.dados.telefone)}</div>` : ''}</td>
        <td data-label="Tipo">${esc(tipoDe(r))}</td>${comValores ? `<td data-label="Situação no ERP">${situacaoERP(r, x)}</td>` : ''}
        <td data-label="Classificação">${esc(classif(r) || 'Não classificado')}</td><td data-label="Status">${r.dados.status ? `<span class="badge info">${esc(r.dados.status)}</span>` : '—'}</td>
        <td data-label="Observação" class="small">${esc(r.dados.observacao || '')}</td>
        <td>${ctx.aprendiz ? '' : `<button class="btn ghost sm" data-ed="${r.id}" title="Editar">${ICONES.editar}</button>`}<button class="btn ghost sm" data-pl="${r.id}" title="Criar plano de ação">5W2H</button></td></tr>`; }).join('')}
      </tbody></table></div>${pg.html}` : `<p class="empty">${todos.length ? 'Nenhuma conta para os filtros.' : 'A carteira ainda não foi carregada.'}</p>`;
    p.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => { estado.paginaCart = Number(b.dataset.pag); desenhar(); }));
    p.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => editarConta(itens.find((r) => r.id === b.dataset.ed), ctx, redesenhar)));
    p.querySelectorAll('[data-pl]').forEach((b) => (b.onclick = () => editarPlano(null, ctx, redesenhar, itens.find((r) => r.id === b.dataset.pl))));
  };
  p.querySelector('#busca').oninput = debounce(() => { estado.paginaCart = 1; desenhar(); });
  ['#ftp', '#fst', '#fcl', '#ffx', '#ord', '#frc', '#fpl'].forEach((s) => { const x = p.querySelector(s); if (x) x.onchange = () => { estado.paginaCart = 1; desenhar(); }; });
  p.querySelector('#hist-cart').onclick = () => abrirHistorico({ modulo: 'analise', tipo: 'carteira' }, 'Histórico da carteira', (d) => d?.nome);
  p.querySelector('#exp-cart').onclick = () => exportarCarteira(filtrar().map((r) => ({ r, classif: classif(r) })), erp, comValores,
    `Carteira_${(filtroV() || 'todos').replace(/\s+/g, '_')}.xlsx`).catch((x) => erro(x));
  p.querySelector('#imp-cart')?.addEventListener('click', () => importarCarteiraERP(ctx, todos, redesenhar));
  p.querySelector('#imp-antigo')?.addEventListener('click', () => importarPortalAntigo(ctx, redesenhar));
  p.querySelector('#ver-quar')?.addEventListener('click', () => verQuarentena(quar));
  desenhar();
}

function editarConta(r, ctx, redesenhar) {
  const adm = ctx.admin;
  const m = modal({
    titulo: adm ? 'Edição administrativa' : 'Atualização da carteira',
    corpo: `<p><strong>${esc(r.dados.nome)}</strong> <span class="muted">· ${esc(r.responsavel)}</span></p>
      <form id="f" class="form-grid">
        ${adm ? `<label class="field"><span>Nome</span><input class="input" name="nome" value="${esc(r.dados.nome)}"></label>
          <label class="field"><span>Código</span><input class="input" name="codigo" value="${esc(r.dados.codigo || '')}"></label>
          <label class="field"><span>Tipo</span><select class="input" name="tipo">${opcoes(['Cliente', 'Prospect'], r.dados.tipo)}</select></label>
          <label class="field"><span>Classificação (Análise TA)</span><select class="input" name="classificacao">${opcoes(CONFIG.CLASSIFICACOES, r.dados.classificacao, 'Não classificado')}</select></label>` : ''}
        <label class="field"><span>Status</span><select class="input" name="status">${opcoes(CONFIG.STATUS_CARTEIRA, r.dados.status, 'Sem status')}</select></label>
        <label class="field full"><span>Observação</span><textarea class="input" name="observacao" placeholder="Registre o andamento, contato realizado e próximos passos">${esc(r.dados.observacao || '')}</textarea></label>
      </form>`,
    rodape: `<button class="btn ghost" data-h>Histórico</button><span class="spacer"></span><button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar alterações</button>`,
  });
  m.el.querySelector('[data-h]').onclick = () => abrirHistorico({ registroId: r.id }, `Histórico · ${r.dados.nome}`, (d) => d?.nome);
  m.el.querySelector('[data-ok]').onclick = async () => {
    const v = lerForm(m.el.querySelector('#f'));
    try { await db.atualizar(r.id, { dados: { ...r.dados, ...v } }); toast('Registro atualizado com sucesso.'); m.fechar(); redesenhar(); }
    catch (e) { erro(e, 'Não foi possível salvar a alteração.'); }
  };
}

// =====================================================================
// ABA 4 — PLANOS DE AÇÃO (5W2H)
// =====================================================================
async function abaPlanos(p, ctx, redesenhar) {
  let planos = await db.registros('analise', { tipo: 'plano' });
  if (filtroV()) planos = planos.filter((r) => r.responsavel === filtroV());
  p.innerHTML = `<div class="card"><div class="card-head"><div><h3>Planos de ação</h3>
      <p class="small muted">${ctx.aprendiz ? 'O quê, quem, quando, onde, por quê e como.' : 'O quê, quem, quando, onde, por quê, como e quanto custa.'} Os planos permanecem visíveis independentemente do mês selecionado.</p></div>
      <button class="btn" id="novo">${ICONES.mais} Novo plano de ação</button></div>
    ${planos.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>O quê</th><th>Cliente vinculado</th><th>Quem</th><th>Quando</th><th>Vendedor</th><th>Status</th><th></th></tr></thead><tbody>
      ${planos.map((r) => { const d = r.dados; return `<tr><td data-label="O quê"><strong>${esc(d.oque)}</strong><br><span class="small muted">${esc(d.como || '')}</span></td>
        <td data-label="Cliente">${esc(d.clienteNome || '—')}</td><td data-label="Quem">${esc(d.quem)}</td><td data-label="Quando">${esc(d.quando)}</td><td data-label="Vendedor">${esc(r.responsavel)}</td>
        <td data-label="Status">${d.concluido ? `<span class="badge ok">Concluído</span><br><span class="small muted">por ${esc(d.concluidoPor || '')}</span>` : '<span class="badge warn">Em andamento</span>'}</td>
        <td><button class="btn ghost sm" data-ed="${r.id}">${ICONES.editar}</button>${!d.concluido ? `<button class="btn ghost sm" data-ok="${r.id}">Concluir</button>` : ''}${r.dono === ctx.perfil.id || ctx.admin ? `<button class="btn ghost sm" data-del="${r.id}">${ICONES.lixo}</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` : '<p class="empty">Nenhum plano de ação encontrado. Use o botão acima ou o botão 5W2H em uma conta da carteira.</p>'}</div>`;
  p.querySelector('#novo').onclick = () => editarPlano(null, ctx, redesenhar);
  p.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => editarPlano(planos.find((r) => r.id === b.dataset.ed), ctx, redesenhar)));
  p.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = async () => {
    const r = planos.find((x) => x.id === b.dataset.ok);
    try { await db.atualizar(r.id, { dados: { ...r.dados, concluido: true, concluidoPor: ctx.perfil.nome, concluidoEm: new Date().toISOString() } }); toast('Plano concluído.'); redesenhar(); }
    catch (e) { erro(e, 'Não foi possível concluir o plano.'); }
  }));
  p.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmar('Excluir este plano de ação? Esta ação não pode ser desfeita.', { perigo: true, ok: 'Excluir' }))) return;
    try { await db.atualizar(b.dataset.del, { excluido: true }); toast('Plano de ação excluído.'); redesenhar(); } catch (e) { erro(e, 'Não foi possível excluir o plano.'); }
  }));
}

function editarPlano(reg, ctx, redesenhar, conta = null) {
  const d = reg?.dados || {};
  const vend = reg?.responsavel || conta?.responsavel || filtroV() || (ctx.aprendiz ? '' : ctx.perfil.nome);
  const m = modal({
    titulo: reg ? 'Editar plano de ação' : 'Novo plano de ação', largo: true,
    corpo: `<div class="eyebrow">Plano de ação · 5W2H</div>
      <form id="f" class="form-grid">
        ${ctx.veTudo('analise') || ctx.aprendiz ? `<label class="field"><span>Vendedor responsável *</span><select class="input" name="_vend" required>${opcoes(vendedores(ctx.perfis).map((x) => x.nome), vend, 'Selecione…')}</select></label>` : ''}
        <label class="field"><span>Cliente vinculado *</span><input class="input" name="clienteNome" required value="${esc(d.clienteNome || conta?.dados.nome || '')}" placeholder="Cliente relacionado ao plano"></label>
        <label class="field full"><span>O que será feito? *</span><input class="input" name="oque" required value="${esc(d.oque || '')}" placeholder="Objetivo principal da ação"></label>
        <label class="field"><span>Quem será responsável? *</span><input class="input" name="quem" required value="${esc(d.quem || ctx.perfil.nome)}"></label>
        <label class="field"><span>Quando será realizado? *</span><input class="input" name="quando" required value="${esc(d.quando || '')}" placeholder="Data, semana ou período"></label>
        <label class="field"><span>Onde será realizado? *</span><input class="input" name="onde" required value="${esc(d.onde || '')}" placeholder="Cliente, cidade, canal ou local"></label>
        ${ctx.aprendiz ? '' : `<label class="field"><span>Quanto custa?</span><input class="input" name="quanto" value="${esc(d.quanto || '')}"></label>`}
        <label class="field full"><span>Por que essa ação é necessária? *</span><textarea class="input" name="porque" required>${esc(d.porque || '')}</textarea></label>
        <label class="field full"><span>Como será executada? *</span><textarea class="input" name="como" required>${esc(d.como || '')}</textarea></label>
        <label class="field full"><span>Observação complementar</span><textarea class="input" name="obs">${esc(d.obs || '')}</textarea></label>
      </form>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar plano de ação</button>',
  });
  m.el.querySelector('[data-ok]').onclick = async () => {
    const f = m.el.querySelector('#f'); if (!f.reportValidity()) return;
    const { _vend, ...v } = lerForm(f);
    const dados = { ...d, ...v, clienteId: d.clienteId || conta?.id || null, registradoPor: d.registradoPor || ctx.perfil.nome };
    try {
      if (reg) await db.atualizar(reg.id, { dados, responsavel: _vend || reg.responsavel });
      else await db.criar('analise', { tipo: 'plano', dados, responsavel: _vend || vend, visibilidade: 'responsavel' });
      toast(reg ? 'Plano de ação atualizado.' : 'Plano de ação registrado com sucesso.'); m.fechar(); estado.aba = 'planos'; redesenhar();
    } catch (e) { erro(e, 'Não foi possível salvar o plano de ação.'); }
  };
}

// =====================================================================
// ABA 5 — FATURAMENTO ANUAL
// =====================================================================
async function abaAnual(p, ctx, redesenhar) {
  const bases = await db.bases('analise', { tipo: 'anual', referencia: 'atual' });
  let linhas = bases.flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: b.responsavel })));
  if (filtroV()) linhas = linhas.filter((l) => l.vendedor === filtroV());
  const anos = [...new Set(linhas.flatMap((l) => Object.keys(l.anos || {})))].sort();
  const a2 = anos[anos.length - 1], a1 = anos[anos.length - 2];
  const tot = (a) => linhas.reduce((s, l) => s + (l.anos?.[a] || 0), 0);
  const comVar = linhas.map((l) => ({ ...l, v1: l.anos?.[a1] || 0, v2: l.anos?.[a2] || 0 })).map((l) => ({ ...l, dif: l.v2 - l.v1 }));
  const queda = comVar.filter((l) => l.dif < 0).sort((a, b) => a.dif - b.dif);
  const alta = comVar.filter((l) => l.dif > 0).sort((a, b) => b.dif - a.dif);

  p.innerHTML = `<div class="card" style="margin-bottom:16px"><div class="card-head"><div><div class="eyebrow">Desempenho da carteira</div><h3>Faturamento anual</h3>
      <p class="small muted">${ctx.veTudo('analise') ? 'Visão geral para Thiago Abreu e Talles Silva; use Base visualizada para escolher um vendedor.' : 'Visão restrita aos seus clientes e prospects, vinculada ao código da carteira.'}</p></div>
      ${ctx.gestao ? `<button class="btn" id="imp-anual">${ICONES.upload} Atualizar faturamento anual</button>` : ''}</div>
    ${!linhas.length ? '<p class="empty">A base anual ainda não foi carregada.</p>' : `
    <div class="grid grid-4">${anos.map((a) => `<div class="kpi ${a === a2 ? 'accent' : ''}"><div class="lbl">Faturamento de ${a}</div><div class="val">${brlCurto(tot(a))}</div></div>`).join('')}
      ${a1 ? `<div class="kpi"><div class="lbl">Variação líquida ${a1} → ${a2}</div><div class="val">${brlCurto(tot(a2) - tot(a1))}</div><div class="sub">${tot(a1) ? pct(((tot(a2) - tot(a1)) / tot(a1)) * 100, 1) : 'Sem base para percentual'}</div></div>` : ''}</div>`}
  </div>
  ${linhas.length && a1 ? `<div class="grid grid-2">
    <div class="card"><h3>Clientes com queda · contas para acompanhar</h3>${tabAnual(queda.slice(0, 30), a1, a2)}</div>
    <div class="card"><h3>Clientes com crescimento</h3>${tabAnual(alta.slice(0, 30), a1, a2)}</div></div>`
    : linhas.length ? '<p class="alert info">São necessários dois anos completos para calcular a variação anual.</p>' : ''}`;
  p.querySelector('#imp-anual')?.addEventListener('click', () => abrirImportador({
    titulo: 'Atualizar faturamento anual',
    descricao: 'Planilha com Origem, ID Cliente, Nome na carteira, Análise TA, colunas "Faturamento AAAA" e Vendedor.',
    campos: [
      { campo: 'vendedor', rotulos: ['Vendedor'], obrigatorio: true },
      { campo: 'codigo', rotulos: ['ID Cliente', 'Código', 'Codigo'] },
      { campo: 'nome', rotulos: ['Nome na carteira', 'Nome', 'Cliente'], obrigatorio: true },
      { campo: 'ta', rotulos: ['Análise TA', 'Classificação'] },
      { campo: 'origem', rotulos: ['Origem'] },
      ...[2022, 2023, 2024, 2025, 2026, 2027, 2028].map((a) => ({ campo: `f${a}`, rotulos: [`Faturamento ${a}`] })),
    ],
    processar: (objs) => {
      const erros = [], grupos = {};
      for (const o of objs) {
        const v = resolverNome(o.vendedor, ctx.perfis);
        if (!v) { erros.push(`Vendedor "${o.vendedor}" não corresponde a nenhum perfil.`); continue; }
        const anosL = {};
        for (const k of Object.keys(o)) if (/^f\d{4}$/.test(k)) anosL[k.slice(1)] = paraNumero(o[k]) || 0;
        (grupos[v] ||= []).push({ codigo: o.codigo != null ? String(o.codigo) : '', nome: o.nome, ta: o.ta || '', origem: o.origem || '', anos: anosL });
      }
      const todas = Object.values(grupos).flat();
      return { erros: [...new Set(erros)], dados: grupos, previa: `<div class="alert info">${todas.length} contas em ${Object.keys(grupos).length} carteiras.</div>` + tabelaPrevia(todas, [['codigo', 'ID'], ['nome', 'Nome'], ['ta', 'TA']]) };
    },
    confirmar: async (grupos, _f, arq) => {
      await db.substituirBase('analise', 'anual', 'atual', Object.entries(grupos).map(([responsavel, linhas]) => ({ responsavel, linhas })), arq.name);
      redesenhar(); return 'Faturamento anual atualizado.';
    },
  }));
}
const tabAnual = (l, a1, a2) => l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Cliente</th><th class="num">${a1}</th><th class="num">${a2}</th><th class="num">Variação</th></tr></thead><tbody>
  ${l.map((x) => `<tr><td data-label="Cliente">${esc(x.nome)} <span class="small muted">${esc(x.ta || '')}</span></td><td class="num" data-label="${a1}">${brl(x.v1)}</td><td class="num" data-label="${a2}">${brl(x.v2)}</td>
  <td class="num" data-label="Variação"><span class="badge ${x.dif < 0 ? 'danger' : 'ok'}">${brl(x.dif)}</span></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Nenhuma conta nesta categoria para os anos selecionados.</p>';

