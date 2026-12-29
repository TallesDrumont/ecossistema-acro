/* =====================================================================
   FICHA TÉCNICA SIMPLIFICADA → PROPOSTA TÉCNICA (Word e PDF)
   Porte do portal v168:
   • Campos, materiais e opções idênticos (lib/technical-proposal.ts).
   • O Word é gerado preenchendo o papel timbrado ACRO (.docx) e o PDF
     sobre o papel timbrado (.pdf) — mesmo gerador do v168
     (assets/vendor/acro-proposta.min.js), tudo no navegador.
   • Ao baixar o Word, pergunta se envia para a Biblioteca de Propostas
     Técnicas (compartilhada com a equipe).
   • Qualquer perfil logado pode publicar nova versão do papel timbrado
     (Word + PDF da mesma versão), como no v168.
   • Os dados da ficha não são salvos como rascunho no portal.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, norm, dataBR, hojeISO, toast, erro, modal, confirmar, baixarBlob, dataHoraBR, uid, debounce, abrirArquivo, tamanho } from '../util.js';
import { ICONES } from '../catalogo.js';

const LIB = '../../assets/vendor/acro-proposta.min.js';
const LIB_3D = './item3d.js?v=20261228a'; // desenho 3D ilustrativo de cada item
const MAX_IMG_CAMPO = 4, MAX_IMG = 5 * 1048576, MAX_IMG_TOTAL = 20 * 1048576;
const TIPOS_IMG = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_FOTO = 15 * 1048576; // imagem do item: é reduzida antes de entrar na proposta
const DICAS = {
  client: 'Informe a razão social ou o nome do contratante. Se o processo identificar uma unidade, filial ou área responsável, inclua também essa identificação.',
  process: 'Informe o número ou código do edital, RFQ, cotação ou solicitação. Acrescente a revisão ou lote quando isso ajudar a identificar o processo.',
  object: 'Resuma o produto, serviço ou lote solicitado e sua aplicação. Deixe quantidades e parâmetros técnicos para o campo de itens ofertados.',
  standards: 'Informe normas, desenhos, revisões e requisitos do cliente aplicáveis. Relacione cada referência ao item correspondente e indique como será atendida.',
};

// Cartões de escolha de material (tópico 02). Onde "material" é um dos nomes do gerador,
// valem os campos e regras do v168; nos demais, há um campo livre de informações.
const CARTOES = [
  { id: 'cabos', icone: '🧵', titulo: 'Cabos de aço', desc: 'Cabos de aço em bobina', material: 'CABO DE AÇO' },
  { id: 'cordas', icone: '🧶', titulo: 'Cordas', desc: 'Cordas sintéticas e naturais', material: 'CORDAS' },
  { id: 'cintas', icone: '🎗', titulo: 'Cintas / Protetores', desc: 'Cintas de elevação e protetores', material: 'CINTAS / PROTETORES' },
  { id: 'lacos', icone: '➰', titulo: 'Laços / Lingas de cabos de aço', desc: 'Laços e lingas de cabo de aço', material: 'LAÇOS / LINGAS DE CABO DE AÇO' },
  { id: 'lingas-corrente', icone: '⛓', titulo: 'Lingas de corrente', desc: 'Lingas de corrente', material: 'LINGAS DE CORRENTE' },
  { id: 'correntes', icone: '🔗', titulo: 'Correntes', desc: 'Correntes', material: 'CORRENTES' },
  { id: 'acessorios', icone: '🪝', titulo: 'Acessórios', desc: 'Manilhas, ganchos, sapatilhos etc.', material: '' },
  { id: 'equipamentos', icone: '🏗', titulo: 'Equipamentos diversos', desc: 'Talhas, moitões, balancins etc.', material: 'EQUIPAMENTOS DIVERSOS' },
];
// Tipos de acessório, na ordem da lista suspensa; cada tipo muda os campos abaixo dele.
const ACESSORIOS = [['SAPATILHO', 'SAPATILHO'], ['GRAMPO', 'GRAMPO'], ['ESTICADOR', 'ESTICADOR'], ['MANILHA', 'MANILHA'], ['GANCHO', 'GANCHO'], ['MOSQUETÃO', 'MOSQUETÃO'], ['TENSIONADOR', 'TENSIONADOR'], ['DESTORCEDOR', 'DESTORCEDOR'], ['OLHAL', 'OLHAL'], ['SOQUETE', 'SOQUETE'], ['ANELÃO', 'ANELÃO'], ['ANEL C/ SUB ELO', 'ANEL C/ SUB ELO'], ['OUTROS', 'OUTROS']];
const INFO = 'INFORMAÇÕES';
// Cartões com campos próprios (listas suspensas e campo de texto), no lugar do campo livre.
const SN = ['SIM', 'NÃO'];
const OLHAL = ['MÍNIMO - 3 PASSOS', 'REDUZIDO - 5 PASSOS', 'NORMAL - 7 PASSOS', 'PONTA LIVRE', 'OUTROS'];
const DIAM_POL = ['1/16', '5/64', '3/32', '1/8', '5/32', '3/16', '7/32', '1/4', '5/16', '3/8', '7/16', '1/2', '9/16', '5/8', '3/4', '7/8', '1', '1.1/8', '1.1/4'];
// Lista completa de diâmetro dos acessórios (1/16" a 4").
const DIAM_ACESS = ['1/16', '5/64', '3/32', '1/8', '5/32', '3/16', '7/32', '1/4', '5/16', '3/8', '7/16', '1/2', '9/16', '5/8', '3/4', '7/8', '1', '1.1/8', '1.1/4', '1.3/8', '1.1/2', '1.5/8', '1.3/4', '1.7/8', '2', '2.1/4', '2.3/8', '2.1/2', '2.3/4', '3', '3.1/4', '3.1/2', '3.3/4', '4'];
const CAMPOS_PROPRIOS = {
  'CABO DE AÇO': {
    labels: ['MATERIAL', 'ACABAMENTO', 'DIÂMETRO', 'CONSTRUÇÃO', 'TIPO DE ALMA', 'COMPRIMENTO (M)', 'TIPO E SENTIDO DE TORÇÃO', 'RESISTÊNCIA DOS ARAMES', 'CARGA DE RUPTURA MÍNIMA (T)'],
    obrig: ['MATERIAL', 'ACABAMENTO', 'DIÂMETRO', 'CONSTRUÇÃO', 'TIPO DE ALMA', 'COMPRIMENTO (M)', 'TIPO E SENTIDO DE TORÇÃO', 'RESISTÊNCIA DOS ARAMES', 'CARGA DE RUPTURA MÍNIMA (T)'],
    mm: ['DIÂMETRO'],
    ops: {
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO'],
      DIÂMETRO: DIAM_POL,
      CONSTRUÇÃO: ['6X7', '6X19', '6X25', '6X36', '6X37', '6X41', '6X47', '6X49', '6X52', '6X63', '8X19', '8X26', '8X31', '8X36', '19X7', '27X7', '35X7', '40X7', 'OUTROS'],
      'TIPO DE ALMA': ['ALMA DE FIBRA - AF', 'ALMA DE AÇO - AA', 'ALMA DE AÇO CABO INDEPENDENTE - AACI', 'ALMA PLASTIFICADA - PI'],
      'TIPO E SENTIDO DE TORÇÃO': ['REGULAR À DIREITA - sZ', 'REGULAR À ESQUERDA - zS', 'LANG À DIREITA - zZ', 'LANG À ESQUERDA - sS', 'NÃO ROTATIVO'],
      'RESISTÊNCIA DOS ARAMES': ['PS - 1570 N/mm²', 'IPS - 1770 N/mm²', 'EIPS - 1960 N/mm²', 'EEIPS - 2160 N/mm²'],
    },
  },
  'LAÇOS / LINGAS DE CABO DE AÇO': {
    labels: ['DIÂMETRO DO CABO', 'COMPRIMENTO (M)', 'TIPO', 'OLHAL SUPERIOR', 'SAPATILHO NO OLHAL SUPERIOR', 'OLHAL INFERIOR', 'SAPATILHO NO OLHAL INFERIOR', 'ANÉIS'],
    obrig: ['DIÂMETRO DO CABO', 'COMPRIMENTO (M)', 'TIPO', 'OLHAL SUPERIOR', 'SAPATILHO NO OLHAL SUPERIOR', 'OLHAL INFERIOR', 'SAPATILHO NO OLHAL INFERIOR', 'ANÉIS'],
    mm: ['DIÂMETRO DO CABO'],
    conf: true,
    ops: {
      'DIÂMETRO DO CABO': ['1/16', '5/64', '3/32', '1/8', '5/32', '3/16', '7/32', '1/4', '5/16', '3/8', '7/16', '1/2', '9/16', '5/8', '3/4', '7/8', '1', '1.1/8', '1.1/4'],
      TIPO: ['A', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'A14', 'A15', 'TIRFOR', 'GROMMET COMUM', 'GROMMET ALEMÃO', 'SEGURANÇA'],
      'OLHAL SUPERIOR': OLHAL, 'OLHAL INFERIOR': OLHAL, 'SAPATILHO NO OLHAL SUPERIOR': SN, 'SAPATILHO NO OLHAL INFERIOR': SN, ANÉIS: SN,
    },
  },
  CORRENTES: {
    labels: ['GRAU / TIPO', 'FATOR DE SEGURANÇA', 'MATERIAL', 'ACABAMENTO', 'DIÂMETRO DO ELO (MM)'],
    obrig: ['GRAU / TIPO', 'MATERIAL', 'ACABAMENTO', 'DIÂMETRO DO ELO (MM)'],
    ops: {
      'GRAU / TIPO': ['G8', 'G10', 'G12', 'AMARRA', 'USO GERAL'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
    },
  },
  SAPATILHO: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)', 'ORIGEM'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)', 'ORIGEM'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['LEVE', 'PESADO', 'COMPACTA'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
      ORIGEM: ['NACIONAL', 'IMPORTAÇÃO DIRETA', 'IMPORTAÇÃO DE TERCEIROS'],
    },
  },
  GRAMPO: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['LEVE', 'PESADO'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
    },
  },
  ESTICADOR: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['LEVE OxO', 'LEVE OxM', 'LEVE GxO', 'LEVE GxM', 'LEVE MxM', 'LEVE GxG', 'FORJADO OxO', 'FORJADO OxM', 'FORJADO MxM', 'FORJADO GxO', 'FORJADO GxM', 'FORJADO GxG', 'EFF OxO', 'EFF OxM', 'EFF MxM', 'EFF GxO', 'EFF GxG', 'EFF GxM'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  MANILHA: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['CURVA PINO ROSCADO', 'CURVA PORCA E CUPILHA', 'RETA PINO ROSCADO', 'RETA PORCA E CUPILHA', 'CORPO LARGO', 'TIPO D', 'ROV'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  GANCHO: {
    labels: ['TIPO DE OLHAL', 'TIPO DE TRAVA', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['TIPO DE OLHAL', 'TIPO DE TRAVA', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      'TIPO DE OLHAL': ['OLHAL NORMAL', 'OLHAL GIRATÓRIO', 'CLEVIS'],
      'TIPO DE TRAVA': ['COMUM', 'AUTOMÁTICA', 'ENCURTADOR'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  MOSQUETÃO: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['TRAVA SIMPLES C/ILHÓS', 'TRAVA ROSCADA C/ILHÓS', 'TRAVA SIMPLES S/ILHÓS', 'TRAVA ROSCADA S/ILHÓS', 'TIPO O'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  TENSIONADOR: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['ALAVANCA', 'CATRACA'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  DESTORCEDOR: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['OxO', 'OxM', 'MxM'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  OLHAL: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['PARAFUSO MÉTRICO', 'PARAFUSO POLEGADA', 'PORCA MÉTRICA', 'PORCA POLEGADA', 'DIN 444', 'SOLDÁVEL', 'ARTICULADO'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  SOQUETE: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['BOTÃO', 'CUNHA', 'ABERTO', 'FECHADO', 'PEE-WEE'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  ANELÃO: {
    labels: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'COMPRIMENTO DO ANEL (MM)', 'LARGURA DO ANEL (MM)', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    obrig: ['MODELO', 'DIÂMETRO / DIMENSÃO', 'COMPRIMENTO DO ANEL (MM)', 'LARGURA DO ANEL (MM)', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM (T)'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      MODELO: ['FORJADO', 'SOLDADO'],
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  'ANEL C/ SUB ELO': {
    labels: ['DIÂMETRO / DIMENSÃO', 'COMPRIMENTO DO ANEL (MM)', 'LARGURA DO ANEL (MM)', 'COMPRIMENTO DOS SUB ELOS (MM)', 'LARGURA DOS SUB ELOS (MM)', 'CAPACIDADE OU CRM (T)', 'MATERIAL', 'GRAU', 'ACABAMENTO', 'FATOR DE SEGURANÇA'],
    obrig: ['DIÂMETRO / DIMENSÃO', 'COMPRIMENTO DO ANEL (MM)', 'LARGURA DO ANEL (MM)', 'COMPRIMENTO DOS SUB ELOS (MM)', 'LARGURA DOS SUB ELOS (MM)', 'CAPACIDADE OU CRM (T)', 'MATERIAL', 'ACABAMENTO', 'FATOR DE SEGURANÇA'],
    mm: ['DIÂMETRO / DIMENSÃO'],
    ops: {
      'DIÂMETRO / DIMENSÃO': DIAM_ACESS,
      MATERIAL: ['AÇO', 'AÇO INOX AISI 304', 'AÇO INOX AISI 316', 'AÇO INOX AISI 316L', 'ALUMÍNIO', 'COBRE', 'OUTROS'],
      GRAU: ['GRAU 8', 'GRAU 10', 'GRAU 12', 'N/A'],
      ACABAMENTO: ['POLIDO', 'GALVANIZADO ELETROLÍTICO', 'GALVANIZADO A FOGO', 'OXIDADO PRETO', 'PINTURA EPÓXI', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  'CINTAS / PROTETORES': {
    labels: ['MATERIAL', 'OUTRAS LARGURAS (MM)', 'COMPRIMENTO ÚTIL (M)', 'COR (SUGERIDA PELA CAPACIDADE)', 'MODELO', 'Nº DE CAMADAS', 'FATOR DE SEGURANÇA', 'PROTEÇÃO', 'COMPRIMENTO DA PROTEÇÃO', 'LOCAL DA PROTEÇÃO'],
    obrig: ['MATERIAL', 'OUTRAS LARGURAS (MM)', 'COMPRIMENTO ÚTIL (M)', 'COR (SUGERIDA PELA CAPACIDADE)', 'MODELO', 'Nº DE CAMADAS', 'FATOR DE SEGURANÇA'],
    ops: {
      MATERIAL: ['POLIÉSTER', 'POLIAMIDA', 'ARAMIDA', 'HMPE (DYNEEMA)'],
      'COR (SUGERIDA PELA CAPACIDADE)': ['VIOLETA', 'VERDE', 'AMARELA', 'CINZA', 'VERMELHA', 'MARROM', 'AZUL', 'LARANJA', 'PRETA'],
      MODELO: ['ANEL', 'SLING', 'TUBULAR', 'TUBULAR SLING', 'GRAB 1', 'GRAB 2', 'GRAB 3', 'GRAB 4', 'FLAT', 'BAG', 'AMARRAÇÃO', 'REBOQUE SLING', 'REBOQUE TUBULAR', 'REBOQUE TUB. SLING'],
      'Nº DE CAMADAS': ['SIMPLES', 'DUPLA', 'TRIPLA', 'QUÁDRUPLA', 'TUBULAR', 'N/A'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
      PROTEÇÃO: ['SEM PROTEÇÃO', 'COURO - CO', 'POLIÉSTER - PES', 'POLIURETANO - PU', 'CAPA DUPLA'],
      'LOCAL DA PROTEÇÃO': ['OLHAIS', 'TOTAL - MÓVEL', 'TOTAL - FIXA', 'PARCIAL - MÓVEL', 'PARCIAL - FIXA'],
    },
  },
  'EQUIPAMENTOS DIVERSOS': {
    labels: ['DESCRIÇÃO', 'TIPO', 'FATOR DE SEGURANÇA', 'CAPACIDADE OU CRM', 'ABERTURA OU DIMENSÃO'],
    obrig: ['DESCRIÇÃO', 'TIPO'],
    ops: {
      TIPO: ['TALHA', 'PATESCA', 'MOITÃO', 'CADERNAL', 'TIRFOR', 'GUINCHO', 'BARRA DE CARGA', 'BALANCIM', 'TENAZ', 'PEGA - CLAMP', 'LEVANTADOR MAGNÉTICO', 'OUTROS'],
      'FATOR DE SEGURANÇA': ['2', '2.5', '3', '4', '5', '6', '7', 'N/A'],
    },
  },
  'LINGAS DE CORRENTE': {
    labels: ['DIÂMETRO (MM)', 'GRAU', 'COMPRIMENTO (M)', 'TIPO', 'CAPACIDADE CMT / WLL (T)', 'ANEL SUPERIOR', 'ENCURTADORES', 'GANCHOS', 'ANEL INFERIOR', 'OUTROS ACESSÓRIOS'],
    obrig: ['DIÂMETRO (MM)', 'GRAU', 'COMPRIMENTO (M)', 'TIPO', 'CAPACIDADE CMT / WLL (T)', 'ANEL SUPERIOR', 'ENCURTADORES', 'GANCHOS', 'ANEL INFERIOR', 'OUTROS ACESSÓRIOS'],
    ops: {
      'DIÂMETRO (MM)': ['6', '7', '8', '10', '13', '16', '18', '20', '22', '26', '32'],
      GRAU: ['8', '10', '12'],
      TIPO: ['1 PERNA', '2 PERNAS', '3 PERNAS', '4 PERNAS', 'SEM FIM', 'AMARRAÇÃO', 'ESPECIAL'],
      'ANEL SUPERIOR': SN, ENCURTADORES: SN, GANCHOS: SN, 'ANEL INFERIOR': SN, 'OUTROS ACESSÓRIOS': SN,
    },
  },
};
/** Valor de um campo; nos campos com medida em mm, junta a opção da lista e o valor digitado. */
const valorCampo = (m, v, r) => {
  const base = String(v[r] || '').trim(), mm = String(v[`${r} (MM)`] || '').trim();
  return CAMPOS_PROPRIOS[m]?.mm?.includes(r) ? [base, mm && `${mm} mm`].filter(Boolean).join(' / ') : base;
};
const exigeConf = (m) => P.requiresCableConformity(m) || Boolean(CAMPOS_PROPRIOS[m]?.conf);
const rotulosMaterial = (m) => CAMPOS_PROPRIOS[m]?.labels || P.TECHNICAL_MATERIAL_FIELD_LABELS[m] || [INFO];

