/* =====================================================================
   MOVIMENTO — animações do portal em um só lugar.
   Princípios:
   • o conteúdo nunca depende da animação para aparecer (nada começa oculto
     por CSS; se este arquivo falhar, o portal continua completo);
   • só transform/translate e opacidade, que não recalculam o layout;
   • números e barras só animam quando o valor é novo para quem está vendo;
   • com "reduzir movimento" ligado no sistema, nada disto roda.
   A parte visual fica em assets/css/movimento.css.
   ===================================================================== */
const mq = matchMedia('(prefers-reduced-motion: reduce)');
export const reduzido = () => mq.matches;

const CURVA = 'cubic-bezier(.2,.7,.2,1)';
const JANELA_MS = 4000; // tempo para os blocos de uma área recém-aberta chegarem do banco

/** Anima e devolve uma promessa que termina junto com a animação (ou na hora, sem movimento). */
export function animar(el, quadros, opcoes = {}) {
  if (reduzido() || !el?.animate) return Promise.resolve();
  return el.animate(quadros, { duration: 260, easing: CURVA, ...opcoes }).finished.catch(() => {});
}

/** Esqueleto exibido enquanto a área carrega (no lugar de "Carregando…"). */
export const esqueleto = (blocos = [96, 220]) => `<div class="esqueleto" role="status"><span class="sr-only">Carregando…</span>
  ${blocos.map((h) => `<div class="esq-bloco" style="height:${h}px"></div>`).join('')}</div>`;

/** Faixa em forma de cabo de aço, a assinatura visual do movimento. */
export const cabo = (cls = '') => `<span class="cabo ${cls}" aria-hidden="true"></span>`;

// ------------------------------------------------------- quando ficar visível
let vigia = null;
const pendentes = new WeakMap();
function novoVigia() {
  vigia?.disconnect();
  vigia = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      vigia.unobserve(e.target);
      (pendentes.get(e.target) || []).forEach((f) => f());
      pendentes.delete(e.target);
    }
  });
}
function quandoVisivel(el, naTela, f) {
  if (naTela) return f();
  pendentes.set(el, [...(pendentes.get(el) || []), f]);
  vigia.observe(el);
}
const estaNaTela = (el) => { const r = el.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; };

// ------------------------------------------------------------ entrada de blocos
const BLOCOS = '.page-head,.card,.kpi,.tile,.hero,.tabs,.alert,.toolbar,.informe,.org-level,.table-wrap';
let raiz = null, rota = '', janelaAte = 0;

/** Libera a animação de entrada dos blocos que chegarem a seguir (troca de área ou de aba). */
export function abrirEntrada(novaRota) {
  if (novaRota !== undefined) rota = novaRota;
  janelaAte = performance.now() + JANELA_MS;
  novoVigia();
}

function coletar(no, lista, nivel = 0) {
  if (no.nodeType !== 1 || no.matches('.esqueleto,.ticker,.ticker *')) return;
  if (no.matches(BLOCOS)) lista.push(no);
  else if (nivel < 4) for (const f of no.children) coletar(f, lista, nivel + 1);
}

function entrar(blocos) {
  const medidos = blocos.map((el) => [el, estaNaTela(el)]); // lê tudo antes de animar
  let ordem = 0;
  for (const [el, naTela] of medidos) {
    const atraso = naTela ? Math.min(ordem++, 8) * 40 : 0;
    quandoVisivel(el, naTela, () => animar(el, [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }],
      { duration: 380, delay: atraso, fill: 'backwards' }));
  }
}

// ------------------------------------------------------------ números e barras
const vistos = new Map();       // rota|rótulo → último valor mostrado
const tratados = new WeakSet(); // elementos já examinados
const emCurso = new Set();      // contagens que a impressão precisa concluir

/** "R$ 1.130.070,00" → { antes:'R$ ', n:1130070, casas:2, depois:'' } (null se não for um valor simples). */
export function lerValor(texto) {
  const m = /^([-−]?\s?(?:R\$)?\s*)([-−]?\d{1,3}(?:\.\d{3})*|[-−]?\d+)(?:,(\d+))?(\s?(?:mi|mil|%|m|un\.)?)$/.exec(texto.trim());
  if (!m) return null;
  return { antes: m[1], n: Number(`${m[2].replace(/\./g, '').replace('−', '-')}.${m[3] || 0}`), casas: (m[3] || '').length, depois: m[4] };
}

