/* =====================================================================
   IMPORTAÇÃO DA ANÁLISE MENSAL DO PORTAL ANTIGO (v168)
   ---------------------------------------------------------------------
   Arquivo: exportação "Carteira comercial ACRO"
   (Carteira_Clientes_Prospects_ACRO_AAAA-MM-DD.xlsx). Uma aba por
   vendedor, cada uma com duas seções:
     • "Carteira de clientes e prospects": Vendedor, Código,
       Cliente / prospect, Perfil, Classificação, Projeção 2026, Status,
       Observação, Planos explicitamente vinculados;
     • "Planos de ação 5W2H": Vendedor, Título do plano, Cliente
       informado, Quem, Quando, Onde, Por quê, Como, Quanto custa,
       Status observado, Concluído por, Concluído em, Registrado por,
       Registrado em, Observação.

   Regras (definidas pelo Talles em 10/12/2026):
   • Status, observação e classificação só preenchem o que está vazio no
     portal. O que já existe no portal é mantido.
   • A Projeção 2026 da conta é guardada na observação, em uma linha
     "Projeção 2026 (portal antigo): R$ …". Nas observações já preenchidas,
     a linha é acrescentada ao final (opção da prévia, ligada por padrão).
   • A conta é localizada na carteira do mesmo vendedor por tipo + código;
     sem isso, pelo nome. Contas que não estão na carteira do portal NÃO
     são criadas: a carteira vem da planilha do ERP.
   • No arquivo exportado, as linhas sem classificação saíram deslocadas
     uma coluna para a esquerda (status na coluna Projeção, observação na
     coluna Status). O importador realinha essas linhas.
   • Planos 5W2H: o cliente é obrigatório. Quando o arquivo não traz o
     cliente (vazio ou "Cliente vinculado"), o administrador escolhe na
     prévia; plano sem cliente fica de fora.
   • Repetir a importação não duplica nada: campos já preenchidos são
     mantidos e cada plano importado guarda uma chave de origem. Um plano
     importado e depois excluído não volta.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { resolverNome } from '../comum.js';
import { esc, norm, num, brl, modal, lerExcel, toast, erro, dataBR, baixarExcel } from '../util.js';
import { ICONES } from '../catalogo.js';
import { chaveConta } from './carteira.js';

const ORIGEM = 'portal-antigo';
const ROTULO_PROJECAO = 'Projeção 2026 (portal antigo)';

// ------------------------------------------------------------- utilidades
const VAZIOS = new Set(['', '—', '–', '-']);
const vazio = (v) => v === null || v === undefined || VAZIOS.has(String(v).trim());
const txt = (v) => {
  if (vazio(v)) return '';
  if (v instanceof Date) return dataBR(v.toISOString().slice(0, 10));
  return String(v).trim();
};
const codigoDe = (v) => { const s = txt(v); return /^\d+(\.0+)?$/.test(s) ? String(Number(s)) : s; };
const statusValido = (v) => CONFIG.STATUS_CARTEIRA.find((s) => norm(s) === norm(v)) || '';
const classifValida = (v) => CONFIG.CLASSIFICACOES.find((c) => norm(c) === norm(v)) || '';
const ehClassificacao = (v) => !!classifValida(v) || norm(v) === 'NAO CLASSIFICADO';
const dataISO = (v) => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const s = txt(v);
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
};
const valorTexto = (v) => (typeof v === 'number' && Number.isFinite(v) ? brl(v) : txt(v));
const palavras = (s) => ` ${norm(s).replace(/[^A-Z0-9]+/g, ' ').trim()} `;
/** Palavras que não identificam uma empresa: cidades, termos de ramo e de rotina comercial.
 *  Não servem para sugerir o cliente de um plano (ex.: "Macaé" no campo Onde). */
