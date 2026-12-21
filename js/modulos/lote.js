/* =====================================================================
   ATUALIZAÇÃO EM LOTE — pasta "Base de Dados" (21/12/2026)
   ---------------------------------------------------------------------
   O responsável pelos dados vincula a pasta onde ficam as planilhas
   exportadas do DBC e atualiza tudo de uma vez. O portal reconhece cada
   planilha pelo cabeçalho, trata os dados (js/modulos/lote-regras.js),
   mostra a prévia e só grava depois da confirmação.

   • Carteira ............. abre a atualização da carteira já com o arquivo
                            escolhido (ela tem conferências próprias).
   • Estoque .............. todos os depósitos, lotes somados por código.
   • Faturamento Analítico  faturamento semanal e pedidos de cada vendedor
     + Conversão (Q) ...... (itens e serviços, por padrão) e taxa de conversão. Entram na
                            Análise Mensal sem apagar metas e previsibilidade;
                            gravação "tudo ou nada" com Desfazer (importar_mapa).
   • Faturamento por Vendedor  meta mensal de cada vendedor (Análise Mensal).
   • Orçamentos Emitidos .. mesma leitura e gravação do envio de orçamentos
                            (perdidos, aprovados e pendentes por vendedor).
   • Relatório de Visitas . soma ao histórico sem duplicar; respostas sem
                            relatório são ignoradas.

   As planilhas são lidas só neste computador; só os números tratados
   vão ao banco. Chrome/Edge: a pasta fica vinculada neste navegador.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { resolverNome } from '../comum.js';
import { esc, brl, pct, num, nomeMes, dataBR, dataHoraBR, lerExcel, mapearColunas, linhasParaObjetos, modal, toast, erro } from '../util.js';
import { ICONES } from '../catalogo.js';
import { nomesResponsavelDados } from '../regras.js';
import { linhasRitmo } from './ritmo.js';
import { importarCarteiraERP } from './carteira.js';
import { CAMPOS as CAMPOS_VISITAS, processarVisitas, gravarVisitas } from './visitas.js';
import { lerPlanilha as lerOrcamentos } from './orcamentos.js';
import * as ORC from './orcamentos-regras.js';
import * as R from './lote-regras.js';

const EXT = /\.(xlsx|xlsm|xls|ods)$/i;
const suportaPasta = () => typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';

// ------------------------------------------------------------- pasta vinculada (só neste navegador)
function idb() {
  return new Promise((ok, falha) => {
    const r = indexedDB.open('acro-lote', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('v');
    r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error);
  });
}
async function idbOp(modo, fn) {
  const d = await idb();
  return new Promise((ok, falha) => { const rq = fn(d.transaction('v', modo).objectStore('v')); rq.onsuccess = () => ok(rq.result); rq.onerror = () => falha(rq.error); });
}
export async function pastaVinculada() { try { return (await idbOp('readonly', (s) => s.get('pasta'))) || null; } catch { return null; } }
const vincular = async (h) => { try { await idbOp('readwrite', (s) => s.put(h, 'pasta')); } catch { /* sem suporte: segue sem vínculo */ } };
const desvincular = async () => { try { await idbOp('readwrite', (s) => s.delete('pasta')); } catch { /* nada */ } };
async function temPermissao(h, pedir) {
  const o = { mode: 'read' };
  if ((await h.queryPermission(o)) === 'granted') return true;
  return pedir ? (await h.requestPermission(o)) === 'granted' : false;
}
async function arquivosDaPasta(h) {
  const out = [];
  for await (const [nome, e] of h.entries()) if (e.kind === 'file' && EXT.test(nome) && !nome.startsWith('~$')) out.push(await e.getFile());
  return out;
}
async function hashArquivos(arquivos) {
  try {
    const bufs = await Promise.all(arquivos.map((a) => a.arrayBuffer()));
    const tudo = new Uint8Array(bufs.reduce((s, b) => s + b.byteLength, 0));
    let o = 0; for (const b of bufs) { tudo.set(new Uint8Array(b), o); o += b.byteLength; }
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', tudo))].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}

// ------------------------------------------------------------- janela
export function atualizarEmLote(ctx, aoConcluir) {
  const m = modal({
    titulo: 'Atualizar tudo pela pasta Base de Dados', largo: true, fixo: true,
    corpo: `<p class="muted">O portal lê as planilhas exportadas do DBC, reconhece cada uma pelo cabeçalho, trata os dados e mostra a prévia.
        Nada é gravado antes da sua confirmação. As planilhas são lidas só neste computador.</p>
      <div data-origem class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0"></div>
      <div data-etapa style="margin-top:10px"></div>`,
    rodape: '<button class="btn secondary" data-fechar>Fechar</button><button class="btn" data-ok disabled>Atualizar selecionados</button>',
  });
  const origem = m.el.querySelector('[data-origem]'), etapa = m.el.querySelector('[data-etapa]'), ok = m.el.querySelector('[data-ok]');
  const est = { arquivos: {}, ignorados: [], opc: { servico: true, devolucao: false }, dados: null, cartoes: [], marcados: new Set() };

  async function origens() {
    const h = suportaPasta() ? await pastaVinculada() : null;
    origem.innerHTML = suportaPasta()
      ? `${h ? `<button class="btn" data-vinc>${ICONES.upload} Ler a pasta vinculada (${esc(h.name)})</button>` : ''}
         <button class="btn ${h ? 'secondary' : ''}" data-esc>${h ? 'Escolher outra pasta' : 'Escolher a pasta Base de Dados'}</button>
         ${h ? '<button class="btn ghost sm" data-esq>Desvincular</button>' : ''}`
      : `<label class="field" style="flex:1"><span>Planilhas da pasta (selecione todas de uma vez)</span>
           <input class="input" type="file" data-arqs multiple accept=".xlsx,.xlsm,.xls,.ods"></label>`;
    origem.querySelector('[data-vinc]')?.addEventListener('click', async () => {
      try { if (await temPermissao(h, true)) ler(await arquivosDaPasta(h), h.name); else toast('Sem permissão para ler a pasta vinculada.', 'erro'); } catch (e) { erro(e); }
    });
    origem.querySelector('[data-esc]')?.addEventListener('click', async () => {
      try { const nh = await window.showDirectoryPicker({ mode: 'read' }); await vincular(nh); ler(await arquivosDaPasta(nh), nh.name); origens(); } catch (e) { if (e?.name !== 'AbortError') erro(e); }
    });
    origem.querySelector('[data-esq]')?.addEventListener('click', async () => { await desvincular(); toast('Pasta desvinculada deste navegador.'); origens(); });
    origem.querySelector('[data-arqs]')?.addEventListener('change', (e) => e.target.files.length && ler([...e.target.files], 'arquivos escolhidos'));
  }

  async function ler(arquivos, rotuloPasta) {
    ok.disabled = true; est.arquivos = {}; est.ignorados = [];
    etapa.innerHTML = `<p class="muted">Lendo ${arquivos.length} arquivos de ${esc(rotuloPasta)}…</p>`;
    await new Promise((r) => setTimeout(r, 30));
    try {
      const achados = [];
      for (const f of arquivos.sort((a, b) => b.lastModified - a.lastModified)) {
        try {
          const { abas } = await lerExcel(f);
          const tipo = R.detectarPlanilha(abas);
          if (!tipo) { est.ignorados.push(`${f.name}: não reconheci o modelo; ignorado.`); continue; }
          if (est.arquivos[tipo]) { est.ignorados.push(`${f.name}: já há um arquivo de ${R.TIPOS[tipo]} mais recente (${est.arquivos[tipo].file.name}); ignorado.`); continue; }
          est.arquivos[tipo] = { file: f, abas }; achados.push(tipo);
        } catch (e) { est.ignorados.push(`${f.name}: ${e.message}`); }
      }
      if (!achados.length) { etapa.innerHTML = `<div class="alert danger">Nenhuma planilha conhecida foi encontrada.${est.ignorados.length ? `<br>${est.ignorados.map(esc).join('<br>')}` : ''}</div>`; return; }
      const [semanais, mensais] = await Promise.all([linhasRitmo(), db.bases('analise', { tipo: 'mensal' })]);
      est.dados = { semanais, mensais };
      await avaliar();
    } catch (e) { etapa.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  }

  // Trata cada planilha e monta os cartões da prévia.
  async function avaliar() {
    const cartoes = [];
    const resolver = (n) => resolverNome(n, ctx.perfis);
    const so = (c) => ({ ...c });
    // ---- Carteira
    {
      const a = est.arquivos.carteira;
      cartoes.push(a ? { id: 'carteira', titulo: 'Carteira de clientes e prospects', arquivo: a.file, situacao: ctx.gestao ? 'manual' : 'bloqueado',
          motivo: ctx.gestao ? '' : 'Somente administradores atualizam a carteira.',
          corpo: '<p class="small muted">A carteira tem conferências próprias (vendedores do ERP, quarentena, remoção em massa). O botão abre a atualização já com este arquivo.</p>' }
        : { id: 'carteira', titulo: 'Carteira de clientes e prospects', situacao: 'ausente' });
    }
    // ---- Estoque
    {
      const a = est.arquivos.estoque;
      if (!a) cartoes.push({ id: 'estoque', titulo: 'Estoque', situacao: 'ausente' });
      else {
        const t = R.tratarEstoque(a.abas);
        const r = t.resumo;
        cartoes.push({ id: 'estoque', titulo: 'Estoque', arquivo: a.file, erros: t.erros, avisos: t.avisos,
          situacao: !ctx.gestao ? 'bloqueado' : t.erros.length ? 'erro' : 'ok', motivo: ctx.gestao ? '' : 'Somente a gestão atualiza o estoque.',
          corpo: r ? `<div class="alert info"><strong>${num(r.itens)} itens</strong> (um por código) a partir de ${num(r.lotes)} lotes · ${num(r.baixos)} abaixo de ${CONFIG.ESTOQUE_BAIXO}. A base atual do portal será substituída.</div>
            <div class="table-wrap"><table class="tbl"><thead><tr><th>Depósito</th><th class="num">Lotes</th><th class="num">Saldo somado</th></tr></thead><tbody>
            ${r.depositos.slice(0, 6).map((d) => `<tr><td>${esc(d.nome)}</td><td class="num">${num(d.linhas)}</td><td class="num">${num(Math.round(d.saldo))}</td></tr>`).join('')}
            ${r.depositos.length > 6 ? `<tr><td colspan="3" class="small muted">… e mais ${r.depositos.length - 6} depósitos</td></tr>` : ''}</tbody></table></div>` : '',
          aplicar: async () => { await db.substituirBase('estoque', 'principal', 'atual', [{ responsavel: null, linhas: t.linhas }], a.file.name); return `Estoque atualizado: ${num(t.linhas.length)} itens.`; } });
      }
    }
    // ---- Análise Mensal (Faturamento Analítico + Conversão + metas)
    {
      const af = est.arquivos.faturamento, ac = est.arquivos.conversao, am = est.arquivos.metas;
      if (!af && !ac && !am) cartoes.push({ id: 'analise', titulo: 'Análise Mensal (faturamento, conversão e metas)', situacao: 'ausente' });
      else {
        const incluir = { item: true, servico: est.opc.servico, devolucao: est.opc.devolucao };
        const fat = af ? R.tratarFaturamento(af.abas, { resolver, incluir }) : null;
        const conv = ac ? R.tratarConversao(ac.abas, { resolver }) : null;
        const metas = am ? R.tratarMetas(am.abas, { resolver }) : null;
        const erros = [...(fat?.erros || []), ...(conv?.erros || []), ...(metas?.erros || [])];
        const avisos = [...(fat?.avisos || []), ...(conv?.avisos || []), ...(metas?.avisos || [])];
        const refPadrao = [...new Set([...est.dados.semanais.map((x) => x.referencia), ...est.dados.mensais.map((b) => b.referencia)])].sort().at(-1) || null;
        const mm = !erros.length ? R.mesclarAnalise({ fat, conv, metas, semanaisExistentes: est.dados.semanais, mensaisExistentes: est.dados.mensais, referenciaPadrao: refPadrao }) : null;
        if (mm) avisos.push(...mm.avisos);
        const permitido = ctx.responsavelDados;
        const arquivos = [af?.file, ac?.file, am?.file].filter(Boolean);
        cartoes.push({ id: 'analise', titulo: 'Análise Mensal (faturamento, conversão e metas)', arquivo: arquivos, erros, avisos, infos: mm?.infos || [],
          situacao: !permitido ? 'bloqueado' : erros.length || !mm?.gravacao.length ? 'erro' : 'ok',
          motivo: permitido ? '' : `A atualização da Análise Mensal é feita por ${nomesResponsavelDados(ctx.perfis)}, responsável pelos dados.`,
          corpo: corpoAnalise(fat, conv, metas, mm), opcoes: !!af,
          aplicar: async () => {
            const hash = await hashArquivos(arquivos);
            for (const g of mm.gravacao) {
              const cons = g.semanal?.find((x) => x.responsavel === CONFIG.CONSOLIDADO_SETOR)?.linhas?.at(-1);
              await db.importarMapa({ referencia: g.referencia, semanal: g.semanal, mensal: g.mensal, arquivo: arquivos.map((a) => a.name).join(' + '), hash,
                resumo: { origem: 'lote', tipos: Object.entries(incluir).filter(([, v]) => v).map(([k]) => k), semanas: g.semanal?.[0]?.linhas?.length ?? null, avisos: avisos.length, acumMes: cons?.acumMes ?? null } });
            }
            est.concluiu = { referencias: mm.gravacao.map((g) => g.referencia), vendedores: [...new Set(mm.gravacao.flatMap((g) => [...(g.semanal || []), ...(g.mensal || [])].map((x) => x.responsavel)))] };
            return `Análise Mensal atualizada (${mm.gravacao.map((g) => nomeMes(g.referencia)).join(', ')}).`;
          } });
      }
    }
    // ---- Orçamentos
    {
      const a = est.arquivos.orcamentos;
      if (!a) cartoes.push({ id: 'orcamentos', titulo: 'Orçamentos Emitidos', situacao: 'ausente' });
      else {
        try {
          const r = await lerOrcamentos(a.file, ctx.perfis);
          const grupos = [...r.grupos].sort((x, y) => x[0].localeCompare(y[0], 'pt-BR'));
          const lin = (nome, ls, forte) => { const sp = ORC.separar(ls); const [p, ap, pe] = [sp.perdidos, sp.aprovados, sp.pendentes].map(ORC.totais);
            return `<tr${forte ? ' style="font-weight:600"' : ''}><td>${esc(nome)}</td><td class="num">${num(p.orcs)}</td><td class="num">${brl(p.valor)}</td><td class="num">${num(ap.orcs)}</td><td class="num">${brl(ap.valor)}</td><td class="num">${num(pe.orcs)}</td><td class="num">${brl(pe.valor)}</td></tr>`; };
          const pronto = { grupos: grupos.map(([responsavel, linhas]) => ({ responsavel, linhas })), arquivo: a.file.name, resumo: { lidas: r.lidas, linhas: r.linhas, orcamentos: r.orcamentos } };
          cartoes.push({ id: 'orcamentos', titulo: 'Orçamentos Emitidos', arquivo: a.file, erros: r.erros, avisos: r.avisos,
            situacao: !ctx.responsavelDados ? 'bloqueado' : r.erros.length ? 'erro' : 'ok',
            motivo: ctx.responsavelDados ? '' : `Os orçamentos são atualizados por ${nomesResponsavelDados(ctx.perfis)}, responsável pelos dados.`,
            corpo: `<div class="alert info">${num(r.lidas)} linhas lidas → ${num(r.linhas)} linhas de item em ${num(r.orcamentos)} orçamentos (${num(r.lidas - r.linhas)} repetições removidas). A base atual será substituída.</div>
              <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th class="num">Perdidos</th><th class="num">Valor perdido</th><th class="num">Aprovados</th><th class="num">Valor aprovado</th><th class="num">Pendentes</th><th class="num">Valor pendente</th></tr></thead><tbody>
              ${grupos.map(([n, l]) => lin(n, l)).join('')}${lin('Consolidado', grupos.flatMap(([, l]) => l), true)}</tbody></table></div>`,
            aplicar: async () => { await db.importarOrcamentos(pronto); return `Base de orçamentos atualizada: ${num(r.orcamentos)} orçamentos.`; } });
        } catch (e) { cartoes.push({ id: 'orcamentos', titulo: 'Orçamentos Emitidos', arquivo: a.file, erros: [e.message], situacao: 'erro' }); }
      }
    }
    // ---- Visitas
    {
      const a = est.arquivos.visitas;
      if (!a) cartoes.push({ id: 'visitas', titulo: 'Relatório de Visitas', situacao: 'ausente' });
      else {
        const objs = [];
        let faltou = null;
        for (const [nome, linhas] of Object.entries(a.abas)) {
          if (/leia/i.test(nome)) continue;
          const { inicio, mapa, faltando } = mapearColunas(linhas, CAMPOS_VISITAS);
          if (faltando.length || inicio < 0) { faltou = faltando; continue; }
          objs.push(...linhasParaObjetos(linhas, inicio, mapa).map((x) => ({ ...x, _aba: nome })));
        }
        const t = objs.length ? processarVisitas(objs, ctx) : { erros: [`Não encontrei as colunas obrigatórias${faltou?.length ? `: ${faltou.join(', ')}` : ''}.`], avisos: [], dados: [], previa: '' };
        cartoes.push({ id: 'visitas', titulo: 'Relatório de Visitas', arquivo: a.file, erros: t.erros, avisos: t.avisos, corpo: t.previa,
          situacao: !ctx.gestao ? 'bloqueado' : t.erros.length ? 'erro' : 'ok', motivo: ctx.gestao ? '' : 'Somente a gestão atualiza as visitas.',
          aplicar: async () => gravarVisitas(t.dados, a.file.name) });
      }
    }
    est.cartoes = cartoes.map(so);
    if (!est.jaMarcou) { est.marcados = new Set(cartoes.filter((c) => c.situacao === 'ok').map((c) => c.id)); est.jaMarcou = true; }
    est.marcados = new Set([...est.marcados].filter((id) => cartoes.find((c) => c.id === id)?.situacao === 'ok'));
    est.cartoes = cartoes;
    desenhar();
  }

  function corpoAnalise(fat, conv, metas, mm) {
    const partes = [];
    if (fat?.resumo) {
      const r = fat.resumo, linhaFora = (k, rot) => (r.foraN[k] ? `${rot}: ${num(r.foraN[k])} linhas, ${brl(r.fora[k])}` : null);
      const fora = [linhaFora('servico', 'serviços'), linhaFora('devolucao', 'devoluções')].filter(Boolean);
      partes.push(`<div class="alert info"><strong>Faturamento de ${dataBR(r.periodo[0])} a ${dataBR(r.periodo[1])}</strong>: ${brl(r.total)} em ${num(r.usadas)} linhas.
        ${fora.length ? `<br>Fora da conta: ${fora.join(' · ')}.` : ''}
        <div class="row" style="gap:14px;margin-top:6px;flex-wrap:wrap"><span class="small"><strong>Contar também:</strong></span>
          <label class="small row" style="gap:6px"><input type="checkbox" data-opc="servico" ${est.opc.servico ? 'checked' : ''}> Serviços</label>
          <label class="small row" style="gap:6px"><input type="checkbox" data-opc="devolucao" ${est.opc.devolucao ? 'checked' : ''}> Devoluções (abatem o faturamento)</label></div></div>`);
    }
    if (mm?.gravacao?.length) {
      const refs = mm.gravacao.filter((g) => g.semanal).map((g) => g.referencia);
      for (const ref of refs) {
        const ult = mm.previa.filter((p) => p.referencia === ref && p.semana).reduce((mx, p) => Math.max(mx, p.semana), 0);
        const semanas = Array.from({ length: ult }, (_, i) => { const p = R.periodoDaSemana(ref, i + 1); return `semana ${i + 1}: ${dataBR(p.de).slice(0, 5)} a ${dataBR(p.ate).slice(0, 5)}`; });
        partes.push(`<p class="small muted" style="margin:6px 0 2px">${esc(nomeMes(ref))}: semanas de segunda a domingo (${semanas.join(' · ')}).</p>`);
      }
      partes.push(`<div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th>Mês</th><th class="num">Semana</th><th class="num">Faturamento da semana</th><th class="num">Acumulado (antes)</th><th class="num">Acumulado (novo)</th>
        <th class="num">Meta mensal</th><th class="num">% da meta</th><th class="num">Pedidos</th><th class="num">Ticket</th><th class="num">Conversão</th></tr></thead><tbody>
        ${mm.previa.map((p) => `<tr${p.consolidado ? ' style="font-weight:600"' : ''}><td>${esc(p.vendedor)}${p.consolidado ? ' <span class="badge lime">soma dos vendedores</span>' : ''}</td><td>${esc(nomeMes(p.referencia))}</td>
          <td class="num">${p.semana ?? '—'}</td><td class="num">${p.semana ? brl(p.semanal) : '—'}</td><td class="num">${p.antes === null || p.antes === undefined ? '—' : brl(p.antes)}</td>
          <td class="num">${p.semana ? brl(p.acumMes) : '—'}</td><td class="num">${p.semana ? brl(p.metaMensal) : '—'}</td>
          <td class="num">${p.semana ? (p.metaMensal > 0 ? pct((p.acumMes / p.metaMensal) * 100, 1) : 'Sem meta') : '—'}</td><td class="num">${p.pedidos ?? '—'}</td><td class="num">${brl(p.ticket)}</td>
          <td class="num">${p.conversao !== null && p.conversao !== undefined ? pct(p.conversao * 100, 1) : '—'}</td></tr>`).join('')}</tbody></table></div>`);
    }
    if (metas && !metas.erros.length) partes.push(`<div class="alert info">Faturamento do mês e meta vêm da planilha <strong>Faturamento por Vendedor</strong>: ${brl(metas.totalFaturamento)} de faturamento em ${num(Object.keys(metas.faturamento).length)} vendedores e metas somando ${brl(metas.total)}${metas.total > 0 ? ` (${pct((metas.totalFaturamento / metas.total) * 100, 1)})` : ''}. As semanas anteriores já gravadas ficam como estão e a semana atual recebe a diferença. O Faturamento Analítico serve para pedidos e ticket. Previsibilidade e passivo já gravados são mantidos.</div>`);
    if (conv && !conv.erros.length) partes.push('<p class="small muted">A conversão é a taxa de orçamentos aprovados do ano, por vendedor, da planilha Conversão (Q).</p>');
    return partes.join('');
  }

  const SIT = { ok: ['ok', 'Pronto'], erro: ['danger', 'Corrigir'], manual: ['info', 'Passo próprio'], bloqueado: ['warn', 'Sem permissão'], ausente: ['', 'Não encontrada na pasta'] };

  function desenhar() {
    const lista = (cls, tit, itens, aberto) => itens?.length ? `<details class="alert ${cls}" style="margin-top:8px" ${aberto ? 'open' : ''}><summary><strong>${tit} (${itens.length})</strong></summary>
      <ul style="margin:6px 0 0;padding-left:18px">${itens.slice(0, 40).map((i) => `<li class="small">${esc(i)}</li>`).join('')}${itens.length > 40 ? `<li class="small">… e mais ${itens.length - 40}</li>` : ''}</ul></details>` : '';
    etapa.innerHTML = `${est.ignorados.length ? lista('info', 'Arquivos ignorados', est.ignorados, false) : ''}
      ${est.cartoes.map((c) => {
        const [cls, rot] = SIT[c.situacao];
        const arqs = [].concat(c.arquivo || []);
        return `<div class="card" style="margin-top:10px" data-cartao="${c.id}"><div class="card-head"><div>
            <h3 style="margin:0">${esc(c.titulo)} ${rot ? `<span class="badge ${cls}">${rot}</span>` : ''}</h3>
            ${arqs.length ? `<p class="small muted" style="margin:2px 0 0">${arqs.map((a) => `${esc(a.name)} · salvo em ${esc(dataHoraBR(new Date(a.lastModified).toISOString()))}`).join('<br>')}</p>` : ''}</div>
          ${c.situacao === 'ok' ? `<label class="row small" style="gap:6px"><input type="checkbox" data-marca="${c.id}" ${est.marcados.has(c.id) ? 'checked' : ''}> Atualizar</label>` : ''}
          ${c.situacao === 'manual' ? `<button class="btn" data-manual="${c.id}">${ICONES.upload} Abrir atualização da carteira</button>` : ''}</div>
          ${c.motivo ? `<div class="alert warn">${esc(c.motivo)}</div>` : ''}
          ${c.situacao === 'ausente' ? '<p class="small muted">Coloque a planilha na pasta e leia de novo.</p>' : ''}
          ${lista('danger', 'Corrija antes de atualizar', c.erros, true)}${lista('warn', 'Atenção (a atualização pode seguir)', [...new Set(c.avisos || [])], false)}${lista('info', 'Informações', c.infos, false)}
          ${c.corpo || ''}</div>`;
      }).join('')}`;
    etapa.querySelectorAll('[data-marca]').forEach((x) => (x.onchange = () => { x.checked ? est.marcados.add(x.dataset.marca) : est.marcados.delete(x.dataset.marca); ok.disabled = !est.marcados.size; }));
    etapa.querySelectorAll('[data-opc]').forEach((x) => (x.onchange = async () => { est.opc[x.dataset.opc] = x.checked; await avaliar(); }));
    etapa.querySelector('[data-manual="carteira"]')?.addEventListener('click', async () => {
      const a = est.arquivos.carteira;
      try { importarCarteiraERP(ctx, await db.registros('analise', { tipo: 'carteira' }), () => aoConcluir?.(null), { arquivo: a.file }); } catch (e) { erro(e); }
    });
    ok.disabled = !est.marcados.size;
  }

  ok.onclick = async () => {
    const itens = est.cartoes.filter((c) => est.marcados.has(c.id) && c.aplicar);
    if (!itens.length) return;
    ok.disabled = true; ok.textContent = 'Gravando…';
    const resultado = [];
    est.concluiu = null;
    for (const c of itens) {
      try { resultado.push({ ok: true, titulo: c.titulo, msg: await c.aplicar() }); } catch (e) { resultado.push({ ok: false, titulo: c.titulo, msg: e?.message || 'Falha ao gravar.' }); }
    }
    const falhas = resultado.filter((r) => !r.ok).length;
    etapa.innerHTML = `<div class="alert ${falhas ? 'danger' : 'ok'}"><strong>${falhas ? 'Atualização com falhas' : 'Atualização concluída'}</strong><ul style="margin:6px 0 0;padding-left:18px">
      ${resultado.map((r) => `<li class="small">${r.ok ? '✓' : '✗'} <strong>${esc(r.titulo)}</strong>: ${esc(r.msg)}</li>`).join('')}</ul>
      ${falhas ? '<p class="small">O que falhou não foi alterado (a Análise Mensal grava "tudo ou nada"). Leia a pasta de novo e repita.</p>' : ''}</div>`;
    ok.textContent = 'Atualizar selecionados'; ok.disabled = true;
    if (!falhas) toast('Atualização em lote concluída.', 'ok');
    aoConcluir?.(est.concluiu);
  };

  origens();
  return m;
}
