/* =====================================================================
   Utilidades gerais: escape de HTML, formatação, avisos, janelas,
   leitura de Excel e geração de planilhas-modelo.
   ===================================================================== */
import { CONFIG } from './config.js';
import { animar } from './movimento.js';

// Bibliotecas abertas ficam em assets/vendor e são carregadas sob demanda.
const LIB_XLSX = '../assets/vendor/xlsx.min.js'; // SheetJS 0.18.5 (Apache-2.0), empacotada localmente

/** Escapa texto para inserir com segurança em HTML. */
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Seleciona um elemento. */
export const $ = (sel, raiz = document) => raiz.querySelector(sel);
export const $$ = (sel, raiz = document) => [...raiz.querySelectorAll(sel)];

/** Normaliza nomes para comparação (sem acento, maiúsculas, espaços únicos). */
export const norm = (s) =>
  String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();

/** Gera um identificador único. */
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now() + '-' + Math.random().toString(16).slice(2));

// ---------------------------------------------------------------- números
const fmtBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const fmtNum = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const brl = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : fmtBRL.format(Number(v)));
export const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : fmtNum.format(Number(v)));
export const pct = (v, casas = 0) =>
  v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : `${Number(v).toLocaleString('pt-BR', { maximumFractionDigits: casas, minimumFractionDigits: casas })}%`;
export const brlCurto = (v) => {
  if (!Number.isFinite(Number(v))) return '—';
  const n = Number(v);
  if (Math.abs(n) >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
  if (Math.abs(n) >= 1e3) return `R$ ${(n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return brl(n);
};

/** Converte valores vindos do Excel ("1.234,56", "R$ 10", 12.5, "#DIV/0!") em número ou null. */
export function paraNumero(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim();
  if (!s || s.startsWith('#')) return null;
  s = s.replace(/[R$\s%]/g, '');
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

// ---------------------------------------------------------------- datas
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const MESES_CURTOS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

/** Mês atual no formato AAAA-MM. */
export const mesAtual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
/** "2026-12" → "Dezembro/2026". */
export const nomeMes = (ref) => {
  if (!ref || !/^\d{4}-\d{2}$/.test(ref)) return ref || '—';
  const [a, m] = ref.split('-');
  return `${MESES[Number(m) - 1]}/${a}`;
};
/** Converte datas do Excel (número serial, Date ou texto dd/mm/aaaa) em "AAAA-MM-DD". */
export function paraDataISO(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Math.round((v - 25569) * 86400 * 1000));
    return d.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    const ano = m[3].length === 2 ? '20' + m[3] : m[3];
    return `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}
/** "2026-12-07" → "07/12/2026". */
export const dataBR = (iso) => {
  if (!iso) return '—';
  const s = String(iso).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
};
export const dataHoraBR = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
export const hojeISO = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- avisos
export function toast(msg, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${tipo === 'erro' ? 'erro' : ''}`;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  animar(el, [{ opacity: 0, translate: '0 16px' }, { opacity: 1, translate: '0 0' }], { duration: 240 });
  setTimeout(() => animar(el, [{ opacity: 1 }, { opacity: 0, translate: '12px 0' }], { duration: 180, fill: 'forwards' }).then(() => el.remove()), tipo === 'erro' ? 7000 : 4000);
}

/** Mostra a mensagem de erro de uma exceção de forma amigável. */
export function erro(e, padrao = 'Não foi possível concluir a operação.') {
  console.error(e);
  toast((e && e.message) || padrao, 'erro');
}

/**
 * Abre uma janela modal. Retorna { el, fechar }.
 * @param {object} o  { titulo, corpo (HTML), rodape (HTML), largo, aoFechar }
 */
export function modal({ titulo, corpo, rodape = '', largo = false, aoFechar, fixo = false }) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `
    <div class="modal ${largo ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
      <div class="modal-head"><h3 style="margin:0">${esc(titulo)}</h3>
        <button class="btn ghost" data-fechar aria-label="Fechar">✕</button></div>
      <div class="modal-body">${corpo}</div>
      ${rodape ? `<div class="modal-foot">${rodape}</div>` : ''}
    </div>`;
  let fechada = false;
  // O resultado sai na hora; só a imagem da janela leva 140 ms para sumir, já sem receber cliques.
  const fechar = () => {
    if (fechada) return;
    fechada = true;
    document.removeEventListener('keydown', onKey);
    back.inert = true; back.style.pointerEvents = 'none';
    animar(back, [{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' }).then(() => back.remove());
    aoFechar && aoFechar();
  };
  // fixo: janelas de importação não fecham com Esc nem com clique fora (só pelos botões), para não perder a prévia.
  const onKey = (ev) => ev.key === 'Escape' && !fixo && fechar();
  back.addEventListener('click', (ev) => { if ((ev.target === back && !fixo) || ev.target.closest('[data-fechar]')) fechar(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  animar(back, [{ opacity: 0 }, { opacity: 1 }], { duration: 160 });
  animar(back.querySelector('.modal'), [{ translate: '0 18px', scale: .985 }, { translate: '0 0', scale: 1 }], { duration: 260 });
  const primeiro = back.querySelector('input, select, textarea');
  primeiro && setTimeout(() => primeiro.focus(), 30);
  return { el: back.querySelector('.modal'), fechar };
}

/** Confirmação simples (sem caixa nativa do navegador). */
export function confirmar(texto, { titulo = 'Confirmar', ok = 'Confirmar', perigo = false } = {}) {
  return new Promise((resolve) => {
    let resp = false;
    const m = modal({
      titulo,
      corpo: `<p>${esc(texto)}</p>`,
      rodape: `<button class="btn secondary" data-fechar>Cancelar</button><button class="btn ${perigo ? 'danger' : ''}" data-ok>${esc(ok)}</button>`,
      aoFechar: () => resolve(resp),
    });
    m.el.querySelector('[data-ok]').onclick = () => { resp = true; m.fechar(); };
  });
}

/** Lê os campos de um formulário como objeto (checkbox → boolean). */
export function lerForm(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'file') continue;
    else o[el.name] = el.value.trim();
  }
  return o;
}

export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/** Gera <option> a partir de uma lista. */
export const opcoes = (lista, sel, vazio) =>
  (vazio !== undefined ? `<option value="">${esc(vazio)}</option>` : '') +
  lista.map((o) => {
    const [v, t] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(t)}</option>`;
  }).join('');

