/* =====================================================================
   Backend de DEMONSTRAÇÃO: tudo fica no navegador (localStorage +
   IndexedDB para arquivos). Usa as mesmas regras de acesso da produção
   (js/regras.js espelha supabase/schema.sql).
   Todos os usuários de demonstração usam o código "demo".
   ===================================================================== */
import { acessosPadrao } from './catalogo.js';
import { uid } from './util.js';
import { DEMO_INFORME } from './dados-demo.js';
import * as R from './regras.js';

const CHAVE = 'eco-acro-demo-v2';
const SENHA_DEMO = 'demo';

// Equipe do portal v168 (12 perfis). [nome, papel, função, áreas extras, visão ampla]
const PESSOAS = [
  ['Talles Silva', 'admin', 'ASSISTENTE COMERCIAL', [], ['setor']],
  ['Thiago Abreu', 'admin', 'COORDENADOR COMERCIAL', ['gestao'], ['setor']],
  ['Carolina Conceição', 'vendedor', 'EXECUTIVO PL', [], []],
  ['Carlos Oliveira', 'vendedor', 'EXECUTIVO SR', [], []],
  ['Cristiani Ramos', 'vendedor', 'EXECUTIVO SR', ['relatorios'], []],
  ['Rômulo Pestana', 'vendedor', 'VENDEDOR PL', [], []],
  ['Tamara Pereira', 'vendedor', 'EXECUTIVO PL', [], []],
  ['Jonatan Souza', 'vendedor', 'VENDEDOR JR', [], []],
  ['Ana Freitas', 'vendedor', 'ASSISTENTE COMERCIAL', [], []],
  ['Silvio Silva', 'sdr', 'AUXILIAR COMERCIAL', ['sdr'], ['visitas', 'setor']],
  ['Michel Silva', 'aprendiz', 'JOVEM APRENDIZ', [], []],
  ['Mariany Barros', 'aprendiz', 'JOVEM APRENDIZ', [], []],
];

// Responsável pelos dados (mesma marcação de perfis.responsavel_dados no banco).
const RESPONSAVEL_DADOS = 'Talles Silva';

const emailDe = (nome) =>
  nome.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().split(' ').join('.') + '@acrocabo.com.br';

function estadoInicial() {
  const perfis = PESSOAS.map(([nome, papel, funcao, extras, amplo]) => ({
    id: uid(), nome, email: emailDe(nome), papel, funcao, ativo: true, criado_em: new Date().toISOString(), responsavel_dados: nome === RESPONSAVEL_DADOS,
    acessos: [...new Set([...acessosPadrao(papel), ...extras])], amplo,
  }));
  const admin = perfis[0];
  const agora = new Date().toISOString();
  const registros = DEMO_INFORME.map((n) => ({
    id: uid(), modulo: 'informe', dono: admin.id, responsavel: null, visibilidade: 'equipe',
    dados: { ...n, _tipo: 'noticia' }, excluido: false, criado_em: agora, atualizado_em: agora,
  }));
  return { perfis, registros, historico: [], bases: [], config: {}, acessos: [], sessao: null };
}

