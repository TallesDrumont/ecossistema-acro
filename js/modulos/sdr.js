/* =====================================================================
   GESTÃO SDR — prospecção (área restrita: só Silvio Silva no v168).
   Campos, status e indicadores do portal v168 (lib/sdr-model.ts).
   Cada atualização registra o motivo/resultado no histórico permanente.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho, abrirImportador, abrirHistorico, tabelaPrevia } from '../comum.js';
import { esc, norm, num, dataBR, paraDataISO, nomeMes, modal, lerForm, toast, erro, opcoes, debounce, paginar, barras, hojeISO } from '../util.js';
import { ICONES } from '../catalogo.js';

export const SDR_STATUS = ['Stand-by', 'Em prospecção', 'Visita agendada', 'Visita realizada', 'Suspenso', 'Finalizado', 'Sem status'];
const CAMPOS = [ // [chave, rótulo, tipo]
  ['company', 'Empresa *', 'text'], ['code', 'Código', 'text'], ['profile', 'Perfil', 'text'], ['classification', 'Análise TA', 'ta'],
  ['seller', 'Vendedor', 'text'], ['sellerRole', 'Função do vendedor', 'text'],
  ['contact', 'Contato', 'textarea'], ['contactRole', 'Função do contato', 'text'], ['email', 'E-mail', 'text'], ['phone', 'Telefone', 'text'], ['linkedin', 'LinkedIn', 'text'],
  ['status', 'Status *', 'status'], ['nextAction', 'Próxima ação', 'text'], ['nextDate', 'Data do retorno', 'date'], ['visitDate', 'Data da visita', 'date'],
  ['notes', 'Observação', 'textarea'],
];
const IMPORT = CAMPOS.map(([campo, rot]) => ({ campo, rotulos: [rot.replace(' *', ''), ...(campo === 'company' ? ['Razão social', 'Nome'] : campo === 'nextDate' ? ['Retorno', 'Próximo retorno'] : campo === 'classification' ? ['Classificação'] : [])], obrigatorio: campo === 'company' }));
let aba = 'painel', pagina = 1;

/** Indicadores do painel (porte de sdrMetrics). */
function metricas(rows) {
  const hoje = hojeISO();
  const ativos = rows.filter((r) => !['Finalizado', 'Suspenso'].includes(r.status));
  return {
    total: rows.length, ativos: ativos.length, finalizados: rows.filter((r) => r.status === 'Finalizado').length,
    vencidos: ativos.filter((r) => r.nextDate && r.nextDate < hoje), prioridade: ativos.filter((r) => r.classification === 'A'),
    semContato: rows.filter((r) => ![r.email, r.phone, r.linkedin].some((v) => String(v || '').trim() && !/^n$/i.test(String(v).trim()))),
    semVendedor: rows.filter((r) => !r.seller), semRetorno: ativos.filter((r) => !r.nextDate),
  };
}