// Estado da ficha (mantido enquanto o portal estiver aberto).
let form = null, itens = [], anexos = { items: [], standards: [] }, P = null;
let avulso = { id: 'avulso', img: null }; // sem materiais adicionados, a imagem é do campo ITEM

// ---------------------------------------------------------- imagem do item
/* Cada item tem no máximo uma imagem (it.img), sempre por escolha do colaborador:
   { tipo: '3d', dataUrl }          botão Gerar desenho 3D; depois de gerado, acompanha os campos;
   { tipo: 'foto', nome, dataUrl }  botão Enviar imagem;
   null                             o item sai na proposta só com a tabela. */
/** Dados usados no desenho; em NÃO CONFORME vale o que a ACRO oferta. */
const dados3D = (it) => (it === avulso ? { texto: form.object || '' } : { material: it.material, valores: exigeConf(it.material) && it.conformity === 'NÃO CONFORME' ? it.acroValues : it.values });
/** Desenho de um item: { dataUrl } ou { aviso }. Nunca interrompe a proposta. */
async function imagem3D(dados) {
  try { return (await (await import(LIB_3D)).imagemDoItem(dados)) || { aviso: 'Ainda não há desenho 3D para o que foi preenchido. Complete os campos ou envie uma imagem.' }; }
  catch (e) { console.warn('Imagem 3D:', e); return { aviso: 'Este navegador não conseguiu gerar o desenho 3D. Envie uma imagem, se quiser.' }; }
}
/** Foto enviada, centralizada em fundo branco na proporção 14:9 que o Word usa (sem deformar) e reduzida. */
async function enquadrar(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const w = im.naturalWidth, h = im.naturalHeight, larg = Math.max(w, h * 14 / 9), e = Math.min(1, 1800 / larg);
    const c = document.createElement('canvas'); c.width = Math.max(14, Math.round(larg * e)); c.height = Math.round(c.width * 9 / 14);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
    g.drawImage(im, (c.width - w * e) / 2, (c.height - h * e) / 2, w * e, h * e);
    return c.toDataURL('image/jpeg', 0.92);
  } finally { URL.revokeObjectURL(url); }
}
/** Imagens na ordem dos itens do documento (null = item sem imagem). */
async function imagensDaProposta() {
  const lista = itens.length ? itens : (form.object || '').trim() ? [avulso] : [], saida = [];
  for (const [i, it] of lista.entries()) {
    await it.espera; // desenho ou envio ainda em andamento
    const foto = it.img?.tipo === 'foto', dataUrl = foto ? it.img.dataUrl : it.img ? (await imagem3D(dados3D(it))).dataUrl : null;
    const nome = it === avulso ? 'Item' : `Item ${i + 1} - ${[it.material, dados3D(it).valores.MODELO].filter(Boolean).join(' ')}`;
    saida.push(dataUrl ? { id: `img-${i}`, name: `${nome} (${foto ? 'imagem enviada' : 'imagem 3D ilustrativa'})`, type: foto ? 'image/jpeg' : 'image/png', size: dataUrl.length, dataUrl } : null);
  }
  return saida;
}
/** Junta as imagens dos itens às anexadas ao tópico. No Word o gerador reparte as imagens por igual
    entre os itens; por isso todos recebem a mesma quantidade, completada com uma faixa branca de 1 px. */