/** Paginação simples: retorna { itens, html } e liga os botões via data-pag. */
export function paginar(lista, pagina, porPagina = 25) {
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const p = Math.min(Math.max(1, pagina), total);
  const itens = lista.slice((p - 1) * porPagina, p * porPagina);
  const html = total > 1
    ? `<div class="row end small" style="margin-top:10px"><span class="muted">Página ${p} de ${total} · ${lista.length} registros</span>
        <button class="btn secondary sm" data-pag="${p - 1}" ${p === 1 ? 'disabled' : ''}>Anterior</button>
        <button class="btn secondary sm" data-pag="${p + 1}" ${p === total ? 'disabled' : ''}>Próxima</button></div>`
    : `<p class="small muted" style="margin-top:8px">${lista.length} registro(s)</p>`;
  return { itens, html, pagina: p };
}

// ---------------------------------------------------------------- Excel
let _xlsx;
export async function xlsxLib() {
  if (!_xlsx) _xlsx = await import(LIB_XLSX);
  return _xlsx;
}

/** Lê um arquivo Excel e devolve { abas: { nome: linhas[][] } }. */
export async function lerExcel(arquivo, limiteMB = CONFIG.LIMITE_EXCEL_MB, { aparar = false, marcarErros = false } = {}) {
  if (!arquivo) throw new Error('Selecione um arquivo Excel.');
  if (!/\.(xlsx|xlsm|xls|ods|csv)$/i.test(arquivo.name)) throw new Error('Selecione um arquivo .xlsx, .xls, .ods ou .csv.');
  if (arquivo.size > limiteMB * 1024 * 1024) throw new Error(`O arquivo deve ter até ${limiteMB} MB.`);
  const XLSX = await xlsxLib();
  const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array', cellDates: true });
  const abas = {}, aparadas = {};
  for (const nome of wb.SheetNames) {
    if (aparar) aparadas[nome] = apararLinhasSoltas(XLSX, wb.Sheets[nome]);
    // marcarErros: células com erro de fórmula (#DIV/0!, #REF!…) chegam como texto, em vez de vazias.
    if (marcarErros) for (const k of Object.keys(wb.Sheets[nome])) { const c = wb.Sheets[nome][k]; if (k[0] !== '!' && c && c.t === 'e') { c.t = 's'; c.v = c.w || '#ERRO'; } }
    abas[nome] = XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null, blankrows: false });
  }
  return { abas, nomes: wb.SheetNames, aparadas };
}

/**
 * Corta, no fim da aba, as linhas com no máximo uma célula preenchida (ex.: uma coluna
 * preenchida até a linha 1.048.576 do Excel). Devolve quantas linhas foram cortadas.
 */