const GENERICAS = new Set([
  'DE', 'DO', 'DA', 'DOS', 'DAS', 'E', 'THE', 'VIA', 'BASE', 'ACRO', 'CABOS', 'CIA', 'GRUPO', 'BRASIL', 'CLIENTE', 'NOVA', 'NOVO',
  'RIO', 'JANEIRO', 'MACAE', 'NITEROI', 'CAMPOS', 'SAO', 'PAULO', 'SANTOS', 'VITORIA', 'BAHIA',
  'EMPRESA', 'EMPRESAS', 'SERVICO', 'SERVICOS', 'COMERCIO', 'COMERCIAL', 'INDUSTRIA', 'CONSTRUTORA', 'ENGENHARIA',
  'LOGISTICA', 'TRANSPORTES', 'OFFSHORE', 'MARINE', 'NAVAL', 'PETROLEO', 'OLEO', 'GAS',
  'PROJETO', 'CONTATO', 'VISITA', 'PROPOSTA', 'TESTE', 'CARGA', 'PROSPECCAO', 'COORDENADORES',
]);

/** Localiza o índice de cada coluna no cabeçalho (comparação sem acento, pelo começo do rótulo). */
function colunas(cab, defs) {
  const h = cab.map((c) => norm(c));
  const out = {};
  for (const [campo, rotulo] of Object.entries(defs)) {
    const alvo = norm(rotulo);
    const i = h.findIndex((x) => x === alvo || (x && x.startsWith(alvo)));
    if (i >= 0) out[campo] = i;
  }
  return out;
}
const COLS_CARTEIRA = {
  vendedor: 'Vendedor', codigo: 'Código', nome: 'Cliente / prospect', perfil: 'Perfil', classif: 'Classificação',
  projecao: 'Projeção', status: 'Status', obs: 'Observação', vinculados: 'Planos explicitamente vinculados',
};
const COLS_PLANOS = {
  vendedor: 'Vendedor', titulo: 'Título do plano', cliente: 'Cliente informado', quem: 'Quem', quando: 'Quando', onde: 'Onde',
  porque: 'Por quê', como: 'Como', quanto: 'Quanto custa', status: 'Status observado', concluidoPor: 'Concluído por',
  concluidoEm: 'Concluído em', registradoPor: 'Registrado por', registradoEm: 'Registrado em', obs: 'Observação',
};

// ------------------------------------------------------------- leitura do arquivo
/** Lê o arquivo exportado pelo portal antigo. */
export async function lerArquivoAntigo(arquivo) {
  const { abas, nomes } = await lerExcel(arquivo);
  const contas = [], planos = [];
  let extracao = '', abasLidas = 0;
  for (const nome of nomes) {
    const linhas = abas[nome] || [];
    let modo = null, cols = null;
    for (const l of linhas) {
      const cel = (l || []).map((c) => norm(c));
      const ie = cel.indexOf('DATA DE EXTRACAO');
      if (ie >= 0 && !extracao) extracao = txt(l[ie + 1]);
      if (cel.includes('CLIENTE / PROSPECT') && cel.includes('PERFIL')) { modo = 'carteira'; cols = colunas(l, COLS_CARTEIRA); abasLidas++; continue; }
      if (cel.includes('TITULO DO PLANO')) { modo = 'planos'; cols = colunas(l, COLS_PLANOS); continue; }
      if (cel.some((c) => c === 'X')) { modo = null; continue; } // título de seção
      if (!modo) continue;
      const g = (k) => (cols[k] === undefined ? null : l[cols[k]]);
      if (vazio(g('vendedor'))) continue;
      if (modo === 'carteira') {
        let classif = g('classif'), projecao = g('projecao'), status = g('status'), obs = g('obs');
        // Linha deslocada: classificação vazia e o resto da linha uma coluna à esquerda.
        const deslocada = !ehClassificacao(classif) && vazio(obs) && !statusValido(status)
          && (vazio(classif) || typeof classif === 'number')
          && (statusValido(projecao) || projecao === 0 || vazio(projecao));
        if (deslocada) { obs = status; status = statusValido(projecao) ? projecao : ''; projecao = classif; classif = ''; }
        contas.push({
          aba: nome, vendedorArq: txt(g('vendedor')), codigo: codigoDe(g('codigo')), nome: txt(g('nome')),
          tipo: norm(g('perfil')).startsWith('PROSPECT') ? 'Prospect' : 'Cliente',
          classif: classifValida(classif), status: statusValido(status), obs: txt(obs),
          projecao: typeof projecao === 'number' && projecao > 0 ? projecao : null, deslocada,
        });
      } else {
        planos.push({
          aba: nome, vendedorArq: txt(g('vendedor')), oque: txt(g('titulo')), clienteArq: txt(g('cliente')),
          quem: txt(g('quem')), quando: txt(g('quando')), onde: txt(g('onde')), porque: txt(g('porque')), como: txt(g('como')),
          quanto: valorTexto(g('quanto')), concluido: norm(g('status')).startsWith('CONCLUIDO'), concluidoPor: txt(g('concluidoPor')),
          concluidoEm: dataISO(g('concluidoEm')), registradoPor: txt(g('registradoPor')), registradoEm: dataISO(g('registradoEm')), obs: txt(g('obs')),
        });
      }
    }
  }
  if (!abasLidas) throw new Error('Não encontrei a seção "Carteira de clientes e prospects" em nenhuma aba. Use o arquivo "Carteira comercial ACRO" exportado da Análise Mensal do portal antigo.');
  return { contas, planos, extracao };
}

