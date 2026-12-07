/* =====================================================================
   PAINEL DE GESTÃO — acesso exclusivo de Thiago Abreu (área restrita:
   só quem tem a área "gestao" liberada; o administrador não entra).
   Regras garantidas no banco: ninguém sem a área lê esses registros,
   nem pela API.
   Seções: Estrutura (organograma) · Atividades (macrofluxo) ·
           Metas e projeções · Iniciativas · Treinamentos ·
           Cronograma de feedback · Plano de carreira
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho, abrirHistorico, abrirImportador, tabelaPrevia } from '../comum.js';
import { esc, norm, brl, brlCurto, pct, nomeMes, dataBR, modal, lerForm, toast, erro, confirmar, opcoes, debounce, paraNumero } from '../util.js';
import { ICONES } from '../catalogo.js';

const SECOES = [['estrutura', 'Estrutura'], ['atividades', 'Atividades'], ['metas', 'Metas e projeções'], ['iniciativas', 'Iniciativas'], ['treinamentos', 'Treinamentos'], ['cronograma', 'Cronograma de feedback'], ['carreira', 'Plano de carreira']];
const NIVEIS = ['Gestão comercial', 'Consultoria técnica', 'Vendedor SR', 'Vendedor PL', 'Vendedor Junior e Assistente Comercial', 'Outras funções', 'Jovem Aprendiz'];
const TRILHA = ['JOVEM APRENDIZ', 'AUXILIAR COMERCIAL', 'ASSISTENTE COMERCIAL', 'VENDEDOR JR', 'VENDEDOR PL', 'EXECUTIVO JR', 'EXECUTIVO PL', 'EXECUTIVO SR', 'COORDENADOR COMERCIAL'];
// Status do portal v168 (management-training.ts e management-feedback-schedule.ts)
const ST_TREINO = ['Feito', 'Aguardando', 'Não precisa ser feito'];
const ST_FEED = ['Feito', 'Aguardando'];
const corSt = (s) => ({ 'Feito': 'ok', 'Aguardando': 'warn', 'Não precisa ser feito': '' }[s] ?? '');
let secao = 'estrutura';

export async function render(el, ctx) {
  if (!ctx.pode('gestao')) { el.innerHTML = '<div class="card"><h2>Área restrita</h2><p class="muted">Acesso exclusivo de Thiago Abreu.</p></div>'; return; }
  const regs = await db.registros('gestao', { excluidos: true });
  const de = (tipo, excl = false) => regs.filter((r) => r.dados._tipo === tipo && (excl || !r.excluido));
  el.innerHTML = cabecalho('Gestão comercial', 'Painel de gestão', 'Consulte estrutura, responsabilidades, metas, projeções, feedbacks e plano de carreira da equipe.') + `
    <div class="alert warn">🔒 Informações extremamente sigilosas · edição protegida. Acesso restrito: somente quem tem a área Painel de Gestão liberada (Thiago Abreu).</div>
    <div class="tabs" aria-label="Seções do painel de gestão">${SECOES.map(([id, t]) => `<button data-s="${id}" class="${secao === id ? 'active' : ''}">${t}</button>`).join('')}</div><div id="sec"></div>`;
  el.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { secao = b.dataset.s; render(el, ctx); }));
  const box = el.querySelector('#sec');
  const recarregar = () => render(el, ctx);
  const criar = (tipo, dados) => db.criar('gestao', { tipo, dados, visibilidade: 'equipe' });
  const S = { estrutura, atividades, metas, iniciativas, treinamentos, cronograma, carreira }[secao];
  await S(box, { ctx, de, criar, recarregar });
}

/** Formulário genérico em janela. campos: [nome, rótulo, tipo, opções|obrigatório] */
function formulario(titulo, campos, dados, aoSalvar) {
  const m = modal({
    titulo,
    corpo: `<form id="f" class="form-grid">${campos.map(([n, t, tipo = 'text', ops]) => `<label class="field ${tipo === 'textarea' ? 'full' : ''}"><span>${t}</span>${
      tipo === 'select' ? `<select class="input" name="${n}">${opcoes(ops, dados[n], 'Selecione…')}</select>`
      : tipo === 'textarea' ? `<textarea class="input" name="${n}">${esc(dados[n] || '')}</textarea>`
      : `<input class="input" type="${tipo}" name="${n}" value="${esc(dados[n] ?? '')}" ${ops === true ? 'required' : ''}>`}</label>`).join('')}</form>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar</button>',
  });
  m.el.querySelector('[data-ok]').onclick = async () => {
    const f = m.el.querySelector('#f'); if (!f.reportValidity()) return;
    try { await aoSalvar(lerForm(f)); m.fechar(); } catch (e) { erro(e); }
  };
}

// ------------------------------------------------------------- Estrutura
async function estrutura(box, { ctx, de, criar, recarregar }) {
  const pessoas = de('pessoa');
  box.innerHTML = `<div class="card"><div class="card-head"><div><h3>Organograma da estrutura comercial RJ</h3><p class="small muted">Hierarquia visual da equipe, organizada por nível e função.</p></div>
    <div class="row">${!pessoas.length ? '<button class="btn secondary" id="gerar">Gerar a partir dos perfis</button>' : ''}<button class="btn" id="add">${ICONES.mais} Incluir pessoa</button></div></div>
    ${pessoas.length ? NIVEIS.map((n) => { const p = pessoas.filter((x) => x.dados.nivel === n); return p.length ? `<div class="org-title">${esc(n)}</div><div class="org-level">${p.map((x) => `<div class="org-card" data-id="${x.id}" style="cursor:pointer"><strong>${esc(x.dados.nome)}</strong><small>${esc(x.dados.funcao || '')}</small>${x.dados.padrinho ? `<br><small>Padrinho: ${esc(x.dados.padrinho)}</small>` : ''}</div>`).join('')}</div>` : ''; }).join('')
      : '<p class="empty">Estrutura ainda não cadastrada.</p>'}</div>`;
  const campos = [['nome', 'Nome', 'text', true], ['funcao', 'Função', 'select', TRILHA], ['nivel', 'Nível no organograma', 'select', NIVEIS], ['padrinho', 'Padrinho / mentor'], ['admissao', 'Data de admissão', 'date']];
  box.querySelector('#add').onclick = () => formulario('Incluir pessoa', campos, {}, async (v) => { await criar('pessoa', v); recarregar(); });
  box.querySelectorAll('[data-id]').forEach((c) => (c.onclick = () => {
    const r = pessoas.find((x) => x.id === c.dataset.id);
    formulario(`Editar · ${r.dados.nome}`, [...campos, ['_remover', 'Remover do organograma?', 'select', ['Não', 'Sim']]], r.dados, async ({ _remover, ...v }) => {
      await db.atualizar(r.id, _remover === 'Sim' ? { excluido: true } : { dados: { ...r.dados, ...v } }); recarregar();
    });
  }));
  box.querySelector('#gerar')?.addEventListener('click', async () => {
    const mapa = { admin: 'Outras funções', gestor: 'Gestão comercial', sdr: 'Outras funções', assistente: 'Vendedor Junior e Assistente Comercial', aprendiz: 'Jovem Aprendiz', tecnico: 'Consultoria técnica' };
    const nivelV = (f) => /SR/.test(f || '') ? 'Vendedor SR' : /PL/.test(f || '') ? 'Vendedor PL' : 'Vendedor Junior e Assistente Comercial';
    for (const p of ctx.perfis.filter((x) => x.ativo)) await criar('pessoa', { nome: p.nome, funcao: p.funcao || '', nivel: p.papel === 'vendedor' ? nivelV(p.funcao) : mapa[p.papel] });
    toast('Estrutura gerada a partir dos perfis. Ajuste os níveis se necessário.'); recarregar();
  });
}

// ------------------------------------------------------------- Atividades
async function atividades(box, { de, criar, recarregar }) {
  const ativ = de('atividade');
  const resp = [...new Set(ativ.map((a) => a.dados.responsavel).filter(Boolean))].sort();
  box.innerHTML = `<div class="card"><div class="card-head"><div><h3>Macrofluxo comercial e distribuição de atividades</h3><p class="small muted">Distribuição das atividades entre as funções comerciais.</p></div>
    <div class="row"><button class="btn secondary" id="imp">${ICONES.upload} Importar Excel</button><button class="btn" id="add">${ICONES.mais} Nova atividade</button></div></div>
    <div class="toolbar"><input class="input search" id="q" placeholder="Buscar atividade, padrinho ou responsável"><select class="input" id="r" aria-label="Filtrar atividades por responsável">${opcoes(resp, '', 'Filtrar por responsável')}</select></div><div id="t"></div></div>`;
  const campos = [['etapa', 'Etapa do macrofluxo'], ['atividade', 'Atividade', 'text', true], ['responsavel', 'Responsável', 'text', true], ['padrinho', 'Padrinho'], ['frequencia', 'Frequência'], ['observacao', 'Observação', 'textarea']];
  const draw = () => {
    const q = norm(box.querySelector('#q').value), r = box.querySelector('#r').value;
    const l = ativ.filter((a) => (!q || norm(`${a.dados.atividade} ${a.dados.padrinho} ${a.dados.responsavel}`).includes(q)) && (!r || a.dados.responsavel === r))
      .sort((a, b) => (a.dados.etapa || '').localeCompare(b.dados.etapa || ''));
    box.querySelector('#t').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Etapa</th><th>Atividade</th><th>Responsável</th><th>Padrinho</th><th>Frequência</th></tr></thead><tbody>
      ${l.map((a) => `<tr class="clickable" data-id="${a.id}"><td data-label="Etapa">${esc(a.dados.etapa || '')}</td><td data-label="Atividade">${esc(a.dados.atividade)}</td><td data-label="Responsável">${esc(a.dados.responsavel)}</td><td data-label="Padrinho">${esc(a.dados.padrinho || '')}</td><td data-label="Frequência">${esc(a.dados.frequencia || '')}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Ajuste a busca ou selecione outro responsável.</p>';
    box.querySelectorAll('tr[data-id]').forEach((tr) => (tr.onclick = () => {
      const a = ativ.find((x) => x.id === tr.dataset.id);
      formulario('Editar atividade', [...campos, ['_remover', 'Excluir atividade?', 'select', ['Não', 'Sim']]], a.dados, async ({ _remover, ...v }) => { await db.atualizar(a.id, _remover === 'Sim' ? { excluido: true } : { dados: { ...a.dados, ...v } }); recarregar(); });
    }));
  };
  box.querySelector('#q').oninput = debounce(draw); box.querySelector('#r').onchange = draw;
  box.querySelector('#add').onclick = () => formulario('Nova atividade', campos, {}, async (v) => { await criar('atividade', v); recarregar(); });
  box.querySelector('#imp').onclick = () => abrirImportador({
    titulo: 'Importar atividades (macrofluxo)', descricao: 'Colunas: Etapa, Atividade, Responsável, Padrinho, Frequência, Observação. As atividades são adicionadas às existentes.',
    campos: [{ campo: 'etapa', rotulos: ['Etapa', 'Macroprocesso'] }, { campo: 'atividade', rotulos: ['Atividade'], obrigatorio: true }, { campo: 'responsavel', rotulos: ['Responsável', 'Responsavel'], obrigatorio: true }, { campo: 'padrinho', rotulos: ['Padrinho'] }, { campo: 'frequencia', rotulos: ['Frequência'] }, { campo: 'observacao', rotulos: ['Observação'] }],
    modelo: { arquivo: 'Modelo - Atividades.xlsx', abas: { Atividades: [['Etapa', 'Atividade', 'Responsável', 'Padrinho', 'Frequência', 'Observação']] } },
    processar: (objs) => ({ dados: objs.map(({ _aba, ...o }) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v == null ? '' : String(v)]))), previa: tabelaPrevia(objs, [['etapa', 'Etapa'], ['atividade', 'Atividade'], ['responsavel', 'Responsável']]) }),
    confirmar: async (ls) => { await db.criarVarios('gestao', ls.map((d) => ({ tipo: 'atividade', dados: d, visibilidade: 'equipe' }))); recarregar(); return `${ls.length} atividades importadas.`; },
  });
  draw();
}

