/* =====================================================================
   ORÇAMENTOS — perdidos, aprovados e pendentes, com o vendedor como filtro
   principal. A base é atualizada somente pelo responsável pelos dados
   (Talles Silva); cada vendedor vê só os próprios orçamentos.
   Regras de tratamento e cálculo: js/modulos/orcamentos-regras.js.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho, resolverNome } from '../comum.js';
import { esc, norm, brl, brlCurto, num, pct, dataBR, dataHoraBR, nomeMes, opcoes, barras, paginar, debounce,
  modal, toast, erro, lerExcel, mapearColunas, baixarExcel, hojeISO } from '../util.js';
import { ICONES } from '../catalogo.js';
import * as R from './orcamentos-regras.js';

const ABAS = [['geral', 'Visão geral'], ['perdidos', 'Perdidos'], ['aprovados', 'Aprovados'], ['pendentes', 'Pendentes'], ['base', 'Base tratada']];
const estado = { aba: 'geral', vend: '', de: '', ate: '', descartes: false };
const cmp = (a, b) => a.localeCompare(b, 'pt-BR');
const conversao = (a, p) => (a + p > 0 ? (a / (a + p)) * 100 : null);

const tabela = (cab, linhas, vazio = 'Sem dados neste recorte.') => (linhas.length
  ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>${cab.map(([t, n]) => `<th${n ? ' class="num"' : ''}>${t}</th>`).join('')}</tr></thead>
     <tbody>${linhas.map((l) => `<tr${l.destaque ? ' style="font-weight:600"' : ''}>${l.map((c, i) => `<td data-label="${esc(cab[i][0])}"${cab[i][1] ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
  : `<p class="empty">${vazio}</p>`);
const kpi = (rotulo, valor, sub, destaque) => `<div class="kpi${destaque ? ' accent' : ''}"><div class="lbl">${rotulo}</div><div class="val">${valor}</div><div class="sub">${sub}</div></div>`;
const cartao = (titulo, texto, corpo) => `<div class="card" style="margin-bottom:16px"><h3>${titulo}</h3>${texto ? `<p class="small muted">${texto}</p>` : ''}${corpo}</div>`;
const contagem = (t) => `${num(t.orcs)} orçamento(s) · ${num(t.itens)} linha(s) de item`;

export async function render(el, ctx) {
  const bases = await db.bases('orcamentos', { referencia: 'atual' });
  const antiga = bases.some((b) => b.linhas.length && !b.linhas[0].st);
  const todos = antiga ? [] : bases.flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: b.responsavel })));
  const info = bases[0];
  const veTudo = ctx.veTudo('orcamentos');
  if (!veTudo) estado.vend = ctx.perfil.nome;
  const nomes = [...new Set(todos.map((l) => l.vendedor))].sort(cmp);
  if (veTudo && estado.vend && !nomes.includes(estado.vend)) estado.vend = '';
  const meses = [...new Set(todos.map((l) => (l.emissao || '').slice(0, 7)).filter(Boolean))].sort();
  if (!meses.includes(estado.de)) estado.de = '';
  if (!meses.includes(estado.ate)) estado.ate = '';
  const pagina = {};
  let busca = '';

  el.innerHTML = cabecalho('Lifting · movimentação de cargas', 'Orçamentos reprovados',
    veTudo ? 'Desempenho comercial por vendedor: perdidos, aprovados e pendentes.' : 'Seus orçamentos perdidos, aprovados e pendentes.',
    ctx.responsavelDados ? `<button class="btn" id="importar">${ICONES.upload} Atualizar base</button>` : '')
    + (todos.length ? `
    ${veTudo ? `<div class="tabs" id="vendedores" aria-label="Vendedor" style="flex-wrap:wrap">${[['', 'Consolidado'], ...nomes.map((n) => [n, n])].map(([v, t]) => `<button type="button" data-vend="${esc(v)}">${esc(t)}</button>`).join('')}</div>` : ''}
    <div class="toolbar row no-print" style="margin-bottom:12px">
      <label class="small muted">Emissão de <select class="input" id="de" style="width:auto">${opcoes(meses.map((m) => [m, nomeMes(m)]), estado.de, 'o início')}</select></label>
      <label class="small muted">até <select class="input" id="ate" style="width:auto">${opcoes(meses.map((m) => [m, nomeMes(m)]), estado.ate, 'o fim')}</select></label>
      <label class="small"><input type="checkbox" id="descartes" ${estado.descartes ? 'checked' : ''}> Contar duplicidades e ajustes como perdidos</label>
      <span class="spacer"></span><button class="btn secondary" id="exportar">${ICONES.download} Exportar este recorte</button>
    </div>
    <div class="tabs">${ABAS.map(([id, t]) => `<button type="button" data-aba="${id}">${t}</button>`).join('')}</div>` : '')
    + '<div id="corpo"></div>';

  el.querySelector('#importar')?.addEventListener('click', () => importarOrcamentos(ctx, () => render(el, ctx)));
  const corpo = el.querySelector('#corpo');
  if (!todos.length) {
    corpo.innerHTML = `<div class="card empty"><h3>${antiga ? 'A base precisa ser enviada novamente' : bases.length || veTudo ? 'A base ainda não foi publicada' : 'Nenhum orçamento para este perfil'}</h3>
      <p>${antiga ? 'A base gravada é do formato anterior, sem itens e sem status.' : 'A atualização é feita pelo responsável pelos dados.'}</p></div>`;
    return;
  }

  const noPeriodo = (l) => { const m = (l.emissao || '').slice(0, 7); return (!estado.de || m >= estado.de) && (!estado.ate || m <= estado.ate); };
  const recorte = () => todos.filter((l) => noPeriodo(l) && (!estado.vend || l.vendedor === estado.vend));
  const hoje = hojeISO();
  const atualizado = info ? `Base atualizada em ${dataHoraBR(info.importado_em)} por ${esc(info.importado_por || '—')}.` : '';

  const comparativo = () => {
    const base = todos.filter(noPeriodo);
    const linha = (nome, ls, destaque) => {
      const s = R.separar(ls, estado.descartes);
      const p = R.totais(s.perdidos), a = R.totais(s.aprovados), pe = R.totais(s.pendentes);
      const l = [esc(nome), num(p.orcs), brl(p.valor), num(a.orcs), brl(a.valor), num(pe.orcs), brl(pe.valor),
        pct(conversao(a.orcs, p.orcs), 1), pct(conversao(a.valor, p.valor), 1)];
      l.destaque = destaque;
      return l;
    };
    return tabela([['Vendedor'], ['Perdidos', 1], ['Valor perdido', 1], ['Aprovados', 1], ['Valor aprovado', 1], ['Pendentes', 1], ['Valor pendente', 1], ['Conversão (qtd.)', 1], ['Conversão (valor)', 1]],
      [...[...new Set(base.map((l) => l.vendedor))].sort(cmp).map((n) => linha(n, base.filter((l) => l.vendedor === n), n === estado.vend)), ...(veTudo ? [linha('Consolidado', base, true)] : [])]);
  };

  const rankingClientes = (perdidos) => R.agrupar(perdidos, (l) => l.cliente).sort((a, b) => b.orcs - a.orcs || b.valor - a.valor);
  const rankingItens = (perdidos) => R.agrupar(perdidos, (l) => l.item).sort((a, b) => b.qt - a.qt || b.valor - a.valor);
  const porMotivo = (perdidos) => R.agrupar(perdidos, (l) => l.motivo).sort((a, b) => b.valor - a.valor);

  const paginado = (id, itens, montar) => {
    const pg = paginar(itens, pagina[id] || 1);
    return montar(pg.itens) + pg.html.replaceAll('data-pag=', `data-lista="${id}" data-pag=`);
  };
  const tabelaOrcs = (id, orcs, colunas) => paginado(id, orcs, (itens) => tabela(
    [['Orçamento'], ['Cliente'], ...(estado.vend ? [] : [['Vendedor']]), ...colunas.map(([t, , n]) => [t, n]), ['Itens', 1], ['Valor', 1]],
    itens.map((o) => [`<strong>${esc(o.orc)}</strong>`, esc(o.cliente), ...(estado.vend ? [] : [esc(o.vendedor)]), ...colunas.map(([, f]) => f(o)), num(o.itens), brl(o.valor)])));

  const telas = {
    geral(s) {
      const p = R.totais(s.perdidos), a = R.totais(s.aprovados), pe = R.totais(s.pendentes), d = R.totais(s.descartes);
      const venc = R.totais(s.pendentes.filter((l) => R.vencido(l, hoje)));
      const mensal = R.agrupar(s.perdidos, (l) => (l.emissao || '').slice(0, 7)).filter((g) => g.chave).sort((x, y) => cmp(x.chave, y.chave)).map((g) => ({ rotulo: nomeMes(g.chave), valor: g.valor }));
      return `<div class="grid grid-4" style="margin-bottom:16px">
          ${kpi('Valor perdido', brlCurto(p.valor), contagem(p), true)}
          ${kpi('Valor aprovado', brlCurto(a.valor), contagem(a))}
          ${kpi('Valor pendente', brlCurto(pe.valor), `${contagem(pe)}<br>${num(venc.orcs)} com validade vencida (${brlCurto(venc.valor)})`)}
          ${kpi('Conversão', pct(conversao(a.orcs, p.orcs), 1), `aprovados ÷ (aprovados + perdidos)<br>em valor: ${pct(conversao(a.valor, p.valor), 1)}`)}
        </div>
        ${d.orcs ? `<div class="alert info" style="margin-bottom:16px">Fora dos perdidos: ${num(d.orcs)} orçamento(s) reprovados por duplicidade ou ajuste, ${brl(d.valor)}.</div>` : ''}
        ${cartao(veTudo ? 'Comparativo por vendedor' : 'Resumo', `A linha Consolidado é a soma dos vendedores no período. ${atualizado}`, comparativo())}
        <div class="grid grid-2">
          <div class="card"><h3>Motivos de perda</h3>${barras(porMotivo(s.perdidos).slice(0, 10).map((g) => ({ rotulo: g.chave, valor: g.valor })), { formato: brlCurto })}</div>
          <div class="card"><h3>Valor perdido por mês de emissão</h3>${barras(mensal, { formato: brlCurto, lime: true })}</div>
        </div>`;
    },
    perdidos(s) {
      const p = R.totais(s.perdidos);
      const q = norm(busca);
      const orcs = R.porOrcamento(s.perdidos).filter((o) => !q || norm(`${o.orc} ${o.cliente} ${o.motivo}`).includes(q));
      return `<div class="grid grid-3" style="margin-bottom:16px">
          ${kpi('Valor perdido', brl(p.valor), contagem(p), true)}
          ${kpi('Orçamentos perdidos', num(p.orcs), 'contados uma vez por OrcId')}
          ${kpi('Quantidade de itens perdidos', num(p.qt), 'soma de Qt (peças, metros etc.)')}
        </div>
        ${cartao('Motivo de cada perda', '', tabela([['Motivo'], ['Orçamentos', 1], ['Valor', 1], ['% do valor', 1]],
          porMotivo(s.perdidos).map((g) => [esc(g.chave), num(g.orcs), brl(g.valor), pct(p.valor ? (g.valor / p.valor) * 100 : null, 1)])))}
        ${cartao('Clientes que mais perderam pedidos', 'Ordenado pelo número de orçamentos perdidos.', paginado('clientes', rankingClientes(s.perdidos), (it) => tabela([['Cliente'], ['Orçamentos', 1], ['Valor', 1], ['Principal motivo']],
          it.map((g) => [esc(g.chave), num(g.orcs), brl(g.valor), esc(porMotivo(g.linhas)[0].chave)]))))}
        ${cartao('Ranking de itens perdidos', 'Ordenado pelo volume (Qt). Cabos são medidos em metros e acessórios em peças.', paginado('itens', rankingItens(s.perdidos), (it) => tabela([['Item'], ['Descrição'], ['Quantidade', 1], ['Orçamentos', 1], ['Valor', 1]],
          it.map((g) => [esc(g.chave), esc(g.linhas[0].descricao), num(g.qt), num(g.orcs), brl(g.valor)]))))}
        ${cartao('Cada orçamento perdido', '', `<input class="input" id="busca" style="max-width:340px;margin-bottom:10px" placeholder="Orçamento, cliente ou motivo" value="${esc(busca)}">`
          + tabelaOrcs('orcs', orcs, [['Motivo', (o) => esc(o.motivo)], ['Emissão', (o) => dataBR(o.emissao)]]))}`;
    },
    aprovados(s) {
      const a = R.totais(s.aprovados);
      return `<div class="grid grid-3" style="margin-bottom:16px">
          ${kpi('Valor aprovado', brl(a.valor), contagem(a), true)}
          ${kpi('Orçamentos aprovados', num(a.orcs), 'contados uma vez por OrcId')}
          ${kpi('Ticket médio', brl(a.orcs ? a.valor / a.orcs : null), 'valor ÷ orçamentos aprovados')}
        </div>
        ${cartao('Orçamentos aprovados', '', tabelaOrcs('orcs', R.porOrcamento(s.aprovados), [['Emissão', (o) => dataBR(o.emissao)], ['Aprovação', (o) => dataBR(o.decisao)]]))}`;
    },
    pendentes(s) {
      const pe = R.totais(s.pendentes);
      const vencidos = R.totais(s.pendentes.filter((l) => R.vencido(l, hoje)));
      const clientes = R.agrupar(s.pendentes, (l) => l.cliente).sort((a, b) => b.valor - a.valor);
      return `<div class="grid grid-3" style="margin-bottom:16px">
          ${kpi('Valor pendente', brl(pe.valor), contagem(pe), true)}
          ${kpi('Clientes com pendência', num(clientes.length), 'agrupados pelo nome')}
          ${kpi('Com validade vencida', brl(vencidos.valor), `${num(vencidos.orcs)} orçamento(s) para cobrar ou encerrar`)}
        </div>
        ${cartao('Pendentes por cliente', 'Abra o cliente para ver cada orçamento.', paginado('clientes', clientes, (it) => (it.length ? it.map((c) => `
          <details style="border-bottom:1px solid var(--line, #ddd);padding:8px 0"><summary><strong>${esc(c.chave)}</strong> · ${num(c.orcs)} orçamento(s) · ${brl(c.valor)}</summary>
          ${tabela([['Orçamento'], ['Vendedor'], ['Emissão'], ['Validade'], ['Itens', 1], ['Valor', 1]],
            R.porOrcamento(c.linhas).map((o) => [`<strong>${esc(o.orc)}</strong>`, esc(o.vendedor), dataBR(o.emissao),
              `${dataBR(o.validade)}${R.vencido(o, hoje) ? ' <span class="badge warn">vencido</span>' : ''}`, num(o.itens), brl(o.valor)]))}</details>`).join('')
          : '<p class="empty">Sem pendentes neste recorte.</p>')))}`;
    },
    base() {
      const q = norm(busca);
      const ls = recorte().filter((l) => !q || norm(`${l.orc} ${l.cliente} ${l.item} ${l.descricao} ${l.motivo} ${l.conferir}`).includes(q));
      const conferir = recorte().filter((l) => l.conferir);
      const st = { A: 'Aprovado', R: 'Reprovado', P: 'Pendente' };
      return `${conferir.length ? `<div class="alert warn" style="margin-bottom:12px">${num(conferir.length)} linha(s) marcadas para conferir no DBC, somando ${brl(R.totais(conferir).valor)}. Digite "preço" ou "difere" na busca para listá-las.</div>` : ''}
        ${cartao(`Base tratada${estado.vend ? ` · ${esc(estado.vend)}` : ''}`, `Uma linha por item de orçamento, sem as repetições da exportação. ${atualizado}`,
          `<input class="input" id="busca" style="max-width:340px;margin-bottom:10px" placeholder="Orçamento, cliente, item ou motivo" value="${esc(busca)}">`
          + paginado('base', ls, (it) => tabela([['Orçamento'], ['Status'], ['Cliente'], ['Item'], ['Qt', 1], ['Unitário', 1], ['Total', 1], ['Conferir']],
            it.map((l) => [`<strong>${esc(l.orc)}</strong>`, st[l.st] + (l.motivo ? `<br><span class="small muted">${esc(l.motivo)}</span>` : ''), esc(l.cliente),
              `${esc(l.item)}<br><span class="small muted">${esc(l.descricao)}</span>`, num(l.qt), brl(l.unit), brl(l.total), esc(l.conferir)]))))}`;
    },
  };

  const desenhar = () => {
    el.querySelectorAll('[data-aba]').forEach((b) => b.classList.toggle('active', b.dataset.aba === estado.aba));
    el.querySelectorAll('[data-vend]').forEach((b) => b.classList.toggle('active', b.dataset.vend === estado.vend));
    const ls = recorte();
    corpo.innerHTML = ls.length ? telas[estado.aba](R.separar(ls, estado.descartes)) : '<div class="card empty">Nenhum orçamento neste vendedor e período.</div>';
    const b = corpo.querySelector('#busca');
    if (b) b.oninput = debounce(() => { busca = b.value; Object.keys(pagina).forEach((k) => delete pagina[k]); desenhar(); const n = corpo.querySelector('#busca'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }, 400);
    corpo.querySelectorAll('[data-pag]').forEach((x) => (x.onclick = () => { pagina[x.dataset.lista] = Number(x.dataset.pag); desenhar(); }));
  };
  const zerar = () => { Object.keys(pagina).forEach((k) => delete pagina[k]); busca = ''; desenhar(); };
  el.querySelectorAll('[data-aba]').forEach((b) => (b.onclick = () => { estado.aba = b.dataset.aba; zerar(); }));
  el.querySelectorAll('[data-vend]').forEach((b) => (b.onclick = () => { estado.vend = b.dataset.vend; zerar(); }));
  el.querySelector('#de').onchange = (e) => { estado.de = e.target.value; zerar(); };
  el.querySelector('#ate').onchange = (e) => { estado.ate = e.target.value; zerar(); };
  el.querySelector('#descartes').onchange = (e) => { estado.descartes = e.target.checked; zerar(); };
  el.querySelector('#exportar').onclick = () => exportar(recorte()).catch((e) => erro(e, 'Não foi possível exportar.'));
  desenhar();

  async function exportar(ls) {
    const s = R.separar(ls, estado.descartes);
    const st = { A: 'Aprovado', R: 'Reprovado', P: 'Pendente' };
    const resumo = [['Situação', 'Orçamentos', 'Linhas de item', 'Valor'],
      ...[['Perdidos', s.perdidos], ['Aprovados', s.aprovados], ['Pendentes', s.pendentes], ['Duplicidades e ajustes', s.descartes]].map(([n, l]) => { const t = R.totais(l); return [n, t.orcs, t.itens, t.valor]; })];
    await baixarExcel(`Orcamentos_${(estado.vend || 'Consolidado').replace(/[^\p{L}\p{N}]+/gu, '_')}_${hoje}.xlsx`, {
      Resumo: resumo,
      'Motivos de perda': [['Motivo', 'Orçamentos', 'Valor'], ...porMotivo(s.perdidos).map((g) => [g.chave, g.orcs, g.valor])],
      'Clientes que mais perderam': [['Cliente', 'Orçamentos', 'Valor'], ...rankingClientes(s.perdidos).map((g) => [g.chave, g.orcs, g.valor])],
      'Itens perdidos': [['Item', 'Descrição', 'Quantidade', 'Orçamentos', 'Valor'], ...rankingItens(s.perdidos).map((g) => [g.chave, g.linhas[0].descricao, g.qt, g.orcs, g.valor])],
      'Pendentes por cliente': [['Cliente', 'Orçamentos', 'Valor'], ...R.agrupar(s.pendentes, (l) => l.cliente).sort((a, b) => b.valor - a.valor).map((g) => [g.chave, g.orcs, g.valor])],
      'Base tratada': [['Vendedor', 'OrcId', 'Status', 'Motivo', 'Cliente', 'Item', 'Descrição', 'Família', 'Qt', 'Unit Final', 'Total', 'Emissão', 'Validade', 'Aprov/Reprov', 'Filial', 'Conferir'],
        ...ls.map((l) => [l.vendedor, l.orc, st[l.st], l.motivo, l.cliente, l.item, l.descricao, l.familia, l.qt, l.unit, l.total, dataBR(l.emissao), dataBR(l.validade), dataBR(l.decisao), l.filial, l.conferir])],
    });
  }
}

/** Lê a planilha "Orçamentos Emitidos" neste computador (sem converter as datas, para não perder a hora). */
export async function lerPlanilha(arquivo, perfis) {
  const { abas, nomes } = await lerExcel(arquivo);
  let faltando = [];
  for (const nome of nomes) {
    const m = mapearColunas(abas[nome], R.CAMPOS);
    if (m.faltando.length || m.inicio < 0) { faltando = m.faltando; continue; }
    const cab = abas[nome][m.inicio].map(norm);
    // Só cabeçalhos exatos: "Unit" não pode ser lido como "Unit Final", nem "Obs Seq" como "Observação".
    const mapa = Object.entries(R.CAMPOS).map(([, c]) => [c.campo, cab.findIndex((h) => c.rotulos.map(norm).includes(h))]).filter(([, i]) => i >= 0);
    const brutas = abas[nome].slice(m.inicio + 1).filter((l) => l && l.some((c) => c !== null && String(c).trim() !== ''))
      .map((l) => Object.fromEntries(mapa.map(([campo, i]) => [campo, l[i]])));
    return R.tratar(brutas, (v) => resolverNome(v, perfis));
  }
  throw new Error(`Não encontrei as colunas obrigatórias: ${faltando.join(', ')}. Envie a planilha "Orçamentos Emitidos".`);
}

