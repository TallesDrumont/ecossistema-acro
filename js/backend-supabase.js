/* =====================================================================
   Backend de produção: Supabase (plano gratuito).
   A segurança é garantida no banco pelas regras RLS de supabase/schema.sql;
   este arquivo só traduz as chamadas do portal.
   ===================================================================== */
import { createClient } from '../assets/vendor/sb.min.js'; // supabase-js 2.45.4 (MIT), empacotada localmente
import { CONFIG } from './config.js';

const PAGINA = 1000; // limite por consulta do Supabase

export function criarBackend() {
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  let perfil = null;

  const falha = (error, msg) => {
    if (!error) return;
    console.error(error);
    if (/JWT|session|not authenticated/i.test(error.message)) throw new Error('Sua sessão expirou. Entre novamente.');
    if (/row-level security|permission denied/i.test(error.message)) throw new Error('Seu perfil não tem permissão para esta ação.');
    throw new Error(msg || error.message);
  };

  async function carregarPerfil() {
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return (perfil = null);
    const { data, error } = await sb.from('perfis').select('*').eq('id', user.id).maybeSingle();
    falha(error, 'Não foi possível carregar seu perfil.');
    if (!data) throw new Error('Seu usuário ainda não tem perfil no portal. Fale com o administrador.');
    if (!data.ativo) { await sb.auth.signOut(); throw new Error('Seu acesso está desativado. Fale com o administrador.'); }
    return (perfil = data);
  }

  /** Busca todas as páginas de uma consulta. */
  async function tudo(construir) {
    const out = [];
    for (let de = 0; ; de += PAGINA) {
      const { data, error } = await construir().range(de, de + PAGINA - 1);
      falha(error);
      out.push(...data);
      if (data.length < PAGINA) break;
    }
    return out;
  }

  return {
    demo: false,

    async iniciar() {},

    async entrar(email, senha) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: senha });
      if (error) throw new Error(/invalid/i.test(error.message) ? 'E-mail ou código incorretos.' : error.message);
      const p = await carregarPerfil();
      this.logAcesso('login');
      return p;
    },

    async sair() { await sb.auth.signOut(); perfil = null; },

    async perfilAtual() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return null;
      try { return await carregarPerfil(); } catch { return null; }
    },

    // ---- Usuários e códigos (funções do banco; seção 10 de schema.sql) ----
    async alterarSenha(nova) {
      const { error } = await sb.rpc('alterar_meu_codigo', { p_codigo: nova });
      falha(error);
    },

    /** Já existe algum administrador? (decide se mostra o "Primeiro acesso"). */
    async haAdministrador() {
      const { data, error } = await sb.rpc('ha_administrador');
      falha(error, 'Não foi possível consultar o portal.');
      return data === true;
    },

    /** Primeiro acesso: cria o primeiro administrador (só Talles ou Thiago) e entra. */
    async primeiroAdmin(email, codigo) {
      const { error } = await sb.rpc('configurar_primeiro_admin', { p_email: email, p_codigo: codigo });
      falha(error);
      return this.entrar(email, codigo);
    },

    async criarUsuario({ email, codigo, nome, papel }) {
      const { data, error } = await sb.rpc('admin_criar_usuario', { p_email: email, p_codigo: codigo, p_nome: nome || '', p_papel: papel || 'vendedor' });
      falha(error);
      return data;
    },

    async redefinirCodigo(id, codigo) {
      const { error } = await sb.rpc('admin_redefinir_codigo', { p_usuario: id, p_codigo: codigo });
      falha(error);
    },

    async perfis() {
      const { data, error } = await sb.from('perfis').select('*').order('nome');
      falha(error);
      return data;
    },

    async salvarPerfil(id, campos) {
      const { data, error } = await sb.from('perfis').update(campos).eq('id', id).select().single();
      falha(error, 'Não foi possível salvar o perfil.');
      return data;
    },

    async registros(modulo, { tipo, responsavel, excluidos = false } = {}) {
      return tudo(() => {
        let q = sb.from('registros').select('*').eq('modulo', modulo).order('criado_em', { ascending: false });
        if (!excluidos) q = q.eq('excluido', false);
        if (tipo) q = q.eq('dados->>_tipo', tipo);
        if (responsavel) q = q.eq('responsavel', responsavel);
        return q;
      });
    },

    async criar(modulo, { tipo, dados = {}, responsavel = null, visibilidade = 'equipe' }) {
      const linha = { modulo, responsavel, visibilidade, dados: { ...dados, ...(tipo ? { _tipo: tipo } : {}) }, dono: perfil.id };
      const { data, error } = await sb.from('registros').insert(linha).select().single();
      falha(error, 'Não foi possível salvar o registro.');
      return data;
    },

    async criarVarios(modulo, itens) {
      const out = [];
      for (let i = 0; i < itens.length; i += 500) {
        const lote = itens.slice(i, i + 500).map((it) => ({
          modulo, responsavel: it.responsavel ?? null, visibilidade: it.visibilidade || 'equipe',
          dados: { ...(it.dados || {}), ...(it.tipo ? { _tipo: it.tipo } : {}) }, dono: perfil.id,
        }));
        const { data, error } = await sb.from('registros').insert(lote).select();
        falha(error, 'Não foi possível gravar os registros.');
        out.push(...data);
      }
      return out;
    },

    async atualizar(id, campos) {
      const { data, error } = await sb.from('registros').update(campos).eq('id', id).select().single();
      falha(error, 'Não foi possível salvar a alteração.');
      return data;
    },

    async apagar(id) {
      const { error } = await sb.from('registros').delete().eq('id', id);
      falha(error, 'Não foi possível excluir.');
    },

    async historico({ registroId, modulo, tipo, limite = 200 } = {}) {
      let q = sb.from('historico').select('*').order('quando', { ascending: false }).limit(limite);
      if (registroId) q = q.eq('registro_id', registroId);
      if (modulo) q = q.eq('modulo', modulo);
      if (tipo) q = q.or(`depois->>_tipo.eq.${tipo},antes->>_tipo.eq.${tipo}`);
      const { data, error } = await q;
      falha(error);
      return data;
    },

    async bases(modulo, { tipo = 'principal', referencia } = {}) {
      return tudo(() => {
        let q = sb.from('bases').select('*').eq('modulo', modulo).eq('tipo', tipo).order('referencia', { ascending: false });
        if (referencia) q = q.eq('referencia', referencia);
        return q;
      });
    },

    async referencias(modulo, tipo = 'principal') {
      const linhas = await tudo(() => sb.from('bases').select('referencia').eq('modulo', modulo).eq('tipo', tipo));
      return [...new Set(linhas.map((l) => l.referencia))].sort().reverse();
    },

    async substituirBase(modulo, tipo, referencia, grupos, arquivo) {
      const { error: e1 } = await sb.from('bases').delete().eq('modulo', modulo).eq('tipo', tipo).eq('referencia', referencia);
      falha(e1, 'Não foi possível substituir a base anterior.');
      const linhas = grupos.map((g) => ({ modulo, tipo, referencia, responsavel: g.responsavel ?? null, linhas: g.linhas, arquivo, importado_por: perfil.nome }));
      for (let i = 0; i < linhas.length; i += 50) {
        const { error } = await sb.from('bases').insert(linhas.slice(i, i + 50));
        falha(error, 'Não foi possível gravar a base importada.');
      }
    },

    /** Base de orçamentos, "tudo ou nada" (função importar_orcamentos no banco; só o responsável pelos dados). */
    async importarOrcamentos({ grupos, arquivo, resumo }) {
      const { data, error } = await sb.rpc('importar_orcamentos', { p_grupos: grupos, p_arquivo: arquivo || null, p_resumo: resumo || {} });
      if (error && (error.code === 'PGRST202' || /could not find|does not exist|não existe/i.test(error.message || ''))) {
        throw new Error('Atualização indisponível: rode no Supabase o SQL "atualizacao-2026-12-16-orcamentos.sql".');
      }
      falha(error, `Não foi possível gravar os orçamentos. ${error?.message || ''}`.trim());
      return { id: data };
    },

    /**
     * Importação do Mapaecossistema de um mês, "tudo ou nada" (função importar_mapa no banco):
     * valida de novo no servidor, guarda a versão anterior e registra a auditoria.
     * Sem a função instalada, grava do jeito antigo (não atômico) e devolve atomico: false.
     */
    async importarMapa({ referencia, semanal, mensal, arquivo, hash, resumo }) {
      const { data, error } = await sb.rpc('importar_mapa', {
        p_referencia: referencia, p_semanal: semanal || null, p_mensal: mensal || null, p_arquivo: arquivo || null, p_hash: hash || null, p_resumo: resumo || {},
      });
      // Sem caminho alternativo: a Análise Mensal só é gravada pela função do banco
      // (validação, "tudo ou nada", versão anterior, auditoria e responsável pelos dados).
      if (error && (error.code === 'PGRST202' || /importar_mapa/i.test(error.message || '') && /(could not find|does not exist|não existe)/i.test(error.message || ''))) {
        throw new Error('Atualização indisponível: rode no Supabase o SQL "atualizacao-2026-12-11-analise-mensal.sql".');
      }
      falha(error, `Não foi possível gravar a atualização da Análise Mensal. ${error?.message || ''}`.trim());
      return { atomico: true, id: data };
    },

    /** Últimas importações registradas (auditoria). Sem a tabela no banco, devolve lista vazia. */
    async importacoes(modulo, { referencia, limite = 10 } = {}) {
      let q = sb.from('importacoes').select('*').eq('modulo', modulo).order('importado_em', { ascending: false }).limit(limite);
      if (referencia) q = q.eq('referencia', referencia);
      const { data, error } = await q;
      return error ? [] : data;
    },

    /** Desfaz a última importação de um mês (função restaurar_importacao no banco). */
    async restaurarImportacao(id) {
      const { error } = await sb.rpc('restaurar_importacao', { p_id: id });
      falha(error, `Não foi possível desfazer a importação. ${error?.message || ''}`.trim());
    },

    async enviarArquivo(bucket, caminho, arquivo) {
      const { error } = await sb.storage.from(bucket).upload(caminho, arquivo, { upsert: false, contentType: arquivo.type || undefined });
      if (error && /exists/i.test(error.message)) throw new Error('Já existe um arquivo com esse nome neste local.');
      falha(error, 'Não foi possível enviar o arquivo.');
      return caminho;
    },

    async urlArquivo(bucket, caminho) {
      const { data, error } = await sb.storage.from(bucket).createSignedUrl(caminho, 600);
      falha(error, 'Não foi possível abrir o arquivo.');
      return data.signedUrl;
    },

    async removerArquivo(bucket, caminho) {
      const { error } = await sb.storage.from(bucket).remove([caminho]);
      falha(error, 'Não foi possível remover o arquivo.');
    },

    async config(chave) {
      const { data } = await sb.from('config').select('valor').eq('chave', chave).maybeSingle();
      return data?.valor ?? null;
    },

    async salvarConfig(chave, valor) {
      const { error } = await sb.from('config').upsert({ chave, valor, atualizado_em: new Date().toISOString() });
      falha(error, 'Não foi possível salvar a configuração.');
    },

    async logAcesso(area) {
      if (!perfil) return;
      sb.from('acessos_log').insert({ usuario: perfil.id, nome: perfil.nome, area }).then(() => {});
    },

    async acessos(limite = 300) {
      const { data, error } = await sb.from('acessos_log').select('*').order('quando', { ascending: false }).limit(limite);
      falha(error);
      return data;
    },
  };
}