async function anexosDoDocumento(imgsItens, word) {
  if (!imgsItens.some(Boolean)) return anexos;
  if (!word) return { ...anexos, items: [...imgsItens.filter(Boolean), ...anexos.items] };
  const n = imgsItens.length, porItem = imgsItens.map((x) => [x]);
  anexos.items.forEach((a, c) => porItem[Math.min(n - 1, Math.floor(c * n / anexos.items.length))].push(a));
  const k = Math.max(...porItem.map((x) => x.length)), branco = { id: 'branco', name: 'Sem imagem', type: 'image/png', size: 0, dataUrl: (await import(LIB_3D)).vazio() };
  return { ...anexos, items: porItem.flatMap((x) => Array.from({ length: k }, (_, j) => x[j] || branco)) };
}
/** Conteúdo do bloco "Imagem do item" conforme o estado do item. */
function quadroImagem({ img, ocupado, aviso }) {
  const bt = (acao, icone, texto, classe) => `<button type="button" class="btn ${classe} sm" data-im-acao="${acao}" ${ocupado ? 'disabled' : ''}>${icone} ${texto}</button>`;
  const d3 = img?.tipo === '3d', foto = img?.tipo === 'foto';
  const estado = ocupado || aviso || (d3 ? 'Desenho 3D ilustrativo. Ele se atualiza sozinho quando os campos mudam.' : foto ? `Imagem enviada: ${img.nome}`
    : 'Opcional. Gere o desenho com os campos preenchidos ou envie uma imagem sua (JPG, PNG ou WebP, até 15 MB). Sem imagem, o item sai só com a tabela.');
  return `${img ? `<div style="width:280px;max-width:100%;aspect-ratio:14/9;border:1px solid var(--line);border-radius:10px;background:#fff;overflow:hidden">${img.dataUrl ? `<img src="${img.dataUrl}" alt="${foto ? `Imagem enviada: ${esc(img.nome)}` : 'Desenho 3D ilustrativo do item'}" style="width:100%;height:100%;object-fit:contain;display:block;${ocupado ? 'opacity:.45' : ''}">` : ''}</div>` : ''}
  <div style="flex:1;min-width:220px"><strong>Imagem do item na proposta</strong>
    <p class="small ${aviso && !ocupado ? '' : 'muted'}" role="status" style="margin:4px 0 10px;overflow-wrap:anywhere;${aviso && !ocupado ? 'color:var(--warn)' : ''}">${esc(estado)}</p>
    <div class="row" style="gap:8px;flex-wrap:wrap">${d3 ? '' : bt('gerar', ICONES.estoque, 'Gerar desenho 3D', foto ? 'secondary' : '')}${bt('enviar', ICONES.upload, foto ? 'Trocar imagem' : d3 ? 'Usar imagem própria' : 'Enviar imagem', 'secondary')}${img ? bt('remover', ICONES.lixo, 'Remover', 'ghost') : ''}</div></div>`;
}
export async function render(el, ctx) {
  P ||= await import(LIB);
  form ||= { issueDate: hojeISO(), validity: '30 dias' };
  const modelo = await db.config('proposta_modelo');
  const campos01 = P.TECHNICAL_PROPOSAL_FIELDS.filter((f) => f.section === 'Identificação da proposta');
  const obrig = new Set(P.TECHNICAL_PROPOSAL_REQUIRED_KEYS);

  el.innerHTML = cabecalho('Automação comercial · ficha técnica simplificada', 'Proposta Técnica',
    'Preencha separadamente todos os campos dos tópicos 01 e 02. O portal organiza esses dados no modelo de Proposta Técnica para revisão.',
    `<button class="btn secondary" id="bib">Biblioteca de Propostas Técnicas</button><button class="btn ghost" id="limpar">Limpar ficha</button>`) + `
    <div class="card" style="margin-bottom:16px"><div class="card-head"><div><h3>Modelo de papel timbrado compartilhado</h3>
      <p class="small muted">${modelo ? `Versão ${modelo.versao} · publicada por ${esc(modelo.por)} em ${dataHoraBR(modelo.em)}` : 'Modelo padrão do portal · usado por toda a equipe'}</p></div>
      <button class="btn secondary sm" id="atual-modelo">${ICONES.upload} Atualizar modelo da equipe</button></div></div>
    <form id="ficha" novalidate>
      <div class="card"><div class="eyebrow">Tópico 01</div><h3>Identificação da proposta</h3><p class="small muted">Dados que identificam o processo, o contratante e a versão da proposta.</p>
        <div class="form-grid">${campos01.map((f) => `<label class="field"><span>${esc(f.label)}${obrig.has(f.key) ? ' *' : ''}</span>
          <input class="input" name="${f.key}" type="${f.key === 'issueDate' ? 'date' : 'text'}" value="${esc(form[f.key] || '')}" ${obrig.has(f.key) ? 'required' : ''}>
          ${DICAS[f.key] ? `<span class="hint">${esc(DICAS[f.key])}</span>` : ''}</label>`).join('')}</div></div>
      <div class="card"><div class="eyebrow">Tópico 02</div><h3>Solução técnica e especificações</h3><p class="small muted">Produtos ou serviços ofertados e parâmetros técnicos principais.</p>
        <h4>Itens / produtos / serviços ofertados</h4><div id="itens"></div><input type="file" accept="${TIPOS_IMG.join(',')}" hidden id="im-arquivo" aria-label="Imagem do item">
        <button type="button" class="btn secondary" id="add" aria-expanded="false" aria-controls="cartoes">${ICONES.mais} Adicionar material</button>
        <div id="cartoes" class="mat-painel" hidden>
          <div class="mat-grid">${CARTOES.filter((c) => !c.outros).map(cartao).join('')}</div>
        </div>
        ${blocoImagens('items')}
        <label class="field" style="margin-top:16px"><span>Normas, desenhos e documentos técnicos aplicáveis</span>
          <textarea class="input" name="standards" placeholder="Informe os dados confirmados; campos em branco constarão como Não informado.">${esc(form.standards || '')}</textarea>
          <span class="hint">${esc(DICAS.standards)}</span></label>
        ${blocoImagens('standards')}
        <p class="small muted">Os dados são organizados para esta emissão e não são salvos como rascunho no portal.</p>
        <div id="msg"></div>
        <button class="btn" type="submit">Gerar proposta para revisão</button></div>
    </form>`;

  const fichaEl = el.querySelector('#ficha');
  fichaEl.addEventListener('input', (e) => { if (e.target.name) form[e.target.name] = e.target.value; });
  const box = el.querySelector('#itens');
  const camposMaterial = (it, grupo) => `<div class="form-grid">${rotulosMaterial(it.material).map((rot) => {
    const val = it[grupo]?.[rot] ?? '';
    const ops = CAMPOS_PROPRIOS[it.material]?.ops[rot] || P.TECHNICAL_MATERIAL_SELECT_OPTIONS[it.material]?.[rot];
    const marca = CAMPOS_PROPRIOS[it.material]?.obrig.includes(rot) ? ' *' : '';
    const data = `data-v="${grupo}|${esc(rot)}"`;
    if (rot === INFO) return `<label class="field full"><span>${esc(rot)}</span><textarea class="input" ${data} maxlength="8000" placeholder="Descreva as informações necessárias para este material.">${esc(val)}</textarea></label>`;
    if (CAMPOS_PROPRIOS[it.material]?.mm?.includes(rot)) return `<label class="field"><span>${esc(rot)}${marca}</span><div class="row" style="flex-wrap:nowrap"><select class="input" ${data}><option value="">Selecione</option>${ops.map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>
      <input class="input" style="max-width:110px" data-v="${grupo}|${esc(rot)} (MM)" inputmode="decimal" maxlength="20" placeholder="mm" value="${esc(it[grupo]?.[`${rot} (MM)`] ?? '')}"></div><span class="hint">ou digite em mm.</span></label>`;
    if (ops) return `<label class="field"><span>${esc(rot)}${marca}</span><select class="input" ${data}><option value="">Selecione</option>${ops.map((o) => `<option ${o === val ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    return `<label class="field"><span>${esc(rot)}${marca}</span><input class="input" ${data} maxlength="500" value="${esc(val)}" placeholder="Informe ${esc(rot.toLocaleLowerCase('pt-BR'))}."></label>`;
  }).join('')}</div>`;
  // Imagem do item: gerar o desenho 3D, enviar uma imagem própria ou remover.
  const esperas = {}, seletor = el.querySelector('#im-arquivo'); // fora de #itens: não se perde se a tela for redesenhada com a janela de arquivos aberta
  const itemDe = (id) => (id === avulso.id ? avulso : itens.find((x) => x.id === id));
  const pintar = (it) => { const alvo = document.querySelector(`#itens [data-im="${it.id}"]`); // a tela pode ter sido redesenhada no meio do caminho
    if (alvo) alvo.innerHTML = quadroImagem(it); };
  /** Cada pedido leva um número, para um desenho antigo não cobrir o novo nem uma foto. */
  const gerar3D = (it, ocupado = '') => {
    const n = it.pedido = (it.pedido || 0) + 1;
    if (ocupado) { it.ocupado = ocupado; it.aviso = ''; pintar(it); }
    return (it.espera = (async () => {
      const res = await imagem3D(dados3D(it));
      if (n !== it.pedido) return;
      it.ocupado = ''; it.aviso = res.aviso || '';
      if (res.dataUrl) it.img = { tipo: '3d', dataUrl: res.dataUrl };
      else if (it.img?.tipo === '3d') it.img.dataUrl = ''; // campos ainda incompletos: volta a desenhar quando mudarem
      pintar(it);
    })());
  };
  const enviarFoto = (it, arq) => {
    if (!TIPOS_IMG.includes(arq.type)) return toast('Use uma imagem nos formatos JPG, PNG ou WebP.', 'erro');
    if (arq.size > MAX_FOTO) return toast('A imagem do item pode ter no máximo 15 MB.', 'erro');
    const n = it.pedido = (it.pedido || 0) + 1;
    it.ocupado = 'Preparando a imagem…'; it.aviso = ''; pintar(it);
    return (it.espera = (async () => {
      let dataUrl = ''; try { dataUrl = await enquadrar(arq); } catch (e) { console.warn('Imagem do item:', e); }
      if (n !== it.pedido) return;
      it.ocupado = '';
      if (dataUrl) it.img = { tipo: 'foto', nome: arq.name, dataUrl }; else it.aviso = 'Não foi possível abrir essa imagem. Escolha outro arquivo.';
      pintar(it);
    })());
  };
  /** Os campos mudaram: só redesenha se o colaborador já tinha gerado o 3D. */
  const refazer3D = (it) => { if (!it) return; if (it.aviso && !it.img) { it.aviso = ''; pintar(it); } if (it.img?.tipo !== '3d') return; clearTimeout(esperas[it.id]); esperas[it.id] = setTimeout(() => it.img?.tipo === '3d' && gerar3D(it), 450); };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-im-acao]'); if (!b) return;
    const quadro = b.closest('[data-im]'), it = itemDe(quadro.dataset.im), acao = b.dataset.imAcao;
    if (acao === 'enviar') { seletor.dataset.para = it.id; return seletor.click(); }
    if (acao === 'remover') { it.pedido = (it.pedido || 0) + 1; it.img = null; it.aviso = ''; pintar(it); } else await gerar3D(it, 'Gerando o desenho 3D…');
    if (document.activeElement === document.body) quadro.querySelector('[data-im-acao]')?.focus({ preventScroll: true });
  });
  seletor.onchange = () => { const it = itemDe(seletor.dataset.para), arq = seletor.files[0]; seletor.value = ''; if (it && arq) enviarFoto(it, arq); };
  /** Sem materiais adicionados, o bloco aparece quando o campo ITEM está preenchido. */
  const quadroAvulso = () => { const alvo = box.querySelector('#item-avulso'); if (alvo) alvo.hidden = !(form.object || '').trim(); };
  fichaEl.addEventListener('input', (e) => { if (e.target.name !== 'object' || itens.length) return; quadroAvulso(); refazer3D(avulso); }); // depois do ouvinte que grava form[...]
  const desenharItens = () => {
    box.innerHTML = itens.map((it, i) => { const c = CARTOES.find((x) => x.id === it.categoria); return `<div class="item-row" data-i="${i}">
      <div class="row item-cab"><span class="mat-icone" aria-hidden="true">${c.icone}</span><div><strong>${esc(c.titulo)}</strong><div class="small muted">Material ${i + 1}</div></div><span class="spacer"></span><button type="button" class="btn ghost sm" data-rm="${i}" aria-label="Remover material ${i + 1}">Remover</button></div>
      <div class="form-grid">
        ${c.id === 'acessorios' ? `<label class="field"><span>TIPO *</span><select class="input" data-k="material"><option value="">Selecione</option>${ACESSORIOS.map(([v, r]) => `<option ${v === it.material ? 'selected' : ''} value="${esc(v)}">${esc(r)}</option>`).join('')}</select></label>` : ''}
        ${exigeConf(it.material) ? `<label class="field"><span>CONFORMIDADE *</span><select class="input" data-k="conformity">${['', 'CONFORME', 'NÃO CONFORME'].map((c) => `<option ${c === it.conformity ? 'selected' : ''} value="${c}">${c || 'Selecione'}</option>`).join('')}</select></label>` : ''}
      </div>
      ${it.material ? (exigeConf(it.material) && it.conformity === 'NÃO CONFORME'
        ? `<div class="grid grid-2"><div><h4>CLIENTE</h4>${camposMaterial(it, 'clientValues')}</div><div><h4>ACRO CABOS</h4>${camposMaterial(it, 'acroValues')}</div></div>`
        : camposMaterial(it, 'values')) : ''}
      ${it.material ? `<div class="row" data-im="${it.id}" style="margin:12px 0;align-items:center;gap:14px;flex-wrap:wrap">${quadroImagem(it)}</div>` : ''}
    </div>`; }).join('') || `<p class="small muted">Nenhum material adicionado.</p><div id="item-avulso" class="item-row"><div class="row" data-im="${avulso.id}" style="margin-bottom:12px;align-items:center;gap:14px;flex-wrap:wrap">${quadroImagem(avulso)}</div></div>`;
    quadroAvulso();
    box.querySelectorAll('[data-k]').forEach((inp) => (inp.onchange = (e) => {
      const i = Number(e.target.closest('[data-i]').dataset.i);
      itens[i][e.target.dataset.k] = e.target.value;
      if (e.target.dataset.k === 'material') Object.assign(itens[i], { values: {}, img: null, aviso: '', ocupado: '', pedido: (itens[i].pedido || 0) + 1 }); // outro produto: a imagem anterior não vale mais
      desenharItens(); refazer3D(itens[i]);
    }));
    box.querySelectorAll('[data-v]').forEach((inp) => (inp.oninput = inp.onchange = (e) => {
      const i = Number(e.target.closest('[data-i]').dataset.i);
      const [grupo, rotulo] = e.target.dataset.v.split('|');
      itens[i][grupo] = { ...itens[i][grupo], [rotulo]: e.target.value };
      refazer3D(itens[i]);
    }));
    box.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = () => { itens.splice(Number(b.dataset.rm), 1); desenharItens(); if (!itens.length) refazer3D(avulso); }));
  };
  desenharItens();

  // Imagens por tópico (até 4 por tópico, 5 MB cada, 20 MB no total)
  el.querySelectorAll('[data-img]').forEach((inp) => (inp.onchange = async (e) => {
    const campo = e.target.dataset.img; const arqs = [...e.target.files]; e.target.value = '';
    const total = Object.values(anexos).flat().reduce((s, x) => s + x.size, 0);
    if (anexos[campo].length + arqs.length > MAX_IMG_CAMPO) return toast(`Cada tópico aceita até ${MAX_IMG_CAMPO} imagens.`, 'erro');
    if (arqs.some((a) => !TIPOS_IMG.includes(a.type))) return toast('Use imagens nos formatos JPG, PNG ou WebP.', 'erro');
    if (arqs.some((a) => a.size > MAX_IMG)) return toast('Cada imagem pode ter no máximo 5 MB.', 'erro');
    if (total + arqs.reduce((s, a) => s + a.size, 0) > MAX_IMG_TOTAL) return toast('O total de imagens anexadas à ficha pode ter até 20 MB.', 'erro');
    try { for (const a of arqs) anexos[campo].push({ id: uid(), name: a.name, type: a.type, size: a.size, dataUrl: await lerDataUrl(a) }); }
    catch (er) { return erro(er, 'Não foi possível anexar a imagem.'); }
    render(el, ctx);
  }));
  el.querySelectorAll('[data-rmimg]').forEach((b) => (b.onclick = () => { const [c, id] = b.dataset.rmimg.split('|'); anexos[c] = anexos[c].filter((x) => x.id !== id); render(el, ctx); }));

  const painel = el.querySelector('#cartoes'), add = el.querySelector('#add');
  const abrirCartoes = (abrir) => { painel.hidden = !abrir; add.setAttribute('aria-expanded', String(abrir)); };
  add.onclick = () => abrirCartoes(painel.hidden);
  painel.querySelectorAll('[data-cartao]').forEach((b) => (b.onclick = () => {
    const c = CARTOES.find((x) => x.id === b.dataset.cartao);
    itens.push({ id: uid(), categoria: c.id, material: c.material, conformity: '', values: {}, clientValues: {}, acroValues: {}, img: !itens.length && avulso.img?.tipo === 'foto' ? avulso.img : null });
    if (itens.length === 1) avulso.img = null; // a foto do campo ITEM passa para o primeiro material
    abrirCartoes(false); desenharItens();
    const novo = box.lastElementChild;
    novo.scrollIntoView({ behavior: 'smooth', block: 'center' });
    novo.querySelector('select, input, textarea')?.focus({ preventScroll: true });
  }));
  el.querySelector('#bib').onclick = () => biblioteca(ctx);
  el.querySelector('#limpar').onclick = async () => { if (await confirmar('Limpar todos os campos da ficha?', { ok: 'Limpar' })) { form = null; itens = []; avulso = { id: 'avulso', img: null }; anexos = { items: [], standards: [] }; render(el, ctx); } };
  el.querySelector('#atual-modelo').onclick = () => atualizarModelo(ctx, modelo, () => render(el, ctx));

  fichaEl.onsubmit = async (ev) => {
    ev.preventDefault();
    const msg = el.querySelector('#msg');
    const falta = P.TECHNICAL_PROPOSAL_FIELDS.filter((f) => obrig.has(f.key) && !String(form[f.key] || '').trim());
    if (falta.length) { msg.innerHTML = `<div class="alert danger">Preencha os campos obrigatórios do tópico 01: ${falta.map((f) => esc(f.label)).join(', ')}.</div>`; return; }
    if (itens.some((it) => !it.material)) { msg.innerHTML = '<div class="alert danger">Selecione o tipo de cada acessório adicionado ou remova o item que ficou vazio.</div>'; return; }
    if (itens.some((it) => exigeConf(it.material) && !it.conformity)) { msg.innerHTML = '<div class="alert danger">Selecione CONFORME ou NÃO CONFORME para cada cabo de aço ou laço adicionado.</div>'; return; }
    const grupos = (it) => (exigeConf(it.material) && it.conformity === 'NÃO CONFORME' ? [it.clientValues, it.acroValues] : [it.values]);
    const pend = itens.find((it) => CAMPOS_PROPRIOS[it.material]?.obrig.some((r) => grupos(it).some((g) => !valorCampo(it.material, g, r))));
    if (pend) { msg.innerHTML = `<div class="alert danger">Preencha os campos obrigatórios (*) de ${esc(CARTOES.find((x) => x.id === pend.categoria).titulo)}${pend.conformity === 'NÃO CONFORME' ? ', nas colunas CLIENTE e ACRO CABOS' : ''}.</div>`; return; }
    msg.innerHTML = '';
    const proposta = P.createTechnicalProposal(formParaGerador());
    // O gerador ignora nomes de material que não conhece: o texto do tópico 02 é montado item a item.
    if (itens.length) proposta.sections.flatMap((s) => s.fields).find((f) => f.key === 'items').value = itens.map(textoItem).join('\n\n');
    const bt = fichaEl.querySelector('button[type=submit]'); bt.disabled = true; bt.textContent = 'Gerando…';
    const imgsItens = await imagensDaProposta();
    bt.disabled = false; bt.textContent = 'Gerar proposta para revisão';
    previa(proposta, ctx, modelo, imgsItens);
  };
}

