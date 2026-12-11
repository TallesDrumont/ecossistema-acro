/* =====================================================================
   Camada de dados única do portal.
   Escolhe automaticamente:
     • Supabase (produção)  → quando js/config.js tem URL e chave anon;
     • Local (demonstração) → caso contrário, dados só no navegador.
   As áreas do portal usam apenas as funções exportadas aqui, então a
   troca de backend não exige mudar nenhuma tela.
   ===================================================================== */
import { CONFIG } from './config.js';

let backend = null;

export async function iniciarBackend() {
  const usarSupabase = Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);
  const mod = usarSupabase ? await import('./backend-supabase.js') : await import('./backend-local.js');
  backend = mod.criarBackend();
  await backend.iniciar();
  return backend;
}

/** Acesso às funções do backend: db.registros(...), db.criar(...), etc. */
export const db = new Proxy({}, {
  get(_, nome) {
    if (nome === 'demo') return backend?.demo ?? true;
    return (...args) => {
      if (!backend) throw new Error('Backend não iniciado.');
      if (typeof backend[nome] !== 'function') throw new Error(`Operação indisponível: ${String(nome)}`);
      return backend[nome](...args);
    };
  },
});

/* ---------------------------------------------------------------------
   Contrato que os dois backends implementam (referência):

   iniciar()                                   → void
   entrar(email, senha)                        → perfil
   sair()                                      → void
   perfilAtual()                               → perfil | null
   alterarSenha(nova)                          → void
   perfis()                                    → perfil[]
   salvarPerfil(id, campos)                    → perfil
   registros(modulo, {tipo, responsavel, excluidos}) → registro[]
   criar(modulo, {tipo, dados, responsavel, visibilidade}) → registro
   criarVarios(modulo, itens[])                → registro[]
   atualizar(id, {dados, responsavel, excluido}) → registro
   apagar(id)                                  → void
   historico({registroId} | {modulo, tipo, limite}) → evento[]
   bases(modulo, {tipo, referencia})           → base[]  (cada base tem .linhas)
   referencias(modulo, tipo)                   → string[]
   substituirBase(modulo, tipo, referencia, grupos[{responsavel, linhas}], arquivo) → void
   importarMapa({referencia, semanal, mensal, arquivo, hash, resumo}) → {atomico, id} (só o responsável pelos dados)
   importacoes(modulo, {referencia, limite}) → importação[] (auditoria)
   restaurarImportacao(id)                     → void (desfaz a última importação do mês)
   enviarArquivo(bucket, caminho, arquivo)     → caminho
   urlArquivo(bucket, caminho)                 → url temporária
   removerArquivo(bucket, caminho)             → void
   config(chave) / salvarConfig(chave, valor)
   logAcesso(area) / acessos(limite)

   registro = { id, modulo, dono, responsavel, visibilidade, dados,
                excluido, criado_em, atualizado_em }
   O subtipo de cada registro fica em dados._tipo.
   --------------------------------------------------------------------- */
