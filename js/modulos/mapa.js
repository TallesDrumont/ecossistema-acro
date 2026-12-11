/* =====================================================================
   ATUALIZAÇÃO DA ANÁLISE MENSAL PELO MAPAECOSSISTEMA (importação única)
   ---------------------------------------------------------------------
   Um só botão lê as quatro abas do Mapaecossistema (arquivo principal,
   editado no LibreOffice) e atualiza o Ritmo Comercial (faturamento
   semanal) e os indicadores do mês. Substitui os importadores separados
   "Ritmo Comercial" e "Importar Análise Mensal".

   Abas lidas
   • Visão Semanal do Setor — faturamento semanal e acumulados, Meta Mensal,
     Previsibilidade, Passivo e Meta Total. É a FONTE DA META (decisão do
     Talles em 11/12/2026); a "Meta de Faturamento" da Base de Calculo é ignorada.
   • Análise Mensal — faturamento informado, taxa de conversão e projeção.
   • Base de Calculo — faturamento mensal e quantidade de pedidos faturados
     (o ticket médio é recalculado aqui: faturamento ÷ pedidos).
   • Base.Cálculo(Previsibilidade) — conferência da previsibilidade.

   Regras de correção
   • O portal recalcula o que é derivado: ticket médio e o consolidado do
     setor (soma dos vendedores). Os percentuais da planilha não são lidos
     (as telas calculam a partir dos valores).
   • Erros bloqueiam a gravação (nada vira zero em silêncio): vendedor
     desconhecido, mês ilegível ou diferente entre abas, semana inválida ou
     repetida, valor obrigatório vazio, com erro de fórmula ou negativo.
   • Divergências entre abas viram avisos na prévia.
   • Trimestre: só vale a partir de CONFIG.TRIMESTRE_INICIO (jan/2027).
     Antes disso, acumulado e meta trimestrais são ignorados.

   Gravação
   • Só o RESPONSÁVEL PELOS DADOS (Talles Silva, perfis.responsavel_dados)
     atualiza e desfaz, e só pelo portal: o banco recusa qualquer outro perfil
     e bloqueia a gravação direta dessas bases pela API (decisão do Talles em
     11/12/2026). Os demais gestores veem quem atualizou e quando.
   • db.importarMapa grava cada mês "tudo ou nada" (função importar_mapa
     no banco), guarda a versão anterior para desfazer e registra quem,
     quando, arquivo e hash SHA-256.
   • A planilha é lida só no navegador; só os números vão ao banco.

   Arquivo vinculado (Chrome/Edge)
   • O responsável pelos dados vincula o arquivo do drive uma vez. Ao abrir a Análise
     Mensal, o portal avisa quando o arquivo foi salvo depois da última
     importação e importa com um clique. O vínculo fica só neste navegador.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { resolverNome } from '../comum.js';
import { esc, norm, brl, pct, num, paraNumero, nomeMes, lerExcel, modal, toast, erro, MESES, dataHoraBR, confirmar } from '../util.js';
import { ICONES } from '../catalogo.js';
import { nomesResponsavelDados } from '../regras.js';
import { linhasRitmo } from './ritmo.js';

const TOL = 0.01; // R$ 0,01
const difere = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && Math.abs(a - b) > TOL;
const ref = (ano, mes) => `${ano}-${String(mes).padStart(2, '0')}`;
export const trimestreValido = (referencia) => String(referencia || '') >= (CONFIG.TRIMESTRE_INICIO || '0000-00');
/** Mês inicial do trimestre da referência (1, 4, 7 ou 10). */
const inicioTrimestre = (referencia) => Math.floor((Number(referencia.split('-')[1]) - 1) / 3) * 3 + 1;

/** Interpreta uma célula: número, vazio ou erro (texto ou erro de fórmula). */
function celula(v) {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return { vazio: true, n: null };
  if (typeof v === 'number') return Number.isFinite(v) ? { n: v } : { erro: String(v), n: null };
  const s = String(v).trim();
  if (s.startsWith('#')) return { erro: s, n: null };
  const n = paraNumero(s);
  return n === null ? { erro: s, n: null } : { n };
}

/** Mês a partir de "DEZ", "DEZEMBRO", "12" ou data. 0 = ilegível. */
function mesDe(v) {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.getMonth() + 1;
  const s = norm(v);
  if (/^\d{1,2}$/.test(s)) { const m = Number(s); return m >= 1 && m <= 12 ? m : 0; }
  if (s.length < 3) return 0;
  return MESES.findIndex((x) => norm(x) === s || norm(x).slice(0, 3) === s.slice(0, 3)) + 1;
}

/** Ano sugerido para um mês sem ano: o atual, ou o anterior se o mês ainda não chegou (ex.: DEZ importado em janeiro). */
export function anoSugerido(mes, hoje = new Date()) {
  const a = hoje.getFullYear(), m = hoje.getMonth() + 1;
  return mes > m + 1 ? a - 1 : a;
}

function acharCabecalho(linhas, exige) {
  for (let i = 0; i < Math.min(linhas.length, 30); i++) {
    const cab = (linhas[i] || []).map(norm);
    if (exige.every((e) => cab.some((c) => c === e || c.startsWith(e)))) return { i, cab };
  }
  return null;
}
function coluna(cab, ...rotulos) {
  for (const r of rotulos) { const i = cab.indexOf(norm(r)); if (i >= 0) return i; }
  for (const r of rotulos) { const R = norm(r); const i = cab.findIndex((c) => c.startsWith(R)); if (i >= 0) return i; }
  return -1;
}
const acharAba = (nomes, teste) => nomes.find((n) => teste(norm(n)));

