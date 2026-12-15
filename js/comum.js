/* =====================================================================
   Componentes compartilhados entre as áreas:
   cabeçalho de página, importador de Excel com prévia, histórico,
   resolução de nomes de vendedores e seletores.
   ===================================================================== */
import { CONFIG } from './config.js';
import { db } from './db.js';
import { esc, norm, modal, lerExcel, mapearColunas, linhasParaObjetos, toast, erro, dataHoraBR, baixarExcel, opcoes } from './util.js';
import { ICONES } from './catalogo.js';

/** Cabeçalho padrão das áreas. */
export const cabecalho = (eyebrow, titulo, texto, acoes = '') => `
  <div class="page-head">
    <div><div class="eyebrow">${esc(eyebrow)}</div><h1>${esc(titulo)}</h1>${texto ? `<p class="muted">${texto}</p>` : ''}</div>
    <div class="row no-print">${acoes}</div>
  </div>`;

/**
 * Resolve um nome vindo da planilha para o nome do perfil cadastrado.
 * Retorna o nome do perfil ou null quando não há correspondência.
 */
/** Aplica os apelidos de CONFIG.APELIDOS (ex.: "Carolina Carneiro" → "Carolina Conceição"). */
export function aplicarApelido(nome) {
  const n = norm(nome);
  const ap = Object.entries(CONFIG.APELIDOS).find(([k]) => norm(k) === n);
  return ap ? ap[1] : String(nome ?? '').trim();
}

export function resolverNome(nome, perfis) {
  if (!nome) return null;
  const alvo = norm(aplicarApelido(nome));
  const exato = perfis.find((p) => norm(p.nome) === alvo);
  if (exato) return exato.nome;
  // primeiro + último nome
  const partes = alvo.split(' ');
  const aprox = perfis.find((p) => { const q = norm(p.nome).split(' '); return q[0] === partes[0] && q[q.length - 1] === partes[partes.length - 1]; });
  return aprox ? aprox.nome : null;
}

/** Lista de vendedores (perfis que têm carteira). Diligenciadores não têm carteira. */
export const vendedores = (perfis) => perfis.filter((p) => p.ativo && !['aprendiz', 'tecnico', 'diligenciamento'].includes(p.papel));

/** Seletor "Base visualizada" usado pela gestão para escolher um vendedor. */
export function seletorVendedor(perfis, atual, { todos = 'Todos os vendedores' } = {}) {
  return `<select class="input" data-vendedor aria-label="Base visualizada">${opcoes(vendedores(perfis).map((p) => p.nome), atual, todos)}</select>`;
}

/**
 * Importador de Excel com prévia e confirmação.
 * @param {object} o
 *   titulo, descricao       — textos da janela
 *   campos                  — [{campo, rotulos[], obrigatorio}] para mapear colunas
 *   aba(nomes)              — opcional: escolhe a aba (padrão = primeira com cabeçalho válido)
 *   todasAbas               — lê todas as abas e concatena (ex.: uma aba por vendedor)
 *   extras                  — HTML adicional (ex.: seletor de mês de referência)
 *   modelo                  — {arquivo, abas:{nome: linhas[][]}} para baixar planilha-modelo
 *   processar(objs, form)   — retorna {previa: HTML, erros: string[], dados}
 *   confirmar(dados, form, arquivo) — grava; retorna mensagem
 */
