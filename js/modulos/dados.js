/* =====================================================================
   ATUALIZAÇÃO DE DADOS — área exclusiva do responsável pelos dados
   (Talles Silva, perfis.responsavel_dados; decisão de 11/12/2026).
   ---------------------------------------------------------------------
   O Talles envia aqui o Mapaecossistema. O portal lê a planilha neste
   computador, mostra a prévia com erros e avisos, grava "tudo ou nada"
   (função importar_mapa no banco) e atualiza a Análise Mensal de cada
   vendedor: faturamento semanal e acumulado, meta, previsibilidade,
   ticket médio e conversão. Cada vendedor vê só os próprios números; o
   consolidado do setor fica com o perfil de Thiago Abreu.
   A leitura e as regras são as de js/modulos/mapa.js.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, brl, pct, nomeMes, opcoes, dataHoraBR, confirmar, toast, erro } from '../util.js';
import { ICONES } from '../catalogo.js';
import { importarMapa, avisoMapaAlterado } from './mapa.js';
import { importarOrcamentos } from './orcamentos.js';
import { atualizarEmLote, pastaVinculada } from './lote.js';

const estado = { ref: null, resultado: null };
const EXTENSOES = /\.(xlsx|xlsm|xls|ods)$/i;
const cmp = (a, b) => a.localeCompare(b, 'pt-BR');

export async function render(el, ctx) {
  if (!ctx.responsavelDados) {
    el.innerHTML = `<div class="card"><h2>Área do responsável pelos dados</h2><p class="muted">Somente o responsável pelos dados envia o Mapaecossistema e atualiza a Análise Mensal.</p><a class="btn" href="#/analise">Abrir a Análise Mensal</a></div>`;
    return;
  }
  const recarregar = () => render(el, ctx);
  const concluir = (res) => {
    estado.resultado = res || null;
    if (res?.referencias?.length) estado.ref = [...res.referencias].sort().at(-1);
    recarregar();
  };

  const [semanais, mensais, historico, histOrc] = await Promise.all([
    db.bases('analise', { tipo: 'semanal' }), db.bases('analise', { tipo: 'mensal' }), db.importacoes('analise', { limite: 12 }),
    db.importacoes('orcamentos', { limite: 6 }),
  ]);
  const refs = [...new Set([...semanais, ...mensais].map((b) => b.referencia))].sort().reverse();
  if (!estado.ref || !refs.includes(estado.ref)) estado.ref = refs[0] || null;
  const resultado = estado.resultado; estado.resultado = null; // o aviso de conclusão aparece uma vez
  const pasta = await pastaVinculada().catch(() => null);

  el.innerHTML = cabecalho('Administração dos dados', 'Atualização de Dados',
    'Envie o Mapaecossistema para atualizar a Análise Mensal de cada vendedor. Área exclusiva do responsável pelos dados.',
    '<a class="btn secondary" href="#/analise">Abrir a Análise Mensal</a>') + `
    ${resultado ? avisoConclusao(resultado) : ''}
    <div class="card" style="margin-bottom:16px">
      <div class="card-head"><div><h3>Atualizar tudo pela pasta Base de Dados</h3>
        <p class="small muted">Carteira, estoque, faturamento, conversão e visitas de uma vez: o portal lê as planilhas exportadas do DBC, trata os dados e mostra a prévia antes de gravar.${pasta ? ` Pasta vinculada: <strong>${esc(pasta.name)}</strong>.` : ''}</p></div>
        <button class="btn" id="lote">${ICONES.upload} Atualizar tudo</button></div>
    </div>
    <div class="card" style="margin-bottom:16px">
      <div class="card-head"><div><h3>Enviar o Mapaecossistema</h3>
        <p class="small muted">Arquivo .xlsx ou .ods salvo no LibreOffice. A planilha é lida só neste computador: o arquivo não é enviado a nenhum servidor, só os números conferidos.</p></div></div>
      <div id="aviso-mapa"></div>
      <div class="dropzone" id="zona" role="button" tabindex="0" aria-label="Enviar o Mapaecossistema">
        <span class="dz-icone">${ICONES.upload}</span>
        <strong>Arraste a planilha aqui</strong>
        <span>ou <u>clique para escolher o arquivo</u> (também é possível vinculá-lo para o portal avisar quando mudar)</span>
      </div>
      <ol class="passos small muted">
        <li>Salve o Mapaecossistema no LibreOffice.</li>
        <li>Envie aqui: o portal lê as abas Visão Semanal do Setor, Análise Mensal, Base de Calculo e Base.Cálculo(Previsibilidade).</li>
        <li>Confira a prévia. Erros bloqueiam a gravação; avisos só pedem conferência.</li>
        <li>Confirme: a Análise Mensal de cada vendedor é atualizada na hora, e a versão anterior fica guardada para desfazer.</li>
      </ol>
    </div>
    <div class="card" style="margin-bottom:16px" id="perfis"></div>
    <div class="card" id="historico"></div>
    <div class="card" style="margin-top:16px">
      <div class="card-head"><div><h3>Orçamentos (perdidos, aprovados e pendentes)</h3>
        <p class="small muted">Envie a planilha Orçamentos Emitidos completa. A base de cada vendedor é atualizada após a prévia.</p></div>
        <div class="row"><a class="btn secondary" href="#/orcamentos">Abrir Orçamentos</a><button class="btn" id="envio-orc">${ICONES.upload} Enviar Orçamentos Emitidos</button></div></div>
    </div>
    <div class="card" style="margin-top:16px" id="historico-orc"></div>`;

  el.querySelector('#lote').onclick = () => atualizarEmLote(ctx, concluir);
  const zona = el.querySelector('#zona');
  const escolher = () => importarMapa(ctx, concluir);
  zona.onclick = escolher;
  zona.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); escolher(); } };
  zona.ondragover = (e) => { e.preventDefault(); zona.classList.add('sobre'); };
  zona.ondragleave = () => zona.classList.remove('sobre');
  zona.ondrop = (e) => {
    e.preventDefault(); zona.classList.remove('sobre');
    const arquivo = e.dataTransfer?.files?.[0];
    if (!arquivo) return;
    if (!EXTENSOES.test(arquivo.name)) { toast('Envie o Mapaecossistema em .xlsx ou .ods.', 'erro'); return; }
    importarMapa(ctx, concluir, { arquivo });
  };
  avisoMapaAlterado(el.querySelector('#aviso-mapa'), ctx, concluir).catch(() => {});

  tabelaPerfis(el.querySelector('#perfis'), ctx, { semanais, mensais, refs, resultado, aoTrocar: recarregar });
  tabelaHistorico(el.querySelector('#historico'), historico, recarregar);
  el.querySelector('#envio-orc').onclick = () => importarOrcamentos(ctx, recarregar);
  historicoOrcamentos(el.querySelector('#historico-orc'), histOrc, recarregar);
}

function avisoConclusao(r) {
  const meses = r.referencias.map(nomeMes).join(', ');
  const nomes = r.vendedores.filter((n) => n !== CONFIG.CONSOLIDADO_SETOR);
  return `<div class="alert ok" style="margin-bottom:16px"><strong>Atualização concluída.</strong> ${nomes.length} perfil(is) de vendedor atualizado(s) em ${esc(meses)}${r.vendedores.includes(CONFIG.CONSOLIDADO_SETOR) ? `, além do consolidado do setor (${esc(CONFIG.CONSOLIDADO_SETOR)})` : ''}.
    Cada vendedor já vê os próprios números na Análise Mensal.</div>`;
}

/** Situação da Análise Mensal de cada vendedor no mês escolhido. */
function tabelaPerfis(el, ctx, { semanais, mensais, refs, resultado, aoTrocar }) {
  const ref = estado.ref;
  if (!ref) {
    el.innerHTML = '<h3>Perfis dos vendedores</h3><p class="empty">Nenhum mês importado ainda. Envie o Mapaecossistema para começar.</p>';
    return;
  }
  const doMes = (lista) => new Map(lista.filter((b) => b.referencia === ref).map((b) => [b.responsavel, b]));
  const sem = doMes(semanais), men = doMes(mensais);
  const consolidado = CONFIG.CONSOLIDADO_SETOR;
  const vendedoresAtivos = ctx.perfis.filter((p) => p.ativo && p.papel === 'vendedor').map((p) => p.nome);
  const nomes = [...new Set([...vendedoresAtivos, ...sem.keys(), ...men.keys()])].filter((n) => n !== consolidado).sort(cmp);
  const agora = new Set(resultado && resultado.referencias.includes(ref) ? resultado.vendedores : []);

  const linha = (nome, ehConsolidado = false) => {
    const bs = sem.get(nome), bm = men.get(nome);
    const s = bs ? [...bs.linhas].sort((a, b) => b.semana - a.semana)[0] : null;
    const m = bm?.linhas?.[0] || null;
    const meta = s?.metaMensal;
    const ating = s && Number(meta) > 0 ? (Number(s.acumMes) / Number(meta)) * 100 : null;
    const completo = ehConsolidado ? !!bs : bs && bm;
    const situacao = agora.has(nome) ? '<span class="badge lime" style="white-space:nowrap">Atualizado agora</span>'
      : completo ? '<span class="badge ok">Atualizado</span>'
      : bs || bm ? `<span class="badge warn" title="${bs ? 'Sem os indicadores do mês (aba Análise Mensal)' : 'Sem o faturamento semanal (aba Visão Semanal)'}">Parcial</span>`
      : '<span class="badge danger" title="Este vendedor não consta no Mapaecossistema deste mês">Sem dados no mês</span>';
    return `<tr${ehConsolidado ? ' style="font-weight:600"' : ''}>
      <td data-label="Vendedor">${esc(nome)}${ehConsolidado ? ' <span class="badge lime">consolidado do setor</span>' : ''}</td>
      <td class="num" data-label="Acumulado no mês">${brl(s?.acumMes)}${s ? `<br><span class="small muted">até a semana ${s.semana}</span>` : ''}</td>
      <td class="num" data-label="Meta mensal">${brl(meta)}</td>
      <td class="num" data-label="% da meta">${Number(meta) > 0 ? pct(ating, 1) : s ? 'Sem meta' : '—'}</td>
      <td class="num" data-label="Previsibilidade">${brl(s?.previsibilidade)}</td>
      <td class="num" data-label="Ticket médio">${ehConsolidado ? '—' : brl(m?.ticket)}</td>
      <td class="num" data-label="Conversão">${ehConsolidado || m?.conversao == null ? '—' : pct(Number(m.conversao) * 100, 1)}</td>
      <td data-label="Situação">${situacao}</td></tr>`;
  };
  const semDados = nomes.filter((n) => !sem.has(n) && !men.has(n));
  const ultima = [...sem.values(), ...men.values()].map((b) => b.importado_em).filter(Boolean).sort().at(-1);

  el.innerHTML = `<div class="card-head"><div><h3>Perfis dos vendedores</h3>
      <p class="small muted">O que cada vendedor vê hoje na própria Análise Mensal, no mês escolhido.${ultima ? ` Última atualização do mês: ${esc(dataHoraBR(ultima))}.` : ''}</p></div>
      <select class="input" id="ref-dados" aria-label="Mês" style="width:auto;min-width:190px">${opcoes(refs.map((r) => [r, nomeMes(r)]), ref)}</select></div>
    ${semDados.length ? `<div class="alert warn" style="margin-bottom:10px">Sem dados em ${esc(nomeMes(ref))}: ${semDados.map(esc).join(', ')}. Confira se o nome está no Mapaecossistema.</div>` : ''}
    <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Vendedor</th><th class="num">Acumulado</th><th class="num">Meta mensal</th>
      <th class="num">% da meta</th><th class="num">Previsibilidade</th><th class="num">Ticket</th><th class="num">Conversão</th><th>Situação</th></tr></thead>
      <tbody>${sem.has(consolidado) ? linha(consolidado, true) : ''}${nomes.map((n) => linha(n)).join('')}</tbody></table></div>`;
  el.querySelector('#ref-dados').onchange = (e) => { estado.ref = e.target.value; aoTrocar(); };
}