const cartao = (c) => `<button type="button" class="mat-card" data-cartao="${c.id}">
  <span class="mat-icone" aria-hidden="true">${c.icone}</span><strong>${esc(c.titulo)}</strong><span class="mat-desc">${esc(c.desc)}</span></button>`;

/** Texto de um item no documento, no mesmo formato do v168. */
function textoItem({ material, conformity, values, clientValues, acroValues }, i) {
  if (CAMPOS_PROPRIOS[material]) {
    const C = CAMPOS_PROPRIOS[material];
    const bloco = (v) => C.labels.map((r) => `${r}: ${valorCampo(material, v, r).slice(0, 500) || 'Não informado'}`).join('\n');
    if (C.conf && conformity === 'NÃO CONFORME') return `ITEM ${i + 1} — ${material} — NÃO CONFORME\nCLIENTE:\n${bloco(clientValues)}\nACRO CABOS:\n${bloco(acroValues)}`;
    return `ITEM ${i + 1} — ${material}${C.conf && conformity ? ` — ${conformity}` : ''}\n${bloco(values)}`;
  }
  if (!P.TECHNICAL_MATERIAL_OPTIONS.includes(material)) return `ITEM ${i + 1} — ${material}\n${INFO}: ${String(values[INFO] || '').trim().slice(0, 8000) || 'Não informado'}`;
  const um = P.createTechnicalProposal({ items: [{ material, conformity, values, clientValues, acroValues }] });
  return um.sections.flatMap((s) => s.fields).find((f) => f.key === 'items').value.replace(/^ITEM 1 /, `ITEM ${i + 1} `);
}

