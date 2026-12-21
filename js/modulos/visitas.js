/* =====================================================================
   RELATÓRIO DE VISITAS — base de consulta do histórico de visitas.
   Regras do portal v168 (lib/visit-import.ts):
   • Thiago, Silvio e Talles veem todas; os demais, as suas e as
     compartilhadas (Janailson Marques e Thais Dordenones).
   • Importação das respostas do Google Forms: soma ao histórico sem
     duplicar (vendedor + data + empresa + contato + relatório).
   • Apelidos reconhecidos (ex.: "Carolina Carneiro" → Carolina Conceição).
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho, abrirImportador, resolverNome, aplicarApelido, seletorVendedor } from '../comum.js';
import { esc, norm, dataBR, paraDataISO, nomeMes, debounce, paginar, opcoes, modal, num } from '../util.js';
import { ICONES } from '../catalogo.js';

const COLUNAS = [
  ['vendedor', 'Vendedor', ['VENDEDOR', 'Nome do vendedor', 'Colaborador', 'Responsável', 'Representante'], true],
  ['data', 'Data da visita', ['DATA DA VISITA', 'Data visita'], true],
  ['empresa', 'Empresa visitada', ['EMPRESA VISITADA', 'Nome da empresa', 'Empresa', 'Cliente'], true],
  ['contato', 'Nome do contato visitado', ['NOME DO CONTATO VISITADO', 'Nome do contato', 'Contato', 'Contato visitado', 'Nome completo do contato visitado']],
  ['cargo', 'Cargo do contato', ['CARGO DO CONTATO', 'Cargo', 'Cargo do contato visitado', 'Função do contato']],
  ['local', 'Local da visita', ['LOCAL DA VISITA', 'Local']],
  ['relatorio', 'Relatório da visita', ['RELATÓRIO DE VISITAS', 'Relatório das visitas', 'Relatório da visita', 'Relatório de visita', 'Relatório', 'Descrição da visita'], true],
  ['cadeia', 'Cadeia de valor', ['Cadeia de valor']],
  ['tipo', 'Tipo de visita', ['Tipo de visita']],
  ['produtos', 'Produtos e serviços', ['Produtos e serviços', 'Produtos serviços', 'Produtos/Serviços Apresentados']],
  ['necessidades', 'Necessidades do cliente', ['Necessidades do cliente']],
  ['oportunidades', 'Oportunidades', ['Oportunidades', 'Oportunidades identificadas']],
  ['volume', 'Volume de compras', ['Volume de compras', 'Volume de compra']],
  ['previsao', 'Previsão de fechamento', ['Previsão de fechamento', 'Data prevista de fechamento', 'Data prevista para fechamento']],
  ['concorrentes', 'Concorrentes', ['Concorrentes']],
  ['resultados', 'Resultados', ['Resultados', 'Resultados da visita']],
  ['proximos', 'Próximos passos', ['Próximos passos']],
  ['interesse', 'Nível de interesse', ['Nível de interesse']],
  ['comentarios', 'Observações', ['Observações', 'Observação', 'Comentários']],
  ['enviadoEm', 'Carimbo de data/hora', ['Carimbo de data/hora', 'Carimbo de data hora', 'Data de envio', 'Enviado em', 'Timestamp']],
];
export const CAMPOS = COLUNAS.map(([campo, , rotulos, obrigatorio]) => ({ campo, rotulos, obrigatorio }));

export async function render(el, ctx) {
  const link = (await db.config('link_formulario_visitas')) || CONFIG.LINK_FORMULARIO_VISITAS;
  const bases = await db.bases('visitas');
  const todas = bases.flatMap((b) => b.linhas.map((l) => ({ ...l, _resp: b.responsavel, _arquivo: b.arquivo, _em: b.importado_em })))
    .sort((a, b) => (b.data || '').localeCompare(a.data || ''));
  const meses = [...new Set(bases.map((b) => b.referencia))].sort().reverse();
  let pagina = 1;

  el.innerHTML = cabecalho('Base de consulta', 'Relatório de Visitas',
    `Histórico dos relatórios já registrados. Selecione uma linha para consultar todos os detalhes. ${ctx.veTudo('visitas') ? 'Acesso a todos os relatórios.' : 'Acesso aos relatórios do seu grupo e aos registros compartilhados.'}`,
    `<a class="btn lime" id="form-ext" href="${esc(link)}" target="_blank" rel="noopener">${ICONES.externo} Abrir formulário de visitas</a>
     ${ctx.gestao ? `<button class="btn" id="importar">${ICONES.upload} Atualizar base de visitas</button>` : ''}`) + `
    <p class="small muted" style="margin-top:-8px">O portal registra a abertura do formulário, não a confirmação do envio.</p>
    <div class="card">
      <div class="toolbar">
        <select class="input" id="mes">${opcoes(meses.map((m) => [m, nomeMes(m)]), '', 'Todos os meses')}</select>
        ${ctx.veTudo('visitas') ? `<select class="input" data-vendedor aria-label="Vendedor">${opcoes([...new Set(todas.map((x) => x.vendedor))].sort(), '', 'Todos os vendedores')}</select>` : ''}
        <input class="input search" id="busca" placeholder="Empresa, contato ou relatório">
      </div>
      <div id="resumo" class="small muted" style="margin-bottom:8px"></div>
      <div id="tab"></div>
    </div>`;

  el.querySelector('#form-ext').addEventListener('click', () => db.logAcesso('formulario_visitas'));

  const filtrar = () => {
    const mes = el.querySelector('#mes').value;
    const vend = el.querySelector('[data-vendedor]')?.value;
    const q = norm(el.querySelector('#busca').value);
    return todas.filter((x) => (!mes || (x.data || '').startsWith(mes)) && (!vend || x.vendedor === vend)
      && (!q || norm(`${x.empresa} ${x.contato} ${x.relatorio}`).includes(q)));
  };
  const desenhar = () => {
    const l = filtrar();
    const pg = paginar(l, pagina);
    el.querySelector('#resumo').textContent = `${l.length} relatórios encontrados`;
    el.querySelector('#tab').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
      <th>Data</th><th>Vendedor</th><th>Empresa</th><th>Contato</th><th>Local</th><th>Resumo</th></tr></thead><tbody>
      ${pg.itens.map((x, i) => `<tr class="clickable" data-i="${(pg.pagina - 1) * 25 + i}"><td data-label="Data">${dataBR(x.data)}</td><td data-label="Vendedor">${esc(x.vendedor)}${!x._resp ? ' <span class="badge info">compartilhada</span>' : ''}</td>
        <td data-label="Empresa"><strong>${esc(x.empresa)}</strong></td><td data-label="Contato">${esc(x.contato || '—')}<br><span class="small muted">${esc(x.cargo || 'Cargo não informado')}</span></td>
        <td data-label="Local">${esc(x.local || 'Local não informado')}</td><td data-label="Resumo" class="small">${esc((x.relatorio || '').slice(0, 140))}${(x.relatorio || '').length > 140 ? '…' : ''}</td></tr>`).join('')}
      </tbody></table></div>${pg.html}` : '<p class="empty">Nenhum relatório disponível para estes filtros.</p>';
    el.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => { pagina = Number(b.dataset.pag); desenhar(); }));
    el.querySelectorAll('tr[data-i]').forEach((tr) => (tr.onclick = () => detalhe(l[Number(tr.dataset.i)])));
  };
  const detalhe = (x) => modal({
    titulo: `${x.empresa} · ${dataBR(x.data)}`, largo: true,
    corpo: `<div class="form-grid">${COLUNAS.filter(([c]) => c !== 'relatorio').map(([c, t]) => `<div class="field"><span class="muted small">${esc(t)}</span><div>${esc(c === 'data' ? dataBR(x[c]) : c === 'vendedor' ? x.vendedor : (x[c] || '—'))}</div></div>`).join('')}</div>
      <h4 style="margin-top:10px">Relatório da visita</h4><p style="white-space:pre-wrap">${esc(x.relatorio || '')}</p>
      <p class="small muted">${x.vendedorOriginal && x.vendedorOriginal !== x.vendedor ? `Vendedor original: ${esc(x.vendedorOriginal)} · ` : ''}Arquivo de origem: ${esc(x.arquivo || x._arquivo || '—')} · incluído na base em ${dataBR(x.incluidoEm || x._em)}</p>`,
    rodape: '<button class="btn" data-fechar>Fechar relatório</button>',
  });
  el.querySelector('#mes').onchange = () => { pagina = 1; desenhar(); };
  el.querySelector('[data-vendedor]')?.addEventListener('change', () => { pagina = 1; desenhar(); });
  el.querySelector('#busca').oninput = debounce(() => { pagina = 1; desenhar(); });
  desenhar();

  el.querySelector('#importar')?.addEventListener('click', () => abrirImportador({
    titulo: 'Atualizar base de visitas',
    descricao: 'Importe o Excel de respostas do formulário e confira a distribuição por vendedor antes de confirmar. Os relatórios novos são somados ao histórico; os já existentes não são duplicados.',
    campos: CAMPOS, todasAbas: true,
    modelo: { arquivo: 'Modelo - Relatórios de Visitas ACRO.xlsx', abas: { 'Relatório de Visitas': [COLUNAS.map(([, t]) => t.toUpperCase())] } },
    processar: (objs) => processarVisitas(objs, ctx),
    confirmar: async (novas, _f, arq) => { const msg = await gravarVisitas(novas, arq.name); render(el, ctx); return msg; },
  }));
}

/** Trata as linhas lidas do Excel de respostas do formulário (usada pelo importador e pela atualização em lote). */
export function processarVisitas(objs, ctx) {
  const erros = [], avisos = [], novas = [];
  let semRelatorio = 0;
  objs.forEach((o, i) => {
    const linha = `${o._aba}, linha ${i + 2}`;
    // Decisão de 21/12/2026: respostas sem o texto do relatório são ignoradas, com aviso (não travam o envio).
    if (!String(o.relatorio ?? '').trim()) { semRelatorio++; return; }
    const original = String(o.vendedor ?? '').trim();
    const data = paraDataISO(o.data);
    if (!data) { erros.push(`${linha}: data da visita inválida (${o.data ?? 'vazia'}); use dd/mm/aaaa.`); return; }
    if (!o.empresa || !o.relatorio) { erros.push(`${linha}: preencha data da visita, empresa e relatório.`); return; }
    const interesse = o.interesse === undefined || o.interesse === null || o.interesse === '' ? null : Number(o.interesse);
    if (interesse !== null && (!Number.isInteger(interesse) || interesse < 1 || interesse > 5)) { erros.push(`${linha}: nível de interesse deve estar entre 1 e 5.`); return; }
    const nomeApelido = aplicarApelido(original);
    const compartilhada = CONFIG.VISITAS_COMPARTILHADAS.some((x) => norm(x) === norm(nomeApelido));
    let resp = compartilhada ? null : resolverNome(original, ctx.perfis);
    if (!resp && !compartilhada) {
      if (!original) { erros.push(`${linha}: vendedor em branco.`); return; }
      resp = nomeApelido;
      avisos.push(`Vendedor "${original}" não corresponde a nenhum perfil: os relatórios ficarão visíveis apenas para quem vê todas as visitas. Se for um apelido, cadastre em APELIDOS (js/config.js).`);
    }
    const l = Object.fromEntries(COLUNAS.map(([c]) => [c, typeof o[c] === 'string' ? o[c].trim() : o[c] ?? '']));
    Object.assign(l, { data, interesse, vendedor: compartilhada ? nomeApelido : resp, vendedorOriginal: original, previsao: paraDataISO(o.previsao) || (o.previsao ?? '') });
    novas.push({ resp: compartilhada ? null : resp, linha: l });
  });
  if (semRelatorio) avisos.push(`${semRelatorio} respostas sem o texto do relatório foram ignoradas.`);
  const porVend = {};
  novas.forEach((n) => { const k = n.linha.vendedor + (n.resp ? '' : ' (compartilhada)'); porVend[k] = (porVend[k] || 0) + 1; });
  return {
    erros, avisos, dados: novas,
    previa: `<div class="alert info">Conferir importação: ${novas.length} relatórios lidos · meses: ${[...new Set(novas.map((n) => nomeMes(n.linha.data.slice(0, 7))))].join(', ') || '—'}. Os já existentes serão ignorados.</div>
      ${novas.some((n) => !n.linha.contato || !n.linha.cargo) ? '<div class="alert warn">Conferência dos contatos: há relatórios sem nome ou cargo do contato. Confira essas colunas no Excel antes de confirmar.</div>' : ''}
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th class="num">Relatórios</th></tr></thead><tbody>
      ${Object.entries(porVend).sort().map(([v, n]) => `<tr><td>${esc(v)}</td><td class="num">${num(n)}</td></tr>`).join('')}</tbody></table></div>`,
  };

}