// ------------------------------------------------------------- arquivos
const IDB = 'eco-acro-demo-arquivos';
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(IDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('arquivos');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbOp(modo, fn) {
  const banco = await idb();
  return new Promise((res, rej) => {
    const tx = banco.transaction('arquivos', modo);
    const req = fn(tx.objectStore('arquivos'));
    tx.oncomplete = () => res(req?.result);
    tx.onerror = () => rej(tx.error);
  });
}

const NEGADO = 'Seu perfil não tem permissão para esta ação.';

export function criarBackend() {
  let st;
  const salvar = () => {
    try { localStorage.setItem(CHAVE, JSON.stringify(st)); }
    catch { throw new Error('O armazenamento de demonstração do navegador está cheio. Limpe os dados de demonstração.'); }
  };
  const eu = () => st.perfis.find((p) => p.id === st.sessao && p.ativo);
  const exigir = () => { const p = eu(); if (!p) throw new Error('Sua sessão expirou. Entre novamente.'); return p; };
  const hist = (r, acao, antes) => {
    if (r.visibilidade === 'privado') return;
    st.historico.unshift({ id: uid(), registro_id: r.id, modulo: r.modulo, acao, antes, depois: acao === 'apagado' ? null : r.dados, motivo: r.dados?._motivo || null, usuario: st.sessao, usuario_nome: eu()?.nome, quando: new Date().toISOString() });
    st.historico = st.historico.slice(0, 3000);
  };
  const clone = (o) => JSON.parse(JSON.stringify(o));

  return {
    demo: true,

    async iniciar() {
      try { st = JSON.parse(localStorage.getItem(CHAVE)); } catch { st = null; }
      if (!st || !st.perfis) { st = estadoInicial(); salvar(); }
      // Demonstrações criadas antes de 11/12/2026: marca o responsável pelos dados.
      if (!st.perfis.some((x) => 'responsavel_dados' in x)) { st.perfis.forEach((x) => (x.responsavel_dados = x.nome === RESPONSAVEL_DADOS)); salvar(); }
    },

    usuariosDemo() { return st.perfis.map((p) => ({ nome: p.nome, email: p.email, papel: p.papel })); },
    async limparDemo() { localStorage.removeItem(CHAVE); indexedDB.deleteDatabase(IDB); },

    async entrar(email, senha) {
      const p = st.perfis.find((x) => x.email === email.trim().toLowerCase());
      if (!p || senha !== SENHA_DEMO) throw new Error('E-mail ou código incorretos. Na demonstração o código é "demo".');
      if (!p.ativo) throw new Error('Seu acesso está desativado. Fale com o administrador.');
      st.sessao = p.id; salvar(); this.logAcesso('login');
      return clone(p);
    },
    async sair() { st.sessao = null; salvar(); },
    async perfilAtual() { const p = eu(); return p ? clone(p) : null; },
    async alterarSenha() { throw new Error('Na demonstração o código é sempre "demo".'); },
    async haAdministrador() { return true; },
    async primeiroAdmin() { throw new Error('Na demonstração os usuários já existem.'); },
    async criarUsuario({ email, nome, papel }) {
      const p = exigir(); if (!R.ehAdmin(p)) throw new Error(NEGADO);
      const e = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('E-mail inválido.');
      if (st.perfis.some((x) => x.email === e)) throw new Error('Já existe um usuário com este e-mail.');
      const novo = { id: uid(), nome: (nome || e.split('@')[0]).trim(), email: e, papel: papel || 'vendedor', funcao: '', ativo: true,
        criado_em: new Date().toISOString(), acessos: acessosPadrao(papel || 'vendedor'), amplo: [] };
      st.perfis.push(novo); salvar(); return novo.id;
    },
    async redefinirCodigo() { throw new Error('Na demonstração o código é sempre "demo".'); },

    async perfis() { exigir(); return clone(st.perfis).sort((a, b) => a.nome.localeCompare(b.nome)); },
    async salvarPerfil(id, campos) {
      const p = exigir(); if (!R.ehAdmin(p)) throw new Error(NEGADO);
      const alvo = st.perfis.find((x) => x.id === id);
      if ('responsavel_dados' in campos && campos.responsavel_dados !== alvo.responsavel_dados) throw new Error('O responsável pelos dados só pode ser alterado pelo SQL Editor do Supabase.');
      for (const a of campos.acessos || []) {
        if (!alvo.acessos.includes(a) && !R.podeConceder(p, a)) throw new Error(`Somente quem já tem a área "${a}" pode concedê-la a outra pessoa.`);
      }
      Object.assign(alvo, campos); salvar(); return clone(alvo);
    },

    async registros(modulo, { tipo, responsavel, excluidos = false } = {}) {
      const p = exigir();
      return clone(st.registros.filter((r) => r.modulo === modulo && (excluidos || !r.excluido)
        && (!tipo || r.dados._tipo === tipo) && (!responsavel || r.responsavel === responsavel) && R.podeVerRegistro(p, r)))
        .sort((a, b) => b.criado_em.localeCompare(a.criado_em));
    },

    async criar(modulo, { tipo, dados = {}, responsavel = null, visibilidade = 'equipe' }) {
      const p = exigir();
      if (!R.podeCriar(p, modulo, { tipo, visibilidade })) throw new Error(NEGADO);
      const agora = new Date().toISOString();
      const r = { id: uid(), modulo, dono: p.id, responsavel, visibilidade, dados: { ...dados, ...(tipo ? { _tipo: tipo } : {}) }, excluido: false, criado_em: agora, atualizado_em: agora };
      st.registros.push(r); hist(r, 'criado', null); salvar();
      return clone(r);
    },

    async criarVarios(modulo, itens) {
      const out = [];
      for (const it of itens) out.push(await this.criar(modulo, it));
      return out;
    },

    async atualizar(id, campos) {
      const p = exigir();
      const r = st.registros.find((x) => x.id === id);
      if (!r || !R.podeVerRegistro(p, r) || !R.podeEditar(p, r)) throw new Error(NEGADO);
      const antes = clone(r.dados);
      const acao = campos.excluido === true && !r.excluido ? 'excluido' : campos.excluido === false && r.excluido ? 'restaurado' : 'alterado';
      const novo = { ...campos };
      delete novo.modulo; delete novo.dono;
      if (!R.ehGestao(p) && r.dono !== p.id) { delete novo.visibilidade; delete novo.responsavel; }
      Object.assign(r, novo, { atualizado_em: new Date().toISOString() });
      hist(r, acao, antes); salvar();
      return clone(r);
    },

    async apagar(id) {
      const p = exigir();
      const i = st.registros.findIndex((x) => x.id === id);
      if (i < 0) return;
      const r = st.registros[i];
      if (!R.podeApagar(p, r)) throw new Error(NEGADO);
      hist(r, 'apagado', clone(r.dados));
      st.registros.splice(i, 1); salvar();
    },

    async historico({ registroId, modulo, tipo, limite = 200 } = {}) {
      const p = exigir();
      return clone(st.historico.filter((h) => (!registroId || h.registro_id === registroId) && (!modulo || h.modulo === modulo)
        && (!tipo || (h.depois || h.antes || {})._tipo === tipo)
        && (st.registros.some((r) => r.id === h.registro_id && R.podeVerRegistro(p, r))
          || (R.restrita(h.modulo) && R.temAcesso(p, h.modulo)) || (h.modulo === 'feedbacks' && R.gerenteFeedback(p))
          || (R.ehGestao(p) && !R.restrita(h.modulo) && !['feedbacks', 'notas'].includes(h.modulo)))).slice(0, limite));
    },

    async bases(modulo, { tipo = 'principal', referencia } = {}) {
      const p = exigir();
      return clone(st.bases.filter((b) => b.modulo === modulo && b.tipo === tipo && (!referencia || b.referencia === referencia) && R.podeVerBase(p, b)));
    },

    async referencias(modulo, tipo = 'principal') {
      return [...new Set((await this.bases(modulo, { tipo })).map((b) => b.referencia))].sort().reverse();
    },

    async substituirBase(modulo, tipo, referencia, grupos, arquivo) {
      const p = exigir(); if (!R.podeGravarBase(p, modulo) || R.baseViaMapa(modulo, tipo)) throw new Error(NEGADO);
      st.bases = st.bases.filter((b) => !(b.modulo === modulo && b.tipo === tipo && b.referencia === referencia));
      for (const g of grupos) st.bases.push({ id: uid(), modulo, tipo, referencia, responsavel: g.responsavel ?? null, linhas: g.linhas, arquivo, importado_por: p.nome, importado_em: new Date().toISOString() });
      salvar();
    },

    // Base de orçamentos (mesma regra da função importar_orcamentos do banco).
    async importarOrcamentos({ grupos, arquivo, resumo }) {
      const p = exigir(); if (!R.ehResponsavelDados(p)) throw new Error('Somente o responsável pelos dados atualiza os orçamentos.');
      if (!grupos?.length) throw new Error('Nada para gravar.');
      const id = uid(), agora = new Date().toISOString();
      const alvo = (b) => b.modulo === 'orcamentos' && b.referencia === 'atual';
      st.importacoes ||= []; st.versoes ||= [];
      st.versoes = st.versoes.filter((v) => v.modulo !== 'orcamentos'); // no navegador cabe só uma versão anterior
      st.versoes.push(...st.bases.filter(alvo).map((b) => ({ ...clone(b), importacao_id: id })));
      st.bases = st.bases.filter((b) => !alvo(b));
      for (const g of grupos) st.bases.push({ id: uid(), modulo: 'orcamentos', tipo: 'principal', referencia: 'atual', responsavel: g.responsavel, linhas: clone(g.linhas), arquivo, importado_por: p.nome, importado_em: agora });
      st.importacoes.unshift({ id, modulo: 'orcamentos', referencia: 'atual', arquivo, hash: null, resumo: { ...(resumo || {}), tipos: ['principal'] }, importado_por: p.nome, importado_em: agora, desfeita_em: null });
      salvar();
      return { id };
    },

    // Importação do Mapaecossistema (mesma regra da função importar_mapa do banco).
    async importarMapa({ referencia, semanal, mensal, arquivo, hash, resumo }) {
      const p = exigir(); if (!R.ehResponsavelDados(p)) throw new Error('Somente o responsável pelos dados atualiza a Análise Mensal.');
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(referencia)) throw new Error('Referência inválida.');
      const tipos = [semanal && 'semanal', mensal && 'mensal'].filter(Boolean);
      if (!tipos.length) throw new Error('Nada para gravar.');
      const nomes = new Set(st.perfis.filter((x) => x.ativo !== false).map((x) => x.nome));
      for (const g of [...(semanal || []), ...(mensal || [])]) if (!nomes.has(g.responsavel)) throw new Error(`Responsável desconhecido: ${g.responsavel}.`);
      const id = uid(), agora = new Date().toISOString();
      const alvo = (b) => b.modulo === 'analise' && b.referencia === referencia && tipos.includes(b.tipo);
      st.importacoes ||= []; st.versoes ||= [];
      st.versoes.push(...st.bases.filter(alvo).map((b) => ({ ...clone(b), importacao_id: id })));
      st.bases = st.bases.filter((b) => !alvo(b));
      for (const [tipo, grupos] of [['semanal', semanal], ['mensal', mensal]]) {
        for (const g of grupos || []) st.bases.push({ id: uid(), modulo: 'analise', tipo, referencia, responsavel: g.responsavel, linhas: clone(g.linhas), arquivo, importado_por: p.nome, importado_em: agora });
      }
      st.importacoes.unshift({ id, modulo: 'analise', referencia, arquivo, hash, resumo: { ...(resumo || {}), tipos }, importado_por: p.nome, importado_em: agora, desfeita_em: null, desfeita_por: null });
      salvar();
      return { atomico: true, id };
    },

    async importacoes(modulo, { referencia, limite = 10 } = {}) {
      const p = exigir(); if (!R.podeGravarBase(p, modulo) && !R.ehResponsavelDados(p)) return [];
      return clone((st.importacoes || []).filter((i) => i.modulo === modulo && (!referencia || i.referencia === referencia)).slice(0, limite));
    },

    async restaurarImportacao(id) {
      const p = exigir(); if (!R.ehResponsavelDados(p)) throw new Error('Somente o responsável pelos dados desfaz importações da Análise Mensal.');
      const imp = (st.importacoes || []).find((i) => i.id === id);
      if (!imp) throw new Error('Importação não encontrada.');
      if (imp.desfeita_em) throw new Error('Esta importação já foi desfeita.');
      const ultima = st.importacoes.find((i) => i.modulo === imp.modulo && i.referencia === imp.referencia && !i.desfeita_em);
      if (ultima !== imp) throw new Error('Só a última importação deste mês pode ser desfeita.');
      const tipos = imp.resumo?.tipos || ['semanal', 'mensal'];
      st.bases = st.bases.filter((b) => !(b.modulo === imp.modulo && b.referencia === imp.referencia && tipos.includes(b.tipo)));
      for (const v of st.versoes.filter((x) => x.importacao_id === id)) { const { importacao_id, ...b } = v; st.bases.push({ ...clone(b), id: uid() }); }
      imp.desfeita_em = new Date().toISOString(); imp.desfeita_por = p.nome;
      salvar();
    },

    async enviarArquivo(bucket, caminho, arquivo) {
      exigir();
      if (arquivo.size > 8 * 1024 * 1024) throw new Error('Na demonstração, envie arquivos de até 8 MB.');
      const chave = `${bucket}/${caminho}`;
      const existe = await idbOp('readonly', (s) => s.get(chave));
      if (existe) throw new Error('Já existe um arquivo com esse nome neste local.');
      await idbOp('readwrite', (s) => s.put(arquivo, chave));
      return caminho;
    },
    async urlArquivo(bucket, caminho) {
      const blob = await idbOp('readonly', (s) => s.get(`${bucket}/${caminho}`));
      if (!blob) throw new Error('Arquivo não encontrado.');
      return URL.createObjectURL(blob);
    },
    async removerArquivo(bucket, caminho) { await idbOp('readwrite', (s) => s.delete(`${bucket}/${caminho}`)); },

    async config(chave) { exigir(); return st.config[chave] ?? null; },
    async salvarConfig(chave, valor) {
      const p = exigir();
      if (!(R.ehAdmin(p) || (chave === 'proposta_modelo' && R.temAcesso(p, 'proposta')))) throw new Error(NEGADO);
      st.config[chave] = valor; salvar();
    },

    async logAcesso(area) {
      const p = eu(); if (!p) return;
      const limite = Date.now() - 35 * 864e5;
      st.acessos = [{ id: uid(), usuario: p.id, nome: p.nome, area, quando: new Date().toISOString() }, ...st.acessos.filter((a) => Date.parse(a.quando) > limite)].slice(0, 2000);
      salvar();
    },
    async acessos(limite = 300) { const p = exigir(); if (!R.ehAdmin(p)) return []; return clone(st.acessos.slice(0, limite)); },
  };
}