/** Envio com prévia: só o responsável pelos dados grava (o banco recusa os demais). */
export function importarOrcamentos(ctx, aoConcluir, { arquivo: inicial } = {}) {
  if (!ctx.responsavelDados) { toast('Somente o responsável pelos dados atualiza os orçamentos.', 'erro'); return; }
  const m = modal({
    titulo: 'Atualizar orçamentos', largo: true, fixo: true,
    corpo: `<p class="muted">Envie a planilha <strong>Orçamentos Emitidos</strong> completa: ela substitui a base atual. A leitura é feita neste computador; o arquivo não é enviado.</p>
      <input class="input" type="file" data-arquivo accept=".xlsx,.xlsm,.xls,.ods" aria-label="Planilha de orçamentos">
      <div data-previa style="margin-top:12px"></div>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-confirmar disabled>Confirmar atualização</button>',
  });
  const previa = m.el.querySelector('[data-previa]');
  const ok = m.el.querySelector('[data-confirmar]');
  let pronto = null;

  const ler = async (arquivo) => {
    ok.disabled = true; pronto = null;
    previa.innerHTML = '<p class="muted">Lendo a planilha… arquivos grandes levam alguns segundos.</p>';
    try {
      await new Promise((r) => setTimeout(r, 30));
      const r = await lerPlanilha(arquivo, ctx.perfis);
      const grupos = [...r.grupos].sort((a, b) => cmp(a[0], b[0]));
      const bloco = (cls, tit, l) => (l.length ? `<div class="alert ${cls}"><strong>${tit}</strong><br>${l.map(esc).join('<br>')}</div>` : '');
      const linha = (nome, ls) => { const s = R.separar(ls); const [p, a, pe] = [s.perdidos, s.aprovados, s.pendentes].map(R.totais); return [esc(nome), num(p.orcs), brl(p.valor), num(a.orcs), brl(a.valor), num(pe.orcs), brl(pe.valor)]; };
      const total = linha('Consolidado', grupos.flatMap(([, l]) => l)); total.destaque = true;
      previa.innerHTML = bloco('danger', 'A atualização está bloqueada:', r.erros) + bloco('warn', 'Atenção (a atualização pode seguir):', r.avisos)
        + `<div class="alert info">${num(r.lidas)} linhas lidas → ${num(r.linhas)} linhas de item em ${num(r.orcamentos)} orçamentos (${num(r.lidas - r.linhas)} repetições removidas).</div>`
        + tabela([['Vendedor'], ['Perdidos', 1], ['Valor perdido', 1], ['Aprovados', 1], ['Valor aprovado', 1], ['Pendentes', 1], ['Valor pendente', 1]], [...grupos.map(([n, l]) => linha(n, l)), total]);
      if (!r.erros.length) { pronto = { grupos: grupos.map(([responsavel, linhas]) => ({ responsavel, linhas })), arquivo: arquivo.name, resumo: { lidas: r.lidas, linhas: r.linhas, orcamentos: r.orcamentos } }; ok.disabled = false; }
    } catch (e) { previa.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  };
  m.el.querySelector('[data-arquivo]').onchange = (e) => e.target.files[0] && ler(e.target.files[0]);
  if (inicial) ler(inicial);
  ok.onclick = async () => {
    ok.disabled = true; ok.textContent = 'Gravando…';
    try {
      await db.importarOrcamentos(pronto);
      toast('Base de orçamentos atualizada para todos os perfis.');
      m.fechar(); aoConcluir?.();
    } catch (e) { erro(e); ok.disabled = false; ok.textContent = 'Confirmar atualização'; }
  };
}