// ------------------------------------------------------------- cálculo da atualização
/** Índice das contas do portal por vendedor. */
function indexar(registros) {
  const idx = new Map();
  for (const r of registros) {
    const v = r.responsavel || '';
    if (!idx.has(v)) idx.set(v, { porChave: new Map(), porNome: new Map(), lista: [] });
    const g = idx.get(v);
    g.lista.push(r);
    g.porChave.set(chaveConta({ tipo: r.dados.tipo || 'Cliente', codigo: codigoDe(r.dados.codigo), nome: r.dados.nome }), r);
    const n = norm(r.dados.nome);
    g.porNome.set(n, [...(g.porNome.get(n) || []), r]);
  }
  return idx;
}

/** Conta do portal correspondente à linha do arquivo: { r, como } ou null. */
function localizar(idx, v, l) {
  const g = idx.get(v);
  if (!g) return null;
  const r = g.porChave.get(chaveConta(l));
  if (r) return { r, como: 'codigo' };
  const mesmos = g.porNome.get(norm(l.nome)) || [];
  const doTipo = mesmos.filter((x) => (x.dados.tipo || 'Cliente') === l.tipo);
  if (doTipo.length === 1) return { r: doTipo[0], como: 'nome' };
  if (mesmos.length === 1) return { r: mesmos[0], como: 'nome' };
  return null;
}

/**
 * Sugere a conta de um plano sem cliente. Procura, nesta ordem, no título do plano, no campo Onde
 * e no texto todo: 1) o nome completo de uma conta da carteira (o mais longo vence);
 * 2) a primeira palavra do nome de uma conta, se só uma empresa for citada (palavras genéricas não contam).
 */
export function sugerirConta(p, contas) {
  const nomes = contas.map((c) => ({ c, n: palavras(c.dados.nome).trim() })).filter((x) => x.n);
  for (const texto of [p.oque, p.onde, `${p.oque} ${p.onde} ${p.porque} ${p.como} ${p.obs}`]) {
    const t = palavras(texto);
    const exatos = nomes.filter((x) => x.n.length >= 3 && !GENERICAS.has(x.n) && t.includes(` ${x.n} `))
      .sort((a, b) => b.n.length - a.n.length);
    if (exatos.length) return exatos[0].c;
    const gs = new Map();
    for (const { c, n } of nomes) {
      // Primeira palavra do nome; se for curta demais ("C-INNOVATION"), as duas primeiras.
      const ps = n.split(' ');
      const w = ps[0].length >= 3 ? ps[0] : ps.slice(0, 2).join(' ');
      if (!w || w.length < 3 || GENERICAS.has(w) || !t.includes(` ${w} `)) continue;
      gs.set(w, [...(gs.get(w) || []), c]);
    }
    if (gs.size === 1) return [...gs.values()][0].sort((a, b) => a.dados.nome.length - b.dados.nome.length)[0];
    if (gs.size > 1) return null;
  }
  return null;
}

const chavePlano = (v, p) => norm([v, p.oque, p.registradoEm, p.quanto, p.onde, p.quando].join('|'));

/**
 * Calcula a atualização sem gravar nada.
 * @returns {{ resumo, alteracoes, naoEncontradas, foraDaCarteira, pelosNomes, mantidos, deslocadas, ignorados,
 *             planosNovos, planosPendentes, planosRepetidos, relatorio }}
 */