// ===================================================================== leitura
/** Lê o arquivo e devolve as linhas brutas de cada aba (sem resolver nomes nem período). */
export async function lerMapa(arquivo) {
  const { abas, nomes } = await lerExcel(arquivo, undefined, { marcarErros: true });
  const out = { nomes, semanal: [], mensal: [], base: [], prev: [], faltam: [] };

  // Visão Semanal do Setor (obrigatória)
  const nVS = acharAba(nomes, (n) => n === 'VISAO SEMANAL DO SETOR' || n.startsWith('VISAO SEMANAL'));
  if (!nVS) throw new Error('A aba "Visão Semanal do Setor" não foi encontrada. Confira se é o Mapaecossistema.');
  const lVS = abas[nVS];
  const hVS = acharCabecalho(lVS, ['SEMANA']);
  if (!hVS) throw new Error('Na aba Visão Semanal do Setor, o cabeçalho com "Semana" não foi encontrado.');
  const c = (...r) => coluna(hVS.cab, ...r);
  const cols = {
    vendedor: c('REPRESENTANTE', 'VENDEDOR'), mes: c('MES'), semana: c('SEMANA'), semanal: c('FATURAMENTO SEMANAL'),
    acumMes: c('FATURAMENTO ACUMULADO (MES)'), acumTri: c('FATURAMENTO ACUMULADO (TRIMESTRE)'), metaTrimestral: c('META TRIMESTRAL'),
    metaMensal: c('META MENSAL'), passivo: c('PASSIVO'), metaTotal: c('META TOTAL MENSAL', 'META TOTAL'), previsibilidade: c('PREVISIBILIDADE'),
  };
  cols.previsibilidade2 = hVS.cab.findIndex((x, j) => j > cols.previsibilidade && cols.previsibilidade >= 0 && x.startsWith('PREVISIBILIDADE'));
  const faltamVS = ['vendedor', 'mes', 'semana', 'semanal', 'acumMes', 'metaMensal'].filter((k) => cols[k] < 0);
  if (faltamVS.length) throw new Error(`Na aba Visão Semanal do Setor faltam as colunas: ${faltamVS.join(', ')}.`);
  for (let i = hVS.i + 1; i < lVS.length; i++) {
    const r = lVS[i] || [];
    const nome = String(r[cols.vendedor] ?? '').trim();
    if (!nome || /^(TOTAL|SUBTOTAL)/.test(norm(nome))) continue;
    const v = (k) => (cols[k] >= 0 ? celula(r[cols[k]]) : { vazio: true, n: null, ausente: true });
    out.semanal.push({
      linha: i + 1, nome, mes: mesDe(r[cols.mes]), mesBruto: r[cols.mes], semana: celula(r[cols.semana]),
      semanal: v('semanal'), acumMes: v('acumMes'), acumTri: v('acumTri'), metaTrimestral: v('metaTrimestral'), metaMensal: v('metaMensal'),
      passivo: v('passivo'), metaTotal: v('metaTotal'), previsibilidade: v('previsibilidade'), previsibilidade2: v('previsibilidade2'),
    });
  }

  // Análise Mensal
  const nAM = acharAba(nomes, (n) => n === 'ANALISE MENSAL');
  if (nAM) {
    const l = abas[nAM]; const h = acharCabecalho(l, ['VENDEDOR']);
    if (h) {
      const k = (...r) => coluna(h.cab, ...r);
      const cc = { vendedor: k('VENDEDOR'), fat: k('FATURAMENTO INFORMADO'), ticket: k('TICKET MEDIO'), conv: k('TAXA DE CONVERSAO'), proj: k('PROJECAO'), mes: k('MES'), ano: k('ANO') };
      for (let i = h.i + 1; i < l.length; i++) {
        const r = l[i] || []; const nome = String(r[cc.vendedor] ?? '').trim();
        if (!nome) continue;
        const v = (x) => (cc[x] >= 0 ? celula(r[cc[x]]) : { vazio: true, n: null, ausente: true });
        out.mensal.push({ linha: i + 1, nome, fat: v('fat'), ticket: v('ticket'), conv: v('conv'), proj: v('proj'), mes: cc.mes >= 0 ? mesDe(r[cc.mes]) : 0, ano: cc.ano >= 0 ? celula(r[cc.ano]).n : null });
      }
    }
  } else out.faltam.push('Análise Mensal');

  // Base de Calculo
  const nBC = acharAba(nomes, (n) => n === 'BASE DE CALCULO');
  if (nBC) {
    const l = abas[nBC]; const h = acharCabecalho(l, ['VENDEDOR']);
    if (h) {
      const k = (...r) => coluna(h.cab, ...r);
      const cc = { vendedor: k('VENDEDOR'), fat: k('FATURAMENTO MENSAL'), pedidos: k('QTDE. DE PEDIDOS FATURADOS', 'QTDE', 'QUANTIDADE DE PEDIDOS') };
      for (let i = h.i + 1; i < l.length; i++) {
        const r = l[i] || []; const nome = String(r[cc.vendedor] ?? '').trim();
        if (!nome) continue;
        out.base.push({ linha: i + 1, nome, fat: cc.fat >= 0 ? celula(r[cc.fat]) : { vazio: true, n: null }, pedidos: cc.pedidos >= 0 ? celula(r[cc.pedidos]) : { vazio: true, n: null } });
      }
    }
  } else out.faltam.push('Base de Calculo');

  // Base.Cálculo(Previsibilidade): um vendedor a cada duas colunas (rótulo | valor)
  const nPV = acharAba(nomes, (n) => n.includes('PREVISIBILIDADE'));
  if (nPV) {
    const l = abas[nPV] || [];
    const nomesLinha = l[0] || [];
    nomesLinha.forEach((nome, j) => {
      if (nome === null || String(nome).trim() === '') return;
      const item = { nome: String(nome).trim(), pendentes: null, pedidos: null, total: null };
      for (let i = 1; i < l.length; i++) {
        const rot = norm((l[i] || [])[j]); const val = celula((l[i] || [])[j + 1]);
        if (rot.startsWith('PEDIDOS PE')) item.pendentes = val.n; else if (rot === 'PEDIDOS') item.pedidos = val.n; else if (rot === 'TOTAL') item.total = val.n;
      }
      out.prev.push(item);
    });
  } else out.faltam.push('Base.Cálculo(Previsibilidade)');
  return out;
}

