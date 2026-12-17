/* =====================================================================
   ORÇAMENTOS EMITIDOS — regras de tratamento e de cálculo (16/12/2026).
   Sem tela e sem banco: recebe as linhas da planilha e devolve a base tratada.
   ---------------------------------------------------------------------
   A exportação do ERP cruza cada item com cada registro de histórico e de
   atividade do orçamento (e com cada vendedor, quando há dois). Por isso a
   mesma linha de item aparece várias vezes. Para cada orçamento:
     repetição = nº de históricos × nº de atividades × nº de vendedores
     linhas reais de um item = (linhas iguais ÷ repetição), arredondado para cima.
   ===================================================================== */

export const CAMPOS = [
  { campo: 'orc', rotulos: ['OrcId'], obrigatorio: true },
  { campo: 'vendedor', rotulos: ['Vendedor'], obrigatorio: true },
  { campo: 'destinatario', rotulos: ['Destinatário', 'Cliente'], obrigatorio: true },
  { campo: 'status', rotulos: ['Status'], obrigatorio: true },
  { campo: 'total', rotulos: ['Total'], obrigatorio: true },
  { campo: 'item', rotulos: ['Item'], obrigatorio: true },
  { campo: 'qt', rotulos: ['Qt'], obrigatorio: true },
  { campo: 'motivo', rotulos: ['Motivo Reprovação', 'Motivo de reprovação'], obrigatorio: true },
  { campo: 'descricao', rotulos: ['Descrição'] },
  { campo: 'preco', rotulos: ['Unit'] },
  { campo: 'desconto', rotulos: ['Desc'] },
  { campo: 'unit', rotulos: ['Unit Final'] },
  { campo: 'familia', rotulos: ['Família'] },
  { campo: 'emissao', rotulos: ['Emissão'] },
  { campo: 'validade', rotulos: ['Validade'] },
  { campo: 'decisao', rotulos: ['Dt Aprov/Reprov'] },
  { campo: 'filial', rotulos: ['Filial'] },
  { campo: 'tipo', rotulos: ['TP Orçto'] },
  { campo: 'dtAcao', rotulos: ['Dt Ação'] },
  { campo: 'historico', rotulos: ['Histórico'] },
  { campo: 'obsSeq', rotulos: ['Obs Seq'] },
  { campo: 'dtAtividade', rotulos: ['Dt Atividade'] },
  { campo: 'assunto', rotulos: ['Assunto'] },
  { campo: 'obsAtividade', rotulos: ['Obs Atividade'] },
];

