/* =====================================================================
   ATUALIZAÇÃO EM LOTE — regras de tratamento das planilhas da pasta
   "Base de Dados" (21/12/2026).
   Sem tela e sem banco: recebe as abas lidas do Excel e devolve a base
   tratada, com erros, avisos e resumo para a prévia.
   ---------------------------------------------------------------------
   Planilhas reconhecidas pelo CABEÇALHO (o nome do arquivo não importa):
   • Carteira ............ abas Carteira Clientes / Carteira Prospects
   • Estoque ............. Família, Código, Descrição, Depósito, Saldo Disp.
   • Faturamento Analítico  Prev/Real, Emissão, Pedido, Tipo, Representante,
                           Valor Faturamento
   • Conversão (Q) ....... Aprovado / Reprovado por vendedor
   • Faturamento por Vendedor  Representante, Meta Faturamento (meta mensal)
   • Orçamentos Emitidos .. exportação de orçamentos (tratada por orcamentos-regras.js)
   • Relatório de Visitas  respostas do formulário (Carimbo de data/hora)

   Decisões do Talles (21/12/2026)
   • Estoque: todos os depósitos; os lotes de um mesmo código são somados.
   • Faturamento: linhas do tipo Item e Serviço (decisão de 21/12/2026, a
     tarde); devoluções ficam de fora e a prévia permite incluí-las.
   • Visitas: respostas sem o texto do relatório são ignoradas, com aviso.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { norm, paraNumero, mapearColunas } from '../util.js';

export const TIPOS = {
  carteira: 'Carteira', estoque: 'Estoque', faturamento: 'Faturamento Analítico',
  conversao: 'Conversão (Q)', visitas: 'Relatório de Visitas', metas: 'Faturamento por Vendedor (metas)', orcamentos: 'Orçamentos Emitidos',
};

// ------------------------------------------------------------- detecção
const cabecalhos = (linhas, max = 6) => (linhas || []).slice(0, max).flatMap((l) => (l || []).map(norm).filter(Boolean));

/** Descobre de que base é a planilha, olhando os cabeçalhos de todas as abas. */
export function detectarPlanilha(abas) {
  const por = Object.entries(abas).map(([nome, linhas]) => ({ nome: norm(nome), cab: new Set(cabecalhos(linhas)), linhas }));
  const tem = (...rot) => por.some((a) => rot.every((r) => a.cab.has(norm(r))));
  if (tem('Carimbo de data/hora', 'Empresa visitada')) return 'visitas';
  if (tem('OrcId', 'Motivo Reprovação', 'Unit Final')) return 'orcamentos';
  if (tem('Representante', 'Meta Faturamento') && !tem('Prev/Real')) return 'metas';
  if (tem('Prev/Real', 'Valor Faturamento', 'Representante')) return 'faturamento';
  if (tem('Depósito', 'Saldo Disp.', 'Código')) return 'estoque';
  if (tem('Dias s/ Fat') || tem('PrsId', 'Qt Orç') || por.filter((a) => /^CARTEIRA (CLIENTES|PROSPECTS)$/.test(a.nome)).length) return 'carteira';
  if (tem('Aprovado', 'Reprovado')) return 'conversao';
  return null;
}

// ------------------------------------------------------------- utilitários
const arred = (v, c = 2) => Math.round((Number(v) + Number.EPSILON) * 10 ** c) / 10 ** c;
const p2 = (n) => String(n).padStart(2, '0');