// ===================================================================== análise
/**
 * Valida, recalcula e confere. Não grava nada.
 * @param bruto  resultado de lerMapa
 * @param opcoes { ano, perfis, semanaisExistentes (linhasRitmo) }
 */
export function analisarMapa(bruto, { ano, perfis, semanaisExistentes = [] }) {
  const erros = [], avisos = [], infos = [];
  const nomeDe = new Map();
  const resolver = (n) => { if (!nomeDe.has(n)) nomeDe.set(n, resolverNome(n, perfis)); return nomeDe.get(n); };
  const consolidado = CONFIG.CONSOLIDADO_SETOR;
  const desconhecidos = new Set();

  // ---- Visão Semanal
  const meses = new Set(bruto.semanal.map((l) => l.mes));
  if (meses.has(0)) bruto.semanal.filter((l) => !l.mes).forEach((l) => erros.push(`Visão Semanal, linha ${l.linha}: mês "${l.mesBruto ?? ''}" ilegível.`));
  const semanal = []; // { vendedor, referencia, semana, ...valores }
  const planilhaConsolidado = []; // linhas do consolidado como vieram
  for (const l of bruto.semanal) {
    const vendedor = resolver(l.nome);
    if (!vendedor) { desconhecidos.add(l.nome); continue; }
    if (!l.mes) continue;
    const referencia = ref(ano, l.mes);
    const sem = l.semana.n;
    const onde = `Visão Semanal, ${vendedor} (linha ${l.linha})`;
    if (!Number.isInteger(sem) || sem < 1 || sem > 6) { erros.push(`${onde}: semana "${l.semana.erro ?? l.semana.n ?? 'vazia'}" inválida (use 1 a 6).`); continue; }
    const tri = trimestreValido(referencia);
    const obrig = (k, rot) => {
      const c = l[k];
      if (c.erro) { erros.push(`${onde}: ${rot} com "${c.erro}".`); return null; }
      if (c.vazio) { erros.push(`${onde}: ${rot} vazio.`); return null; }
      if (c.n < 0) { erros.push(`${onde}: ${rot} negativo.`); return null; }
      return c.n;
    };
    const opc = (k, rot) => {
      const c = l[k];
      if (c.ausente || c.vazio) return null;
      if (c.erro) { avisos.push(`${onde}: ${rot} com "${c.erro}"; ficará sem dado.`); return null; }
      if (c.n < 0) { erros.push(`${onde}: ${rot} negativo.`); return null; }
      return c.n;
    };
    const item = {
      vendedor, referencia, semana: sem, linha: l.linha,
      semanal: obrig('semanal', 'Faturamento Semanal'), acumMes: obrig('acumMes', 'Faturamento Acumulado (Mês)'),
      metaMensal: obrig('metaMensal', 'Meta Mensal'), previsibilidade: opc('previsibilidade', 'Previsibilidade'),
      passivo: opc('passivo', 'Passivo'), metaTotal: opc('metaTotal', 'Meta Total'),
      acumTri: tri ? (vendedor === consolidado ? opc('acumTri', 'Faturamento Acumulado (Trimestre)') : obrig('acumTri', 'Faturamento Acumulado (Trimestre)')) : null,
      metaTrimestral: tri ? opc('metaTrimestral', 'Meta Trimestral') : null,
      previsibilidadeCoordenacao: vendedor === consolidado ? opc('previsibilidade2', 'Previsibilidade (2ª coluna)') : null,
    };
    if (vendedor === consolidado) planilhaConsolidado.push(item); else semanal.push(item);
  }
  const chave = (x) => `${x.vendedor}|${x.referencia}|${x.semana}`;
  const vistos = new Map();
  for (const x of semanal) {
    if (vistos.has(chave(x))) erros.push(`Visão Semanal: ${x.vendedor} aparece duas vezes em ${nomeMes(x.referencia)}, semana ${x.semana} (linhas ${vistos.get(chave(x))} e ${x.linha}).`);
    else vistos.set(chave(x), x.linha);
  }
  if (!semanal.length && !erros.length) erros.push('A aba Visão Semanal do Setor não tem linhas de vendedores.');
  const refsSemanal = [...new Set(semanal.map((x) => x.referencia))].sort();

  // Conferências da Visão Semanal
  const existentes = semanaisExistentes;
  for (const x of semanal) {
    if (x.semanal !== null && x.acumMes !== null && x.acumMes + TOL < x.semanal) avisos.push(`${x.vendedor}, semana ${x.semana}: acumulado do mês (${brl(x.acumMes)}) menor que o faturamento da semana (${brl(x.semanal)}).`);
    if (x.metaMensal === 0) infos.push(`${x.vendedor}: meta mensal zero; o percentual aparece como "Sem meta".`);
    // semanas anteriores já importadas + desta planilha
    const doMes = [...existentes.filter((e) => e.vendedor === x.vendedor && e.referencia === x.referencia && !semanal.some((s) => chave(s) === chave(e))), ...semanal.filter((s) => s.vendedor === x.vendedor && s.referencia === x.referencia)];
    const ant = doMes.filter((e) => e.semana < x.semana).sort((a, b) => b.semana - a.semana)[0];
    if (ant && ant.acumMes !== null && x.acumMes !== null && x.acumMes + TOL < ant.acumMes) avisos.push(`${x.vendedor}: o acumulado da semana ${x.semana} (${brl(x.acumMes)}) é menor que o da semana ${ant.semana} (${brl(ant.acumMes)}).`);
    const semanas = doMes.filter((e) => e.semana <= x.semana);
    if (semanas.length === x.semana && x.acumMes !== null) {
      const soma = semanas.reduce((s, e) => s + (Number(e.semanal) || 0), 0);
      if (difere(soma, x.acumMes)) avisos.push(`${x.vendedor}: a soma das semanas 1 a ${x.semana} (${brl(soma)}) não bate com o acumulado do mês (${brl(x.acumMes)}).`);
    }
    if (trimestreValido(x.referencia) && x.acumTri !== null) {
      const [a, m] = x.referencia.split('-').map(Number); const m0 = inicioTrimestre(x.referencia);
      let soma = x.acumMes || 0, falta = false;
      for (let mm = m0; mm < m; mm++) {
        const ult = existentes.filter((e) => e.vendedor === x.vendedor && e.referencia === ref(a, mm)).sort((p, q) => q.semana - p.semana)[0];
        if (!ult) { falta = true; break; }
        soma += Number(ult.acumMes) || 0;
      }
      if (falta) infos.push(`${x.vendedor}: faltam meses anteriores do trimestre no portal; o acumulado do trimestre não foi conferido.`);
      else if (difere(soma, x.acumTri)) avisos.push(`${x.vendedor}: acumulado do trimestre (${brl(x.acumTri)}) diferente da soma dos meses (${brl(soma)}).`);
    }
  }

  // Consolidado do setor = soma dos vendedores (por mês e semana)
  const consolidadas = [];
  for (const referencia of refsSemanal) {
    for (const semana of [...new Set(semanal.filter((x) => x.referencia === referencia).map((x) => x.semana))].sort()) {
      const doGrupo = semanal.filter((x) => x.referencia === referencia && x.semana === semana);
      const soma = (k) => (doGrupo.some((x) => x[k] !== null) ? Math.round(doGrupo.reduce((s, x) => s + (Number(x[k]) || 0), 0) * 100) / 100 : null);
      const c = { vendedor: consolidado, referencia, semana, semanal: soma('semanal'), acumMes: soma('acumMes'), metaMensal: soma('metaMensal'), previsibilidade: soma('previsibilidade'),
        passivo: soma('passivo'), acumTri: trimestreValido(referencia) ? soma('acumTri') : null, metaTrimestral: trimestreValido(referencia) ? soma('metaTrimestral') : null };
      c.metaTotal = c.metaMensal === null ? null : Math.round((c.metaMensal + (c.passivo || 0)) * 100) / 100;
      const pl = planilhaConsolidado.find((x) => x.referencia === referencia && x.semana === semana);
      c.previsibilidadeCoordenacao = pl?.previsibilidadeCoordenacao ?? null;
      c.divergencias = [];
      if (pl) {
        for (const [k, rot] of [['semanal', 'faturamento semanal'], ['acumMes', 'acumulado do mês'], ['metaMensal', 'meta mensal'], ['previsibilidade', 'previsibilidade'], ['metaTotal', 'meta total']]) {
          if (difere(pl[k], c[k])) c.divergencias.push(`${rot}: planilha ${brl(pl[k])}, soma dos vendedores ${brl(c[k])}`);
        }
      } else infos.push(`${nomeMes(referencia)}, semana ${semana}: a planilha não tem a linha do consolidado; o portal calculou pela soma dos vendedores.`);
      if (c.divergencias.length) avisos.push(`Consolidado (${consolidado}), ${nomeMes(referencia)} semana ${semana}: ${c.divergencias.join('; ')}. O portal grava a soma dos vendedores.`);
      consolidadas.push(c);
    }
  }

  // ---- Análise Mensal + Base de Calculo + Previsibilidade (mês da Análise Mensal)
  const mesesAM = [...new Set(bruto.mensal.map((l) => l.mes).filter(Boolean))];
  if (bruto.mensal.length && !mesesAM.length) erros.push('Análise Mensal: coluna MÊS vazia ou ilegível.');
  if (mesesAM.length > 1) erros.push(`Análise Mensal: mais de um mês na mesma aba (${mesesAM.map((m) => MESES[m - 1]).join(', ')}).`);
  const refMensal = mesesAM.length === 1 ? ref(ano, mesesAM[0]) : null;
  if (refMensal && refsSemanal.length && !refsSemanal.includes(refMensal)) erros.push(`O mês da aba Análise Mensal (${nomeMes(refMensal)}) não aparece na Visão Semanal (${refsSemanal.map(nomeMes).join(', ')}).`);
  const anoAM = [...new Set(bruto.mensal.map((l) => l.ano).filter(Boolean))];
  if (anoAM.length && !anoAM.includes(ano)) erros.push(`A aba Análise Mensal informa o ano ${anoAM.join(', ')}, diferente do ano escolhido (${ano}).`);
  const base = new Map(); for (const b of bruto.base) { const v = resolver(b.nome); if (!v) { desconhecidos.add(b.nome); continue; } base.set(v, b); }
  const prev = new Map(); for (const p of bruto.prev) { const v = resolver(p.nome); if (v) prev.set(v, p); else desconhecidos.add(p.nome); }
  const mensal = [];
  for (const l of bruto.mensal) {
    const vendedor = resolver(l.nome);
    if (!vendedor) { desconhecidos.add(l.nome); continue; }
    if (!refMensal) continue;
    const onde = `Análise Mensal, ${vendedor}`;
    const num0 = (c, rot, { obrig = false, frac = false } = {}) => {
      if (c.ausente || c.vazio) { if (obrig) erros.push(`${onde}: ${rot} vazio.`); return null; }
      if (c.erro) { (obrig ? erros : avisos).push(`${onde}: ${rot} com "${c.erro}"${obrig ? '' : '; ficará sem dado'}.`); return null; }
      if (c.n < 0) { erros.push(`${onde}: ${rot} negativo.`); return null; }
      if (frac) { const x = c.n > 1 && c.n <= 100 ? c.n / 100 : c.n; if (x > 1) { erros.push(`${onde}: ${rot} acima de 100%.`); return null; } return x; }
      return c.n;
    };
    const b = base.get(vendedor);
    const fatBase = b ? (b.fat.erro || b.fat.vazio ? null : b.fat.n) : null;
    const pedidos = b ? (b.pedidos.erro || b.pedidos.vazio ? null : b.pedidos.n) : null;
    if (b && pedidos !== null && (!Number.isInteger(pedidos) || pedidos < 0)) erros.push(`Base de Calculo, ${vendedor}: quantidade de pedidos "${pedidos}" inválida.`);
    const item = {
      vendedor, referencia: refMensal,
      faturamentoInformado: num0(l.fat, 'Faturamento Informado', { obrig: true }),
      conversao: num0(l.conv, 'Taxa de Conversão', { frac: true }),
      projecao: num0(l.proj, 'Projeção'),
      faturamentoBase: fatBase, pedidos,
      ticket: fatBase !== null && pedidos > 0 ? Math.round((fatBase / pedidos) * 100) / 100 : null,
    };
    if (!b) avisos.push(`${vendedor}: não está na aba Base de Calculo; ticket médio sem dado.`);
    else if (pedidos === 0) infos.push(`${vendedor}: nenhum pedido faturado; ticket médio sem dado (a planilha mostra ${l.ticket.erro || brl(l.ticket.n)}).`);
    else if (l.ticket.n !== null && difere(l.ticket.n, item.ticket)) avisos.push(`${vendedor}: ticket médio da planilha (${brl(l.ticket.n)}) diferente do recalculado (${brl(item.ticket)}).`);
    // Faturamento entre abas
    const vs = semanal.filter((x) => x.vendedor === vendedor && x.referencia === refMensal).sort((p, q) => q.semana - p.semana)[0];
    const fats = [['Visão Semanal (acumulado)', vs?.acumMes], ['Base de Calculo', fatBase], ['Análise Mensal', item.faturamentoInformado]].filter(([, v]) => v !== null && v !== undefined);
    if (fats.some(([, v]) => difere(v, fats[0][1]))) avisos.push(`${vendedor}: faturamento diferente entre as abas — ${fats.map(([r, v]) => `${r} ${brl(v)}`).join(', ')}.`);
    // Previsibilidade entre abas
    const p = prev.get(vendedor);
    if (vs && p && difere(vs.previsibilidade, p.total)) avisos.push(`${vendedor}: previsibilidade da Visão Semanal (${brl(vs.previsibilidade)}) diferente da aba Previsibilidade (${brl(p.total)}).`);
    if (item.projecao === null && !l.proj.erro) infos.push(`${vendedor}: projeção vazia; o portal usa a previsão de faturamento registrada pelo vendedor, quando houver.`);
    mensal.push(item);
  }
  const vsVend = new Set(semanal.filter((x) => x.referencia === refMensal).map((x) => x.vendedor));
  if (refMensal) {
    for (const v of vsVend) if (!mensal.some((m) => m.vendedor === v)) avisos.push(`${v}: está na Visão Semanal, mas não na aba Análise Mensal.`);
    for (const m of mensal) if (!vsVend.has(m.vendedor)) avisos.push(`${m.vendedor}: está na aba Análise Mensal, mas não na Visão Semanal.`);
  }
  const pc = prev.get(consolidado);
  const cons = consolidadas.filter((c) => c.referencia === refMensal).sort((a, b) => b.semana - a.semana)[0];
  if (cons && pc?.total !== null && pc?.total !== undefined) {
    cons.previsibilidadeCoordenacao ??= pc.total;
    if (difere(pc.total, cons.previsibilidade)) infos.push(`Previsibilidade do setor: soma dos vendedores ${brl(cons.previsibilidade)}; valor da coordenação (${consolidado}) ${brl(pc.total)}. Os dois ficam guardados.`);
  }
  for (const n of desconhecidos) erros.push(`Nome "${n}" não corresponde a nenhum perfil do portal. Corrija na planilha ou cadastre o apelido em js/config.js.`);
  if (bruto.faltam.length) avisos.push(`Abas não encontradas: ${bruto.faltam.join(', ')}. Os dados delas ficam como estão no portal.`);
  if (!trimestreValido(refsSemanal[0] || refMensal || '')) infos.push(`Trimestre: acumulado e meta trimestrais só valem a partir de ${nomeMes(CONFIG.TRIMESTRE_INICIO)}; foram ignorados.`);

  return { ano, erros: [...new Set(erros)], avisos: [...new Set(avisos)], infos: [...new Set(infos)], semanal, consolidadas, mensal, refsSemanal, refMensal };
}

