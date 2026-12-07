/* =====================================================================
   RELATÓRIOS · DESEMPENHO COMERCIAL
   Faturamento por período, produto e composição fiscal, a partir da
   planilha de notas/linhas faturadas. Área restrita (no v168, somente
   Cristiani Ramos — base GRAN SERVICE): só quem tem a área liberada vê e
   importa; o administrador não tem acesso automático. Os totais são somados das linhas detalhadas e
   conferidos contra a linha de total da planilha, quando existir.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho, abrirImportador, resolverNome, seletorVendedor, tabelaPrevia } from '../comum.js';
import { esc, norm, brl, brlCurto, num, paraNumero, paraDataISO, dataBR, nomeMes, dataHoraBR, barras, paginar, debounce, opcoes } from '../util.js';
import { ICONES } from '../catalogo.js';

const CAMPOS = [
  { campo: 'emissao', rotulos: ['Emissão', 'Data de emissão', 'Data emissão', 'Data'], obrigatorio: true },
  { campo: 'descricao', rotulos: ['Descrição', 'Descrição do item', 'Produto'], obrigatorio: true },
  { campo: 'bruto', rotulos: ['Valor total', 'Total', 'Valor bruto', 'Faturamento bruto', 'Valor'], obrigatorio: true },
  { campo: 'codigo', rotulos: ['Código', 'Codigo', 'Cód. produto'] },
  { campo: 'qtd', rotulos: ['Quantidade', 'Qtde', 'Qt'] },
  { campo: 'unitario', rotulos: ['Valor unitário', 'Preço unitário', 'Vl. unitário'] },
  { campo: 'liquido', rotulos: ['Valor sem impostos', 'Faturamento sem impostos', 'Valor líquido', 'Líquido'] },
  { campo: 'icms', rotulos: ['ICMS', 'Valor ICMS'] },
  { campo: 'ipi', rotulos: ['IPI', 'Valor IPI'] },
  { campo: 'pis', rotulos: ['PIS', 'Valor PIS'] },
  { campo: 'cofins', rotulos: ['COFINS', 'Valor COFINS'] },
  { campo: 'nota', rotulos: ['Nota fiscal', 'NF', 'Nº NF', 'Documento'] },
  { campo: 'cliente', rotulos: ['Cliente', 'Nome do cliente'] },
  { campo: 'grupo', rotulos: ['Grupo econômico', 'Grupo'] },
  { campo: 'vendedor', rotulos: ['Vendedor'] },
];

export async function render(el, ctx) {
  const bases = await db.bases('relatorios', { referencia: 'atual' });
  const todas = bases.flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: b.responsavel })));
  const info = bases[0];
  const meses = [...new Set(todas.map((x) => (x.emissao || '').slice(0, 7)).filter(Boolean))].sort();
  const f = { vend: '', de: meses[0] || '', ate: meses[meses.length - 1] || '', q: '', pagina: 1 };

  el.innerHTML = cabecalho('Relatórios · desempenho comercial', 'Faturamento por período e produto',
    'Consulte o faturamento da GRAN SERVICE por período, produto e composição fiscal.',
    ctx.pode('relatorios') ? `<button class="btn" id="importar">${ICONES.upload} Atualizar base</button>` : '') + `
    <div class="card no-print" style="margin-bottom:16px"><div class="toolbar" style="margin:0" aria-label="Filtros do relatório">
      ${new Set(todas.map((x) => x.vendedor)).size > 1 ? `<select class="input" data-vendedor>${opcoes([...new Set(todas.map((x) => x.vendedor))], '', 'Todas as áreas')}</select>` : ''}
      <label class="small">De <select class="input" id="de">${opcoes(meses.map((m) => [m, nomeMes(m)]), f.de)}</select></label>
      <label class="small">Até <select class="input" id="ate">${opcoes(meses.map((m) => [m, nomeMes(m)]), f.ate)}</select></label>
      <input class="input search" id="q" placeholder="Buscar descrição ou código">
    </div></div><div id="corpo"></div>`;

  const desenhar = () => {
    const c = el.querySelector('#corpo');
    const q = norm(f.q);
    const l = todas.filter((x) => (!f.vend || x.vendedor === f.vend) && (!f.de || (x.emissao || '') >= f.de) && (!f.ate || (x.emissao || '').slice(0, 7) <= f.ate)
      && (!q || norm(`${x.descricao} ${x.codigo}`).includes(q)));
    if (!todas.length) { c.innerHTML = '<div class="card empty">A base de relatórios ainda não foi publicada.</div>'; return; }
    const soma = (k) => l.reduce((s, x) => s + (x[k] || 0), 0);
    const bruto = soma('bruto'), liquido = soma('liquido');
    const impostos = ['icms', 'ipi', 'pis', 'cofins'].map((k) => ({ rotulo: k.toUpperCase(), valor: soma(k) })).filter((x) => x.valor);
    const porMes = Object.entries(l.reduce((a, x) => { const k = (x.emissao || '').slice(0, 7); a[k] = (a[k] || 0) + x.bruto; return a; }, {})).sort().map(([k, v]) => ({ rotulo: nomeMes(k), valor: v }));
    const porProd = Object.entries(l.reduce((a, x) => { a[x.descricao] = (a[x.descricao] || 0) + x.bruto; return a; }, {})).map(([k, v]) => ({ rotulo: k, valor: v })).sort((a, b) => b.valor - a.valor);
    const pg = paginar([...l].sort((a, b) => (b.emissao || '').localeCompare(a.emissao || '')), f.pagina);
    c.innerHTML = `
      ${bases.find((b) => b.linhas.some((x) => x._aviso)) ? '<div class="alert warn">Totais da planilha não conciliam com a soma das linhas detalhadas. Confira o arquivo de origem.</div>' : ''}
      <div class="grid grid-4" style="margin-bottom:16px">
        <div class="kpi accent"><div class="lbl">Faturamento bruto detalhado</div><div class="val">${brlCurto(bruto)}</div><div class="sub">${num(l.length)} linhas de faturamento</div></div>
        <div class="kpi"><div class="lbl">Faturamento sem impostos</div><div class="val">${liquido ? brlCurto(liquido) : '—'}</div></div>
        <div class="kpi"><div class="lbl">Impostos destacados</div><div class="val">${brlCurto(impostos.reduce((s, x) => s + x.valor, 0))}</div></div>
        <div class="kpi"><div class="lbl">Produtos distintos</div><div class="val">${num(porProd.length)}</div></div>
      </div>
      <div class="grid grid-2">
        <div class="card"><h3>Faturamento por mês de emissão</h3><p class="small muted">Valores somados das linhas detalhadas, agrupados pela data de emissão.</p>${barras(porMes, { formato: brlCurto })}</div>
        <div class="card"><h3>Faturamento por produto</h3>${barras(porProd.slice(0, 12), { formato: brlCurto, lime: true })}
          ${impostos.length ? `<h4 style="margin-top:14px">Composição fiscal</h4>${barras(impostos, { formato: brlCurto })}` : ''}</div>
      </div>
      <div class="card" style="margin-top:16px"><h3>Linhas do relatório</h3><p class="small muted">Registros originais filtrados por período e produto, com data, preço unitário e valores fiscais.</p>
        ${l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Emissão</th><th>Código</th><th>Descrição do item</th><th>Cliente</th><th class="num">Qtde</th><th class="num">Valor unitário</th><th class="num">Total</th><th class="num">Sem impostos</th></tr></thead><tbody>
        ${pg.itens.map((x) => `<tr><td data-label="Emissão">${dataBR(x.emissao)}</td><td data-label="Código">${esc(x.codigo || '')}</td><td data-label="Descrição">${esc(x.descricao)}</td>
          <td data-label="Cliente">${esc(x.cliente || '')}${x.grupo ? `<br><span class="small muted">Grupo econômico: ${esc(x.grupo)}</span>` : ''}</td>
          <td class="num" data-label="Qtde">${num(x.qtd)}</td><td class="num" data-label="Unitário">${brl(x.unitario)}</td><td class="num" data-label="Total">${brl(x.bruto)}</td><td class="num" data-label="Sem impostos">${brl(x.liquido)}</td></tr>`).join('')}
        </tbody></table></div>${pg.html}` : '<p class="empty">Nenhum registro encontrado para os filtros selecionados.</p>'}
        <p class="small muted">Fonte única: ${esc(info?.arquivo || '—')} · ${info ? dataHoraBR(info.importado_em) : ''}</p></div>`;
    c.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => { f.pagina = Number(b.dataset.pag); desenhar(); }));
  };
  el.querySelector('[data-vendedor]')?.addEventListener('change', (e) => { f.vend = e.target.value; f.pagina = 1; desenhar(); });
  el.querySelector('#de').onchange = (e) => { f.de = e.target.value; f.pagina = 1; desenhar(); };
  el.querySelector('#ate').onchange = (e) => { f.ate = e.target.value; f.pagina = 1; desenhar(); };
  el.querySelector('#q').oninput = debounce((e) => { f.q = e.target.value; f.pagina = 1; desenhar(); });
  desenhar();

  el.querySelector('#importar')?.addEventListener('click', () => abrirImportador({
    titulo: 'Atualizar base de relatórios',
    descricao: 'Planilha com uma linha por item faturado. Sem a coluna Vendedor, escolha abaixo a quem a base pertence. Linhas de total são ignoradas e usadas apenas para conferência.',
    extras: `<label class="field"><span>Vendedor da base (quando a planilha não tiver a coluna Vendedor)</span><select class="input" name="vendPadrao">${opcoes(ctx.perfis.filter((p) => p.ativo).map((p) => p.nome), 'Cristiani Ramos', 'Selecione…')}</select></label>`,
    campos: CAMPOS,
    processar: (objs, form) => {
      const erros = []; const grupos = {}; let totalPlanilha = null;
      for (const o of objs) {
        if (/^TOTAL/.test(norm(o.descricao)) || /^TOTAL/.test(norm(o.emissao))) { totalPlanilha = paraNumero(o.bruto); continue; }
        const emissao = paraDataISO(o.emissao);
        if (!emissao) continue;
        const v = o.vendedor ? resolverNome(o.vendedor, ctx.perfis) : form.vendPadrao.value;
        if (!v) { erros.push(`Atribuição não confirmada: vendedor "${o.vendedor || ''}" não encontrado.`); continue; }
        (grupos[v] ||= []).push({ emissao, descricao: o.descricao, codigo: o.codigo ?? '', qtd: paraNumero(o.qtd), unitario: paraNumero(o.unitario), bruto: paraNumero(o.bruto) || 0,
          liquido: paraNumero(o.liquido), icms: paraNumero(o.icms), ipi: paraNumero(o.ipi), pis: paraNumero(o.pis), cofins: paraNumero(o.cofins), nota: o.nota ?? '', cliente: o.cliente || '', grupo: o.grupo || '' });
      }
      const todasL = Object.values(grupos).flat();
      const soma = todasL.reduce((s, x) => s + x.bruto, 0);
      const diverge = totalPlanilha != null && Math.abs(totalPlanilha - soma) > 1;
      if (diverge) todasL.forEach((x) => (x._aviso = true));
      return {
        erros: [...new Set(erros)], dados: grupos,
        previa: `<div class="alert ${diverge ? 'warn' : 'info'}">${todasL.length} linhas · soma das linhas detalhadas ${brl(soma)}${totalPlanilha != null ? ` · o total destacado no arquivo é ${brl(totalPlanilha)}` : ''}.</div>` + tabelaPrevia(todasL, [['emissao', 'Emissão'], ['descricao', 'Descrição'], ['bruto', 'Total']]),
      };
    },
    confirmar: async (grupos, _f, arq) => {
      await db.substituirBase('relatorios', 'principal', 'atual', Object.entries(grupos).map(([responsavel, linhas]) => ({ responsavel, linhas })), arq.name);
      render(el, ctx); return 'Base de relatórios atualizada.';
    },
  }));
}