/** Data da célula em "AAAA-MM-DD". Datas do Excel vêm como Date no horário local da planilha. */
export function dataISO(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : `${v.getFullYear()}-${p2(v.getMonth() + 1)}-${p2(v.getDate())}`;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${p2(m[2])}-${p2(m[1])}` : null;
}

/** Linhas da aba → objetos, mantendo as datas como Date (sem converter para UTC). */
function objetos(linhas, inicio, mapa) {
  const out = [];
  for (const l of linhas.slice(inicio + 1)) {
    if (!l || l.every((c) => c === null || String(c).trim() === '')) continue;
    const o = {};
    for (const [campo, idx] of Object.entries(mapa)) { const v = l[idx]; o[campo] = typeof v === 'string' ? v.trim() : v; }
    out.push(o);
  }
  return out;
}

/** Primeira aba em que todas as colunas obrigatórias são encontradas. */
function lerAba(abas, campos) {
  let faltou = [];
  for (const [nome, linhas] of Object.entries(abas)) {
    const { inicio, mapa, faltando } = mapearColunas(linhas, campos);
    if (inicio >= 0 && !faltando.length) return { nome, objs: objetos(linhas, inicio, mapa) };
    if (inicio >= 0 && (!faltou.length || faltando.length < faltou.length)) faltou = faltando;
  }
  return { erro: `Não encontrei as colunas obrigatórias${faltou.length ? `: ${faltou.join(', ')}` : ''}.` };
}

const ymd = (ref, dia) => `${ref}-${p2(dia)}`;
const diasDoMes = (ref) => { const [a, m] = ref.split('-').map(Number); return new Date(a, m, 0).getDate(); };
/** Dia da semana (0 = segunda … 6 = domingo) de uma data AAAA-MM-DD. */
const diaSemana = (iso) => { const [a, m, d] = iso.split('-').map(Number); return (new Date(a, m - 1, d).getDay() + 6) % 7; };

/**
 * Semana do mês (1 a 6). A semana vai de segunda a domingo; a semana 1 começa no dia 1
 * e termina no primeiro domingo. Ex.: dezembro/2026 (dia 1 = terça): 1–6, 7–13, 14–20, 21–27, 28–31.
 */
export function semanaDoMes(iso) {
  const dia = Number(iso.slice(8, 10));
  return Math.floor((dia - 1 + diaSemana(`${iso.slice(0, 8)}01`)) / 7) + 1;
}
/** Dias que a semana cobre dentro do mês: { de, ate } em AAAA-MM-DD. */
export function periodoDaSemana(ref, semana) {
  const ult = diasDoMes(ref), d1 = diaSemana(ymd(ref, 1));
  const de = Math.max(1, (semana - 1) * 7 - d1 + 1), ate = Math.min(ult, semana * 7 - d1);
  return { de: ymd(ref, de), ate: ymd(ref, ate) };
}

// ------------------------------------------------------------- estoque
const CAMPOS_ESTOQUE = [
  { campo: 'codigo', rotulos: ['Código', 'Codigo', 'Cód. Item', 'Cod Item'], obrigatorio: true },
  { campo: 'descricao', rotulos: ['Descrição', 'Descricao', 'Produto'], obrigatorio: true },
  { campo: 'quantidade', rotulos: ['Saldo Disp.', 'Saldo Disp', 'Saldo Disponível', 'Quantidade'], obrigatorio: true },
  { campo: 'deposito', rotulos: ['Depósito', 'Deposito'], obrigatorio: true },
  { campo: 'familia', rotulos: ['Família', 'Familia', 'Grupo'] },
];

/** Estoque de todos os depósitos, com os lotes de cada código somados em uma linha. */
export function tratarEstoque(abas) {
  const r = lerAba(abas, CAMPOS_ESTOQUE);
  if (r.erro) return { erros: [r.erro], avisos: [], linhas: [], resumo: null };
  const avisos = [], itens = new Map(), depositos = new Map();
  let semCodigo = 0, semSaldo = 0, negativas = 0;
  for (const o of r.objs) {
    const codigo = String(o.codigo ?? '').trim();
    if (!codigo) { semCodigo++; continue; }
    const q = paraNumero(o.quantidade);
    if (q === null) { semSaldo++; continue; }
    if (q < 0) negativas++;
    const dep = String(o.deposito ?? '').trim() || '(sem depósito)';
    const it = itens.get(codigo) || { codigo, descricao: String(o.descricao ?? '').trim(), familia: String(o.familia ?? '').trim(), quantidade: 0, lotes: 0 };
    it.quantidade += q; it.lotes++;
    if (!it.descricao) it.descricao = String(o.descricao ?? '').trim();
    itens.set(codigo, it);
    const d = depositos.get(dep) || { nome: dep, linhas: 0, saldo: 0 };
    d.linhas++; d.saldo += q; depositos.set(dep, d);
  }
  const linhas = [...itens.values()].map((x) => ({ codigo: x.codigo, descricao: x.descricao, familia: x.familia, unidade: '', quantidade: arred(x.quantidade, 3) }))
    .sort((a, b) => a.codigo.localeCompare(b.codigo, 'pt-BR', { numeric: true }));
  if (semCodigo) avisos.push(`${semCodigo} linhas sem código foram ignoradas.`);
  if (semSaldo) avisos.push(`${semSaldo} linhas sem saldo numérico foram ignoradas.`);
  if (negativas) avisos.push(`${negativas} lotes com saldo negativo entram na soma do código.`);
  const semDescricao = linhas.filter((l) => !l.descricao).length;
  const erros = [];
  if (semDescricao) erros.push(`${semDescricao} códigos sem descrição.`);
  if (!linhas.length) erros.push('A planilha não contém itens de estoque.');
  const lidas = r.objs.length;
  return {
    erros, avisos, linhas,
    resumo: { aba: r.nome, lidas, itens: linhas.length, lotes: lidas - semCodigo - semSaldo, depositos: [...depositos.values()].sort((a, b) => b.linhas - a.linhas),
      baixos: linhas.filter((l) => l.quantidade < CONFIG.ESTOQUE_BAIXO).length },
  };
}

// ------------------------------------------------------------- faturamento
const CAMPOS_FAT = [
  { campo: 'previsto', rotulos: ['Prev/Real'], obrigatorio: true },
  { campo: 'emissao', rotulos: ['Emissão', 'Emissao'], obrigatorio: true },
  { campo: 'nf', rotulos: ['Nº NF', 'N NF', 'NF'] },
  { campo: 'pedido', rotulos: ['Pedido'], obrigatorio: true },
  { campo: 'status', rotulos: ['Status NF'] },
  { campo: 'tipo', rotulos: ['Tipo'], obrigatorio: true },
  { campo: 'representante', rotulos: ['Representante'], obrigatorio: true },
  { campo: 'valor', rotulos: ['Valor Faturamento'], obrigatorio: true },
];
const TIPO_FAT = { ITEM: 'item', SERVICO: 'servico', DEVOLUCAO: 'devolucao' };

/**
 * Faturamento por vendedor, mês e semana. `incluir` escolhe os tipos de linha que contam
 * (padrão: só Item). `resolver(nome)` devolve o nome do perfil ou null.
 */
export function tratarFaturamento(abas, { resolver, incluir = { item: true, servico: true, devolucao: false } } = {}) {
  const r = lerAba(abas, CAMPOS_FAT);
  if (r.erro) return { erros: [r.erro], avisos: [], meses: {}, resumo: null };
  const erros = [], avisos = [], meses = {};
  const fora = { item: 0, servico: 0, devolucao: 0 }, foraN = { item: 0, servico: 0, devolucao: 0 };
  const desconhecidos = new Map();
  let semData = 0, previstas = 0, canceladas = 0, semValor = 0, tipoNovo = new Set(), usadas = 0, minD = null, maxD = null, total = 0;
  // Só o mês mais recente é atualizado (23/12/2026): a exportação pode trazer o ano inteiro, e os meses
  // já fechados no portal não podem ser recalculados com ela.
  let mesAtual = null, anteriores = 0;
  for (const o of r.objs) {
    const d = dataISO(o.emissao);
    if (d && norm(o.previsto) === 'REAL' && !/CANCEL/.test(norm(o.status)) && (!mesAtual || d.slice(0, 7) > mesAtual)) mesAtual = d.slice(0, 7);
  }
  const mesesAnteriores = new Set();
  for (const o of r.objs) {
    const data = dataISO(o.emissao);
    if (data && mesAtual && data.slice(0, 7) < mesAtual) { anteriores++; mesesAnteriores.add(data.slice(0, 7)); continue; }
    if (!data) { semData++; continue; } // linha de total da exportação
    if (norm(o.previsto) !== 'REAL') { previstas++; continue; }
    if (/CANCEL/.test(norm(o.status))) { canceladas++; continue; }
    const tipo = TIPO_FAT[norm(o.tipo)];
    if (!tipo) { tipoNovo.add(String(o.tipo ?? '(vazio)')); continue; }
    const valor = paraNumero(o.valor);
    if (valor === null) { semValor++; continue; }
    if (!incluir[tipo]) { fora[tipo] += valor; foraN[tipo]++; continue; }
    const nome = String(o.representante ?? '').trim();
    const vendedor = nome ? resolver(nome) : null;
    if (!vendedor) { const k = nome || '(sem representante)'; const d = desconhecidos.get(k) || { n: 0, valor: 0 }; d.n++; d.valor += valor; desconhecidos.set(k, d); continue; }
    const ref = data.slice(0, 7), sem = semanaDoMes(data);
    const mes = meses[ref] || (meses[ref] = { referencia: ref, ultimaData: data, ultimaSemana: sem, vendedores: {} });
    if (data > mes.ultimaData) { mes.ultimaData = data; mes.ultimaSemana = sem; }
    const v = mes.vendedores[vendedor] || (mes.vendedores[vendedor] = { semanas: {}, total: 0, pedidos: new Set(), linhas: 0 });
    v.semanas[sem] = (v.semanas[sem] || 0) + valor; v.total += valor; v.linhas++;
    if (o.pedido !== null && o.pedido !== undefined && String(o.pedido).trim() !== '') v.pedidos.add(String(o.pedido).trim());
    usadas++; total += valor;
    if (!minD || data < minD) minD = data;
    if (!maxD || data > maxD) maxD = data;
  }
  for (const m of Object.values(meses)) for (const v of Object.values(m.vendedores)) {
    v.total = arred(v.total); for (const k of Object.keys(v.semanas)) v.semanas[k] = arred(v.semanas[k]);
    if (v.total < 0 || Object.values(v.semanas).some((x) => x < 0)) erros.push('Há vendedor com faturamento negativo na semana (devoluções maiores que as vendas). Desmarque as devoluções.');
  }
  for (const [n, d] of desconhecidos) avisos.push(`Representante "${n}" não corresponde a nenhum perfil do portal: ${d.n} linhas (${arred(d.valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) ficaram fora. Cadastre o apelido em js/config.js, se for o caso.`);
  if (previstas) avisos.push(`${previstas} linhas previstas (Prev) foram ignoradas; só o faturamento real conta.`);
  if (canceladas) avisos.push(`${canceladas} linhas de notas canceladas foram ignoradas.`);
  if (semValor) avisos.push(`${semValor} linhas sem valor numérico foram ignoradas.`);
  if (tipoNovo.size) avisos.push(`Tipos de linha desconhecidos foram ignorados: ${[...tipoNovo].join(', ')}.`);
  if (!usadas) erros.push('Nenhuma linha de faturamento válida para os tipos escolhidos.');
  if (anteriores) {
    const ms = [...mesesAnteriores].sort(), br = (x) => x.split('-').reverse().join('/');
    avisos.push(`A planilha também traz ${ms.length > 1 ? `os meses de ${br(ms[0])} a ${br(ms.at(-1))}` : `o mês ${br(ms[0])}`} (${anteriores} linhas). Só ${br(mesAtual)} é atualizado; os meses anteriores ficam como estão no portal.`);
  }
  return {
    erros: [...new Set(erros)], avisos, meses,
    resumo: { aba: r.nome, lidas: r.objs.length, usadas, total: arred(total), periodo: [minD, maxD], semData, fora, foraN },
  };
}

// ------------------------------------------------------------- conversão
/** Taxa de conversão (orçamentos aprovados ÷ total) por vendedor. */
export function tratarConversao(abas, { resolver } = {}) {
  const erros = [], avisos = [], porAno = {};
  let achou = false;
  for (const [aba, linhas] of Object.entries(abas)) {
    const i = linhas.findIndex((l) => (l || []).some((c) => norm(c) === 'APROVADO'));
    if (i < 0) continue;
    const col = linhas[i].findIndex((c) => norm(c) === 'APROVADO');
    if (col < 1) continue;
    achou = true;
    for (const l of linhas.slice(i + 1)) {
      const nome = String(l?.[col - 1] ?? '').trim(), ano = String(l?.[col - 2] ?? '').trim();
      if (!nome || /^TOTAL/.test(norm(nome)) || !/^\d{4}$/.test(ano)) continue;
      let v = paraNumero(l[col]);
      if (v === null) { avisos.push(`${nome}: taxa de aprovação ilegível; ignorada.`); continue; }
      if (v > 1 && v <= 100) v /= 100;
      if (v < 0 || v > 1) { avisos.push(`${nome}: taxa de aprovação fora de 0% a 100%; ignorada.`); continue; }
      const vend = resolver(nome);
      if (!vend) { avisos.push(`Vendedor "${nome}" não corresponde a nenhum perfil do portal; taxa ignorada.`); continue; }
      (porAno[ano] ||= {})[vend] = arred(v, 6);
    }
    break;
  }
  if (!achou) erros.push('Não encontrei as colunas Aprovado / Reprovado.');
  else if (!Object.keys(porAno).length) erros.push('Nenhum vendedor reconhecido na planilha de conversão.');
  return { erros, avisos, porAno };
}

// ------------------------------------------------------------- metas
/**
 * Meta mensal e faturamento do mês por vendedor (planilha Faturamento por Vendedor).
 * Decisão de 21/12/2026: o faturamento e a meta do mês vêm desta planilha.
 */
export function tratarMetas(abas, { resolver } = {}) {
  const erros = [], avisos = [], porVendedor = {}, faturamento = {};
  let achou = false;
  for (const linhas of Object.values(abas)) {
    const i = linhas.findIndex((l) => (l || []).some((c) => norm(c) === 'META FATURAMENTO'));
    if (i < 0) continue;
    const cab = linhas[i].map(norm), cr = cab.indexOf('REPRESENTANTE'), cm = cab.indexOf('META FATURAMENTO');
    const cf = cab.findIndex((c) => c.startsWith('VALOR FATURAMENTO'));
    if (cr < 0) continue;
    achou = true;
    for (const l of linhas.slice(i + 1)) {
      const nome = String(l?.[cr] ?? '').trim();
      if (!nome) continue; // linha de total
      const vend = resolver(nome);
      if (!vend) { avisos.push(`Representante "${nome}" não corresponde a nenhum perfil do portal; meta e faturamento ignorados.`); continue; }
      const fv = cf >= 0 ? paraNumero(l[cf]) : null;
      if (fv !== null && fv >= 0) faturamento[vend] = arred(fv);
      const meta = paraNumero(l[cm]);
      if (meta === null || meta < 0) { avisos.push(`${nome}: meta ilegível; ignorada.`); continue; }
      if (meta < 100) { avisos.push(`${vend}: meta de ${meta.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} parece preenchimento (não é meta real); foi ignorada e o percentual aparece como "Sem meta".`); continue; }
      porVendedor[vend] = arred(meta);
    }
    break;
  }
  if (!achou) erros.push('Não encontrei as colunas Representante e Meta Faturamento.');
  else if (!Object.keys(porVendedor).length && !Object.keys(faturamento).length) erros.push('Nenhuma meta válida na planilha.');
  const soma = (o) => arred(Object.values(o).reduce((a, b) => a + b, 0));
  return { erros, avisos, porVendedor, faturamento, total: soma(porVendedor), totalFaturamento: soma(faturamento) };
}

// ------------------------------------------------------------- Análise Mensal
const CAMPOS_SEM = ['semana', 'semanal', 'acumMes', 'acumTri', 'previsibilidade', 'previsibilidadeCoordenacao', 'metaTrimestral', 'metaMensal', 'passivo', 'metaTotal'];
const CARREGAR = ['metaMensal', 'passivo', 'metaTotal', 'metaTrimestral', 'previsibilidade', 'previsibilidadeCoordenacao'];
const trimestreValido = (ref) => ref >= (CONFIG.TRIMESTRE_INICIO || '0000-00');
const inicioTri = (ref) => Math.floor((Number(ref.split('-')[1]) - 1) / 3) * 3 + 1;
const somaCampo = (rows, k) => (rows.some((x) => x[k] !== null && x[k] !== undefined) ? arred(rows.reduce((s, x) => s + (Number(x[k]) || 0), 0)) : null);

/**
 * Junta faturamento, conversão e metas ao que já está gravado, sem apagar previsibilidade nem passivo.
 * Devolve o que vai para o banco por mês (mesmo formato de montarGravacao, em mapa.js) e as linhas da prévia.
 * @param {object} p fat, conv, metas, semanaisExistentes[{vendedor, referencia, semana, ...}],
 *                   mensaisExistentes[{responsavel, referencia, linhas}], referenciaPadrao (mês da conversão e das metas
 *                   quando não há faturamento)
 */
export function mesclarAnalise({ fat, conv, metas, semanaisExistentes = [], mensaisExistentes = [], referenciaPadrao = null }) {
  const consolidado = CONFIG.CONSOLIDADO_SETOR;
  const avisos = [], infos = [], previa = [], gravacao = [];
  const refs = new Set(fat ? Object.keys(fat.meses) : []);
  // Faturamento do mês por vendedor vindo da planilha Faturamento por Vendedor (sem quebra por semana).
  const totais = metas?.faturamento && Object.keys(metas.faturamento).length ? metas.faturamento : null;
  if ((conv || metas) && !refs.size && referenciaPadrao) refs.add(referenciaPadrao);
  for (const referencia of [...refs].sort()) {
    const mes = fat?.meses?.[referencia] || null;
    const exSem = semanaisExistentes.filter((x) => x.referencia === referencia && x.vendedor !== consolidado);
    const exCons = semanaisExistentes.filter((x) => x.referencia === referencia && x.vendedor === consolidado);
    const exMen = new Map(mensaisExistentes.filter((b) => b.referencia === referencia).map((b) => [b.responsavel, b.linhas?.[0] || {}]));
    const vendedores = [...new Set([...(mes ? Object.keys(mes.vendedores) : []), ...exSem.map((x) => x.vendedor), ...(metas ? Object.keys(metas.porVendedor) : []), ...(totais ? Object.keys(totais) : [])])]
      .sort((a, b) => a.localeCompare(b, 'pt-BR'));
    let semanal = null;
    const semMeta = [];
    if (mes || (metas && exSem.length)) {
      const ultima = mes ? mes.ultimaSemana : Math.max(...exSem.map((x) => x.semana));
      const linhasPorVend = new Map();
      for (const vend of vendedores) {
        const dados = mes ? (mes.vendedores[vend] || { semanas: {}, total: 0 }) : null;
        const ex = new Map(exSem.filter((x) => x.vendedor === vend).map((x) => [x.semana, x]));
        const ref0 = [...ex.values()].sort((a, b) => b.semana - a.semana)[0] || null;
        const linhas = []; let acum = 0;
        for (let s = 1; s <= ultima; s++) {
          const base = ex.get(s) || null;
          // Semanas anteriores ficam como estão; só a semana atual recebe o total do mês da planilha de metas.
          if (!mes || (totais && s < ultima)) { if (base) linhas.push(Object.fromEntries(CAMPOS_SEM.map((k) => [k, base[k] ?? null]))); continue; }
          let semanalVal;
          if (totais) {
            const tot = totais[vend];
            if (tot === undefined) { if (base) linhas.push(Object.fromEntries(CAMPOS_SEM.map((k) => [k, base[k] ?? null]))); continue; }
            semanalVal = arred(Math.max(0, tot - (Number(linhas[linhas.length - 1]?.acumMes) || 0))); acum = tot;
          } else { acum = arred(acum + (dados.semanas[s] || 0)); semanalVal = arred(dados.semanas[s] || 0); }
          const carry = Object.fromEntries(CARREGAR.map((k) => [k, (base ? base[k] : ref0?.[k]) ?? null]));
          const l = { ...Object.fromEntries(CAMPOS_SEM.map((k) => [k, null])), ...carry, semana: s, semanal: semanalVal, acumMes: acum };
          if (trimestreValido(referencia)) {
            const m0 = inicioTri(referencia), [a, m] = referencia.split('-').map(Number); let soma = acum, falta = false;
            for (let mm = m0; mm < m; mm++) {
              const u = semanaisExistentes.filter((x) => x.vendedor === vend && x.referencia === `${a}-${p2(mm)}`).sort((p, q) => q.semana - p.semana)[0];
              if (!u) { falta = true; break; }
              soma += Number(u.acumMes) || 0;
            }
            l.acumTri = falta ? null : arred(soma);
          }
          linhas.push(l);
        }
        if (mes) for (const x of ex.values()) if (x.semana > ultima) { linhas.push(Object.fromEntries(CAMPOS_SEM.map((k) => [k, x[k] ?? null]))); avisos.push(`${vend}: a semana ${x.semana} já gravada é posterior ao último faturamento da planilha e foi mantida como estava.`); }
        const meta = metas?.porVendedor?.[vend];
        if (meta !== undefined && meta !== null) for (const l of linhas) { l.metaMensal = meta; l.metaTotal = arred(meta + (l.passivo || 0)); }
        if (linhas.length && linhas[linhas.length - 1].metaMensal === null) semMeta.push(vend);
        if (!linhas.length) { // sem nenhuma semana para gravar: fica fora, sem interromper os demais
          const v = dados?.total || 0;
          if (v) avisos.push(`${vend}: tem ${v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} no Faturamento Analítico de ${referencia}, mas não está na planilha Faturamento por Vendedor; o faturamento semanal não foi incluído.`);
          else avisos.push(`${vend}: sem faturamento em ${referencia}; nenhuma semana foi gravada.`);
          continue;
        }
        linhasPorVend.set(vend, linhas.sort((a, b) => a.semana - b.semana));
      }
      // Consolidado do setor = soma dos vendedores, semana a semana
      const semanas = [...new Set([...linhasPorVend.values()].flatMap((l) => l.map((x) => x.semana)))].sort((a, b) => a - b);
      const consLinhas = semanas.map((s) => {
        const g = [...linhasPorVend.values()].map((l) => l.find((x) => x.semana === s)).filter(Boolean);
        const c = Object.fromEntries(CAMPOS_SEM.map((k) => [k, somaCampo(g, k)]));
        c.semana = s;
        c.metaTotal = c.metaMensal === null ? null : arred(c.metaMensal + (c.passivo || 0));
        const antigo = exCons.find((x) => x.semana === s) || [...exCons].sort((a, b) => b.semana - a.semana)[0];
        c.previsibilidadeCoordenacao = antigo?.previsibilidadeCoordenacao ?? null;
        return c;
      });
      if (consLinhas.length) semanal = [{ responsavel: consolidado, linhas: consLinhas }, ...[...linhasPorVend].map(([responsavel, linhas]) => ({ responsavel, linhas }))];
      for (const g of semanal || []) {
        const u = g.linhas[g.linhas.length - 1];
        const antes = exSem.concat(exCons).filter((x) => x.vendedor === g.responsavel).sort((a, b) => b.semana - a.semana)[0];
        previa.push({ referencia, vendedor: g.responsavel, consolidado: g.responsavel === consolidado, semana: u.semana, semanal: u.semanal, acumMes: u.acumMes,
          metaMensal: u.metaMensal, metaAntes: antes?.metaMensal ?? null, pedidos: null, antes: antes?.acumMes ?? null });
      }
      if (semMeta.length) avisos.push(`Sem meta mensal em ${referencia} para ${semMeta.join(', ')}; o percentual da meta aparece como "Sem meta".`);
      if (mes && !exSem.length) infos.push(`${referencia}: o mês ainda não tinha dados no portal; a previsibilidade precisa vir do Mapaecossistema.`);
    } else if (metas && !exSem.length) avisos.push(`As metas não foram gravadas: ${referencia} ainda não tem faturamento no portal. Envie o Faturamento Analítico junto.`);
    // Indicadores do mês: faturamento, pedidos, ticket e conversão
    const comConversao = conv?.porAno?.[referencia.slice(0, 4)] || null;
    let mensal = null;
    if (mes || comConversao || totais) {
      const grupos = new Map(mensaisExistentes.filter((b) => b.referencia === referencia).map((b) => [b.responsavel, b.linhas]));
      const nomes = new Set([...(mes ? Object.keys(mes.vendedores) : []), ...(comConversao ? Object.keys(comConversao) : []), ...(totais ? Object.keys(totais) : [])]);
      for (const vend of nomes) {
        const antigo = exMen.get(vend) || {};
        const d = mes?.vendedores?.[vend];
        const linha = { faturamentoInformado: antigo.faturamentoInformado ?? null, ticket: antigo.ticket ?? null, conversao: antigo.conversao ?? null,
          projecao: antigo.projecao ?? null, pedidos: antigo.pedidos ?? null, faturamentoBase: antigo.faturamentoBase ?? null };
        if (d) {
          const pedidos = d.pedidos.size;
          Object.assign(linha, { faturamentoInformado: d.total, faturamentoBase: d.total, pedidos, ticket: pedidos > 0 ? arred(d.total / pedidos) : null });
        }
        if (totais && totais[vend] !== undefined) {
          linha.faturamentoInformado = totais[vend]; linha.faturamentoBase = totais[vend];
          if (linha.pedidos > 0) linha.ticket = arred(totais[vend] / linha.pedidos);
        }
        if (comConversao && comConversao[vend] !== undefined) linha.conversao = comConversao[vend];
        grupos.set(vend, [linha]);
        const p = previa.find((x) => x.referencia === referencia && x.vendedor === vend);
        if (p) { p.pedidos = linha.pedidos; p.ticket = linha.ticket; p.conversao = linha.conversao; }
        else previa.push({ referencia, vendedor: vend, semana: null, semanal: null, acumMes: null, metaMensal: null, pedidos: linha.pedidos, ticket: linha.ticket, conversao: linha.conversao });
      }
      if (conv && !comConversao) avisos.push(`A planilha de conversão não traz o ano ${referencia.slice(0, 4)}; a conversão não foi alterada.`);
      mensal = [...grupos].map(([responsavel, linhas]) => ({ responsavel, linhas }));
    }
    if (semanal || mensal) gravacao.push({ referencia, semanal, mensal });
  }
  if ((conv || metas) && !gravacao.length) avisos.push('Não há mês de referência para a conversão e as metas: envie o Faturamento Analítico junto.');
  return { gravacao, previa, avisos: [...new Set(avisos)], infos: [...new Set(infos)] };
}