export function calcularAtualizacao(leitura, { perfis, ativos, excluidos, planosPortal, taPor, projecaoEmObsPreenchida = true }) {
  const idxAtivos = indexar(ativos), idxExcl = indexar(excluidos);
  const vendedorDe = new Map();
  const resolver = (n) => { if (!vendedorDe.has(n)) vendedorDe.set(n, resolverNome(n, perfis)); return vendedorDe.get(n); };
  const out = {
    resumo: new Map(), alteracoes: [], naoEncontradas: [], foraDaCarteira: [], pelosNomes: [], mantidos: [],
    deslocadas: leitura.contas.filter((l) => l.deslocada), ignorados: new Set(),
    planosNovos: [], planosPendentes: [], planosRepetidos: [], relatorio: { contas: [], planos: [] },
  };
  const res = (v) => {
    if (!out.resumo.has(v)) out.resumo.set(v, { v, arquivo: 0, localizadas: 0, naoEnc: 0, fora: 0, status: 0, obs: 0, classif: 0, projecao: 0, planos: 0, pendentes: 0, repetidos: 0 });
    return out.resumo.get(v);
  };
  const rel = (l, v, resultado, detalhe = '') => out.relatorio.contas.push([v || l.vendedorArq, l.tipo, l.codigo, l.nome, resultado, detalhe]);

  for (const l of leitura.contas) {
    const v = resolver(l.vendedorArq);
    if (!v) { out.ignorados.add(l.vendedorArq); rel(l, '', 'Ignorada', 'Vendedor sem perfil no portal'); continue; }
    const c = res(v); c.arquivo++;
    const achou = localizar(idxAtivos, v, l);
    if (!achou) {
      if (localizar(idxExcl, v, l)) { c.fora++; out.foraDaCarteira.push({ v, l }); rel(l, v, 'Não alterada', 'Conta fora da carteira atual (removida pela planilha do ERP)'); }
      else { c.naoEnc++; out.naoEncontradas.push({ v, l }); rel(l, v, 'Não encontrada', 'A conta não está na carteira deste vendedor no portal'); }
      continue;
    }
    c.localizadas++;
    const { r, como } = achou;
    if (como === 'nome') out.pelosNomes.push({ v, l, r });
    const d = r.dados, novo = {}, feito = [], mantido = [];
    if (l.status) {
      if (!d.status) { novo.status = l.status; c.status++; feito.push(`status ${l.status}`); }
      else if (d.status !== l.status) mantido.push(`status (portal: ${d.status}; arquivo: ${l.status})`);
    }
    if (l.classif) {
      const atual = d.classificacao || taPor.get(`${r.responsavel}|${d.codigo}`) || '';
      if (!atual) { novo.classificacao = l.classif; c.classif++; feito.push(`classificação ${l.classif}`); }
      else if (atual !== l.classif) mantido.push(`classificação (portal: ${atual}; arquivo: ${l.classif})`);
    }
    const linhaProj = l.projecao ? `${ROTULO_PROJECAO}: ${brl(l.projecao)}` : '';
    const obsAtual = String(d.observacao || '').trim();
    if (!obsAtual) {
      const o = [l.obs, linhaProj].filter(Boolean).join('\n');
      if (o) { novo.observacao = o; if (l.obs) { c.obs++; feito.push('observação'); } }
      if (linhaProj) { c.projecao++; feito.push('projeção na observação'); }
    } else {
      if (l.obs && norm(l.obs) !== norm(obsAtual) && !norm(obsAtual).includes(norm(l.obs))) mantido.push('observação (o portal já tinha texto)');
      if (linhaProj && !norm(obsAtual).includes(norm(ROTULO_PROJECAO))) {
        if (projecaoEmObsPreenchida) { novo.observacao = `${obsAtual}\n${linhaProj}`; c.projecao++; feito.push('projeção acrescentada à observação'); }
        else mantido.push(`projeção ${brl(l.projecao)} (observação já preenchida)`);
      }
    }
    if (mantido.length) out.mantidos.push({ v, l, itens: mantido });
    if (Object.keys(novo).length) out.alteracoes.push({ r, novo, l });
    rel(l, v, feito.length ? 'Atualizada' : 'Sem mudança', [feito.join(', '), mantido.length ? `Mantido no portal: ${mantido.join('; ')}` : '', como === 'nome' ? 'Localizada pelo nome' : ''].filter(Boolean).join(' · '));
  }

  // Planos de ação
  const origens = new Set(planosPortal.map((p) => p.dados.chaveOrigem).filter(Boolean));
  const iguais = new Set(planosPortal.map((p) => norm(`${p.responsavel}|${p.dados.oque}|${p.dados.onde}|${p.dados.quando}`)));
  const vistos = new Set();
  for (const p of leitura.planos) {
    const v = resolver(p.vendedorArq);
    if (!v) { out.ignorados.add(p.vendedorArq); out.relatorio.planos.push([p.vendedorArq, p.oque, p.clienteArq, 'Ignorado', 'Vendedor sem perfil no portal']); continue; }
    const c = res(v);
    const chaveOrigem = chavePlano(v, p);
    if (origens.has(chaveOrigem) || iguais.has(norm(`${v}|${p.oque}|${p.onde}|${p.quando}`)) || vistos.has(chaveOrigem)) {
      c.repetidos++; out.planosRepetidos.push({ v, p });
      out.relatorio.planos.push([v, p.oque, p.clienteArq, vistos.has(chaveOrigem) ? 'Repetido no arquivo' : 'Já existe no portal', '']); continue;
    }
    vistos.add(chaveOrigem);
    const contas = idxAtivos.get(v)?.lista || [];
    const informado = norm(p.clienteArq) === 'CLIENTE VINCULADO' ? '' : p.clienteArq;
    const item = { v, p, chaveOrigem, contas };
    if (informado) {
      item.clienteNome = informado;
      item.conta = contas.find((x) => norm(x.dados.nome) === norm(informado)) || null;
      c.planos++; out.planosNovos.push(item);
    } else {
      item.sugestao = sugerirConta(p, contas);
      c.pendentes++; out.planosPendentes.push(item);
    }
  }
  out.resumo = [...out.resumo.values()].sort((a, b) => a.v.localeCompare(b.v));
  return out;
}

