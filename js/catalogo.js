/* =====================================================================
   Catálogo de áreas (módulos) do portal e perfis de acesso.
   - "id" é a chave gravada no campo perfis.acessos do banco.
   - "papeis" define quem recebe a área por padrão ao criar um perfil.
     O administrador pode ajustar as áreas de cada pessoa individualmente
     em Administração → Usuários e acessos.
   ===================================================================== */

const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export const ICONES = {
  inicio: svg('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  informe: svg('<path d="M4 4h13v16H6a2 2 0 0 1-2-2z"/><path d="M17 8h3v10a2 2 0 0 1-2 2"/><path d="M8 8h5M8 12h5M8 16h3"/>'),
  visitas: svg('<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>'),
  proposta: svg('<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>'),
  diligenciamento: svg('<rect x="3" y="7" width="13" height="10" rx="1"/><path d="M16 10h3l2 3v4h-5"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'),
  estoque: svg('<path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
  analise: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  relatorios: svg('<path d="M4 19h16M6 16V9M10 16V5M14 16v-4M18 16V8"/>'),
  sdr: svg('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
  documentos: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  notas: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  tarefas: svg('<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'),
  orcamentos: svg('<path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'),
  gestao: svg('<circle cx="12" cy="7" r="3"/><circle cx="5" cy="17" r="2.5"/><circle cx="19" cy="17" r="2.5"/><path d="M12 10v3M12 13l-6 2M12 13l6 2"/>'),
  feedbacks: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  admin: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  sair: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  menu: svg('<path d="M3 6h18M3 12h18M3 18h18"/>'),
  dados: svg('<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>'),
  upload: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>'),
  download: svg('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
  mais: svg('<path d="M12 5v14M5 12h14"/>'),
  editar: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  lixo: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
  externo: svg('<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>'),
};

/** Papéis (perfis) do portal. */
export const PAPEIS = {
  admin: 'Administrador',
  gestor: 'Gestão comercial',
  vendedor: 'Vendedor / Executivo',
  sdr: 'SDR / Prospecção',
  assistente: 'Assistente / Auxiliar comercial',
  diligenciamento: 'Diligenciamento',
  aprendiz: 'Jovem Aprendiz',
  tecnico: 'Área técnica',
};

/** Papéis que enxergam e editam tudo das equipes (exceto notas privadas). */
export const PAPEIS_GESTAO = ['admin', 'gestor'];

/** Áreas do portal. "grupo" organiza o menu lateral.
 *  restrita: true → só entra quem tem a área liberada explicitamente
 *  (o administrador não tem acesso automático). Regra do portal v168. */
const TODOS = ['admin', 'gestor', 'vendedor', 'sdr', 'assistente', 'aprendiz', 'tecnico'];
/** Papel "Diligenciamento" (15/12/2026): só as áreas do dia a dia do diligenciador.
 *  A área Diligenciamento também dá acesso ao portal de Diligenciamento. */
const COM_DILIG = [...TODOS, 'diligenciamento'];
export const AREAS = [
  { id: 'informe', titulo: 'Informe ACRO', grupo: 'Mercado', descricao: 'Notícias e oportunidades do mercado offshore em giro automático.', papeis: COM_DILIG },
  { id: 'analise', titulo: 'Análise Mensal', grupo: 'Resultados', descricao: 'Faturamento, metas, Ritmo Comercial, carteira de clientes e planos de ação 5W2H.', papeis: ['admin', 'gestor', 'vendedor', 'sdr', 'assistente', 'aprendiz'] },
  { id: 'orcamentos', titulo: 'Orçamentos reprovados', grupo: 'Resultados', descricao: 'Valores cotados, motivos de reprovação e oportunidades da carteira.', papeis: ['admin', 'gestor', 'vendedor', 'sdr', 'assistente'] },
  { id: 'relatorios', titulo: 'Relatórios', grupo: 'Resultados', descricao: 'Faturamento da GRAN SERVICE por período, produto e composição fiscal.', papeis: [], restrita: true },
  { id: 'visitas', titulo: 'Relatório de Visitas', grupo: 'Rotina comercial', descricao: 'Histórico dos relatórios de visita e acesso ao formulário.', papeis: TODOS.filter((p) => p !== 'tecnico') },
  { id: 'proposta', titulo: 'Ficha Técnica / Proposta', grupo: 'Rotina comercial', descricao: 'Gere a Proposta Técnica padronizada em Word ou PDF e consulte a biblioteca.', papeis: TODOS },
  { id: 'diligenciamento', titulo: 'Diligenciamento', grupo: 'Rotina comercial', descricao: 'Acompanhe PV, cliente e datas de início, entrega prevista e finalização.', papeis: COM_DILIG.filter((p) => p !== 'tecnico') },
  { id: 'estoque', titulo: 'Estoque', grupo: 'Rotina comercial', descricao: 'Código, descrição e saldo disponível com rolagem automática.', papeis: COM_DILIG },
  { id: 'sdr', titulo: 'Gestão SDR', grupo: 'Rotina comercial', descricao: 'Empresas, contatos, retornos e histórico de prospecção.', papeis: [], restrita: true },
  { id: 'documentos', titulo: 'Documentação de Clientes', grupo: 'Arquivos', descricao: 'Base compartilhada de documentos de clientes da equipe.', papeis: COM_DILIG },
  { id: 'notas', titulo: 'Notas', grupo: 'Arquivos', descricao: 'Espaço individual e privado: só você vê suas anotações e anexos.', papeis: COM_DILIG },
  { id: 'tarefas', titulo: 'Checklist de Tarefas', grupo: 'Equipe', descricao: 'Planner de rotina dos Jovens Aprendizes e tarefas atribuídas.', papeis: COM_DILIG },
  { id: 'feedbacks', titulo: 'Feedbacks', grupo: 'Equipe', descricao: 'Registros de desenvolvimento compartilhados pela gestão.', papeis: ['admin', 'gestor', 'vendedor', 'sdr', 'assistente', 'tecnico', 'diligenciamento'] },
  { id: 'gestao', titulo: 'Painel de Gestão', grupo: 'Equipe', descricao: 'Estrutura, atividades, iniciativas, treinamentos, feedbacks e plano de carreira.', papeis: [], restrita: true },
  // Exclusiva do responsável pelos dados (perfis.responsavel_dados): não é concedida pela Administração.
  { id: 'dados', titulo: 'Atualização de Dados', grupo: 'Sistema', descricao: 'Envio do Mapaecossistema e atualização da Análise Mensal de cada vendedor.', papeis: [], exclusiva: true },
  { id: 'admin', titulo: 'Administração', grupo: 'Sistema', descricao: 'Usuários, acessos, importações e configurações.', papeis: ['admin'] },
];

export const areaPorId = (id) => AREAS.find((a) => a.id === id);
export const AREAS_RESTRITAS = AREAS.filter((a) => a.restrita).map((a) => a.id);
/** Áreas que a Administração pode liberar (as exclusivas dependem de marcação no banco). */
export const AREAS_CONCEDIVEIS = AREAS.filter((a) => !a.exclusiva);

/** Áreas que um papel recebe por padrão (nunca inclui áreas restritas). */
export const acessosPadrao = (papel) => AREAS.filter((a) => a.papeis.includes(papel)).map((a) => a.id);

/** Chaves de "visão ampla": ver dados de todos em uma área específica. */
export const VISOES_AMPLAS = [
  ['visitas', 'Relatório de Visitas — todas as visitas'],
  ['setor', 'Consolidado do setor (Ritmo Comercial)'],
  ['diligenciamento', 'Diligenciamento — todos os pedidos'],
  ['orcamentos', 'Orçamentos reprovados — todos os vendedores'],
];