/** Monta o que vai para o banco, por mês: semanas novas mescladas às já gravadas. */
export function montarGravacao(an, { semanaisExistentes = [], mensaisExistentes = [] }) {
  const campos = ['semana', 'semanal', 'acumMes', 'acumTri', 'previsibilidade', 'previsibilidadeCoordenacao', 'metaTrimestral', 'metaMensal', 'passivo', 'metaTotal'];
  const limpar = (x) => Object.fromEntries(campos.map((k) => [k, x[k] ?? null]));
  const refs = [...new Set([...an.refsSemanal, an.refMensal].filter(Boolean))].sort();
  return refs.map((referencia) => {
    let semanal = null, mensal = null;
    if (an.refsSemanal.includes(referencia)) {
      const grupos = new Map();
      for (const e of semanaisExistentes.filter((x) => x.referencia === referencia)) (grupos.get(e.vendedor) || grupos.set(e.vendedor, new Map()).get(e.vendedor)).set(e.semana, limpar(e));
      for (const n of [...an.semanal, ...an.consolidadas].filter((x) => x.referencia === referencia)) (grupos.get(n.vendedor) || grupos.set(n.vendedor, new Map()).get(n.vendedor)).set(n.semana, limpar(n));
      semanal = [...grupos].map(([responsavel, mp]) => ({ responsavel, linhas: [...mp.values()].sort((a, b) => a.semana - b.semana) }));
    }
    if (an.refMensal === referencia && an.mensal.length) {
      const grupos = new Map(mensaisExistentes.filter((b) => b.referencia === referencia).map((b) => [b.responsavel, b.linhas]));
      for (const m of an.mensal) grupos.set(m.vendedor, [{ faturamentoInformado: m.faturamentoInformado, ticket: m.ticket, conversao: m.conversao, projecao: m.projecao, pedidos: m.pedidos, faturamentoBase: m.faturamentoBase }]);
      mensal = [...grupos].map(([responsavel, linhas]) => ({ responsavel, linhas }));
    }
    return { referencia, semanal, mensal };
  });
}