function apararLinhasSoltas(XLSX, ws) {
  if (!ws || !ws['!ref'] || Array.isArray(ws)) return 0;
  const r = XLSX.utils.decode_range(ws['!ref']);
  if (r.e.r - r.s.r < 1000) return 0;
  const cont = new Uint8Array(r.e.r + 1);
  for (const k of Object.keys(ws)) {
    if (k[0] === '!') continue;
    const c = ws[k];
    if (c && c.v !== undefined && c.v !== null && String(c.v).trim() !== '') { const lin = XLSX.utils.decode_cell(k).r; if (cont[lin] < 2) cont[lin]++; }
  }
  let ultima = r.e.r;
  while (ultima > r.s.r && cont[ultima] < 2) ultima--;
  const cortadas = r.e.r - ultima;
  if (cortadas > 0) ws['!ref'] = XLSX.utils.encode_range({ s: r.s, e: { r: ultima, c: r.e.c } });
  return cortadas;
}

/**
 * Localiza a linha de cabeçalho e mapeia colunas por sinônimos.
 * @param {any[][]} linhas
 * @param {Array<{campo:string, rotulos:string[], obrigatorio?:boolean}>} campos
 * @returns {{ inicio:number, mapa:Object<string,number>, faltando:string[] }}
 */
export function mapearColunas(linhas, campos, maxBusca = 25) {
  let melhor = { inicio: -1, mapa: {}, acertos: 0 };
  for (let i = 0; i < Math.min(linhas.length, maxBusca); i++) {
    const cab = (linhas[i] || []).map(norm);
    const mapa = {};
    let acertos = 0;
    for (const c of campos) {
      const alvo = c.rotulos.map(norm);
      let idx = cab.findIndex((h) => alvo.includes(h));
      if (idx < 0) idx = cab.findIndex((h) => h && alvo.some((a) => h.startsWith(a) || (a.length > 4 && h.includes(a))));
      if (idx >= 0) { mapa[c.campo] = idx; acertos++; }
    }
    if (acertos > melhor.acertos) melhor = { inicio: i, mapa, acertos };
  }
  const faltando = campos.filter((c) => c.obrigatorio && melhor.mapa[c.campo] === undefined).map((c) => c.rotulos[0]);
  return { inicio: melhor.inicio, mapa: melhor.mapa, faltando };
}

/** Converte linhas em objetos usando o mapa de colunas. */
export function linhasParaObjetos(linhas, inicio, mapa) {
  const out = [];
  for (const l of linhas.slice(inicio + 1)) {
    if (!l || l.every((c) => c === null || String(c).trim() === '')) continue;
    const o = {};
    for (const [campo, idx] of Object.entries(mapa)) {
      let v = l[idx];
      if (v instanceof Date) v = v.toISOString().slice(0, 10);
      o[campo] = typeof v === 'string' ? v.trim() : v;
    }
    out.push(o);
  }
  return out;
}

/** Baixa uma planilha .xlsx gerada no navegador (modelos e exportações). */
export async function baixarExcel(nomeArquivo, abas) {
  const XLSX = await xlsxLib();
  const wb = XLSX.utils.book_new();
  for (const [nome, linhas] of Object.entries(abas)) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), nome.slice(0, 31));
  }
  XLSX.writeFile(wb, nomeArquivo);
}

/** Baixa um Blob com o nome indicado. */
export function baixarBlob(blob, nome) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Tamanho de arquivo legível. */
export const tamanho = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Gráfico de barras horizontais em HTML puro. */
export function barras(itens, { formato = num, lime = false, max } = {}) {
  if (!itens.length) return '<p class="muted small">Sem dados para exibir.</p>';
  const m = max ?? Math.max(...itens.map((i) => Math.abs(i.valor || 0)), 1);
  return `<div class="bars">${itens.map((i) => `
    <div class="bar-row"><span title="${esc(i.rotulo)}">${esc(i.rotulo)}</span>
      <div class="bar ${lime ? 'lime' : ''}"><div style="width:${Math.max(1, Math.abs(i.valor || 0) / m * 100)}%"></div></div>
      <span class="v">${formato(i.valor)}</span></div>`).join('')}</div>`;
}

/** Registra uma função de limpeza executada ao sair da área (ex.: setInterval de carrosséis). */
export const aoSair = (f) => { (window.__limpezas ||= []).push(f); };
/** Executa e esvazia as limpezas pendentes (usado ao redesenhar áreas com temporizador). */
export const limparTimers = () => { (window.__limpezas || []).forEach((f) => f()); window.__limpezas = []; };

/** Abre um arquivo em nova aba (a aba é aberta antes da espera para não ser bloqueada). */
export async function abrirArquivo(promessaUrl) {
  const w = window.open('', '_blank');
  try {
    const url = await promessaUrl;
    if (w) w.location.href = url; else location.href = url;
  } catch (e) { if (w) w.close(); throw e; }
}
