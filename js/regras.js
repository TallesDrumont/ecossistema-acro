/* =====================================================================
   Regras de acesso em JavaScript — espelho fiel de supabase/schema.sql.
   Usadas pelo modo demonstração e pela tela (para esconder botões).
   Em produção, quem garante a segurança é o banco (RLS).
   ===================================================================== */
import { AREAS_RESTRITAS } from './catalogo.js';
import { CONFIG } from './config.js';

export const restrita = (area) => AREAS_RESTRITAS.includes(area);
export const ehGestao = (p) => !!p && p.ativo !== false && ['admin', 'gestor'].includes(p.papel);
export const ehAdmin = (p) => !!p && p.ativo !== false && p.papel === 'admin';
export const ehAprendiz = (p) => p?.papel === 'aprendiz';

/** Entra na área? Admin entra em tudo, exceto nas áreas restritas e em Notas e
 *  Feedbacks, que precisam estar liberadas no próprio perfil. */
export const temAcesso = (p, area) => (area === 'dados' ? ehResponsavelDados(p) : !!p && p.ativo !== false && ((p.acessos || []).includes(area)
  || (p.papel === 'admin' && !restrita(area) && !['notas', 'feedbacks'].includes(area))));

/** Vê os dados de todos os vendedores na área? */
export const veTudo = (p, area) => (restrita(area) ? temAcesso(p, area) : ehGestao(p) || (p?.amplo || []).includes(area));

/** Gestor de feedbacks = quem tem a área Gestão (Thiago). */
export const gerenteFeedback = (p) => temAcesso(p, 'gestao');

export function podeVerRegistro(p, r) {
  if (r.visibilidade === 'privado') return r.dono === p.id;
  if (r.modulo === 'feedbacks') return gerenteFeedback(p) || r.responsavel === p.nome;
  if (restrita(r.modulo)) return temAcesso(p, r.modulo);
  if (r.modulo === 'analise' && ehAprendiz(p) && ['carteira', 'plano'].includes(r.dados?._tipo)) return true;
  return temAcesso(p, r.modulo) && (veTudo(p, r.modulo) || r.dono === p.id || r.visibilidade === 'equipe'
    || (r.visibilidade === 'responsavel' && r.responsavel === p.nome));
}

export function podeCriar(p, modulo, { tipo, visibilidade }) {
  if (visibilidade !== 'privado' && !temAcesso(p, modulo)) return false;
  if (modulo === 'feedbacks' && !gerenteFeedback(p)) return false;
  if (modulo === 'informe' && !ehGestao(p)) return false;
  if (modulo === 'analise' && tipo === 'carteira' && !ehGestao(p)) return false;
  return true;
}

export function podeEditar(p, r) {
  if (r.visibilidade === 'privado') return r.dono === p.id;
  if (r.modulo === 'feedbacks') return gerenteFeedback(p);
  if (restrita(r.modulo)) return temAcesso(p, r.modulo);
  if (r.modulo === 'analise' && ehAprendiz(p)) return r.dados?._tipo === 'plano';
  return ehGestao(p) || r.dono === p.id
    || (temAcesso(p, r.modulo) && r.visibilidade === 'equipe' && r.modulo === 'documentos')
    || (temAcesso(p, r.modulo) && r.visibilidade === 'responsavel' && r.responsavel === p.nome);
}

export const podeApagar = (p, r) => r.dono === p.id || (restrita(r.modulo) && temAcesso(p, r.modulo))
  || (ehAdmin(p) && !restrita(r.modulo) && !['feedbacks', 'notas'].includes(r.modulo));

export const podeGravarBase = (p, area) => (restrita(area) ? temAcesso(p, area) : ehGestao(p));

/** Responsável pelos dados (Talles Silva): único perfil que atualiza a Análise Mensal
 *  pelo Mapaecossistema. Marcado no banco (perfis.responsavel_dados), só pelo SQL Editor. */
export const ehResponsavelDados = (p) => !!p && p.ativo !== false && p.responsavel_dados === true;
/** Ritmo semanal e indicadores mensais: gravados só pela importação do Mapaecossistema. */
export const baseViaMapa = (modulo, tipo) => (modulo === 'analise' && ['semanal', 'mensal'].includes(tipo)) || modulo === 'orcamentos';
/** Nome(s) de quem atualiza os dados, para as mensagens. */
export const nomesResponsavelDados = (perfis) => (perfis || []).filter(ehResponsavelDados).map((p) => p.nome).join(' / ') || 'o responsável pelos dados';

export const podeVerBase = (p, b) => temAcesso(p, b.modulo) && (veTudo(p, b.modulo) || !b.responsavel || b.responsavel === p.nome
  || (b.modulo === 'analise' && b.responsavel === CONFIG.CONSOLIDADO_SETOR && (p.amplo || []).includes('setor')));

/** Pode conceder a área a alguém? Áreas restritas só por quem já as tem. */
export const podeConceder = (p, area) => !restrita(area) || temAcesso(p, area);