export const STATUS = { APROVADO: 'A', REPROVADO: 'R', PENDENTE: 'P' };
export const SEM_MOTIVO = 'Não informado';
/** Reprovações que não são venda perdida (ficam à parte, por padrão). */
export const DESCARTES = ['DUPLICIDADE', 'AJUSTE', 'INATIVO-PESQUISA/TOMADA DE PRE'];
/** Preços usados como preenchimento no ERP: a linha é marcada para conferência. */
const PRECOS_FICTICIOS = [99999.99, 999999];

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const texto = (v) => (v instanceof Date ? String(v.getTime()) : String(v ?? '').trim());
const numero = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/[R$\s%]/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const dia = (v) => {
  if (v instanceof Date) { // datas do Excel: usa o calendário local, sem deslocar o dia
    const d = new Date(v.getTime() + 60000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
};

/** "C - 12694 - NOV FLEXIBLES" → { nome: 'NOV FLEXIBLES', prospect: false }. */
export function lerCliente(v) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  const m = s.match(/^([CP]) - \d+ - (.+)$/i);
  return m ? { nome: m[2].trim(), prospect: m[1].toUpperCase() === 'P' } : { nome: s || 'Não informado', prospect: false };
}

/**
 * Linhas brutas (objetos com as chaves de CAMPOS) → base tratada.
 * @param nomeVendedor  função (texto da planilha) → nome do perfil ou null
 */
export function tratar(brutas, nomeVendedor = () => null) {
  const erros = [], avisos = [];
  const porOrc = new Map();
  let semId = 0;
  const statusInvalido = new Set();
  for (const r of brutas) {
    const id = texto(r.orc);
    if (!id) { semId++; continue; }
    if (!STATUS[norm(r.status)]) { statusInvalido.add(texto(r.status) || '(vazio)'); continue; }
    if (!porOrc.has(id)) porOrc.set(id, []);
    porOrc.get(id).push(r);
  }
  if (semId) avisos.push(`${semId} linha(s) sem OrcId foram ignoradas.`);
  if (statusInvalido.size) erros.push(`Status não reconhecido: ${[...statusInvalido].slice(0, 5).join(', ')}. Esperado: Aprovado, Reprovado ou Pendente.`);
  if (brutas.length && brutas[0].dtAcao === undefined && brutas[0].dtAtividade === undefined) {
    avisos.push('A planilha não tem as colunas de histórico e atividade: não é possível identificar linhas repetidas.');
  }

  const grupos = new Map();   // vendedor → linhas
  const semPerfil = new Set(), doisVendedores = [], doisStatus = [];
  let linhas = 0, semValor = 0;
  const distintos = (rs, f) => new Set(rs.map(f)).size;

  for (const [id, rs] of porOrc) {
    const vendedores = [...new Set(rs.map((r) => texto(r.vendedor)))];
    const repeticao = distintos(rs, (r) => `${texto(r.dtAcao)}|${texto(r.historico)}`)
      * distintos(rs, (r) => `${texto(r.dtAtividade)}|${texto(r.assunto)}|${texto(r.obsAtividade)}`)
      * vendedores.length;
    if (vendedores.length > 1) doisVendedores.push(`${id} (${vendedores.join(' / ')})`);
    if (distintos(rs, (r) => norm(r.status)) > 1) doisStatus.push(id);

    const bruto = vendedores.find(Boolean) || '';
    let vend = bruto ? nomeVendedor(bruto) : 'Sem vendedor';
    if (!vend) { vend = bruto; semPerfil.add(bruto); }
    if (!grupos.has(vend)) grupos.set(vend, []);
    const destino = grupos.get(vend);

    const itens = new Map();
    for (const r of rs) {
      const k = [r.item, r.descricao, r.preco, r.desconto, r.unit, r.qt, r.total, r.familia, r.obsSeq].map(texto).join('\u0001');
      const x = itens.get(k);
      if (x) x.n++; else itens.set(k, { r, n: 1 });
    }
    for (const { r, n } of itens.values()) {
      const total = numero(r.total), qt = numero(r.qt), unit = numero(r.unit);
      if (total === null) semValor++;
      const conferir = [];
      if (unit !== null && PRECOS_FICTICIOS.some((p) => Math.abs(unit - p) < 0.001)) conferir.push('preço de preenchimento');
      if (unit !== null && qt !== null && total !== null && Math.abs(unit * qt - total) > 1) conferir.push('total difere de qtd × unitário');
      const c = lerCliente(r.destinatario);
      const st = STATUS[norm(r.status)];
      const linha = {
        orc: id, cliente: c.nome, st, motivo: st === 'R' ? texto(r.motivo) || SEM_MOTIVO : '',
        item: texto(r.item), descricao: texto(r.descricao), familia: texto(r.familia),
        qt: qt ?? 0, unit, total: total ?? 0,
        emissao: dia(r.emissao), validade: dia(r.validade), decisao: dia(r.decisao),
        filial: texto(r.filial), tipo: texto(r.tipo), prospect: c.prospect, conferir: conferir.join('; '),
      };
      for (let i = 0; i < Math.ceil(n / repeticao); i++) { destino.push({ ...linha }); linhas++; }
    }
  }
  if (semPerfil.size) avisos.push(`Vendedor sem perfil no portal: ${[...semPerfil].join(', ')}. Os orçamentos ficam visíveis só para a gestão.`);
  if (doisVendedores.length) avisos.push(`Orçamentos com dois vendedores (atribuídos ao primeiro da planilha): ${doisVendedores.join(', ')}.`);
  if (doisStatus.length) avisos.push(`Orçamentos com mais de um status (vale o primeiro): ${doisStatus.join(', ')}.`);
  if (semValor) avisos.push(`${semValor} item(ns) sem valor em Total: contam com R$ 0.`);
  if (!linhas && !erros.length) erros.push('Nenhum orçamento encontrado na planilha.');
  return { grupos, erros, avisos, lidas: brutas.length, linhas, orcamentos: porOrc.size };
}

// ---------------------------------------------------------------- cálculo
const soma = (ls, f) => ls.reduce((s, x) => s + f(x), 0);
export const centavos = (v) => Math.round(v * 100) / 100;

export const descarte = (l) => l.st === 'R' && DESCARTES.includes(norm(l.motivo));

/** Separa a base em perdidos, descartes, aprovados e pendentes. */
export function separar(linhas, incluirDescartes = false) {
  return {
    perdidos: linhas.filter((l) => l.st === 'R' && (incluirDescartes || !descarte(l))),
    descartes: incluirDescartes ? [] : linhas.filter(descarte),
    aprovados: linhas.filter((l) => l.st === 'A'),
    pendentes: linhas.filter((l) => l.st === 'P'),
  };
}

export const totais = (ls) => ({
  orcs: new Set(ls.map((l) => l.orc)).size, itens: ls.length,
  qt: centavos(soma(ls, (l) => l.qt)), valor: centavos(soma(ls, (l) => l.total)),
});

/** Agrupa por uma chave; cada grupo traz os totais e as próprias linhas. */
export function agrupar(ls, chave) {
  const m = new Map();
  for (const l of ls) { const k = chave(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }
  return [...m].map(([k, v]) => ({ chave: k, linhas: v, ...totais(v) }));
}

/** Um registro por orçamento. */
export const porOrcamento = (ls) => agrupar(ls, (l) => l.orc).map((g) => {
  const { cliente, motivo, emissao, validade, decisao, vendedor } = g.linhas[0];
  return { orc: g.chave, cliente, motivo, emissao, validade, decisao, vendedor, itens: g.itens, valor: g.valor };
}).sort((a, b) => b.valor - a.valor);

export const vencido = (l, hoje) => !!l.validade && l.validade < hoje;