/** Soma os relatórios novos ao histórico, sem duplicar. Devolve a mensagem de conclusão. */
export async function gravarVisitas(novas, nomeArquivo) {
  const assinatura = (l) => JSON.stringify([l.vendedor, l.data, l.empresa, l.contato || '', l.relatorio].map((v) => norm(v)));
  const meses = [...new Set(novas.map((n) => n.linha.data.slice(0, 7)))];
  let incluidas = 0, repetidas = 0;
  for (const mes of meses) {
    const existentes = await db.bases('visitas', { referencia: mes });
    const grupos = new Map(existentes.map((b) => [b.responsavel ?? '', [...b.linhas]]));
    const vistas = new Set(existentes.flatMap((b) => b.linhas.map(assinatura)));
    for (const n of novas.filter((x) => x.linha.data.startsWith(mes))) {
      const a = assinatura(n.linha);
      if (vistas.has(a)) { repetidas++; continue; }
      vistas.add(a); incluidas++;
      const k = n.resp ?? '';
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push({ ...n.linha, arquivo: nomeArquivo, incluidoEm: new Date().toISOString() });
    }
    await db.substituirBase('visitas', 'principal', mes, [...grupos.entries()].map(([r, linhas]) => ({ responsavel: r || null, linhas })), nomeArquivo);
  }
  return `Base de visitas atualizada: ${incluidas} relatórios incluídos, ${repetidas} já existentes ignorados.`;

}