// ------------------------------------------------------------- Metas e projeções
async function metas(box) {
  const bases = await db.bases('analise', { tipo: 'mensal' });
  const refs = [...new Set(bases.map((b) => b.referencia))].sort();
  const cons = bases.filter((b) => b.responsavel === CONFIG.CONSOLIDADO_SETOR).map((b) => ({ ref: b.referencia, ...b.linhas[0] })).sort((a, b) => a.ref.localeCompare(b.ref));
  const vend = [...new Set(bases.map((b) => b.responsavel))].filter((v) => v !== CONFIG.CONSOLIDADO_SETOR).sort();
  const ult = refs[refs.length - 1];
  box.innerHTML = `<div class="card"><h3>Série histórica, metas e projeção consolidada de faturamento</h3>
    ${cons.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Mês</th><th class="num">Faturamento</th><th class="num">Meta</th><th class="num">Atingimento</th><th class="num">Previsibilidade</th><th class="num">Passivo</th></tr></thead><tbody>
      ${cons.map((c) => `<tr><td data-label="Mês">${nomeMes(c.ref)}</td><td class="num" data-label="Faturamento">${brl(c.faturamento)}</td><td class="num" data-label="Meta">${brl(c.meta)}</td><td class="num" data-label="Atingimento">${c.meta ? pct((c.faturamento / c.meta) * 100, 1) : '—'}</td><td class="num" data-label="Previsibilidade">${brl(c.previsibilidade)}</td><td class="num" data-label="Passivo">${brl(c.passivo)}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Importe o Mapaecossistema na Análise Mensal para formar a série histórica.</p>'}</div>
    ${ult ? `<div class="card"><h3>Vendas, metas e percentual de atingimento por vendedor · ${nomeMes(ult)}</h3>
      <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Vendedor</th>${refs.slice(-4).map((r) => `<th class="num">${nomeMes(r)}</th>`).join('')}</tr></thead><tbody>
      ${vend.map((v) => `<tr><td data-label="Vendedor">${esc(v)}</td>${refs.slice(-4).map((r) => { const d = bases.find((b) => b.responsavel === v && b.referencia === r)?.linhas[0]; return `<td class="num" data-label="${nomeMes(r)}">${d ? `${brlCurto(d.faturamento)}<br><span class="small muted">${d.meta ? pct((d.faturamento / d.meta) * 100, 0) : 'sem meta'}</span>` : '—'}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div></div>` : ''}`;
}

// ------------------------------------------------------------- Iniciativas
async function iniciativas(box, { de, criar, recarregar }) {
  const ativas = de('iniciativa'), excl = de('iniciativa', true).filter((r) => r.excluido);
  // Campos do portal v168 (management-initiatives.ts)
  const campos = [['item', 'Item *', 'text', true], ['titulo', 'Iniciativa *', 'text', true], ['objetivo', 'Objetivo *', 'textarea'], ['responsavel', 'Responsável *', 'text', true],
    ['executores', 'Executores (separe por vírgula)'], ['fim', 'Prazo *', 'date', true], ['prioridade', 'Prioridade *', 'select', ['Alta', 'Média', 'Baixa']],
    ['status', 'Status *', 'select', ['Não iniciada', 'Em andamento', 'Concluída', 'Suspensa']], ['como', 'Ação / como', 'textarea']];
  box.innerHTML = `<div class="card"><div class="card-head"><div><h3>Gestão de iniciativas</h3><p class="small muted">Plano de ação comercial da gestão. Inclua uma nova iniciativa ou restaure um item pelo histórico.</p></div>
    <div class="row"><button class="btn secondary" id="hist">Ver histórico</button><button class="btn" id="add">${ICONES.mais} Nova iniciativa</button></div></div>
    <div class="grid grid-2">${ativas.sort((a, b) => String(a.dados.item || '').localeCompare(String(b.dados.item || ''), 'pt-BR', { numeric: true })).map((r) => `<div class="card" style="box-shadow:none"><div class="row"><span class="badge lime">${esc(r.dados.item || '•')}</span><strong>${esc(r.dados.titulo)}</strong><span class="spacer"></span><span class="badge ${r.dados.status === 'Concluída' ? 'ok' : 'info'}">${esc(r.dados.status || '')}</span></div>
      ${r.dados.objetivo ? `<p class="small" style="white-space:pre-wrap;margin-top:8px"><strong>OBJETIVO:</strong> ${esc(r.dados.objetivo)}</p>` : ''}
      <p class="small" style="white-space:pre-wrap"><strong>COMO:</strong> ${esc(r.dados.como || '')}</p>
      <p class="small muted">Prazo ${dataBR(r.dados.fim)} · ${esc(r.dados.responsavel)}${r.dados.executores ? ` · executores: ${esc(r.dados.executores)}` : ''} · prioridade ${esc(r.dados.prioridade || '—')}</p>
      <div class="row"><button class="btn ghost sm" data-ed="${r.id}">${ICONES.editar} Editar</button><button class="btn ghost sm" data-del="${r.id}">${ICONES.lixo} Excluir</button></div></div>`).join('') || '<p class="empty">Nenhuma iniciativa cadastrada.</p>'}</div></div>
    <div class="card"><h3>Iniciativas excluídas</h3>${excl.length ? excl.map((r) => `<div class="row" style="margin-bottom:6px"><span>${esc(r.dados.titulo)} <span class="small muted">• excluída em ${dataBR(r.atualizado_em)}</span></span><button class="btn secondary sm" data-rest="${r.id}">Restaurar</button></div>`).join('') : '<p class="muted small">Nenhuma iniciativa excluída.</p>'}</div>`;
  box.querySelector('#add').onclick = () => formulario('Nova iniciativa', campos, { status: 'Não iniciada', prioridade: 'Média' }, async (v) => { await criar('iniciativa', v); toast('Iniciativa salva com sucesso.'); recarregar(); });
  box.querySelector('#hist').onclick = () => abrirHistorico({ modulo: 'gestao', tipo: 'iniciativa' }, 'Alterações registradas nas iniciativas', (d) => d?.titulo);
  box.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => { const r = ativas.find((x) => x.id === b.dataset.ed); formulario('Editar iniciativa', campos, r.dados, async (v) => { await db.atualizar(r.id, { dados: { ...r.dados, ...v } }); toast('Iniciativa salva com sucesso.'); recarregar(); }); }));
  box.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmar('Deseja realmente excluir esta iniciativa? Essa ação retirará o registro da visualização principal. O registro continuará disponível para restauração no histórico.', { perigo: true, ok: 'Confirmar exclusão' }))) return;
    try { await db.atualizar(b.dataset.del, { excluido: true }); toast('Iniciativa excluída com sucesso.'); recarregar(); } catch (e) { erro(e, 'Não foi possível excluir a iniciativa.'); }
  }));
  box.querySelectorAll('[data-rest]').forEach((b) => (b.onclick = async () => { try { await db.atualizar(b.dataset.rest, { excluido: false }); toast('Iniciativa restaurada com sucesso.'); recarregar(); } catch (e) { erro(e, 'Não foi possível restaurar a iniciativa.'); } }));
}

// ------------------------------------------------------------- Treinamentos
async function treinamentos(box, { ctx, de, criar, recarregar }) {
  const cursos = de('curso'), marcas = de('treino');
  const pessoas = ctx.perfis.filter((p) => p.ativo).map((p) => p.nome);
  box.innerHTML = `<div class="card"><div class="card-head"><div><h3>Matriz de capacitação por colaborador e tema</h3><p class="small muted">Status por vendedor e curso. Clique em um status para habilitar a edição individual.</p></div>
    <div class="row"><button class="btn secondary" id="hist">Ver histórico</button><button class="btn" id="add">${ICONES.mais} Novo curso</button></div></div>
    ${cursos.length ? `<div class="table-wrap"><table class="tbl matrix"><thead><tr><th>Colaborador</th>${cursos.map((c) => `<th title="${esc(c.dados.descricao || '')}">${esc(c.dados.nome)}</th>`).join('')}</tr></thead><tbody>
      ${pessoas.map((p) => `<tr><td><strong>${esc(p)}</strong></td>${cursos.map((c) => { const mk = marcas.find((m) => m.dados.colaborador === p && m.dados.curso === c.id); const s = mk?.dados.status || 'Aguardando';
        return `<td class="st" data-p="${esc(p)}" data-c="${c.id}"><span class="badge ${corSt(s)}">${esc(s)}</span></td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Cadastre os cursos para montar a matriz.</p>'}</div>`;
  box.querySelector('#add').onclick = () => formulario('Novo curso', [['nome', 'Curso / tema', 'text', true], ['descricao', 'Descrição', 'textarea']], {}, async (v) => { await criar('curso', v); recarregar(); });
  box.querySelector('#hist').onclick = () => abrirHistorico({ modulo: 'gestao', tipo: 'treino' }, 'Histórico de treinamentos', (d) => d ? `${d.colaborador} · ${cursos.find((c) => c.id === d.curso)?.dados.nome || ''}` : '');
  box.querySelectorAll('td.st').forEach((td) => (td.onclick = () => {
    const mk = marcas.find((m) => m.dados.colaborador === td.dataset.p && m.dados.curso === td.dataset.c);
    formulario(`${td.dataset.p} · ${cursos.find((c) => c.id === td.dataset.c).dados.nome}`, [['status', 'Status', 'select', ST_TREINO], ['data', 'Data', 'date']], mk?.dados || {}, async (v) => {
      try {
        if (mk) await db.atualizar(mk.id, { dados: { ...mk.dados, ...v } }); else await criar('treino', { colaborador: td.dataset.p, curso: td.dataset.c, ...v });
        toast('Status do treinamento atualizado com sucesso.'); recarregar();
      } catch (e) { throw new Error('Não foi possível atualizar o treinamento. O status anterior foi mantido.'); }
    });
  }));
}

// ------------------------------------------------------------- Cronograma de feedback
async function cronograma(box, { ctx, de, criar, recarregar }) {
  const crons = de('cronograma');
  const periodos = [...new Set(crons.flatMap((c) => Object.keys(c.dados.periodos || {})))].sort();
  let filtro = '';
  box.innerHTML = `<div class="card"><div class="card-head"><div><h3>Controle de ciclos de feedback desde a admissão</h3><p class="small muted">Status por colaborador e período de feedback (março e setembro). Clique em um status para editar individualmente.</p></div>
    <div class="row"><select class="input" id="fv" aria-label="Filtrar cronograma por vendedor">${opcoes(crons.map((c) => c.dados.colaborador), '', 'Todos')}</select>
      <button class="btn secondary" id="hist">Ver histórico</button><button class="btn" id="add">${ICONES.mais} Incluir vendedor</button></div></div><div id="t"></div></div>`;
  const draw = () => {
    const l = crons.filter((c) => !filtro || c.dados.colaborador === filtro);
    box.querySelector('#t').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl matrix"><thead><tr><th>Colaborador</th><th>Admissão</th>${periodos.map((p) => `<th>${nomeMes(p)}</th>`).join('')}</tr></thead><tbody>
      ${l.map((c) => `<tr><td><strong>${esc(c.dados.colaborador)}</strong></td><td>${dataBR(c.dados.admissao)}</td>${periodos.map((p) => { const s = c.dados.periodos?.[p]; return s ? `<td class="st" data-id="${c.id}" data-p="${p}"><span class="badge ${corSt(s)}">${esc(s)}</span></td>` : '<td class="muted small">—</td>'; }).join('')}</tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Nenhum colaborador no cronograma.</p>';
    box.querySelectorAll('td.st').forEach((td) => (td.onclick = () => {
      const c = crons.find((x) => x.id === td.dataset.id);
      formulario(`Editar cronograma de feedback · ${c.dados.colaborador} · ${nomeMes(td.dataset.p)}`, [['status', 'Status', 'select', ST_FEED]], { status: c.dados.periodos[td.dataset.p] }, async (v) => {
        try { await db.atualizar(c.id, { dados: { ...c.dados, periodos: { ...c.dados.periodos, [td.dataset.p]: v.status } } }); toast('Status do cronograma atualizado com sucesso.'); recarregar(); }
        catch { throw new Error('Não foi possível atualizar o cronograma. O status anterior foi mantido.'); }
      });
    }));
  };
  box.querySelector('#fv').onchange = (e) => { filtro = e.target.value; draw(); };
  box.querySelector('#hist').onclick = () => abrirHistorico({ modulo: 'gestao', tipo: 'cronograma' }, 'Histórico do cronograma de feedback', (d) => d?.colaborador);
  box.querySelector('#add').onclick = () => formulario('Incluir vendedor no cronograma', [['colaborador', 'Colaborador', 'select', ctx.perfis.filter((p) => p.ativo).map((p) => p.nome)], ['admissao', 'Data de admissão', 'date', true], ['ate', 'Gerar períodos até o ano', 'number']], { ate: new Date().getFullYear() + 1 }, async (v) => {
    if (!v.colaborador) throw new Error('Selecione o colaborador.');
    if (crons.some((c) => c.dados.colaborador === v.colaborador)) throw new Error('Este colaborador já está no cronograma.');
    // O cronograma é criado para março e setembro, a partir da admissão.
    const periodos = {}; const ini = new Date(v.admissao); const fim = Number(v.ate) || new Date().getFullYear() + 1;
    for (let a = ini.getFullYear(); a <= fim; a++) for (const m of ['03', '09']) if (`${a}-${m}` >= v.admissao.slice(0, 7)) periodos[`${a}-${m}`] = 'Aguardando';
    await criar('cronograma', { colaborador: v.colaborador, admissao: v.admissao, periodos });
    toast('Vendedor incluído no cronograma com sucesso.'); recarregar();
  });
  draw();
}

// ------------------------------------------------------------- Plano de carreira
async function carreira(box, { ctx, de, criar, recarregar }) {
  const funcoes = de('funcao').sort((a, b) => (a.dados.ordem || 0) - (b.dados.ordem || 0));
  const reqs = de('requisito');
  const pessoas = ctx.perfis.filter((p) => p.ativo);
  let sel = pessoas[0]?.nome || '';
  box.innerHTML = `<div class="grid grid-2">
    <div class="card"><div class="card-head"><div><h3>Plano de carreira</h3><p class="small muted">Requisitos para a próxima etapa profissional.</p></div>
      <select class="input" id="pc" style="max-width:240px">${opcoes(pessoas.map((p) => p.nome), sel)}</select></div><div id="pp"></div></div>
    <div class="card"><div class="card-head"><div><h3>Trilha de cargos</h3><p class="small muted">Trilha, requisitos, remuneração e critérios de evolução (JR, PL e SR).</p></div>
      <div class="row">${!funcoes.length ? '<button class="btn secondary" id="padrao">Carregar trilha padrão</button>' : ''}<button class="btn secondary" id="impr">${ICONES.upload} Importar requisitos</button><button class="btn" id="addf">${ICONES.mais} Função</button></div></div>
      ${funcoes.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>Função</th><th>Remuneração</th><th>Requisitos</th></tr></thead><tbody>
        ${funcoes.map((f) => `<tr class="clickable" data-f="${f.id}"><td>${f.dados.ordem}</td><td><strong>${esc(f.dados.nome)}</strong><br><span class="small muted">${esc(f.dados.criterios || '')}</span></td><td>${esc(f.dados.remuneracao || '—')}</td><td>${reqs.filter((r) => r.dados.funcao === f.dados.nome).length}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">A base de carreira ainda não foi cadastrada.</p>'}</div></div>`;

  const desenharPessoa = () => {
    const pf = pessoas.find((p) => p.nome === sel);
    const pp = box.querySelector('#pp');
    if (!pf?.funcao) { pp.innerHTML = '<div class="alert info">Plano de carreira indisponível: não há uma função de carreira associada a este colaborador. Defina a função em Administração → Usuários.</div>'; return; }
    const idx = funcoes.findIndex((f) => norm(f.dados.nome) === norm(pf.funcao));
    const prox = funcoes[idx + 1];
    if (idx < 0 || !prox) { pp.innerHTML = `<p class="muted">Função atual: <strong>${esc(pf.funcao)}</strong>. ${idx < 0 ? 'Função não encontrada na trilha.' : 'Última etapa da trilha.'}</p>`; return; }
    const lista = reqs.filter((r) => r.dados.funcao === prox.dados.nome);
    const feitos = lista.filter((r) => r.dados.concluidos?.[pf.nome]);
    const p = lista.length ? (feitos.length / lista.length) * 100 : 0;
    pp.innerHTML = `<p>Função atual → próxima função: <strong>${esc(pf.funcao)} → ${esc(prox.dados.nome)}</strong></p>
      <div class="progress"><div style="width:${p}%"></div></div><p class="small muted">Requisitos concluídos: ${feitos.length} de ${lista.length} · progresso para a próxima função ${pct(p)}</p>
      ${prox.dados.criterios ? `<p class="small"><strong>Critérios de promoção:</strong> ${esc(prox.dados.criterios)}</p>` : '<p class="small muted">Critérios de promoção: não cadastrados.</p>'}
      ${lista.length ? lista.map((r) => { const ok = r.dados.concluidos?.[pf.nome]; return `<div class="row" style="border-top:1px solid var(--line);padding:8px 0;flex-wrap:nowrap">
        <span class="badge ${ok ? 'ok' : 'warn'}">${ok ? 'Concluído' : 'Pendente'}</span><span class="small" style="flex:1">${esc(r.dados.texto)}</span>
        <button class="btn ${ok ? 'ghost' : 'secondary'} sm" data-r="${r.id}">${ok ? 'Desfazer' : 'Marcar como concluído'}</button></div>`; }).join('')
      : '<p class="small muted">A próxima função está indicada na trilha, mas não há critérios cadastrados para ela.</p>'}`;
    pp.querySelectorAll('[data-r]').forEach((b) => (b.onclick = async () => {
      const r = reqs.find((x) => x.id === b.dataset.r); const c = { ...(r.dados.concluidos || {}) };
      if (c[pf.nome]) delete c[pf.nome]; else c[pf.nome] = new Date().toISOString().slice(0, 10);
      try { await db.atualizar(r.id, { dados: { ...r.dados, concluidos: c } }); recarregar(); } catch (e) { erro(e, 'Não foi possível salvar o requisito.'); }
    }));
  };
  box.querySelector('#pc').onchange = (e) => { sel = e.target.value; desenharPessoa(); };
  desenharPessoa();

  const camposF = [['nome', 'Função', 'text', true], ['ordem', 'Ordem na trilha', 'number', true], ['remuneracao', 'Remuneração (faixa)'], ['criterios', 'Critérios de evolução', 'textarea']];
  box.querySelector('#padrao')?.addEventListener('click', async () => { for (const [i, n] of TRILHA.entries()) await criar('funcao', { nome: n, ordem: i + 1 }); recarregar(); });
  box.querySelector('#addf').onclick = () => formulario('Nova função', camposF, { ordem: funcoes.length + 1 }, async (v) => { await criar('funcao', { ...v, ordem: Number(v.ordem) }); recarregar(); });
  box.querySelectorAll('[data-f]').forEach((tr) => (tr.onclick = () => {
    const f = funcoes.find((x) => x.id === tr.dataset.f);
    const m = modal({ titulo: f.dados.nome, largo: true, corpo: `<div id="fx"></div><h4>Requisitos para chegar a esta função</h4><div id="rq"></div>
      <form id="nr" class="row" style="margin-top:8px;flex-wrap:nowrap"><input class="input" name="texto" placeholder="Novo requisito (evidência esperada)" required><button class="btn">Adicionar</button></form>` });
    const rq = m.el.querySelector('#rq');
    rq.innerHTML = reqs.filter((r) => r.dados.funcao === f.dados.nome).map((r) => `<div class="row" style="flex-wrap:nowrap;border-top:1px solid var(--line);padding:6px 0"><span class="small" style="flex:1">${esc(r.dados.texto)}</span><button class="btn ghost sm" data-x="${r.id}">${ICONES.lixo}</button></div>`).join('') || '<p class="small muted">Não cadastrados.</p>';
    m.el.querySelector('#fx').innerHTML = `<button class="btn secondary sm" id="edf">${ICONES.editar} Editar função, remuneração e critérios</button>`;
    m.el.querySelector('#edf').onclick = () => { m.fechar(); formulario(`Editar · ${f.dados.nome}`, camposF, f.dados, async (v) => { await db.atualizar(f.id, { dados: { ...f.dados, ...v, ordem: Number(v.ordem) } }); recarregar(); }); };
    m.el.querySelector('#nr').onsubmit = async (ev) => { ev.preventDefault(); try { await criar('requisito', { funcao: f.dados.nome, texto: ev.target.texto.value.trim(), concluidos: {} }); m.fechar(); recarregar(); } catch (e) { erro(e); } };
    rq.querySelectorAll('[data-x]').forEach((b) => (b.onclick = async () => { await db.atualizar(b.dataset.x, { excluido: true }); m.fechar(); recarregar(); }));
  }));
  box.querySelector('#impr').onclick = () => abrirImportador({
    titulo: 'Importar requisitos do plano de carreira', descricao: 'Colunas: Função (a que se pretende chegar) e Requisito. Funções inexistentes são criadas ao final da trilha.',
    campos: [{ campo: 'funcao', rotulos: ['Função', 'Cargo'], obrigatorio: true }, { campo: 'texto', rotulos: ['Requisito', 'Evidência', 'Critério'], obrigatorio: true }],
    modelo: { arquivo: 'Modelo - Plano de carreira.xlsx', abas: { Requisitos: [['Função', 'Requisito'], ['VENDEDOR JR', 'apresentar registros de prospecção com contatos realizados, resultado e próximo passo']] } },
    processar: (objs) => ({ dados: objs.filter((o) => o.funcao && o.texto).map((o) => ({ funcao: String(o.funcao).trim().toUpperCase(), texto: String(o.texto).trim() })), previa: tabelaPrevia(objs, [['funcao', 'Função'], ['texto', 'Requisito']]) }),
    confirmar: async (ls) => {
      let ordem = funcoes.length;
      for (const n of [...new Set(ls.map((l) => l.funcao))]) if (!funcoes.some((f) => norm(f.dados.nome) === norm(n))) await criar('funcao', { nome: n, ordem: ++ordem });
      await db.criarVarios('gestao', ls.map((d) => ({ tipo: 'requisito', dados: { ...d, concluidos: {} }, visibilidade: 'equipe' })));
      recarregar(); return `${ls.length} requisitos importados.`;
    },
  });
}