export function abrirImportador(o) {
  const m = modal({
    titulo: o.titulo, largo: true,
    corpo: `
      <p class="muted">${o.descricao || ''}</p>
      <form data-imp class="form-grid">
        ${o.extras || ''}
        <label class="field full"><span>Planilha Excel (.xlsx, até ${CONFIG.LIMITE_EXCEL_MB} MB)</span>
          <input class="input" type="file" name="arquivo" accept=".xlsx,.xls,.xlsm,.csv" required></label>
      </form>
      ${o.modelo ? `<button class="btn ghost sm" data-modelo>${ICONES.download} Baixar planilha-modelo</button>` : ''}
      <div data-previa style="margin-top:12px"></div>`,
    rodape: `<button class="btn secondary" data-fechar>Cancelar</button>
             <button class="btn secondary" data-gerar>Gerar prévia</button>
             <button class="btn" data-confirmar disabled>Confirmar importação</button>`,
  });
  const form = m.el.querySelector('[data-imp]');
  const previa = m.el.querySelector('[data-previa]');
  const btnOk = m.el.querySelector('[data-confirmar]');
  let pronto = null; let arquivo = null;

  m.el.querySelector('[data-modelo]')?.addEventListener('click', () => baixarExcel(o.modelo.arquivo, o.modelo.abas));
  form.addEventListener('change', () => { btnOk.disabled = true; pronto = null; });

  m.el.querySelector('[data-gerar]').onclick = async () => {
    try {
      arquivo = form.arquivo.files[0];
      previa.innerHTML = '<p class="muted">Lendo planilha…</p>';
      const { abas, nomes } = await lerExcel(arquivo);
      let objs = [];
      const usadas = o.todasAbas ? nomes.filter((n) => !/leia/i.test(n)) : [o.aba ? o.aba(nomes) : null].filter(Boolean);
      const candidatas = usadas.length ? usadas : nomes;
      let mapeou = false; let faltandoUlt = [];
      for (const nome of candidatas) {
        const { inicio, mapa, faltando } = mapearColunas(abas[nome], o.campos);
        if (faltando.length || inicio < 0) { faltandoUlt = faltando; continue; }
        mapeou = true;
        objs.push(...linhasParaObjetos(abas[nome], inicio, mapa).map((x) => ({ ...x, _aba: nome })));
        if (!o.todasAbas) break;
      }
      if (!mapeou) throw new Error(`Não encontrei as colunas obrigatórias: ${faltandoUlt.join(', ')}. Confira o cabeçalho da planilha.`);
      const r = await o.processar(objs, form);
      pronto = r.dados;
      const bloco = (cls, tit, l) => l?.length ? `<div class="alert ${cls}"><strong>${tit}</strong><br>${l.slice(0, 15).map(esc).join('<br>')}${l.length > 15 ? `<br>… e mais ${l.length - 15}` : ''}</div>` : '';
      previa.innerHTML = bloco('danger', 'Corrija estas linhas antes de importar:', r.erros) + bloco('warn', 'Atenção (a importação pode seguir):', [...new Set(r.avisos || [])]) + r.previa;
      btnOk.disabled = !!r.erros?.length || !pronto;
    } catch (e) { previa.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  };

  btnOk.onclick = async () => {
    btnOk.disabled = true; btnOk.textContent = 'Gravando…';
    try {
      const msg = await o.confirmar(pronto, form, arquivo);
      toast(msg || 'Importação concluída.');
      m.fechar();
    } catch (e) { erro(e); btnOk.disabled = false; btnOk.textContent = 'Confirmar importação'; }
  };
  return m;
}

/** Tabela de prévia curta. */
export function tabelaPrevia(objs, colunas, limite = 12) {
  return `<div class="table-wrap"><table class="tbl"><thead><tr>${colunas.map(([, t]) => `<th>${esc(t)}</th>`).join('')}</tr></thead>
    <tbody>${objs.slice(0, limite).map((o) => `<tr>${colunas.map(([c]) => `<td>${esc(o[c] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    ${objs.length > limite ? `<p class="small muted">Exibindo ${limite} de ${objs.length} linhas.</p>` : ''}`;
}

/** Janela com o histórico de alterações (de um registro ou de uma área). */
export async function abrirHistorico(filtro, titulo = 'Histórico de alterações', rotulo = (d) => d?.titulo || d?.empresa || d?.nome || '') {
  try {
    const evs = await db.historico(filtro);
    const nomes = { criado: 'Criado', alterado: 'Alterado', excluido: 'Excluído', restaurado: 'Restaurado', apagado: 'Apagado' };
    const cls = { criado: 'ok', alterado: 'info', excluido: 'danger', restaurado: 'lime', apagado: 'danger' };
    modal({
      titulo, largo: true,
      corpo: evs.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Registro</th><th>Motivo / mudanças</th></tr></thead><tbody>
        ${evs.map((h) => `<tr><td>${dataHoraBR(h.quando)}</td><td>${esc(h.usuario_nome || '—')}</td>
          <td><span class="badge ${cls[h.acao] || ''}">${nomes[h.acao] || esc(h.acao)}</span></td>
          <td>${esc(rotulo(h.depois || h.antes))}</td><td class="small">${esc(h.motivo || '')}${diff(h.antes, h.depois)}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="empty">Nenhuma alteração registrada.</p>',
    });
  } catch (e) { erro(e); }
}

/** Resumo textual das diferenças entre duas versões. */
function diff(a, b) {
  if (!a || !b) return '';
  const mud = Object.keys({ ...a, ...b }).filter((k) => !k.startsWith('_') && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  if (!mud.length) return '';
  return '<br>' + mud.slice(0, 6).map((k) => `<span class="muted">${esc(k)}:</span> ${esc(fmt(a[k]))} → <strong>${esc(fmt(b[k]))}</strong>`).join('<br>');
}
const fmt = (v) => (v === null || v === undefined || v === '' ? '∅' : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 80));

/** Liga o seletor de vendedor e a paginação de uma área à função de redesenho. */
export function ligarPaginacao(raiz, aoMudar) {
  raiz.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => aoMudar(Number(b.dataset.pag))));
}