const formParaGerador = () => ({ ...form, issueDate: form.issueDate ? dataBR(form.issueDate) : '' });
const lerDataUrl = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Não foi possível ler uma das imagens.')); r.readAsDataURL(f); });
const blocoImagens = (campo) => `<div style="margin-top:8px"><label class="btn ghost sm">${ICONES.mais} Adicionar imagens <span class="small muted">(JPG, PNG ou WebP; até 5 MB cada)</span>
  <input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden data-img="${campo}"></label>
  ${anexos[campo].map((x) => `<span class="badge" style="margin:4px">${esc(x.name)} <button type="button" class="btn ghost sm" style="padding:0 4px" data-rmimg="${campo}|${x.id}" aria-label="Remover ${esc(x.name)}">✕</button></span>`).join('')}</div>`;

/** Define de onde o gerador lê o papel timbrado (versão da equipe ou padrão). */
async function prepararModelo(modelo) {
  globalThis.__ACRO_MODELO_URLS = modelo
    ? { docx: await db.urlArquivo('propostas', modelo.docx), pdf: await db.urlArquivo('propostas', modelo.pdf) }
    : {};
}

function nomeBase(proposta) {
  const parte = String(form.process || proposta.title).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'proposta-tecnica';
  return `Proposta-Tecnica-ACRO-${parte}`;
}