async function hashArquivo(arquivo) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', await arquivo.arrayBuffer());
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}

// ===================================================================== arquivo vinculado
const IDB_NOME = 'eco-acro-mapa';
export const suportaVinculo = () => typeof window.showOpenFilePicker === 'function';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB_NOME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('vinculo');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function idbOp(modo, fn) {
  const banco = await idb();
  return new Promise((res, rej) => { const t = banco.transaction('vinculo', modo); const q = fn(t.objectStore('vinculo')); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); });
}
export async function lerVinculo() { try { return (await idbOp('readonly', (s) => s.get('mapa'))) || null; } catch { return null; } }
async function salvarVinculo(h) { try { await idbOp('readwrite', (s) => s.put(h, 'mapa')); } catch { /* navegador sem suporte: segue sem vínculo */ } }
async function esquecerVinculo() { try { await idbOp('readwrite', (s) => s.delete('mapa')); } catch { /* nada */ } }
async function arquivoDoVinculo(h, pedir) {
  try {
    let st = await h.queryPermission({ mode: 'read' });
    if (st !== 'granted' && pedir) st = await h.requestPermission({ mode: 'read' });
    return st === 'granted' ? await h.getFile() : null;
  } catch { return null; }
}
const CHAVE_ULTIMO = 'eco-acro-mapa-ultimo';
const ultimoImportado = () => { try { return JSON.parse(localStorage.getItem(CHAVE_ULTIMO) || 'null'); } catch { return null; } };
const marcarImportado = (arquivo, hash) => { try { localStorage.setItem(CHAVE_ULTIMO, JSON.stringify({ lm: arquivo.lastModified, nome: arquivo.name, hash, em: Date.now() })); } catch { /* sem armazenamento */ } };

