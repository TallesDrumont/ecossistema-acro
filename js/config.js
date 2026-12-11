/* =====================================================================
   CONFIGURAÇÃO DO PORTAL
   ---------------------------------------------------------------------
   1. Crie o projeto gratuito no Supabase (passo a passo em docs/PUBLICACAO.md).
   2. Cole aqui a "Project URL" e a chave "anon public" (Settings → API).
      A chave anon é pública por natureza: quem protege os dados são as
      regras de acesso (RLS) criadas pelo arquivo supabase/schema.sql.
   3. NUNCA cole aqui a chave "service_role".

   Com os dois campos vazios o portal abre em MODO DEMONSTRAÇÃO:
   os dados ficam só no navegador de quem está testando.
   ===================================================================== */
export const CONFIG = {
  SUPABASE_URL: 'https://qmqgahurngqotgxaeiso.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFtcWdhaHVybmdxb3RneGFlaXNvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY2NTYzODMsImV4cCI6MjExMjIzMjM4M30.HR1Ty8wn2enBzPyg3FKk9hyA1bbT_aanBbpjkGhRQRE',

  NOME_PORTAL: 'Ecossistema ACRO RJ · Comercial',
  FILIAL: 'Gerência Comercial RJ',

  // Formulário externo de visitas (o portal apenas registra a abertura).
  LINK_FORMULARIO_VISITAS:
    'https://docs.google.com/forms/d/e/1FAIpQLSfoDCZI4Mrl16s6hWekZyuKoZcbAOjKT9DeQeEx6SLzMtvZ2w/viewform?usp=sharing',

  // Estoque: quantidade abaixo deste valor aparece como "estoque baixo".
  ESTOQUE_BAIXO: 10,

  // Informe ACRO: segundos de exibição de cada notícia no giro automático.
  GIRO_INFORME_SEGUNDOS: 13,

  // Status usados na carteira de clientes (Análise Mensal) e na Gestão SDR.
  STATUS_CARTEIRA: ['Stand-by', 'Prospecção', 'Contato realizado', 'Negociando', 'Faturando'],
  CLASSIFICACOES: ['A', 'B', 'C', 'D'],

  // Assinatura padrão da Proposta Técnica (pode ser alterada em Administração → Configurações).
  ASSINATURA_PROPOSTA: { nome: 'Sérgio Castanheira', cargo: 'ENGENHEIRO DE PRODUÇÃO' },

  // Nomes alternativos usados nas planilhas → nome do perfil no portal.
  // As comparações ignoram acentos e maiúsculas/minúsculas.
  // Inclui os apelidos que o portal v168 já reconhecia (lib/visit-import.ts).
  APELIDOS: {
    'Talles Drumont': 'Talles Silva',
    'Carolina Carneiro': 'Carolina Conceição', 'Carolina': 'Carolina Conceição', 'Carol': 'Carolina Conceição',
    // No portal publicado o perfil é "Romulo Silva", o mesmo nome do DBC (ERP) — confirmado em 10/12/2026.
    'Romulo Batista': 'Romulo Silva', 'Romulo': 'Romulo Silva', 'Rômulo Pestana': 'Romulo Silva',
    'Cristiani Ramons': 'Cristiani Ramos', 'Cristiani': 'Cristiani Ramos', 'Cris': 'Cristiani Ramos',
    'Carlos': 'Carlos Oliveira', 'Jonatan': 'Jonatan Souza', 'Tamara': 'Tamara Pereira',
    'Thiago': 'Thiago Abreu', 'Ana': 'Ana Freitas',
    'Janilson Marques': 'Janailson Marques', 'Thais Dordnones': 'Thais Dordenones',
  },

  // Carteira (planilha do DBC): vendedores cujas linhas são excluídas por regra —
  // não entram em carteira, não aparecem na quarentena; só contam na conferência dos totais.
  // Decisão do Talles em 10/12/2026.
  CARTEIRA_VENDEDORES_EXCLUIDOS: ['Thais Dordenones'],

  // Visitas compartilhadas com toda a equipe (vendedores de fora do portal), como no v168.
  VISITAS_COMPARTILHADAS: ['Janailson Marques', 'Thais Dordenones'],

  // Perfil que representa o consolidado do setor na Análise Mensal.
  CONSOLIDADO_SETOR: 'Thiago Abreu',

  // Acumulado e meta trimestrais só valem a partir deste mês (decisão do Talles em 11/12/2026).
  TRIMESTRE_INICIO: '2027-01',

  // Limites de arquivos (MB).
  LIMITE_DOCUMENTO_MB: 20,
  LIMITE_ANEXO_NOTA_MB: 10,
  LIMITE_EXCEL_MB: 20,
};