// --------------------------------------------------------------------- prévia
function previa(proposta, ctx, modelo, imgsItens = []) {
  const numSec = { 'Identificação da proposta': '01', 'Solução técnica e especificações': '02' };
  const m = modal({
    titulo: 'Prévia da proposta técnica · documento gerado para conferência', largo: true,
    corpo: `<div class="doc-preview">
      <div style="text-align:right;font-size:11px;color:#555">ACRO CABOS DE AÇO · ÁREA TÉCNICA</div>
      <h1>PROPOSTA TÉCNICA</h1><p style="text-align:center"><strong>${esc(proposta.title)}</strong></p>
      <p style="background:#fff6e0;padding:6px;font-size:11px">Documento preliminar. Revise e complete as informações marcadas como “Não informado” antes da emissão.</p>
      ${proposta.sections.map((s) => `<h2>${numSec[s.title]}. ${esc(s.title.toUpperCase())}</h2><table>${s.fields.map((f) => {
        const imgs = anexos[f.key] || [];
        return `<tr><th style="width:34%">${esc(f.label)}</th><td style="white-space:pre-wrap;${f.value === 'Não informado' && !imgs.length ? 'color:#a00;font-style:italic' : ''}">${esc(f.value)}${imgs.length ? `<br><span class="small muted">${imgs.length} imagem(ns) anexada(s)</span>` : ''}${f.key === 'items' && imgsItens.some(Boolean) ? `<div class="row" style="margin-top:8px">${imgsItens.filter(Boolean).map((x) => `<img src="${x.dataUrl}" alt="${esc(x.name)}" title="${esc(x.name)}" style="width:170px;border:1px solid var(--line);border-radius:6px">`).join('')}</div>` : ''}</td></tr>`;
      }).join('')}</table>`).join('')}
      <p style="font-size:10px;color:#666;text-align:center;margin-top:16px">Gerado a partir das informações fornecidas na Ficha Técnica Simplificada.</p></div>`,
    rodape: '<button class="btn secondary" data-fechar>Editar ficha</button><button class="btn secondary" data-pdf>Baixar PDF</button><button class="btn" data-word>Baixar Word editável</button>',
  });
  m.el.querySelector('[data-pdf]').onclick = async (ev) => {
    const b = ev.currentTarget; b.disabled = true;
    try {
      await prepararModelo(modelo);
      const bytes = await P.buildTechnicalProposalPdf(proposta, formParaGerador(), await anexosDoDocumento(imgsItens, false));
      baixarBlob(new Blob([bytes], { type: 'application/pdf' }), `${nomeBase(proposta)}.pdf`);
    } catch (e) { erro(e, 'Não foi possível baixar a proposta em PDF.'); }
    b.disabled = false;
  };
  m.el.querySelector('[data-word]').onclick = async (ev) => {
    const b = ev.currentTarget;
    const enviar = await confirmar('Se escolher SIM, o Word será compartilhado com os colaboradores do portal e o download será iniciado.', { titulo: 'Deseja enviar o arquivo para biblioteca', ok: 'SIM' });
    b.disabled = true; b.textContent = 'Gerando…';
    try {
      await prepararModelo(modelo);
      const bytes = await P.buildTechnicalProposalDocx(proposta, formParaGerador(), await anexosDoDocumento(imgsItens, true));
      const nome = `${nomeBase(proposta)}.docx`;
      const blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
      if (enviar) {
        try {
          const caminho = `biblioteca/${uid()}.docx`;
          await db.enviarArquivo('propostas', caminho, new File([blob], nome, { type: blob.type }));
          await db.criar('proposta', { tipo: 'biblioteca', visibilidade: 'equipe', dados: { item: form.object || proposta.title, nome, caminho, tamanho: blob.size, cliente: form.client, refCliente: form.process, enviadoPor: ctx.perfil.nome } });
          toast('Proposta enviada para a biblioteca.');
        } catch (e) { erro(e, 'Não foi possível enviar a proposta para a biblioteca. O download Word foi iniciado.'); }
      }
      baixarBlob(blob, nome);
    } catch (e) { erro(e, 'Não foi possível baixar a proposta em Word.'); }
    b.disabled = false; b.textContent = 'Baixar Word editável';
  };
}