/** Linha informativa para os gestores que não atualizam: quem atualiza e a última atualização. */
async function infoAtualizacao(el, ctx) {
  const ult = (await db.importacoes('analise', { limite: 1 }))[0];
  const quando = ult ? ` Última atualização: ${dataHoraBR(ult.importado_em)} por ${esc(ult.importado_por || '—')}${ult.desfeita_em ? ' (desfeita)' : ''}.` : '';
  el.innerHTML = `<p class="small muted no-print" style="margin:0 0 12px">Os dados de faturamento são atualizados pelo portal por
    <strong>${esc(nomesResponsavelDados(ctx.perfis))}</strong>, responsável pelos dados.${quando}</p>`;
}

/** Aviso na Análise Mensal: "Mapa alterado em …" (só para o responsável pelos dados). */
export async function avisoMapaAlterado(el, ctx, aoConcluir) {
  if (!el) return;
  if (!ctx.responsavelDados) { if (ctx.gestao) await infoAtualizacao(el, ctx); return; }
  if (!suportaVinculo()) return;
  const h = await lerVinculo();
  if (!h) return;
  const mostrar = (arquivo) => {
    const ult = ultimoImportado();
    if (!arquivo) {
      el.innerHTML = `<div class="alert info no-print row" style="justify-content:space-between">Mapaecossistema vinculado (${esc(h.name)}). <button class="btn sm secondary" data-ver>Verificar alterações</button></div>`;
      el.querySelector('[data-ver]').onclick = async () => { const a = await arquivoDoVinculo(h, true); if (a) mostrar(a); else toast('Sem permissão para ler o arquivo vinculado.', 'erro'); };
      return;
    }
    if (ult && ult.lm >= arquivo.lastModified && ult.nome === arquivo.name) { el.innerHTML = ''; return; }
    el.innerHTML = `<div class="alert warn no-print row" style="justify-content:space-between"><span><strong>Mapaecossistema alterado</strong> em ${dataHoraBR(new Date(arquivo.lastModified).toISOString())}${ult ? '' : ' (ainda não importado neste navegador)'}.</span>
      <button class="btn sm" data-imp>${ICONES.upload} Atualizar agora</button></div>`;
    el.querySelector('[data-imp]').onclick = () => importarMapa(ctx, aoConcluir, { arquivo });
  };
  mostrar(await arquivoDoVinculo(h, false));
}

