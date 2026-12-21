/* =====================================================================
   ATUALIZAÇÃO DA CARTEIRA DE CLIENTES E PROSPECTS — modelo do ERP
   ---------------------------------------------------------------------
   Planilha-base (Carteira.xlsx):
     • aba "Carteira Clientes":  Vendedor, Código Cliente, Nome, Dias s/ Fat,
       Data Cadastro, DDD, Telefone, Restr Cred, Num Última Nota Fiscal,
       Qtde Produtos Últ Fat, Valor Último Faturamento
     • aba "Carteira Prospects": Vendedor, PrsId, Nome, Qt Orç, Valor
   Também aceita o modelo antigo (Vendedor, Código, Nome, Tipo).

   Regras:
   • Chave da conta = vendedor + tipo + código. Código de cliente e PrsId
     são numerações diferentes do ERP, e o mesmo prospect pode estar na
     carteira de mais de um vendedor.
   • Escopo: só os vendedores presentes no arquivo são atualizados. Para
     eles, a planilha é a carteira completa: contas ausentes saem da
     carteira (exclusão reversível, com histórico).
   • Status, observação, classificação e planos 5W2H são preservados.
   • Conta que volta à planilha é restaurada (com status e planos).
   • Prospect que vira cliente com o mesmo nome é convertido, mantendo
     status, observação e planos.
   • Valores do ERP (faturamento, dias sem faturar, restrição de crédito,
     orçamentos) ficam na tabela de bases, por vendedor: o Jovem Aprendiz
     não os lê (regra do banco), e cada vendedor lê só os seus.
   • Nomes de vendedor do ERP sem perfil correspondente passam por um
     de-para, salvo nas configurações para as próximas importações.
   • Regra de decisão (documento "Distribuição de carteiras por vendedor"):
     1) linha vazia → descartada (só conta no relatório); 2) Vendedor
     normalizado; 3) sem Vendedor → quarentena "sem vendedor"; 4) de-para;
     5) perfil pelo nome; 6) senão → quarentena "sem perfil". Sugestão pelo
     primeiro nome só entra depois que o administrador escolhe o perfil.
     Jovem Aprendiz nunca é dono de carteira: ele vê todas pela regra de
     acesso do banco, sem valores, e não recebe cópias.
   • Coluna ausente no arquivo (telefone, indicadores) mantém o valor anterior.
   • Vendedores em CONFIG.CARTEIRA_VENDEDORES_EXCLUIDOS (THAIS DORDENONES) são
     excluídos por regra: não entram em carteira nem em quarentena.
   • Prospect com vários vendedores é intencional (decisão de 10/12/2026):
     cada vendedor recebe o seu registro.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { resolverNome, vendedores } from '../comum.js';
import { esc, norm, num, brl, modal, lerExcel, mapearColunas, linhasParaObjetos, toast, erro, opcoes, baixarExcel } from '../util.js';
import { ICONES } from '../catalogo.js';

export const TIPO_BASE_ERP = 'carteira_erp';
export const TIPO_BASE_QUARENTENA = 'carteira_quarentena';
const CHAVE_DEPARA = 'depara_vendedores_carteira';
const IGNORAR = '__ignorar';
/** Acima desta fração de remoções em uma carteira, a importação pede confirmação explícita. */
const LIMITE_REMOCAO = 0.25;

const CAMPOS = [
  { campo: 'vendedor', rotulos: ['Vendedor'], obrigatorio: true },
  { campo: 'codigo', rotulos: ['Código Cliente', 'PrsId', 'Prs Id', 'Código', 'Codigo', 'ID Cliente', 'ID Prospect'] },
  { campo: 'nome', rotulos: ['Nome', 'Nome na carteira', 'Cliente', 'Razão Social'], obrigatorio: true },
  { campo: 'tipo', rotulos: ['Tipo'] },
  { campo: 'diasSemFat', rotulos: ['Dias s/ Fat', 'Dias sem Fat', 'Dias sem faturamento'] },
  { campo: 'dataCadastro', rotulos: ['Data Cadastro', 'Data de Cadastro'] },
  { campo: 'ddd', rotulos: ['DDD'] },
  { campo: 'telefone', rotulos: ['Telefone', 'Fone'] },
  { campo: 'restricao', rotulos: ['Restr Cred', 'Restrição de Crédito', 'Restricao Credito'] },
  { campo: 'ultimaNF', rotulos: ['Num Última Nota Fiscal', 'Última Nota Fiscal', 'Ultima NF'] },
  { campo: 'qtdeProdutos', rotulos: ['Qtde Produtos Últ Fat', 'Qtde Produtos'] },
  { campo: 'valorUltFat', rotulos: ['Valor Último Faturamento', 'Valor Ultimo Faturamento'] },
  { campo: 'qtOrc', rotulos: ['Qt Orç', 'Qtd Orç', 'Qtde Orçamentos', 'Orçamentos'] },
  { campo: 'valorOrc', rotulos: ['Valor', 'Valor Orçado', 'Valor Orçamentos'] },
];