// --------------------------------------------------------------------- papel timbrado
function atualizarModelo(ctx, modelo, aoConcluir) {
  const m = modal({
    titulo: 'Atualizar modelo de papel timbrado da equipe',
    corpo: `<p class="muted">Selecione o modelo Word e o papel timbrado PDF da mesma versão. A nova versão passa a ser usada por toda a equipe.</p>
      <form id="f" class="form-grid"><label class="field full"><span>Modelo Word (.docx)</span><input class="input" type="file" name="docx" accept=".docx" required></label>
      <label class="field full"><span>Papel timbrado PDF (.pdf)</span><input class="input" type="file" name="pdf" accept=".pdf,application/pdf" required></label></form>
      <p class="small muted">Arquivos-base do portal: <a href="assets/modelos/acro-papel-timbrado.docx" download>Word</a> · <a href="assets/modelos/acro-papel-timbrado.pdf" download>PDF</a></p>`,
    rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Publicar nova versão</button>',
  });
  m.el.querySelector('[data-ok]').onclick = async () => {
    const f = m.el.querySelector('#f');
    const d = f.docx.files[0], p = f.pdf.files[0];
    if (!d || !p) return toast('Selecione o modelo Word e o papel timbrado PDF da mesma versão.', 'erro');
    if (!/\.docx$/i.test(d.name) || !/\.pdf$/i.test(p.name)) return toast('Use um arquivo .docx e um .pdf.', 'erro');
    try {
      const versao = (modelo?.versao || 1) + 1;
      const base = `modelo/v${versao}-${uid().slice(0, 8)}`;
      await db.enviarArquivo('propostas', `${base}/acro-papel-timbrado.docx`, d);
      await db.enviarArquivo('propostas', `${base}/acro-papel-timbrado.pdf`, p);
      await db.salvarConfig('proposta_modelo', { versao, docx: `${base}/acro-papel-timbrado.docx`, pdf: `${base}/acro-papel-timbrado.pdf`, por: ctx.perfil.nome, em: new Date().toISOString() });
      toast(`Modelo v${versao} publicado para toda a equipe.`); m.fechar(); aoConcluir();
    } catch (e) { erro(e, 'Não foi possível atualizar o papel timbrado.'); }
  };
}