/** Últimas atualizações, com "Desfazer" na última válida de cada mês. */
function tabelaHistorico(el, historico, aoMudar) {
  if (!historico.length) {
    el.innerHTML = '<h3>Histórico de atualizações</h3><p class="empty">Nenhuma atualização registrada ainda.</p>';
    return;
  }
  const desfazivel = new Set();
  const vistos = new Set();
  for (const i of historico) { // já vem da mais recente para a mais antiga
    if (i.desfeita_em || vistos.has(i.referencia)) continue;
    vistos.add(i.referencia); desfazivel.add(i.id);
  }
  el.innerHTML = `<div class="card-head"><div><h3>Histórico de atualizações</h3>
      <p class="small muted">Cada envio fica registrado com data, mês, arquivo e autor. Só a última atualização de cada mês pode ser desfeita: a Análise Mensal daquele mês volta à versão anterior para todos.</p></div></div>
    <div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Data</th><th>Mês</th><th>Arquivo</th><th>Atualizado por</th><th>Situação</th><th></th></tr></thead><tbody>
    ${historico.map((i) => `<tr><td data-label="Data">${esc(dataHoraBR(i.importado_em))}</td><td data-label="Mês">${esc(nomeMes(i.referencia))}</td>
      <td data-label="Arquivo">${esc(i.arquivo || '—')}</td><td data-label="Atualizado por">${esc(i.importado_por || '—')}</td>
      <td data-label="Situação">${i.desfeita_em ? `<span class="badge warn">Desfeita em ${esc(dataHoraBR(i.desfeita_em))}</span>` : '<span class="badge ok">Em vigor</span>'}</td>
      <td>${desfazivel.has(i.id) ? `<button class="btn ghost sm" data-desfazer="${esc(i.id)}">Desfazer</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
  el.querySelectorAll('[data-desfazer]').forEach((b) => (b.onclick = async () => {
    const i = historico.find((x) => x.id === b.dataset.desfazer);
    if (!(await confirmar(`Desfazer a atualização de ${nomeMes(i.referencia)} feita em ${dataHoraBR(i.importado_em)}? A Análise Mensal desse mês volta à versão anterior para todos os vendedores.`, { titulo: 'Desfazer atualização', ok: 'Desfazer', perigo: true }))) return;
    try { await db.restaurarImportacao(i.id); toast('Atualização desfeita.', 'ok'); aoMudar(); } catch (e) { erro(e, 'Não foi possível desfazer.'); }
  }));
}

/** Envios da base de orçamentos, com "Desfazer" no último válido. */
function historicoOrcamentos(el, historico, aoMudar) {
  const ultima = historico.find((i) => !i.desfeita_em)?.id;
  el.innerHTML = `<h3>Histórico dos orçamentos</h3>` + (historico.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Data</th><th>Arquivo</th><th>Atualizado por</th><th>Situação</th><th></th></tr></thead><tbody>
    ${historico.map((i) => `<tr><td data-label="Data">${esc(dataHoraBR(i.importado_em))}</td><td data-label="Arquivo">${esc(i.arquivo || '—')}</td><td data-label="Atualizado por">${esc(i.importado_por || '—')}</td>
      <td data-label="Situação">${i.desfeita_em ? `<span class="badge warn">Desfeita em ${esc(dataHoraBR(i.desfeita_em))}</span>` : '<span class="badge ok">Registrada</span>'}</td>
      <td>${i.id === ultima ? `<button class="btn ghost sm" data-desfazer="${esc(i.id)}">Desfazer</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Nenhuma atualização registrada ainda.</p>');
  el.querySelectorAll('[data-desfazer]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmar('Desfazer o último envio de orçamentos? A base volta à versão anterior para todos.', { titulo: 'Desfazer atualização', ok: 'Desfazer', perigo: true }))) return;
    try { await db.restaurarImportacao(b.dataset.desfazer); toast('Atualização desfeita.', 'ok'); aoMudar(); } catch (e) { erro(e, 'Não foi possível desfazer.'); }
  }));
}