/** Cabeçalhos da planilha-modelo (iguais ao arquivo exportado do ERP). */
export const MODELO = {
  'Carteira Clientes': [['Vendedor', 'Código Cliente', 'Nome', 'Dias s/ Fat', 'Data Cadastro', 'DDD', 'Telefone', 'Restr Cred', 'Num Última Nota Fiscal', 'Qtde Produtos Últ Fat', 'Valor Último Faturamento']],
  'Carteira Prospects': [['Vendedor', 'PrsId', 'Nome', 'Qt Orç', 'Valor']],
};

// ------------------------------------------------------------- utilidades
const texto = (v) => (v === null || v === undefined ? '' : String(v).trim());
const codigoDe = (v) => { const s = texto(v); return /^\d+(\.0+)?$/.test(s) ? String(Number(s)) : s; };
const numero = (v) => {
  if (v === null || v === undefined || texto(v) === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = texto(v).replace(/[R$\s]/g, '');
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : null;
};
const booleano = (v) => (typeof v === 'boolean' ? v : ['S', 'SIM', 'TRUE', 'VERDADEIRO', '1', 'X'].includes(norm(v)));
const letra = (tipo) => (tipo === 'Prospect' ? 'P' : 'C');
/** Chave de uma conta dentro da carteira de um vendedor. */
export const chaveConta = ({ tipo, codigo, nome }) => (codigo ? `${letra(tipo)}:${codigo}` : `${letra(tipo)}:N:${norm(nome)}`);

/** Tipo da aba: Tipo da linha > nome da aba > coluna de código. */
function tipoDaAba(nomeAba, cabecalho) {
  const n = norm(nomeAba), cab = (cabecalho || []).map(norm);
  if (n.includes('PROSPECT') || cab.includes('PRSID') || cab.includes('PRS ID')) return 'Prospect';
  return 'Cliente';
}
const tipoDaLinha = (o, padrao) => (o.tipo ? (norm(o.tipo).startsWith('PROSPECT') ? 'Prospect' : 'Cliente') : padrao);

/** Lê o arquivo e devolve linhas normalizadas (com nome do vendedor como está no ERP). */
async function lerPlanilha(arquivo) {
  const { abas, nomes, aparadas } = await lerExcel(arquivo, CONFIG.LIMITE_EXCEL_MB, { aparar: true });
  const linhas = [];
  const lidas = [];
  for (const nome of nomes.filter((n) => !/leia/i.test(n))) {
    const { inicio, mapa, faltando } = mapearColunas(abas[nome], CAMPOS);
    if (inicio < 0 || faltando.length) continue;
    const padrao = tipoDaAba(nome, abas[nome][inicio]);
    // "Valor" (prospect) e "Valor Último Faturamento" (cliente) são colunas diferentes.
    if (padrao === 'Cliente') delete mapa.valorOrc;
    const objs = linhasParaObjetos(abas[nome], inicio, mapa);
    const tem = (k) => mapa[k] !== undefined;
    // Colunas de cadastro presentes na aba: as ausentes mantêm o valor que já está no portal.
    const cols = ['ddd', 'telefone', 'dataCadastro'].filter(tem);
    let n = 0, vazias = aparadas?.[nome] || 0, excluidas = 0;
    const excluidos = new Set((CONFIG.CARTEIRA_VENDEDORES_EXCLUIDOS || []).map(norm));
    for (const o of objs) {
      const vendedorERP = texto(o.vendedor), codigo = codigoDe(o.codigo), nomeConta = texto(o.nome);
      // 1) linha vazia (sem vendedor, código e nome): não é registro
      if (!vendedorERP && !codigo && !nomeConta) { vazias++; continue; }
      // vendedor excluído por regra: fora de carteiras e da quarentena
      if (excluidos.has(norm(vendedorERP))) { excluidas++; continue; }
      const tipo = tipoDaLinha(o, padrao);
      const erp = {};
      if (tipo === 'Cliente') {
        for (const k of ['diasSemFat', 'qtdeProdutos', 'valorUltFat']) if (tem(k)) erp[k] = numero(o[k]);
        if (tem('ultimaNF')) erp.ultimaNF = codigoDe(o.ultimaNF);
        if (tem('restricao')) erp.restricao = booleano(o.restricao);
      } else {
        for (const k of ['qtOrc', 'valorOrc']) if (tem(k)) erp[k] = numero(o[k]);
      }
      linhas.push({
        aba: nome, vendedorERP, tipo, codigo, nome: nomeConta || `(sem nome) ${codigo}`, cols,
        ddd: codigoDe(o.ddd), telefone: texto(o.telefone), dataCadastro: texto(o.dataCadastro).slice(0, 10),
        erp, temIndicadores: Object.keys(erp).length > 0,
      });
      n++;
    }
    lidas.push({ aba: nome, tipo: padrao, linhas: n, vazias, excluidas, lidas: objs.length + (aparadas?.[nome] || 0), semIndicadores: padrao === 'Cliente' ? !tem('diasSemFat') && !tem('valorUltFat') : !tem('qtOrc') && !tem('valorOrc') });
  }
  if (!lidas.length) throw new Error('Não encontrei as colunas Vendedor e Nome em nenhuma aba. Use a planilha-modelo da carteira (abas "Carteira Clientes" e "Carteira Prospects").');
  return { linhas, lidas };
}

/**
 * Destino de um nome do ERP (passos 3 a 6 da regra de decisão).
 * Só perfis com carteira (vendedores) recebem registros: aprendiz e técnico, nunca.
 * A sugestão pelo primeiro nome NÃO é aplicada: a linha fica em quarentena até o administrador escolher.
 */
function sugerirPerfil(nomeERP, perfis, depara) {
  if (!norm(nomeERP)) return { perfil: IGNORAR, origem: 'vazio', motivo: 'sem vendedor' };
  const comCarteira = new Set(vendedores(perfis).map((p) => p.nome));
  const salvo = depara[norm(nomeERP)];
  if (salvo === IGNORAR) return { perfil: IGNORAR, origem: 'salvo', motivo: 'sem perfil' };
  if (salvo && comCarteira.has(salvo)) return { perfil: salvo, origem: 'salvo' };
  const r = resolverNome(nomeERP, perfis);
  if (r && comCarteira.has(r)) return { perfil: r, origem: 'auto' };
  if (r) return { perfil: IGNORAR, origem: 'sem-carteira', motivo: `perfil sem carteira (${r})` };
  const primeiro = norm(nomeERP).split(' ')[0];
  const cands = vendedores(perfis).filter((p) => norm(p.nome).split(' ')[0] === primeiro);
  return { perfil: IGNORAR, origem: cands.length === 1 ? 'sugerido' : 'pendente', sugestao: cands.length === 1 ? cands[0].nome : '', motivo: 'sem perfil' };
}

/** Linhas que não vão para nenhuma carteira, com o motivo. Sem valores. */
export function montarQuarentena(linhas, mapa, motivos) {
  return linhas.filter((l) => !mapa[l.vendedorERP] || mapa[l.vendedorERP] === IGNORAR)
    .map((l) => ({ vendedorERP: l.vendedorERP, tipo: l.tipo, codigo: l.codigo, nome: l.nome, motivo: motivos[l.vendedorERP] || 'sem perfil' }));
}

/**
 * Calcula o plano de atualização.
 * @returns {{incluir, alterar, restaurar, converter, remover, bases, resumo, avisos, alertas}}
 */
export function calcularPlano(linhas, mapaVendedor, existentes, excluidos, basesAtuais) {
  const avisos = [];
  let repetidos = 0;
  const porV = new Map();
  for (const l of linhas) {
    const v = mapaVendedor[l.vendedorERP];
    if (!v || v === IGNORAR) continue;
    if (!porV.has(v)) porV.set(v, new Map());
    const k = chaveConta(l);
    const m = porV.get(v);
    if (m.has(k)) { repetidos++; avisos.push(`${v}: ${l.tipo.toLowerCase()} ${l.codigo || l.nome} repetido na planilha; a primeira linha foi usada.`); continue; }
    m.set(k, l);
  }

  const plano = { incluir: [], alterar: [], restaurar: [], converter: [], remover: [], resumo: [], avisos, alertas: [], repetidos };
  for (const [v, novas] of porV) {
    const atuais = existentes.filter((r) => r.responsavel === v);
    const apagadas = excluidos.filter((r) => r.responsavel === v);
    const porChave = new Map(atuais.map((r) => [chaveConta({ tipo: r.dados.tipo || 'Cliente', codigo: codigoDe(r.dados.codigo), nome: r.dados.nome }), r]));
    const porCodNome = new Map(atuais.filter((r) => r.dados.codigo).map((r) => [`${codigoDe(r.dados.codigo)}|${norm(r.dados.nome)}`, r]));
    const porNome = new Map(atuais.map((r) => [norm(r.dados.nome), r]));
    const usados = new Set();
    const semPar = [];
    const c = { v, total: novas.size, clientes: 0, prospects: 0, inc: 0, alt: 0, rest: 0, conv: 0, rem: 0, atual: atuais.length };

    for (const l of novas.values()) {
      l.tipo === 'Prospect' ? c.prospects++ : c.clientes++;
      const livre = (r) => r && !usados.has(r.id) ? r : null;
      // 1) mesma chave · 2) carteira antiga sem tipo confiável: mesmo código e nome · 3) sem código: mesmo nome
      const r = livre(porChave.get(chaveConta(l)))
        || (l.codigo ? livre(porCodNome.get(`${l.codigo}|${norm(l.nome)}`)) : null)
        || (!l.codigo ? livre(porNome.get(norm(l.nome))) : null);
      if (r) {
        usados.add(r.id);
        if (mudou(r.dados, l)) { plano.alterar.push({ r, l }); c.alt++; }
      } else semPar.push(l);
    }

    for (const l of semPar) {
      // Prospect convertido em cliente: mesmo nome, ainda sem par.
      const conv = l.tipo === 'Cliente' ? atuais.find((r) => !usados.has(r.id) && r.dados.tipo === 'Prospect' && norm(r.dados.nome) === norm(l.nome)) : null;
      if (conv) { usados.add(conv.id); plano.converter.push({ r: conv, l }); c.conv++; continue; }
      const volta = apagadas.find((r) => !usados.has(r.id) && chaveConta({ tipo: r.dados.tipo || 'Cliente', codigo: codigoDe(r.dados.codigo), nome: r.dados.nome }) === chaveConta(l));
      if (volta) { usados.add(volta.id); plano.restaurar.push({ r: volta, l }); c.rest++; continue; }
      plano.incluir.push({ v, l }); c.inc++;
    }

    const rem = atuais.filter((r) => !usados.has(r.id));
    plano.remover.push(...rem);
    c.rem = rem.length;
    if (c.atual >= 10 && c.rem / c.atual > LIMITE_REMOCAO) plano.alertas.push(`${v}: ${c.rem} de ${c.atual} contas (${Math.round((c.rem / c.atual) * 100)}%) sairão da carteira.`);
    plano.resumo.push(c);
  }

  // Base de indicadores do ERP: substitui os vendedores do arquivo e mantém os demais.
  // Indicador cuja coluna não veio no arquivo mantém o valor anterior (e a data dele).
  const hoje = new Date().toISOString().slice(0, 10);
  const grupos = new Map(basesAtuais.filter((b) => !porV.has(b.responsavel)).map((b) => [b.responsavel, b.linhas]));
  for (const [v, novas] of porV) {
    const antes = new Map((basesAtuais.find((b) => b.responsavel === v)?.linhas || []).map((x) => [chaveConta(x), x]));
    grupos.set(v, [...novas.values()].map((l) => {
      const ant = antes.get(chaveConta(l)) || {};
      const { tipo: _t, codigo: _c, nome: _n, ...indicAnt } = ant;
      return { ...indicAnt, ...l.erp, tipo: l.tipo, codigo: l.codigo, nome: l.nome, indicadoresEm: l.temIndicadores ? hoje : (ant.indicadoresEm || null) };
    }));
  }
  plano.bases = [...grupos].map(([responsavel, linhas]) => ({ responsavel, linhas }));
  plano.resumo.sort((a, b) => a.v.localeCompare(b.v));
  return plano;
}

/** Dados cadastrais guardados no registro da conta (sem valores). */
const camposDe = (l) => ['codigo', 'nome', 'tipo', ...(l.cols || ['ddd', 'telefone', 'dataCadastro'])];
const cadastro = (l) => ({ ...Object.fromEntries(camposDe(l).map((k) => [k, l[k]])), origem: 'erp' });
const mudou = (d, l) => camposDe(l).some((k) => texto(k === 'codigo' ? codigoDe(d[k]) : d[k]) !== texto(l[k]));

/** Executa tarefas assíncronas em paralelo limitado, informando o progresso. */
async function emLotes(itens, fn, aoAvancar, paralelo = 6) {
  let i = 0, feitos = 0;
  const trab = async () => { while (i < itens.length) { const it = itens[i++]; await fn(it); aoAvancar(++feitos); } };
  await Promise.all(Array.from({ length: Math.min(paralelo, itens.length) }, trab));
}

// ------------------------------------------------------------- janela de importação
export function importarCarteiraERP(ctx, existentes, redesenhar, { arquivo: inicial = null } = {}) {
  const m = modal({
    titulo: 'Atualizar carteira de clientes e prospects', largo: true,
    corpo: `
      <p class="muted">Envie a planilha <strong>Carteira</strong> exportada do ERP, com as abas <em>Carteira Clientes</em> e <em>Carteira Prospects</em>.
        Só os vendedores presentes no arquivo são atualizados. Para eles, o arquivo é a carteira completa: contas que não aparecem saem da carteira (a exclusão pode ser desfeita pelo histórico).
        Status, observações, classificação e planos de ação são preservados.</p>
      <form data-imp class="form-grid">
        <label class="field full"><span>Planilha Excel (.xlsx, até ${CONFIG.LIMITE_EXCEL_MB} MB)</span>
          <input class="input" type="file" name="arquivo" accept=".xlsx,.xls,.xlsm" required></label>
      </form>
      <button class="btn ghost sm" data-modelo>${ICONES.download} Baixar planilha-modelo</button>
      <div data-etapa style="margin-top:12px"></div>`,
    rodape: `<button class="btn secondary" data-fechar>Cancelar</button>
             <button class="btn secondary" data-ler>Ler planilha</button>
             <button class="btn" data-confirmar disabled>Confirmar atualização</button>`,
  });
  const etapa = m.el.querySelector('[data-etapa]');
  const btnOk = m.el.querySelector('[data-confirmar]');
  const form = m.el.querySelector('[data-imp]');
  let leitura = null, plano = null, mapa = {}, motivos = {}, quarentena = [], arquivo = null, excluidos = [], basesAtuais = [], depara = {};

  m.el.querySelector('[data-modelo]').onclick = () => baixarExcel('Carteira_modelo.xlsx', MODELO);
  form.addEventListener('change', () => { btnOk.disabled = true; plano = null; etapa.innerHTML = ''; });

  m.el.querySelector('[data-ler]').onclick = async () => {
    try {
      arquivo = form.arquivo.files[0];
      etapa.innerHTML = '<p class="muted">Lendo planilha… Arquivos com muitas linhas vazias podem levar alguns segundos.</p>';
      await new Promise((r) => setTimeout(r, 30));
      leitura = await lerPlanilha(arquivo);
      [excluidos, basesAtuais, depara] = await Promise.all([
        db.registros('analise', { tipo: 'carteira', excluidos: true }).then((l) => l.filter((r) => r.excluido)),
        db.bases('analise', { tipo: TIPO_BASE_ERP, referencia: 'atual' }),
        db.config(CHAVE_DEPARA).then((d) => d || {}),
      ]);
      const nomesERP = [...new Set(leitura.linhas.map((l) => l.vendedorERP))].sort();
      mapa = {}; motivos = {};
      const sugestoes = nomesERP.map((n) => ({ n, ...sugerirPerfil(n, ctx.perfis, depara), qtd: leitura.linhas.filter((l) => l.vendedorERP === n).length }));
      for (const s of sugestoes) { mapa[s.n] = s.perfil || IGNORAR; if (s.motivo) motivos[s.n] = s.motivo; }
      desenharDePara(sugestoes);
      atualizarPrevia();
    } catch (e) { etapa.innerHTML = `<div class="alert danger">${esc(e.message)}</div>`; btnOk.disabled = true; }
  };

  function desenharDePara(sugestoes) {
    const precisa = sugestoes.filter((s) => !['auto', 'vazio'].includes(s.origem));
    const rot = (s) => ({
      salvo: s.perfil === IGNORAR ? '<span class="badge warn">quarentena (decisão salva)</span>' : '<span class="badge info">de-para salvo</span>',
      sugerido: `<span class="badge warn">sem perfil · sugestão: ${esc(s.sugestao)}</span>`,
      pendente: '<span class="badge danger">sem perfil</span>',
      'sem-carteira': `<span class="badge danger">${esc(s.motivo)}</span>`,
    })[s.origem];
    const opcoesDestino = (s) => [[IGNORAR, 'Quarentena (fora das carteiras)'], ...vendedores(ctx.perfis).map((p) => [p.nome, p.nome === s.sugestao ? `${p.nome} (sugestão)` : p.nome])];
    etapa.innerHTML = `
      <div class="alert info">${leitura.lidas.map((a) => `Aba <strong>${esc(a.aba)}</strong>: ${num(a.linhas)} ${a.tipo === 'Prospect' ? 'prospects' : 'clientes'}`).join(' · ')}</div>
      ${precisa.length ? `<div class="card" style="margin:10px 0"><h3 style="margin-top:0">Vendedores do ERP sem correspondência direta</h3>
        <p class="small muted">Sem escolha, as linhas ficam em quarentena: não entram em nenhuma carteira. Uma sugestão só vale depois que você escolhe o perfil. A decisão fica salva para as próximas atualizações.</p>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Nome no ERP</th><th class="num">Linhas</th><th>Situação</th><th>Destino</th></tr></thead><tbody>
        ${precisa.map((s) => `<tr><td>${esc(s.n)}</td><td class="num">${num(s.qtd)}</td><td>${rot(s)}</td>
          <td><select class="input" data-dp="${esc(s.n)}">${opcoes(opcoesDestino(s), mapa[s.n])}</select></td></tr>`).join('')}
        </tbody></table></div></div>` : ''}
      <div data-previa></div>`;
    etapa.querySelectorAll('[data-dp]').forEach((s) => (s.onchange = () => { mapa[s.dataset.dp] = s.value; atualizarPrevia(); }));
  }

  function atualizarPrevia() {
    const alvo = etapa.querySelector('[data-previa]');
    plano = calcularPlano(leitura.linhas, mapa, existentes, excluidos, basesAtuais);
    quarentena = montarQuarentena(leitura.linhas, mapa, motivos);
    const t = (k) => plano.resumo.reduce((s, x) => s + x[k], 0);
    // Reconciliação: lidas − descartadas = válidas = distribuídas + quarentena (+ repetidas)
    const soma = (k) => leitura.lidas.reduce((s, a) => s + (a[k] || 0), 0);
    const R = { lidas: soma('lidas'), vazias: soma('vazias'), excl: soma('excluidas'), validas: leitura.linhas.length, dist: t('clientes') + t('prospects'), quar: quarentena.length, rep: plano.repetidos };
    const fecha = R.lidas - R.vazias - R.excl === R.validas && R.validas === R.dist + R.quar + R.rep;
    const porMotivo = Object.entries(quarentena.reduce((a, q) => ((a[`${q.vendedorERP || '(vazio)'} · ${q.motivo}`] = (a[`${q.vendedorERP || '(vazio)'} · ${q.motivo}`] || 0) + 1), a), {}));
    const lista = (titulo, cls, itens, rot) => itens.length ? `<details class="alert ${cls}" style="margin-top:8px"><summary><strong>${titulo} (${itens.length})</strong></summary>
      <div class="small" style="margin-top:6px">${itens.slice(0, 200).map(rot).join('<br>')}${itens.length > 200 ? `<br>… e mais ${itens.length - 200}` : ''}</div></details>` : '';
    alvo.innerHTML = `
      <div class="alert ${fecha ? 'info' : 'danger'}" data-reconciliacao><strong>Conferência dos totais ${fecha ? '✓' : '— não fecha, não confirme'}</strong><br>
        ${num(R.lidas)} linhas lidas − ${num(R.vazias)} vazias descartadas${R.excl ? ` − ${num(R.excl)} excluídas por regra (${esc((CONFIG.CARTEIRA_VENDEDORES_EXCLUIDOS || []).join(', '))})` : ''} = <strong>${num(R.validas)} registros válidos</strong>
        = ${num(R.dist)} distribuídos + ${num(R.quar)} em quarentena${R.rep ? ` + ${num(R.rep)} repetidos` : ''}.</div>
      ${leitura.lidas.filter((a) => a.vazias > 1000).map((a) => `<div class="alert warn">A aba <strong>${esc(a.aba)}</strong> tem ${num(a.vazias)} linhas vazias (por exemplo, uma coluna preenchida até o fim da planilha). Elas foram descartadas; corrija a exportação do DBC para a leitura ficar mais rápida.</div>`).join('')}
      ${leitura.lidas.filter((a) => a.semIndicadores).map((a) => `<div class="alert info">A aba <strong>${esc(a.aba)}</strong> não traz as colunas de indicadores do ERP: os valores que já estão no portal foram mantidos.</div>`).join('')}
      ${quarentena.length ? `<details class="alert warn"><summary><strong>Quarentena: ${num(quarentena.length)} registros fora das carteiras</strong></summary>
        <div class="small" style="margin-top:6px">${porMotivo.map(([k, n]) => `${esc(k)}: ${num(n)}`).join('<br>')}</div></details>` : ''}
      ${plano.avisos.length ? `<div class="alert warn"><strong>Atenção:</strong><br>${plano.avisos.slice(0, 10).map(esc).join('<br>')}${plano.avisos.length > 10 ? `<br>… e mais ${plano.avisos.length - 10}` : ''}</div>` : ''}
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor</th><th class="num">Clientes</th><th class="num">Prospects</th><th class="num">Inclusões</th><th class="num">Alterações</th><th class="num">Restauradas</th><th class="num">Convertidas</th><th class="num">Remoções</th></tr></thead><tbody>
        ${plano.resumo.map((x) => `<tr><td>${esc(x.v)}</td><td class="num">${num(x.clientes)}</td><td class="num">${num(x.prospects)}</td><td class="num">${num(x.inc)}</td><td class="num">${num(x.alt)}</td><td class="num">${num(x.rest)}</td><td class="num">${num(x.conv)}</td><td class="num">${x.rem ? `<span class="badge danger">${num(x.rem)}</span>` : 0}</td></tr>`).join('')}
        <tr><td><strong>Total</strong></td><td class="num"><strong>${num(t('clientes'))}</strong></td><td class="num"><strong>${num(t('prospects'))}</strong></td><td class="num"><strong>${num(t('inc'))}</strong></td><td class="num"><strong>${num(t('alt'))}</strong></td><td class="num"><strong>${num(t('rest'))}</strong></td><td class="num"><strong>${num(t('conv'))}</strong></td><td class="num"><strong>${num(t('rem'))}</strong></td></tr>
      </tbody></table></div>
      ${lista('Prospects convertidos em clientes', 'info', plano.converter, ({ r, l }) => `${esc(r.responsavel)} · ${esc(l.nome)} (prospect ${esc(r.dados.codigo || '—')} → cliente ${esc(l.codigo)})`)}
      ${lista('Contas restauradas', 'info', plano.restaurar, ({ r, l }) => `${esc(r.responsavel)} · ${esc(l.tipo)} ${esc(l.codigo)} · ${esc(l.nome)}`)}
      ${lista('Contas que sairão da carteira', 'warn', plano.remover, (r) => `${esc(r.responsavel)} · ${esc(r.dados.tipo || 'Cliente')} ${esc(r.dados.codigo || '—')} · ${esc(r.dados.nome)}${r.dados.status || r.dados.observacao ? ' <span class="badge info">tem status/observação</span>' : ''}`)}
      ${plano.alertas.length ? `<div class="alert danger" style="margin-top:8px"><strong>Remoção em massa</strong><br>${plano.alertas.map(esc).join('<br>')}<br>
        Confira se a planilha está completa (filtro aplicado no ERP, aba faltando).<br>
        <label class="row" style="gap:6px;margin-top:6px"><input type="checkbox" data-ciente> Conferi: a planilha está completa e as remoções estão corretas.</label></div>` : ''}`;
    const ciente = alvo.querySelector('[data-ciente]');
    const pode = () => fecha && plano.resumo.length > 0 && (!plano.alertas.length || ciente.checked);
    if (ciente) ciente.onchange = () => (btnOk.disabled = !pode());
    btnOk.disabled = !pode();
    if (!plano.resumo.length) alvo.insertAdjacentHTML('afterbegin', '<div class="alert danger">Nenhum vendedor da planilha foi associado a um perfil do portal.</div>');
  }

  btnOk.onclick = async () => {
    btnOk.disabled = true;
    const passos = plano.alterar.length + plano.restaurar.length + plano.converter.length + plano.remover.length;
    const progresso = (txt) => (btnOk.textContent = txt);
    try {
      // 1) de-para usado nesta importação (só nomes que não casam sozinhos)
      const novoDepara = { ...depara };
      for (const [n, v] of Object.entries(mapa)) if (norm(n) && resolverNome(n, ctx.perfis) !== v) novoDepara[norm(n)] = v;
      if (JSON.stringify(novoDepara) !== JSON.stringify(depara)) await db.salvarConfig(CHAVE_DEPARA, novoDepara);
      // 2) inclusões em lote
      progresso('Incluindo contas…');
      await db.criarVarios('analise', plano.incluir.map(({ v, l }) => ({ tipo: 'carteira', responsavel: v, visibilidade: 'responsavel', dados: { ...cadastro(l), status: '', observacao: '' } })));
      // 3) alterações, restaurações, conversões e remoções
      const tarefas = [
        ...plano.alterar.map(({ r, l }) => () => db.atualizar(r.id, { dados: { ...r.dados, ...cadastro(l) } })),
        ...plano.restaurar.map(({ r, l }) => () => db.atualizar(r.id, { excluido: false, dados: { ...r.dados, ...cadastro(l) } })),
        ...plano.converter.map(({ r, l }) => () => db.atualizar(r.id, { dados: { ...r.dados, ...cadastro(l), convertidoDe: r.dados.codigo || '' } })),
        ...plano.remover.map((r) => () => db.atualizar(r.id, { excluido: true })),
      ];
      await emLotes(tarefas, (f) => f(), (n) => progresso(`Gravando ${n} de ${passos}…`));
      // 4) indicadores do ERP
      progresso('Gravando indicadores…');
      await db.substituirBase('analise', TIPO_BASE_ERP, 'atual', plano.bases, arquivo?.name || 'Carteira.xlsx');
      // 5) quarentena da última atualização (sem valores), visível para a administração
      await db.substituirBase('analise', TIPO_BASE_QUARENTENA, 'atual', [{ responsavel: ctx.perfil.nome, linhas: quarentena }], arquivo?.name || 'Carteira.xlsx');
      const t = (k) => plano.resumo.reduce((s, x) => s + x[k], 0);
      toast(`Carteira atualizada: ${t('inc')} inclusões, ${t('alt')} alterações, ${t('rest')} restauradas, ${t('conv')} convertidas, ${t('rem')} remoções, ${quarentena.length} em quarentena.`);
      m.fechar();
      redesenhar();
    } catch (e) {
      erro(new Error(`${e?.message || 'Falha ao gravar.'} A atualização parou no meio: rode a mesma planilha de novo, o portal aplica só o que falta.`));
      btnOk.disabled = false; btnOk.textContent = 'Confirmar atualização';
    }
  };
  // Arquivo já escolhido (atualização em lote pela pasta Base de Dados): preenche o campo e lê.
  if (inicial) {
    try { const dt = new DataTransfer(); dt.items.add(inicial); form.arquivo.files = dt.files; } catch { /* navegador sem DataTransfer: o usuário escolhe o arquivo */ }
    if (form.arquivo.files[0]) m.el.querySelector('[data-ler]').click();
  }
  return m;
}

// ------------------------------------------------------------- leitura para as telas
/** Indicadores do ERP por conta: Map(`vendedor|C:codigo` → linha). Vazio para o aprendiz. */
export async function indicadoresERP(ctx) {
  if (ctx.aprendiz) return { mapa: new Map(), atualizado: null };
  const bases = await db.bases('analise', { tipo: TIPO_BASE_ERP, referencia: 'atual' });
  const mapa = new Map();
  for (const b of bases) for (const l of b.linhas || []) mapa.set(`${b.responsavel}|${chaveConta(l)}`, l);
  const ult = bases.map((b) => b).sort((a, b) => String(b.importado_em).localeCompare(String(a.importado_em)))[0];
  const datas = [...mapa.values()].map((l) => l.indicadoresEm).filter(Boolean).sort();
  return { mapa, atualizado: ult ? { em: ult.importado_em, por: ult.importado_por, arquivo: ult.arquivo, indicadoresEm: datas.at(-1) || null } : null };
}

/** Quarentena da última atualização (só para a administração). */
export async function carregarQuarentena(ctx) {
  if (!ctx.admin) return { linhas: [], em: null };
  const b = (await db.bases('analise', { tipo: TIPO_BASE_QUARENTENA, referencia: 'atual' }))[0];
  return { linhas: b?.linhas || [], em: b?.importado_em || null };
}

export function verQuarentena(q) {
  modal({
    titulo: `Quarentena da carteira (${q.linhas.length})`, largo: true,
    corpo: `<p class="muted small">Registros da última atualização que não entraram em nenhuma carteira. Para resolver: cadastre o perfil, corrija o vendedor no DBC ou escolha o perfil na próxima atualização.</p>
      <div class="table-wrap"><table class="tbl"><thead><tr><th>Vendedor no ERP</th><th>Motivo</th><th>Tipo</th><th>Código</th><th>Nome</th></tr></thead><tbody>
      ${q.linhas.map((l) => `<tr><td>${esc(l.vendedorERP || '(vazio)')}</td><td>${esc(l.motivo)}</td><td>${esc(l.tipo)}</td><td>${esc(l.codigo || '—')}</td><td>${esc(l.nome)}</td></tr>`).join('')}
      </tbody></table></div>`,
    rodape: '<button class="btn secondary" data-exp>Exportar</button><button class="btn" data-fechar>Fechar</button>',
  }).el.querySelector('[data-exp]').onclick = () => baixarExcel('Carteira_quarentena.xlsx', { Quarentena: [['Vendedor no ERP', 'Motivo', 'Tipo', 'Código', 'Nome'], ...q.linhas.map((l) => [l.vendedorERP, l.motivo, l.tipo, l.codigo, l.nome])] });
}
export const erpDaConta = (mapa, r) => mapa.get(`${r.responsavel}|${chaveConta({ tipo: r.dados.tipo || 'Cliente', codigo: codigoDe(r.dados.codigo), nome: r.dados.nome })}`) || null;

/** Faixas de inatividade do cliente (dias sem faturar). */
export const FAIXAS = [
  ['ate90', 'Até 90 dias', (d) => d !== null && d <= 90],
  ['91a180', '91 a 180 dias', (d) => d !== null && d > 90 && d <= 180],
  ['181a365', '181 a 365 dias', (d) => d !== null && d > 180 && d <= 365],
  ['mais365', 'Mais de 365 dias', (d) => d !== null && d > 365],
  ['nunca', 'Sem faturamento', (d) => d === null],
];
export const faixaDe = (dias) => FAIXAS.find(([, , f]) => f(dias ?? null))?.[0] || 'nunca';

/** O arquivo trouxe indicadores de faturamento para este cliente? (coluna ausente ≠ sem faturamento) */
export const temIndicadorCliente = (e) => !!e && ('diasSemFat' in e || 'valorUltFat' in e);

/** Resumo do ERP para a célula da tabela. */
export function situacaoERP(r, e) {
  if (!e) return '<span class="muted">—</span>';
  if ((r.dados.tipo || 'Cliente') === 'Prospect') return e.qtOrc ? `${num(e.qtOrc)} orç. · ${brl(e.valorOrc)}` : '<span class="muted">Sem orçamento</span>';
  if (!temIndicadorCliente(e)) return '<span class="muted">Sem dado do ERP</span>';
  if (e.diasSemFat === null || e.diasSemFat === undefined) return '<span class="muted">Sem faturamento</span>';
  const cls = e.diasSemFat > 365 ? 'danger' : e.diasSemFat > 180 ? 'warn' : 'ok';
  return `<span class="badge ${cls}">${num(e.diasSemFat)} dias</span> <span class="small">${brl(e.valorUltFat)}${e.ultimaNF ? ` · NF ${esc(e.ultimaNF)}` : ''}</span>`;
}

/** Exporta a lista exibida para Excel (com indicadores quando o perfil pode vê-los). */
export function exportarCarteira(lista, mapa, comValores, nomeArquivo = 'Carteira_portal.xlsx') {
  const cab = ['Vendedor', 'Tipo', 'Código', 'Nome', 'DDD', 'Telefone', 'Data Cadastro', 'Classificação', 'Status', 'Observação'];
  if (comValores) cab.push('Dias s/ Fat', 'Num Última Nota Fiscal', 'Valor Último Faturamento', 'Restr Cred', 'Qt Orç', 'Valor Orçado');
  const linhas = lista.map(({ r, classif }) => {
    const base = [r.responsavel, r.dados.tipo || 'Cliente', r.dados.codigo || '', r.dados.nome, r.dados.ddd || '', r.dados.telefone || '', r.dados.dataCadastro || '', classif || '', r.dados.status || '', r.dados.observacao || ''];
    if (!comValores) return base;
    const e = erpDaConta(mapa, r) || {};
    return [...base, e.diasSemFat ?? '', e.ultimaNF ?? '', e.valorUltFat ?? '', e.restricao === true ? 'Sim' : e.restricao === false ? 'Não' : '', e.qtOrc ?? '', e.valorOrc ?? ''];
  });
  return baixarExcel(nomeArquivo, { Carteira: [cab, ...linhas] });
}