// --------------------------------------------------------------------- biblioteca
async function biblioteca(ctx) {
  let docs = [];
  try { docs = await db.registros('proposta', { tipo: 'biblioteca' }); } catch (e) { return erro(e, 'Não foi possível carregar a biblioteca.'); }
  const m = modal({
    titulo: 'Biblioteca de Propostas Técnicas', largo: true,
    corpo: `<p class="small muted">Documentos incluídos por colaboradores ao escolher SIM no download do Word.</p>
      <input class="input" id="qb" placeholder="Buscar por ITEM, nome do arquivo ou colaborador (ex.: Cabo de aço)" style="margin-bottom:10px"><div id="lb"></div>`,
  });
  const desenhar = () => {
    const q = norm(m.el.querySelector('#qb').value);
    const l = docs.filter((d) => !q || norm(`${d.dados.item} ${d.dados.nome} ${d.dados.enviadoPor}`).includes(q));
    m.el.querySelector('#lb').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Item</th><th>Arquivo Word</th><th>Enviado por</th><th>Data</th><th></th></tr></thead><tbody>
      ${l.map((d) => `<tr><td data-label="ITEM"><strong>${esc(d.dados.item || '')}</strong></td><td data-label="Arquivo">${esc(d.dados.nome)}<br><span class="small muted">${tamanho(d.dados.tamanho || 0)}</span></td>
        <td data-label="Enviado por">${esc(d.dados.enviadoPor || '')}</td><td data-label="Data">${dataHoraBR(d.criado_em)}</td>
        <td><button class="btn secondary sm" data-b="${d.id}">${ICONES.download} Word</button>${d.dono === ctx.perfil.id || ctx.admin ? `<button class="btn ghost sm" data-x="${d.id}">${ICONES.lixo}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">Quando alguém escolher SIM ao baixar um Word, o arquivo aparecerá aqui para toda a equipe.</p>';
    m.el.querySelectorAll('[data-b]').forEach((b) => (b.onclick = async () => {
      const d = docs.find((x) => x.id === b.dataset.b);
      try { await abrirArquivo(db.urlArquivo('propostas', d.dados.caminho)); } catch (e) { erro(e, 'Não foi possível baixar o documento Word.'); }
    }));
    m.el.querySelectorAll('[data-x]').forEach((b) => (b.onclick = async () => {
      const d = docs.find((x) => x.id === b.dataset.x);
      if (!(await confirmar(`Remover "${d.dados.nome}" da biblioteca?`, { perigo: true, ok: 'Remover' }))) return;
      try { await db.removerArquivo('propostas', d.dados.caminho); await db.apagar(d.id); docs = docs.filter((x) => x !== d); desenhar(); } catch (e) { erro(e); }
    }));
  };
  m.el.querySelector('#qb').oninput = debounce(desenhar);
  desenhar();
}