export async function render(el, ctx) {
  if (!ctx.pode('sdr')) { el.innerHTML = '<div class="card"><h2>Área restrita</h2><p class="muted">Gestão SDR é de uso exclusivo de quem tem a área liberada.</p></div>'; return; }
  const regs = await db.registros('sdr', { tipo: 'empresa' });
  const rows = regs.map((r) => ({ ...r.dados, _id: r.id }));
  el.innerHTML = cabecalho(`Gestão de prospecção · ${ctx.perfil.nome}`, 'Gestão SDR', 'Empresas, contatos e acompanhamento comercial com histórico permanente.',
    `<button class="btn secondary" id="hist">Histórico</button><button class="btn secondary" id="imp">${ICONES.upload} Importar Excel</button><button class="btn" id="nova">${ICONES.mais} Nova empresa</button>`) + `
    <div class="tabs"><button data-aba="painel" class="${aba === 'painel' ? 'active' : ''}">Painel de controle</button><button data-aba="base" class="${aba === 'base' ? 'active' : ''}">Base de empresas</button></div>
    <div id="corpo"></div>`;
  el.querySelectorAll('[data-aba]').forEach((b) => (b.onclick = () => { aba = b.dataset.aba; render(el, ctx); }));
  el.querySelector('#nova').onclick = () => editar(null);
  el.querySelector('#hist').onclick = () => abrirHistorico({ modulo: 'sdr' }, 'Histórico da prospecção', (d) => d?.company);
  const corpo = el.querySelector('#corpo');
  const porId = (id) => regs.find((r) => r.id === id);

  const painel = () => {
    const meses = [...new Set(rows.map((e) => (e.nextDate || '').slice(0, 7)).filter(Boolean))].sort();
    corpo.innerHTML = `<div class="toolbar"><select class="input" id="mes">${opcoes(meses.map((m) => [m, nomeMes(m)]), '', 'Mês do próximo retorno: todos')}</select></div><div id="p"></div>`;
    const draw = () => {
      const m = corpo.querySelector('#mes').value;
      const l = rows.filter((e) => !m || (e.nextDate || '').startsWith(m));
      const M = metricas(l);
      const cont = (f, base) => (base || [...new Set(l.map(f))]).map((rotulo) => ({ rotulo, valor: l.filter((e) => f(e) === rotulo).length })).filter((x) => x.valor || base).sort((a, b) => b.valor - a.valor);
      corpo.querySelector('#p').innerHTML = `
        <div class="grid grid-4" style="margin-bottom:16px">
          <div class="kpi accent"><div class="lbl">Empresas na seleção</div><div class="val">${num(M.total)}</div><div class="sub">${num(M.ativos)} ativas · ${num(M.finalizados)} finalizadas</div></div>
          <div class="kpi"><div class="lbl">Retornos vencidos</div><div class="val">${num(M.vencidos.length)}</div></div>
          <div class="kpi"><div class="lbl">Prioridade (TA = A)</div><div class="val">${num(M.prioridade.length)}</div></div>
          <div class="kpi"><div class="lbl">Sem contato utilizável</div><div class="val">${num(M.semContato.length)}</div><div class="sub">sem e-mail, telefone ou LinkedIn</div></div>
        </div>
        <div class="grid grid-3">
          <div class="card"><h3>Distribuição por status</h3>${barras(cont((e) => e.status || 'Sem status', SDR_STATUS))}</div>
          <div class="card"><h3>Empresas por vendedor</h3>${barras(cont((e) => e.seller || 'Sem vendedor'), { lime: true })}</div>
          <div class="card"><h3>Classificação Análise TA</h3>${barras(cont((e) => e.classification || 'Sem classificação', ['A', 'B', 'C', 'Sem classificação']))}</div>
        </div>
        <div class="card" style="margin-top:16px"><h3>Pontos de atenção</h3>
          <ul><li>${M.semRetorno.length} empresas em acompanhamento sem data de retorno.</li><li>${M.semVendedor.length} empresas sem vendedor responsável.</li><li>${M.vencidos.length} retornos com data vencida.</li></ul>
          ${M.vencidos.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Empresa</th><th>Retorno</th><th>Próxima ação</th></tr></thead><tbody>
            ${M.vencidos.slice(0, 8).map((e) => `<tr class="clickable" data-id="${e._id}"><td>${esc(e.company)}</td><td>${dataBR(e.nextDate)}</td><td>${esc(e.nextAction || '')}</td></tr>`).join('')}</tbody></table></div>
            ${M.vencidos.length > 8 ? `<p class="small muted">Exibindo 8 de ${M.vencidos.length}. Consulte todos na base.</p>` : ''}` : ''}</div>`;
      corpo.querySelectorAll('tr[data-id]').forEach((tr) => (tr.onclick = () => editar(porId(tr.dataset.id))));
    };
    corpo.querySelector('#mes').onchange = draw; draw();
  };

  const base = () => {
    corpo.innerHTML = `<div class="card"><div class="toolbar">
      <input class="input search" id="q" placeholder="Empresa, código ou contato">
      <select class="input" id="st">${opcoes(SDR_STATUS, '', 'Todos os status')}</select>
    </div><div id="t"></div></div>`;
    const draw = () => {
      const q = norm(corpo.querySelector('#q').value), st = corpo.querySelector('#st').value;
      const l = rows.filter((e) => (!q || norm(`${e.company} ${e.code} ${e.contact}`).includes(q)) && (!st || e.status === st)).sort((a, b) => String(a.company).localeCompare(String(b.company)));
      const pg = paginar(l, pagina);
      corpo.querySelector('#t').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Empresa</th><th>Contato</th><th>Vendedor</th><th>Status</th><th>TA</th><th>Próximo retorno</th></tr></thead><tbody>
        ${pg.itens.map((e) => `<tr class="clickable" data-id="${e._id}"><td data-label="Empresa"><strong>${esc(e.company)}</strong><br><span class="small muted">${esc(e.code || '')}</span></td>
          <td data-label="Contato" class="small" style="white-space:pre-line">${esc(e.contact || 'Contato não informado')}${e.contactRole ? `\n${esc(e.contactRole)}` : ''}</td>
          <td data-label="Vendedor">${esc(e.seller || 'Sem vendedor')}</td><td data-label="Status"><span class="badge info">${esc(e.status || 'Sem status')}</span></td>
          <td data-label="TA">${esc(e.classification || 'Sem classificação')}</td><td data-label="Retorno">${e.nextDate ? `Próximo retorno: ${dataBR(e.nextDate)}` : 'não informada'}</td></tr>`).join('')}
        </tbody></table></div>${pg.html}` : '<p class="empty">Nenhuma empresa para os filtros selecionados.</p>';
      corpo.querySelectorAll('tr[data-id]').forEach((tr) => (tr.onclick = () => editar(porId(tr.dataset.id))));
      corpo.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => { pagina = Number(b.dataset.pag); draw(); }));
    };
    corpo.querySelector('#q').oninput = debounce(() => { pagina = 1; draw(); });
    corpo.querySelector('#st').onchange = () => { pagina = 1; draw(); };
    draw();
  };

  const editar = (reg) => {
    const d = reg?.dados || { status: 'Em prospecção' };
    const m = modal({
      titulo: reg ? d.company : 'Nova empresa', largo: true,
      corpo: `<p class="small muted">Os campos vazios da base original são mantidos até você completá-los. Empresa e status são obrigatórios.</p>
      <form id="f" class="form-grid">
        ${CAMPOS.map(([c, t, tipo]) => `<label class="field ${tipo === 'textarea' ? 'full' : ''}"><span>${t}</span>${
          tipo === 'textarea' ? `<textarea class="input" name="${c}">${esc(d[c] || '')}</textarea>`
          : tipo === 'status' ? `<select class="input" name="${c}" required>${opcoes(SDR_STATUS, d[c])}</select>`
          : tipo === 'ta' ? `<select class="input" name="${c}">${opcoes(['A', 'B', 'C'], d[c], 'Sem classificação')}</select>`
          : `<input class="input" type="${tipo}" name="${c}" value="${esc(d[c] || '')}" ${c === 'company' ? 'required maxlength="400"' : ''}>`}</label>`).join('')}
        <label class="field full"><span>Motivo / resultado desta atualização${reg ? ' *' : ''}</span><input class="input" name="_motivo" ${reg ? 'required' : ''} placeholder="Ex.: contato realizado, retorno combinado ou correção cadastral"></label>
      </form>`,
      rodape: `${reg ? '<button class="btn ghost" data-h>Histórico</button><span class="spacer"></span>' : ''}<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar e registrar histórico</button>`,
    });
    m.el.querySelector('[data-h]')?.addEventListener('click', () => abrirHistorico({ registroId: reg.id }, `Histórico · ${d.company}`, (x) => x?.company));
    m.el.querySelector('[data-ok]').onclick = async () => {
      const f = m.el.querySelector('#f'); if (!f.reportValidity()) return;
      const v = lerForm(f);
      try {
        if (!reg && rows.some((e) => norm(e.company) === norm(v.company) && (!v.code || e.code === v.code))) { toast('Cadastro já salvo, sem duplicação.', 'erro'); return; }
        if (reg) await db.atualizar(reg.id, { dados: { ...d, ...v } });
        else await db.criar('sdr', { tipo: 'empresa', dados: { ...v, _motivo: v._motivo || 'Cadastro inicial' }, visibilidade: 'equipe' });
        toast('Cadastro salvo e histórico atualizado.'); m.fechar(); render(el, ctx);
      } catch (e) { erro(e, 'Não foi possível salvar.'); }
    };
  };

  el.querySelector('#imp').onclick = () => abrirImportador({
    titulo: 'Importar empresas para a Gestão SDR',
    descricao: 'As colunas originais são preservadas. Empresas já cadastradas (mesmo nome e código) não são duplicadas.',
    campos: IMPORT, todasAbas: true,
    modelo: { arquivo: 'Modelo - Gestão SDR.xlsx', abas: { Empresas: [CAMPOS.map(([, t]) => t.replace(' *', ''))] } },
    processar: (objs) => {
      const existe = new Set(rows.map((e) => `${norm(e.company)}|${e.code || ''}`));
      const novos = []; let dup = 0;
      for (const o of objs) {
        if (!o.company) continue;
        const k = `${norm(o.company)}|${o.code ?? ''}`;
        if (existe.has(k)) { dup++; continue; }
        existe.add(k);
        const { _aba, ...dados } = o;
        for (const c of ['nextDate', 'visitDate']) dados[c] = paraDataISO(dados[c]) || '';
        for (const c of Object.keys(dados)) dados[c] = dados[c] == null ? '' : String(dados[c]).trim();
        const original = dados.status;
        dados.status = SDR_STATUS.find((s) => norm(s) === norm(original)) || 'Sem status';
        if (original && dados.status === 'Sem status' && norm(original) !== 'SEM STATUS') dados.notes = `${dados.notes || ''} [Status original: ${original}]`.trim();
        novos.push(dados);
      }
      return { dados: novos, previa: `<div class="alert info">Novas empresas: ${novos.length} registros. Já cadastradas (ignoradas): ${dup}. Consolidado: ${rows.length + novos.length} registros.</div>` + tabelaPrevia(novos, [['company', 'Empresa'], ['contact', 'Contato'], ['status', 'Status'], ['seller', 'Vendedor']]) };
    },
    confirmar: async (novos) => {
      await db.criarVarios('sdr', novos.map((d) => ({ tipo: 'empresa', dados: { ...d, _motivo: 'Importação de planilha' }, visibilidade: 'equipe' })));
      render(el, ctx); return `${novos.length} empresas importadas.`;
    },
  });

  aba === 'painel' ? painel() : base();
}
