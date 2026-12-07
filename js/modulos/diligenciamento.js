/* =====================================================================
   DILIGENCIAMENTO — acompanhamento de pedidos (consulta somente leitura).
   PV, cliente e datas do processo. No v168 os dados vinham da API do
   portal de Diligenciamento; aqui a gestão publica a exportação (Excel/CSV)
   do Diligenciamento. Pedidos sem vendedor ficam visíveis a todos da área.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho, abrirImportador, tabelaPrevia, resolverNome } from '../comum.js';
import { esc, norm, dataBR, paraDataISO, hojeISO, dataHoraBR, debounce, paginar, opcoes } from '../util.js';
import { ICONES } from '../catalogo.js';

const CAMPOS = [
  { campo: 'pv', rotulos: ['PV', 'Pedido', 'Pedido de venda', 'Nº PV', 'Numero PV'], obrigatorio: true },
  { campo: 'cliente', rotulos: ['Cliente', 'Nome do cliente', 'Razão social'], obrigatorio: true },
  { campo: 'vendedor', rotulos: ['Vendedor', 'Responsável'] },
  { campo: 'inicio', rotulos: ['Data de início', 'Data inicio', 'Início', 'Emissão', 'Data do pedido'] },
  { campo: 'previsto', rotulos: ['Data prevista de entrega', 'Previsão de entrega', 'Entrega prevista', 'Prazo'] },
  { campo: 'finalizado', rotulos: ['Data de finalização', 'Finalização', 'Data finalizacao', 'Entregue em'] },
  { campo: 'motivo', rotulos: ['Motivos do atraso', 'Motivo do atraso', 'Motivo', 'Observação'] },
  { campo: 'status', rotulos: ['Status', 'Situação'] },
];

/** Situação calculada a partir das datas e do status.
 *  Dossiê do Diligenciamento: status exatamente FINALIZADO ou FATURADO conta como
 *  concluído (não comprova a entrega física); cancelamento é identificado pelo status. */
function situacao(x) {
  const hoje = hojeISO();
  const st = String(x.status || '').trim().toUpperCase();
  if (st.startsWith('CANCELAD')) return ['Cancelado', ''];
  if (x.finalizado) return x.previsto && x.finalizado > x.previsto ? ['Finalizado com atraso', 'warn'] : ['Finalizado', 'ok'];
  if (st === 'FINALIZADO' || st === 'FATURADO') return ['Finalizado (pelo status)', 'ok'];
  if (x.previsto && x.previsto < hoje) return ['Em atraso', 'danger'];
  return ['Em andamento', 'info'];
}

export async function render(el, ctx) {
  // Como no v168: administradores veem todos os pedidos; os demais, os próprios
  // (a separação por vendedor é feita no banco).
  const bases = await db.bases('diligenciamento', { referencia: 'atual' });
  const base = bases[0];
  const itens = bases.flatMap((b) => b.linhas.map((l) => ({ ...l, vendedor: l.vendedor || b.responsavel || '' })));
  let pagina = 1;

  el.innerHTML = cabecalho('Acompanhamento de pedidos', 'Diligenciamento',
    'PV, cliente e datas do processo em uma consulta somente leitura.',
    ctx.gestao ? `<button class="btn" id="importar">${ICONES.upload} Atualizar base</button>` : '') + `
    <p class="small muted">Status FINALIZADO ou FATURADO conta como concluído, mas não comprova a entrega física.</p>
    <div class="card">
      <div class="toolbar">
        <input class="input search" id="busca" placeholder="Digite o PV ou nome do cliente">
        <select class="input" id="sit">${opcoes(['Em andamento', 'Em atraso', 'Finalizado', 'Finalizado (pelo status)', 'Finalizado com atraso', 'Cancelado'], '', 'Todas as situações')}</select>
      </div>
      <div id="tab"></div>
      <p class="small muted" style="margin-top:8px">${base ? `Base de ${dataHoraBR(base.importado_em)} · ${esc(base.importado_por || '')}` : 'A base ainda não foi publicada.'}</p>
    </div>`;

  const desenhar = () => {
    const q = norm(el.querySelector('#busca').value);
    const s = el.querySelector('#sit').value;
    const l = itens.filter((x) => (!q || norm(`${x.pv} ${x.cliente}`).includes(q)) && (!s || situacao(x)[0] === s));
    const pg = paginar(l, pagina);
    el.querySelector('#tab').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
      <th>PV</th><th>Cliente</th><th>Vendedor</th><th>Início</th><th>Entrega prevista</th><th>Finalização</th><th>Situação</th><th>Motivos do atraso</th></tr></thead><tbody>
      ${pg.itens.map((x) => { const [t, c] = situacao(x); return `<tr><td data-label="PV"><strong>${esc(x.pv)}</strong></td><td data-label="Cliente">${esc(x.cliente)}</td>
        <td data-label="Vendedor">${esc(x.vendedor || '—')}</td><td data-label="Início">${dataBR(x.inicio)}</td><td data-label="Entrega prevista">${dataBR(x.previsto)}</td>
        <td data-label="Finalização">${dataBR(x.finalizado)}</td><td data-label="Situação"><span class="badge ${c}">${t}</span>${x.status ? `<br><span class="small muted">${esc(x.status)}</span>` : ''}</td>
        <td data-label="Motivos">${esc(x.motivo || '')}</td></tr>`; }).join('')}
      </tbody></table></div>${pg.html}` : '<p class="empty">Nenhum registro encontrado para este filtro.</p>';
    el.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => { pagina = Number(b.dataset.pag); desenhar(); }));
  };
  el.querySelector('#busca').oninput = debounce(() => { pagina = 1; desenhar(); });
  el.querySelector('#sit').onchange = () => { pagina = 1; desenhar(); };
  desenhar();

  el.querySelector('#importar')?.addEventListener('click', () => abrirImportador({
    titulo: 'Atualizar base de diligenciamento',
    descricao: 'A nova planilha substitui a base anterior.',
    campos: CAMPOS,
    modelo: { arquivo: 'Modelo - Diligenciamento.xlsx', abas: { Pedidos: [['PV', 'Cliente', 'Vendedor', 'Data de início', 'Data prevista de entrega', 'Data de finalização', 'Motivos do atraso', 'Status']] } },
    processar: (objs) => {
      const linhas = objs.map((o) => ({
        pv: String(o.pv ?? '').trim(), cliente: o.cliente || '', vendedor: resolverNome(o.vendedor, ctx.perfis) || o.vendedor || '',
        inicio: paraDataISO(o.inicio), previsto: paraDataISO(o.previsto), finalizado: paraDataISO(o.finalizado), motivo: o.motivo || '', status: o.status || '',
      })).filter((x) => x.pv);
      return { dados: linhas, previa: `<div class="alert info">${linhas.length} pedidos lidos.</div>` + tabelaPrevia(linhas, [['pv', 'PV'], ['cliente', 'Cliente'], ['vendedor', 'Vendedor'], ['previsto', 'Previsto'], ['finalizado', 'Finalizado']]) };
    },
    confirmar: async (linhas, _f, arq) => {
      const grupos = {};
      for (const l of linhas) (grupos[l.vendedor || ''] ||= []).push(l);
      await db.substituirBase('diligenciamento', 'principal', 'atual', Object.entries(grupos).map(([v, ls]) => ({ responsavel: v || null, linhas: ls })), arq.name);
      render(el, ctx); return 'Base de diligenciamento atualizada.';
    },
  }));
}