/** Dados do registro de plano criado a partir de uma linha do arquivo. */
export function dadosDoPlano(item, clienteNome, conta, ctx) {
  const p = item.p;
  return {
    oque: p.oque, clienteNome, clienteId: conta?.id || null, quem: p.quem || item.v, quando: p.quando, onde: p.onde,
    porque: p.porque, como: p.como, quanto: p.quanto, obs: p.obs,
    concluido: p.concluido, concluidoPor: p.concluido ? (p.concluidoPor || '') : '', concluidoEm: p.concluido ? (p.concluidoEm || '') : '',
    registradoPor: p.registradoPor || ctx.perfil.nome, registradoEm: p.registradoEm, origem: ORIGEM, chaveOrigem: item.chaveOrigem,
  };
}

async function emLotes(itens, fn, aoAvancar, paralelo = 6) {
  let i = 0, feitos = 0;
  const trab = async () => { while (i < itens.length) { const it = itens[i++]; await fn(it); aoAvancar(++feitos); } };
  await Promise.all(Array.from({ length: Math.min(paralelo, itens.length) }, trab));
}

// ------------------------------------------------------------- janela de importação
export function importarPortalAntigo(ctx, redesenhar) {
  const m = modal({
    titulo: 'Status, observações e planos do portal antigo', largo: true, fixo: true,
    corpo: `
      <p class="muted">Envie o arquivo <strong>Carteira comercial ACRO</strong> exportado da Análise Mensal do portal antigo
        (Carteira_Clientes_Prospects_ACRO_AAAA-MM-DD.xlsx). O portal localiza cada conta na carteira do vendedor e
        <strong>só preenche status, observação e classificação que estiverem vazios</strong>. A Projeção 2026 vai para a observação.
        Contas que não estão na carteira do portal não são criadas, porque a carteira vem da planilha do ERP. Os planos 5W2H entram com o cliente vinculado.</p>
      <form data-imp class="form-grid">
        <label class="field full"><span>Arquivo Excel (.xlsx, até ${CONFIG.LIMITE_EXCEL_MB} MB)</span>
          <input class="input" type="file" name="arquivo" accept=".xlsx,.xls,.xlsm" required></label>
      </form>
      <div data-etapa style="margin-top:12px"></div>`,
    rodape: `<button class="btn secondary" data-fechar>Cancelar</button>
             <button class="btn secondary" data-ler>Ler arquivo</button>
             <button class="btn" data-confirmar disabled>Confirmar importação</button>`,
  });
  const etapa = m.el.querySelector('[data-etapa]');
  const btnOk = m.el.querySelector('[data-confirmar]');
  const form = m.el.querySelector('[data-imp]');
  let leitura = null, base = null, calc = null;
  const escolhas = new Map(); // índice do plano pendente → nome do cliente digitado

  form.addEventListener('change', () => { btnOk.disabled = true; calc = null; etapa.innerHTML = ''; });

  m.el.querySelector('[data-ler]').onclick = async () => {
    try {
      btnOk.disabled = true;
      etapa.innerHTML = '<p class="muted">Lendo arquivo…</p>';
      leitura = await lerArquivoAntigo(form.arquivo.files[0]);
      const [todas, planosPortal, anual] = await Promise.all([
        db.registros('analise', { tipo: 'carteira', excluidos: true }),
        db.registros('analise', { tipo: 'plano', excluidos: true }),
        db.bases('analise', { tipo: 'anual', referencia: 'atual' }),
      ]);
      const taPor = new Map(anual.flatMap((b) => b.linhas.map((a) => [`${b.responsavel}|${a.codigo}`, a.ta])));
      base = { perfis: ctx.perfis, ativos: todas.filter((r) => !r.excluido), excluidos: todas.filter((r) => r.excluido), planosPortal, taPor };
      escolhas.clear();
      calc = calcularAtualizacao(leitura, base);
      calc.planosPendentes.forEach((it, i) => escolhas.set(i, it.sugestao?.dados.nome || ''));
      desenhar();
    } catch (e) { etapa.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; }
  };

  function desenhar() {
    const totC = leitura.contas.length, totP = leitura.planos.length;
    const vend = new Set([...leitura.contas, ...leitura.planos].map((x) => x.vendedorArq)).size;
    const dl = new Map(); // datalist por vendedor
    calc.planosPendentes.forEach((it) => { if (!dl.has(it.v)) dl.set(it.v, `dl-pa-${dl.size}`); });
    etapa.innerHTML = `
      <div class="alert info">Arquivo${leitura.extracao ? ` extraído em <strong>${esc(leitura.extracao)}</strong>` : ''}: ${num(totC)} contas e ${num(totP)} planos de ${num(vend)} vendedores.
        ${calc.deslocadas.length ? `<br>${num(calc.deslocadas.length)} linhas estavam com as colunas deslocadas (classificação vazia) e foram realinhadas.` : ''}</div>
      ${calc.ignorados.size ? `<div class="alert warn">Linhas ignoradas, sem perfil no portal: ${[...calc.ignorados].map(esc).join(', ')}.</div>` : ''}
      <label class="small" style="display:flex;gap:8px;align-items:flex-start;margin:6px 0 10px"><input type="checkbox" data-projobs style="margin-top:3px" ${base.projecaoEmObsPreenchida === false ? '' : 'checked'}>
        <span>Acrescentar a Projeção 2026 também às observações que já estão preenchidas no portal (o texto atual é mantido e a projeção entra em uma linha nova)</span></label>
      <div data-resumo></div>
      ${calc.planosPendentes.length ? `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Planos sem cliente vinculado (${num(calc.planosPendentes.length)})</h3>
        <p class="small muted">O cliente é obrigatório no plano de ação. Escolha uma conta da carteira do vendedor ou digite o nome do cliente.
          O campo pode vir com uma sugestão tirada do texto do plano: confira. Plano com o campo vazio fica de fora.</p>
        ${[...dl].map(([v, id]) => `<datalist id="${id}">${[...new Set((calc.planosPendentes.find((x) => x.v === v).contas).map((c) => c.dados.nome))].sort().map((n) => `<option value="${esc(n)}">`).join('')}</datalist>`).join('')}
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th>Plano</th><th>Onde / quando</th><th style="min-width:220px">Cliente vinculado</th></tr></thead><tbody>
        ${calc.planosPendentes.map((it, i) => `<tr><td>${esc(it.v)}</td><td><strong>${esc(it.p.oque)}</strong>${it.p.quanto ? `<div class="small muted">${esc(it.p.quanto)}</div>` : ''}</td>
          <td class="small">${esc(it.p.onde)}<br><span class="muted">${esc(it.p.quando)}</span></td>
          <td><input class="input" data-cli="${i}" list="${dl.get(it.v)}" value="${esc(escolhas.get(i) || '')}" placeholder="Cliente do plano">
            ${it.sugestao ? '<span class="badge warn" style="margin-top:4px">sugestão: confira</span>' : ''}</td></tr>`).join('')}
        </tbody></table></div></div>` : ''}
      <div class="row" style="margin-top:10px"><button class="btn ghost sm" data-rel>${ICONES.download} Baixar relatório da prévia</button></div>`;
    etapa.querySelector('[data-projobs]').onchange = (e) => {
      base.projecaoEmObsPreenchida = e.target.checked;
      const novo = calcularAtualizacao(leitura, base);
      novo.planosPendentes.forEach((it, i) => (it.sugestao = calc.planosPendentes[i]?.sugestao));
      calc = novo; desenharResumo();
    };
    etapa.querySelectorAll('[data-cli]').forEach((inp) => (inp.oninput = () => { escolhas.set(Number(inp.dataset.cli), inp.value.trim()); desenharResumo(); }));
    etapa.querySelector('[data-rel]').onclick = () => baixarRelatorio();
    desenharResumo();
  }

  /** Planos pendentes que vão entrar (com cliente escolhido). */
  const pendentesEscolhidos = () => calc.planosPendentes.map((it, i) => ({ it, nome: (escolhas.get(i) || '').trim() })).filter((x) => x.nome);

  function desenharResumo() {
    const alvo = etapa.querySelector('[data-resumo]');
    const escolhidos = pendentesEscolhidos();
    const porV = (v) => escolhidos.filter((x) => x.it.v === v).length;
    const t = (k) => calc.resumo.reduce((s, x) => s + x[k], 0);
    const lista = (titulo, cls, itens, rot) => itens.length ? `<details class="alert ${cls}" style="margin-top:8px"><summary><strong>${titulo} (${num(itens.length)})</strong></summary>
      <div class="small" style="margin-top:6px">${itens.slice(0, 300).map(rot).join('<br>')}${itens.length > 300 ? `<br>… e mais ${num(itens.length - 300)}` : ''}</div></details>` : '';
    const conta = ({ v, l }) => `${esc(v)} · ${esc(l.tipo)} ${esc(l.codigo || '—')} · ${esc(l.nome)}`;
    alvo.innerHTML = `
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th class="num" title="Contas no arquivo">Contas</th><th class="num">Achadas</th><th class="num" title="Não estão na carteira do vendedor no portal">Fora</th>
        <th class="num">Status</th><th class="num" title="Observações">Obs.</th><th class="num" title="Classificações">Classif.</th><th class="num">Projeções</th><th class="num" title="Planos de ação novos">Planos</th></tr></thead><tbody>
        ${calc.resumo.map((x) => `<tr><td>${esc(x.v)}</td><td class="num">${num(x.arquivo)}</td><td class="num">${num(x.localizadas)}</td>
          <td class="num">${x.naoEnc + x.fora ? `<span class="badge warn">${num(x.naoEnc + x.fora)}</span>` : 0}</td>
          <td class="num">${num(x.status)}</td><td class="num">${num(x.obs)}</td><td class="num">${num(x.classif)}</td><td class="num">${num(x.projecao)}</td>
          <td class="num">${num(x.planos + porV(x.v))}${x.pendentes - porV(x.v) ? `<br><span class="badge danger" title="Sem cliente vinculado: ficam de fora">+${num(x.pendentes - porV(x.v))} sem cliente</span>` : ''}</td></tr>`).join('')}
        <tr><td><strong>Total</strong></td><td class="num"><strong>${num(t('arquivo'))}</strong></td><td class="num"><strong>${num(t('localizadas'))}</strong></td><td class="num"><strong>${num(t('naoEnc') + t('fora'))}</strong></td>
          <td class="num"><strong>${num(t('status'))}</strong></td><td class="num"><strong>${num(t('obs'))}</strong></td><td class="num"><strong>${num(t('classif'))}</strong></td><td class="num"><strong>${num(t('projecao'))}</strong></td>
          <td class="num"><strong>${num(t('planos') + escolhidos.length)}</strong></td></tr>
      </tbody></table></div>
      <p class="small muted">Contas = linhas do arquivo; Achadas = localizadas na carteira do portal; Fora = não estão na carteira do vendedor no portal.
        Status, Obs., Classif. e Projeções = campos que serão preenchidos agora. ${num(calc.alteracoes.length)} ${calc.alteracoes.length === 1 ? 'conta será atualizada' : 'contas serão atualizadas'}.
        ${calc.planosRepetidos.length === 1 ? '1 plano já existe no portal e não será repetido.' : calc.planosRepetidos.length ? `${num(calc.planosRepetidos.length)} planos já existem no portal e não serão repetidos.` : ''}</p>
      ${lista('Contas que não estão na carteira do vendedor no portal', 'warn', calc.naoEncontradas, conta)}
      ${lista('Contas fora da carteira atual (removidas pela planilha do ERP): não alteradas', 'warn', calc.foraDaCarteira, conta)}
      ${lista('Valores mantidos porque o portal já tinha outro', 'info', calc.mantidos, (x) => `${conta(x)}: ${esc(x.itens.join('; '))}`)}
      ${lista('Contas localizadas pelo nome (código diferente no arquivo)', 'info', calc.pelosNomes, ({ v, l, r }) => `${conta({ v, l })} → ${esc(r.dados.tipo || 'Cliente')} ${esc(r.dados.codigo || '—')} no portal`)}`;
    btnOk.disabled = !(calc.alteracoes.length || calc.planosNovos.length || escolhidos.length);
  }

  function baixarRelatorio() {
    const escolhidos = new Map(pendentesEscolhidos().map((x) => [x.it, x.nome]));
    const planos = [...calc.relatorio.planos,
      ...calc.planosNovos.map((it) => [it.v, it.p.oque, it.clienteNome, 'Será criado', it.conta ? 'Ligado à conta da carteira' : 'Cliente fora da carteira (só o nome)']),
      ...calc.planosPendentes.map((it) => [it.v, it.p.oque, escolhidos.get(it) || '', escolhidos.get(it) ? 'Será criado' : 'Fica de fora', escolhidos.get(it) ? 'Cliente escolhido na prévia' : 'Sem cliente vinculado'])];
    baixarExcel(`Previa_portal_antigo_${(leitura.extracao || '').replace(/\//g, '-') || 'arquivo'}.xlsx`, {
      Contas: [['Vendedor', 'Tipo', 'Código', 'Nome', 'Resultado', 'Detalhe'], ...calc.relatorio.contas],
      Planos: [['Vendedor', 'Plano', 'Cliente', 'Resultado', 'Detalhe'], ...planos],
    }).catch((e) => erro(e));
  }

  btnOk.onclick = async () => {
    btnOk.disabled = true;
    const progresso = (s) => (btnOk.textContent = s);
    try {
      const novos = [
        ...calc.planosNovos.map((it) => ({ it, nome: it.clienteNome, conta: it.conta })),
        ...pendentesEscolhidos().map(({ it, nome }) => ({ it, nome, conta: it.contas.find((c) => norm(c.dados.nome) === norm(nome)) || null })),
      ];
      const total = calc.alteracoes.length;
      await emLotes(calc.alteracoes, ({ r, novo }) => db.atualizar(r.id, { dados: { ...r.dados, ...novo } }), (n) => progresso(`Atualizando contas ${n} de ${total}…`));
      progresso('Gravando planos de ação…');
      if (novos.length) {
        await db.criarVarios('analise', novos.map(({ it, nome, conta }) => ({
          tipo: 'plano', responsavel: it.v, visibilidade: 'responsavel', dados: dadosDoPlano(it, nome, conta, ctx),
        })));
      }
      const t = (k) => calc.resumo.reduce((s, x) => s + x[k], 0);
      toast(`Importação concluída: ${total} contas atualizadas (${t('status')} status, ${t('obs')} observações, ${t('classif')} classificações, ${t('projecao')} projeções) e ${novos.length} planos de ação.`);
      m.fechar();
      redesenhar();
    } catch (e) {
      erro(new Error(`${e?.message || 'Falha ao gravar.'} A importação parou no meio: leia o mesmo arquivo de novo, o portal aplica só o que falta.`));
      btnOk.disabled = false; btnOk.textContent = 'Confirmar importação';
    }
  };
  return m;
}