function contar(no, de, v, final) {
  const t0 = performance.now(), dur = 750;
  const fmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: v.casas, maximumFractionDigits: v.casas });
  const fim = () => { no.nodeValue = final; emCurso.delete(fim); };
  emCurso.add(fim);
  const passo = (t) => {
    if (!emCurso.has(fim)) return;
    const x = Math.min(1, Math.max(0, (t - t0) / dur));
    if (x >= 1 || !no.isConnected) return fim();
    no.nodeValue = v.antes + fmt.format(de + (v.n - de) * (1 - (1 - x) ** 3)) + v.depois;
    requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

function valores() {
  for (const val of raiz.querySelectorAll('.kpi .val, .meta-num')) {
    if (tratados.has(val)) continue;
    tratados.add(val);
    const no = val.childNodes.length === 1 && val.firstChild.nodeType === 3 ? val.firstChild : null;
    const final = no?.nodeValue, v = final && lerValor(final);
    if (!v) continue;
    const chave = `${rota}|${val.parentElement.querySelector('.lbl')?.textContent || val.className}`;
    const ant = vistos.get(chave);
    vistos.set(chave, v);
    if (ant && ant.n === v.n && ant.depois === v.depois) continue;
    const de = ant && ant.antes === v.antes && ant.depois === v.depois ? ant.n : 0;
    if (Math.abs(v.n - de) < 1) continue;
    quandoVisivel(val, estaNaTela(val), () => contar(no, de, v, final));
  }
  for (const b of raiz.querySelectorAll('.progress > div, .bars .bar > div')) {
    if (tratados.has(b)) continue;
    tratados.add(b);
    const rot = b.closest('.bar-row')?.firstElementChild?.textContent || b.closest('[aria-label]')?.getAttribute('aria-label') || '';
    const chave = `${rota}|barra|${rot}`, w = parseFloat(b.style.width) || 0, ant = vistos.get(chave);
    vistos.set(chave, w);
    if (!w || ant === w) continue;
    quandoVisivel(b, estaNaTela(b), () => animar(b, [{ transform: `scaleX(${ant ? ant / w : 0})` }, { transform: 'none' }], { duration: 750 }));
  }
}

// ----------------------------------------------------------------- ligação geral
/** Observa a área de conteúdo: novas áreas ganham movimento sem código próprio. */
export function observarConteudo(el) {
  raiz = el;
  if (!vigia) novoVigia();
  new MutationObserver((muds) => {
    if (reduzido()) return;
    const novos = [];
    let relevante = false;
    const naJanela = performance.now() < janelaAte;
    for (const m of muds) {
      if (m.target.closest?.('.ticker,.informe')) continue;
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1 || !n.isConnected) continue;
        relevante = true;
        if (naJanela) coletar(n, novos);
      }
    }
    if (novos.length) entrar([...new Set(novos)]);
    if (relevante) valores();
  }).observe(el, { childList: true, subtree: true });
}

// Digitar ou clicar encerra a janela: filtrar uma lista não repete a entrada.
['pointerdown', 'keydown', 'input'].forEach((ev) => addEventListener(ev, () => { janelaAte = 0; }, { capture: true, passive: true }));

// Abas: o traço cresce na aba escolhida e o painel novo entra.
document.addEventListener('click', (ev) => {
  const b = ev.target.closest?.('.tabs button');
  if (!b || !raiz?.contains(b)) return;
  const grupo = [...raiz.querySelectorAll('.tabs')].indexOf(b.closest('.tabs'));
  if (b.classList.contains('active')) return;
  abrirEntrada();
  requestAnimationFrame(() => {
    const ativa = raiz.querySelectorAll('.tabs')[grupo]?.querySelector('button.active');
    if (ativa) animar(ativa, [{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 260, pseudoElement: '::after' });
  });
}, true);

// O PDF da Análise Mensal sai sempre com os valores finais.
addEventListener('beforeprint', () => {
  [...emCurso].forEach((f) => f());
  document.getAnimations().forEach((a) => { try { a.finish(); } catch { /* animação contínua */ } });
});

// ------------------------------------------------------------------ menu lateral
/** Marcador do menu: desliza até a área atual. */
export function marcarMenu(nav) {
  const ativo = nav.querySelector('a.active');
  let m = nav.querySelector('.nav-marca');
  if (!m) {
    m = document.createElement('span'); m.className = 'nav-marca'; m.setAttribute('aria-hidden', 'true'); nav.prepend(m);
    new ResizeObserver(() => posicionar(nav, false)).observe(nav);
  }
  nav.classList.toggle('com-marca', !!ativo);
  posicionar(nav, true);
}
function posicionar(nav, deslizar) {
  const ativo = nav.querySelector('a.active'), m = nav.querySelector('.nav-marca');
  if (!ativo || !m) return;
  const primeira = !m.style.height;
  if (!deslizar || primeira) m.style.transition = 'none';
  m.style.height = `${ativo.offsetHeight}px`;
  m.style.transform = `translateY(${ativo.offsetTop}px)`;
  if (!deslizar || primeira) { m.offsetHeight; m.style.transition = ''; }
}
