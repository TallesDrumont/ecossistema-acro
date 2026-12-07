/* =====================================================================
   ORÇAMENTOS REPROVADOS — lifting · movimentação de cargas.
   A gestão carrega a planilha; cada vendedor vê os orçamentos do seu perfil.
   Regras de tratamento: somente Status = "Reprovado" e com motivo informado;
   linhas do mesmo orçamento (OrcId) são consolidadas.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho, abrirImportador, resolverNome, seletorVendedor } from '../comum.js';
import { esc, norm, brl, brlCurto, num, paraNumero, paraDataISO, dataBR, nomeMes, dataHoraBR, barras, paginar, debounce } from '../util.js';
import { ICONES } from '../catalogo.js';

const CAMPOS = [
  { campo: 'status', rotulos: ['Status', 'Situação'], obrigatorio: true },
  { campo: 'motivo', rotulos: ['Motivo de reprovação', 'Motivo reprovação', 'Motivo'], obrigatorio: true },
  { campo: 'orc', rotulos: ['OrcId', 'Orçamento', 'Nº Orçamento', 'Orc'], obrigatorio: true },
  { campo: 'total', rotulos: ['Total', 'Valor total', 'Valor'], obrigatorio: true },
  { campo: 'qt', rotulos: ['Qt', 'Qtde', 'Quantidade'] },
  { campo: 'vendedor', rotulos: ['Vendedor'], obrigatorio: true },
  { campo: 'emissao', rotulos: ['Emissão', 'Data de emissão', 'Data emissão'] },
  { campo: 'reprovacao', rotulos: ['Data de reprovação', 'Data reprovação', 'Reprovado em'] },
  { campo: 'filial', rotulos: ['Filial', 'Unidade'] },
  { campo: 'familia', rotulos: ['Família material', 'Família', 'Familia'] },
  { campo: 'cliente', rotulos: ['Cliente', 'Nome do cliente'] },
  { campo: 'grupo', rotulos: ['Grupo econômico', 'Grupo'] },
  { campo: 'condicao', rotulos: ['Condição comercial', 'Condição de pagamento'] },
];

export async function render(el, ctx) {
  const bases = await db.bases('orcamentos', { referencia: 'atual' });
  const todos = bases.flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: b.responsavel })));
  const info = bases[0];
  let vend = ctx.veTudo('orcamentos') ? '' : ctx.perfil.nome, busca = '', pagina = 1;

  el.innerHTML = cabecalho('Lifting · movimentação de cargas', 'Orçamentos reprovados',
    ctx.veTudo('orcamentos') ? 'Visão consolidada e atualização da base comercial.' : 'Acompanhe suas oportunidades perdidas e os principais motivos de reprovação.',
    `${ctx.veTudo('orcamentos') ? seletorVendedor(ctx.perfis, '') : ''}${ctx.gestao ? `<button class="btn" id="importar">${ICONES.upload} Carregar planilha</button>` : ''}`) + '<div id="corpo"></div>';

  const desenhar = () => {
    const c = el.querySelector('#corpo');
    if (!todos.length) { c.innerHTML = `<div class="card empty"><h3>A base ainda não foi publicada</h3><p>Um administrador precisa carregar a planilha Excel para disponibilizar os indicadores.</p></div>`; return; }
    const l = todos.filter((x) => !vend || x.vendedor === vend);
    if (!l.length) { c.innerHTML = '<div class="card empty">Nenhum orçamento associado a este perfil nesta base.</div>'; return; }
    const total = l.reduce((s, x) => s + x.total, 0);
    const vals = l.map((x) => x.total).sort((a, b) => a - b);
    const mediana = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
    const dias = l.filter((x) => x.emissao && x.reprovacao).map((x) => (new Date(x.reprovacao) - new Date(x.emissao)) / 864e5);
    const agrupar = (campo, rot = (k) => k) => Object.entries(l.reduce((a, x) => { const k = x[campo] || 'Não informado'; a[k] = (a[k] || 0) + x.total; return a; }, {}))
      .map(([k, v]) => ({ rotulo: rot(k), valor: v, chave: k })).sort((a, b) => b.valor - a.valor);
    const motivos = agrupar('motivo');
    const meses = Object.entries(l.reduce((a, x) => { const k = (x.emissao || '').slice(0, 7); if (k) a[k] = (a[k] || 0) + x.total; return a; }, {})).sort().map(([k, v]) => ({ rotulo: nomeMes(k), valor: v }));
    const q = norm(busca);
    const tabela = l.filter((x) => !q || norm(`${x.orc} ${x.cliente} ${x.grupo} ${x.familia} ${x.motivo}`).includes(q)).sort((a, b) => b.total - a.total);
    const pg = paginar(tabela, pagina);

    c.innerHTML = `
      <div class="grid grid-4" style="margin-bottom:16px">
        <div class="kpi accent"><div class="lbl">Valor reprovado</div><div class="val">${brlCurto(total)}</div><div class="sub">Soma do campo Total na base tratada</div></div>
        <div class="kpi"><div class="lbl">Orçamentos</div><div class="val">${num(l.length)}</div><div class="sub">após tratamento</div></div>
        <div class="kpi"><div class="lbl">Ticket mediano por orçamento</div><div class="val">${brl(mediana)}</div><div class="sub">Ticket médio: ${brl(total / l.length)}</div></div>
        <div class="kpi"><div class="lbl">Tempo até a reprovação</div><div class="val">${dias.length ? num(Math.round(dias.reduce((a, b) => a + b, 0) / dias.length)) + ' dias' : '—'}</div><div class="sub">média entre emissão e reprovação</div></div>
      </div>
      <div class="grid grid-2">
        <div class="card"><h3>Motivos de reprovação</h3><p class="small muted">Distribuição do valor por motivo</p>${barras(motivos.slice(0, 10), { formato: brlCurto })}</div>
        <div class="card"><h3>Evolução mensal</h3><p class="small muted">Valor reprovado por mês de emissão</p>${meses.length ? barras(meses, { formato: brlCurto, lime: true }) : '<p class="small muted">A planilha não contém datas de emissão.</p>'}</div>
        <div class="card"><h3>Famílias com maior valor</h3><p class="small muted">Ranking por valor cotado</p>${l.some((x) => x.familia) ? barras(agrupar('familia').slice(0, 10), { formato: brlCurto }) : '<p class="small muted">A planilha não contém família de produto.</p>'}</div>
        <div class="card"><h3>Orçamentos por unidade</h3>${l.some((x) => x.filial) ? barras(agrupar('filial'), { formato: brlCurto, lime: true }) : '<p class="small muted">A planilha não contém filial.</p>'}</div>
      </div>
      <div class="card" style="margin-top:16px"><div class="card-head"><div><h3>Orçamentos da base</h3><p class="small muted">Base consolidada, por valor reprovado. ${info ? `Atualizada em ${dataHoraBR(info.importado_em)}.` : ''}</p></div>
        <input class="input" style="max-width:320px" id="busca" placeholder="Orçamento, cliente, família ou motivo" value="${esc(busca)}"></div>
        <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Orçamento</th><th>Cliente / grupo econômico</th>${ctx.veTudo('orcamentos') ? '<th>Vendedor</th>' : ''}<th>Família</th><th>Motivo</th><th>Emissão</th><th class="num">Total</th></tr></thead><tbody>
        ${pg.itens.map((x) => `<tr><td data-label="Orçamento"><strong>${esc(x.orc)}</strong></td><td data-label="Cliente">${esc(x.cliente || '—')}<br><span class="small muted">${esc(x.grupo || '')}</span></td>
          ${ctx.veTudo('orcamentos') ? `<td data-label="Vendedor">${esc(x.vendedor)}</td>` : ''}<td data-label="Família">${esc(x.familia || '—')}</td><td data-label="Motivo">${esc(x.motivo)}</td>
          <td data-label="Emissão">${dataBR(x.emissao)}</td><td class="num" data-label="Total">${brl(x.total)}</td></tr>`).join('')}
        </tbody></table></div>${pg.html}</div>`;
    const b = c.querySelector('#busca');
    b.oninput = debounce(() => { busca = b.value; pagina = 1; desenhar(); c.querySelector('#busca').focus(); }, 400);
    c.querySelectorAll('[data-pag]').forEach((x) => (x.onclick = () => { pagina = Number(x.dataset.pag); desenhar(); }));
  };
  el.querySelector('[data-vendedor]')?.addEventListener('change', (e) => { vend = e.target.value; pagina = 1; desenhar(); });
  desenhar();

  el.querySelector('#importar')?.addEventListener('click', () => abrirImportador({
    titulo: 'Atualizar orçamentos reprovados',
    descricao: 'Carregue a planilha Excel. A nova versão será publicada para os perfis do Ecossistema. Apenas orçamentos com Status "Reprovado" e motivo informado são considerados.',
    campos: CAMPOS,
    processar: (objs) => {
      let ignoradas = 0; const erros = [], avisos = []; const porOrc = new Map();
      for (const o of objs) {
        if (norm(o.status) !== 'REPROVADO' || !o.motivo) { ignoradas++; continue; }
        let v = resolverNome(o.vendedor, ctx.perfis);
        if (!v) { v = String(o.vendedor || 'Sem vendedor').trim(); avisos.push(`Vendedor "${v}" não corresponde a nenhum perfil: os orçamentos dele ficarão visíveis apenas para a gestão.`); }
        const id = String(o.orc ?? '').trim();
        const atual = porOrc.get(id);
        const t = paraNumero(o.total) || 0;
        if (atual) { atual.total += t; atual.qt += paraNumero(o.qt) || 0; continue; }
        porOrc.set(id, { orc: id, vendedor: v, total: t, qt: paraNumero(o.qt) || 0, motivo: String(o.motivo).trim(), emissao: paraDataISO(o.emissao), reprovacao: paraDataISO(o.reprovacao),
          filial: o.filial || '', familia: o.familia || '', cliente: o.cliente || '', grupo: o.grupo || '', condicao: o.condicao || '' });
      }
      if (!porOrc.size && !erros.length) erros.push('Nenhum orçamento elegível foi encontrado após aplicar os filtros.');
      const grupos = {};
      for (const x of porOrc.values()) { const { vendedor, ...r } = x; (grupos[vendedor] ||= []).push(r); }
      return {
        erros: [...new Set(erros)], avisos, dados: grupos,
        previa: `<div class="alert info">${porOrc.size} orçamentos reprovados · ${ignoradas} linhas ignoradas (outro status ou sem motivo).</div>
          <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th class="num">Orçamentos</th><th class="num">Valor</th></tr></thead><tbody>
          ${Object.entries(grupos).map(([v, ls]) => `<tr><td>${esc(v)}</td><td class="num">${ls.length}</td><td class="num">${brl(ls.reduce((s, x) => s + x.total, 0))}</td></tr>`).join('')}</tbody></table></div>`,
      };
    },
    confirmar: async (grupos, _f, arq) => {
      await db.substituirBase('orcamentos', 'principal', 'atual', Object.entries(grupos).map(([responsavel, linhas]) => ({ responsavel, linhas })), arq.name);
      render(el, ctx); return 'Base de orçamentos reprovados publicada.';
    },
  }));
}