// ===================================================================== janela
export function importarMapa(ctx, aoConcluir, { arquivo: inicial = null } = {}) {
  if (!ctx.responsavelDados) {
    toast(`A atualização da Análise Mensal é feita por ${nomesResponsavelDados(ctx.perfis)}, responsável pelos dados.`, 'erro');
    return null;
  }
  const m = modal({
    titulo: 'Atualizar Análise Mensal pelo Mapaecossistema', largo: true, fixo: true,
    corpo: `<p class="muted">Lê as abas <strong>Visão Semanal do Setor</strong>, <strong>Análise Mensal</strong>, <strong>Base de Calculo</strong> e
        <strong>Base.Cálculo(Previsibilidade)</strong> de uma vez. O portal recalcula ticket médio e consolidado do setor, confere as abas entre si
        e só grava se não houver erro. A gravação é "tudo ou nada" e a versão anterior fica guardada para desfazer. A planilha é lida só neste computador.</p>
      <div data-origem class="row" style="gap:8px;flex-wrap:wrap;margin:6px 0"></div>
      <div data-etapa style="margin-top:10px"></div>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok disabled>Confirmar atualização</button>',
  });
  const origem = m.el.querySelector('[data-origem]');
  const etapa = m.el.querySelector('[data-etapa]');
  const ok = m.el.querySelector('[data-ok]');
  let estado = null; // { arquivo, hash, bruto, an, gravacao, existentes }

  async function origens() {
    const h = suportaVinculo() ? await lerVinculo() : null;
    origem.innerHTML = `${h ? `<button class="btn" data-vinc>${ICONES.upload} Usar o arquivo vinculado (${esc(h.name)})</button>` : ''}
      ${suportaVinculo() ? `<button class="btn ${h ? 'secondary' : ''}" data-esc>${h ? 'Escolher outro arquivo' : 'Escolher o Mapaecossistema'}</button>
        <label class="small row" style="gap:6px"><input type="checkbox" data-lembrar checked> Vincular para avisar quando o arquivo mudar</label>`
      : `<label class="field" style="flex:1"><span>Mapaecossistema (.xlsx ou .ods)</span><input class="input" type="file" data-arq accept=".xlsx,.xls,.xlsm,.ods"></label>`}
      ${h ? '<button class="btn ghost sm" data-esq>Desvincular</button>' : ''}`;
    origem.querySelector('[data-vinc]')?.addEventListener('click', async () => { const a = await arquivoDoVinculo(h, true); if (a) ler(a); else toast('Sem permissão para ler o arquivo vinculado.', 'erro'); });
    origem.querySelector('[data-esc]')?.addEventListener('click', async () => {
      try {
        const [nh] = await window.showOpenFilePicker({ multiple: false, types: [{ description: 'Planilha', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'], 'application/vnd.oasis.opendocument.spreadsheet': ['.ods'], 'application/vnd.ms-excel': ['.xls'] } }] });
        if (origem.querySelector('[data-lembrar]')?.checked) await salvarVinculo(nh);
        ler(await nh.getFile());
      } catch (e) { if (e?.name !== 'AbortError') erro(e); }
    });
    origem.querySelector('[data-arq]')?.addEventListener('change', (e) => e.target.files[0] && ler(e.target.files[0]));
    origem.querySelector('[data-esq]')?.addEventListener('click', async () => { await esquecerVinculo(); toast('Arquivo desvinculado deste navegador.'); origens(); });
  }

  async function ler(arquivo) {
    ok.disabled = true; estado = null;
    etapa.innerHTML = '<p class="muted">Lendo o arquivo…</p>';
    try {
      const [bruto, hash, semanaisExistentes, mensaisExistentes] = await Promise.all([lerMapa(arquivo), hashArquivo(arquivo), linhasRitmo(), db.bases('analise', { tipo: 'mensal' })]);
      const mes = bruto.semanal.find((l) => l.mes)?.mes || new Date().getMonth() + 1;
      estado = { arquivo, hash, bruto, existentes: { semanaisExistentes, mensaisExistentes }, ano: anoSugerido(mes) };
      await analisar();
    } catch (e) { etapa.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  }

  async function analisar() {
    const { bruto, existentes } = estado;
    estado.an = analisarMapa(bruto, { ano: estado.ano, perfis: ctx.perfis, semanaisExistentes: existentes.semanaisExistentes });
    estado.gravacao = montarGravacao(estado.an, existentes);
    const refs = estado.gravacao.map((g) => g.referencia);
    const historico = (await Promise.all(refs.map((r) => db.importacoes('analise', { referencia: r, limite: 5 })))).flat();
    desenhar(historico);
  }

  function desenhar(historico) {
    const { an, arquivo, hash } = estado;
    const bloqueado = an.erros.length > 0;
    const anos = [estado.ano - 1, estado.ano, estado.ano + 1];
    const mesmoArquivo = historico.find((h) => h.hash && h.hash === hash && !h.desfeita_em);
    const linhasTab = [];
    for (const r of an.refsSemanal) {
      const ult = (lista) => lista.filter((x) => x.referencia === r).sort((a, b) => b.semana - a.semana);
      for (const x of [...ult(an.consolidadas), ...ult(an.semanal).sort((a, b) => a.vendedor.localeCompare(b.vendedor) || b.semana - a.semana)]) {
        const mm = an.mensal.find((y) => y.vendedor === x.vendedor && y.referencia === r);
        const cons = x.vendedor === CONFIG.CONSOLIDADO_SETOR;
        linhasTab.push(`<tr${cons ? ' style="font-weight:600"' : ''}><td>${esc(x.vendedor)}${cons ? ' <span class="badge lime">soma dos vendedores</span>' : ''}</td><td>${nomeMes(r)}</td><td class="num">${x.semana}</td>
          <td class="num">${brl(x.semanal)}</td><td class="num">${brl(x.acumMes)}</td><td class="num">${brl(x.metaMensal)}</td>
          <td class="num">${x.metaMensal > 0 && x.acumMes !== null ? pct((x.acumMes / x.metaMensal) * 100, 1) : 'Sem meta'}</td><td class="num">${brl(x.previsibilidade)}</td>
          <td class="num">${mm ? num(mm.pedidos) : '—'}</td><td class="num">${mm ? brl(mm.ticket) : '—'}</td><td class="num">${mm?.conversao !== null && mm?.conversao !== undefined ? pct(mm.conversao * 100, 1) : '—'}</td></tr>`);
      }
    }
    const lista = (cls, titulo, itens, aberto) => itens.length ? `<details class="alert ${cls}" style="margin-top:8px" ${aberto ? 'open' : ''}><summary><strong>${titulo} (${itens.length})</strong></summary>
      <ul style="margin:6px 0 0;padding-left:18px">${itens.map((i) => `<li class="small">${esc(i)}</li>`).join('')}</ul></details>` : '';
    etapa.innerHTML = `
      <div class="alert ${bloqueado ? 'danger' : 'info'}"><strong>${esc(arquivo.name)}</strong> · salvo em ${dataHoraBR(new Date(arquivo.lastModified).toISOString())}
        · ${an.refsSemanal.map(nomeMes).join(', ') || '—'} · semana ${[...new Set(an.semanal.map((x) => x.semana))].join(', ') || '—'}
        <label class="small" style="margin-left:8px">Ano <select class="input" data-ano style="width:auto;display:inline-block;padding:2px 6px">${anos.map((a) => `<option ${a === estado.ano ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        ${bloqueado ? '<br><strong>Há erros na planilha: corrija e leia de novo. Nada será gravado.</strong>' : ''}</div>
      ${mesmoArquivo ? `<div class="alert info">Este arquivo é idêntico ao importado em ${dataHoraBR(mesmoArquivo.importado_em)} por ${esc(mesmoArquivo.importado_por || '—')}.</div>` : ''}
      ${lista('danger', 'Erros (impedem a gravação)', an.erros, true)}
      ${lista('warn', 'Avisos (conferir; não impedem a gravação)', an.avisos, !bloqueado)}
      ${lista('info', 'Informações', an.infos, false)}
      ${linhasTab.length ? `<div class="table-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>Vendedor</th><th>Mês</th><th class="num">Sem.</th><th class="num">Fat. semanal</th><th class="num">Acum. mês</th>
        <th class="num">Meta mensal</th><th class="num">% meta</th><th class="num">Previsib.</th><th class="num">Pedidos</th><th class="num">Ticket</th><th class="num">Conversão</th></tr></thead>
        <tbody>${linhasTab.join('')}</tbody></table></div>
        <p class="small muted">Ticket = faturamento ÷ pedidos (Base de Calculo). Consolidado = soma dos vendedores. Meta = Visão Semanal.</p>` : ''}
      ${historico.length ? `<details style="margin-top:10px"><summary class="small"><strong>Importações anteriores destes meses</strong></summary>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Mês</th><th>Quando</th><th>Por</th><th>Arquivo</th><th></th></tr></thead><tbody>
        ${historico.sort((a, b) => String(b.importado_em).localeCompare(String(a.importado_em))).map((h) => `<tr><td>${nomeMes(h.referencia)}</td><td>${dataHoraBR(h.importado_em)}</td><td>${esc(h.importado_por || '—')}</td>
          <td class="small">${esc(h.arquivo || '')}${h.hash ? ` <span class="muted">· ${esc(h.hash.slice(0, 8))}</span>` : ''}</td>
          <td>${h.desfeita_em ? `<span class="badge">desfeita</span>` : historico.find((o) => o.referencia === h.referencia && !o.desfeita_em) === h ? `<button class="btn ghost sm" data-desf="${esc(h.id)}">Desfazer</button>` : ''}</td></tr>`).join('')}
        </tbody></table></div></details>` : ''}`;
    etapa.querySelector('[data-ano]').onchange = (e) => { estado.ano = Number(e.target.value); analisar().catch((x) => erro(x)); };
    etapa.querySelectorAll('[data-desf]').forEach((b) => (b.onclick = async () => {
      const h = historico.find((x) => String(x.id) === b.dataset.desf);
      if (!(await confirmar(`Desfazer a importação de ${nomeMes(h.referencia)} feita em ${dataHoraBR(h.importado_em)}? Os dados do mês voltam a ser os de antes dela.`, { ok: 'Desfazer' }))) return;
      try { await db.restaurarImportacao(h.id); toast('Importação desfeita.'); m.fechar(); aoConcluir(); } catch (e) { erro(e); }
    }));
    ok.disabled = bloqueado || !estado.gravacao.length;
  }

  ok.onclick = async () => {
    if (!estado || estado.an.erros.length) return;
    ok.disabled = true; ok.textContent = 'Gravando…';
    try {
      const { an, arquivo, hash } = estado;
      for (const g of estado.gravacao) {
        const resumo = {
          ano: an.ano, semanas: [...new Set(an.semanal.filter((x) => x.referencia === g.referencia).map((x) => x.semana))],
          vendedores: an.semanal.filter((x) => x.referencia === g.referencia).length, avisos: an.avisos.length,
          acumMes: an.consolidadas.filter((c) => c.referencia === g.referencia).sort((a, b) => b.semana - a.semana)[0]?.acumMes ?? null,
          arquivoSalvoEm: new Date(arquivo.lastModified).toISOString(),
        };
        await db.importarMapa({ referencia: g.referencia, semanal: g.semanal, mensal: g.mensal, arquivo: arquivo.name, hash, resumo });
      }
      marcarImportado(arquivo, hash);
      toast('Análise Mensal atualizada.', 'ok');
      const vendedoresAtualizados = [...new Set(estado.gravacao.flatMap((g) => [...(g.semanal || []), ...(g.mensal || [])].map((x) => x.responsavel)))];
      m.fechar(); aoConcluir({ referencias: estado.gravacao.map((g) => g.referencia), vendedores: vendedoresAtualizados });
    } catch (e) {
      erro(e, 'Falha ao gravar. Nada foi alterado no mês que deu erro; leia o arquivo de novo.');
      ok.disabled = false; ok.textContent = 'Confirmar atualização';
    }
  };

  origens();
  if (inicial) ler(inicial);
  return m;
}
