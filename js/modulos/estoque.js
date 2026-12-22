/* =====================================================================
   ESTOQUE — disponibilidade de itens da filial RJ, com giro automático.
   A gestão importa a planilha (Código, Descrição e Saldo Disp.); a equipe
   consulta. Unidade como no portal v168: descrição iniciada por "CA"
   (cabo de aço) = metros; demais itens = unidades.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho, abrirImportador, tabelaPrevia } from '../comum.js';
import { esc, norm, num, paraNumero, dataHoraBR, debounce, opcoes, aoSair, limparTimers } from '../util.js';
import { ICONES } from '../catalogo.js';
import { reduzido } from '../movimento.js';

const CAMPOS = [
  { campo: 'codigo', rotulos: ['Código', 'Codigo', 'Código produto', 'Cód. Item', 'Cod Item', 'Item'], obrigatorio: true },
  { campo: 'descricao', rotulos: ['Descrição', 'Descricao', 'Descrição produto', 'Produto'], obrigatorio: true },
  { campo: 'quantidade', rotulos: ['Saldo Disp.', 'Saldo Disp', 'Saldo Disponível', 'Quantidade', 'Estoque', 'Qtde'], obrigatorio: true },
  { campo: 'familia', rotulos: ['Família', 'Familia', 'Grupo', 'Família material'] },
  { campo: 'unidade', rotulos: ['Unidade', 'UN', 'UM'] },
];

export async function render(el, ctx) {
  limparTimers();
  const [base] = await db.bases('estoque', { referencia: 'atual' });
  const itens = (base?.linhas || []).map((x) => ({ ...x, quantidade: paraNumero(x.quantidade) ?? 0 }));
  const familias = [...new Set(itens.map((x) => x.familia || 'Sem família'))].sort();
  const baixo = (x) => x.quantidade < CONFIG.ESTOQUE_BAIXO;
  const un = (x) => x.unidade || unidadePadrao(x.descricao);

  el.innerHTML = cabecalho('Estoque · giro automático', 'Disponibilidade de itens',
    'Acompanhe a posição disponível dos itens e identifique rapidamente os níveis baixos.',
    ctx.gestao ? `<button class="btn" id="importar">${ICONES.upload} Atualizar base</button>` : '') + `
    <div class="grid grid-4" style="margin-bottom:16px">
      <div class="kpi accent"><div class="lbl">Itens na base</div><div class="val">${num(itens.length)}</div><div class="sub">${base ? 'Atualizado em ' + dataHoraBR(base.importado_em) : 'Base ainda não publicada'}</div></div>
      <div class="kpi"><div class="lbl">Com estoque baixo</div><div class="val">${num(itens.filter(baixo).length)}</div><div class="sub">abaixo de ${CONFIG.ESTOQUE_BAIXO}</div></div>
      <div class="kpi"><div class="lbl">Famílias</div><div class="val">${num(familias.length)}</div></div>
      <div class="kpi"><div class="lbl">Atualizado por</div><div class="val" style="font-size:1rem">${esc(base?.importado_por || '—')}</div></div>
    </div>
    <div class="card">
      <div class="toolbar">
        <input class="input search" id="busca" placeholder="Buscar código ou descrição">
        <select class="input" id="familia">${opcoes(familias, '', 'Todas as famílias')}</select>
        <label class="small row" style="gap:6px"><input type="checkbox" id="sobaixo"> Somente estoque baixo</label>
        <button class="btn secondary sm" id="giro">❚❚ Pausar giro</button>
      </div>
      <div class="ticker" id="ticker" aria-label="Quadro de estoque com rolagem automática"><div class="ticker-inner" id="lista"></div></div>
    </div>`;

  const filtrar = () => {
    const q = norm(el.querySelector('#busca').value);
    const f = el.querySelector('#familia').value;
    const sb = el.querySelector('#sobaixo').checked;
    return itens.filter((x) => (!q || norm(`${x.codigo} ${x.descricao}`).includes(q))
      && (!f || (x.familia || 'Sem família') === f) && (!sb || baixo(x)));
  };
  const linha = (x) => `<div class="item ${baixo(x) ? 'baixo' : ''}"><span><strong>${esc(x.codigo)}</strong></span>
    <span>${esc(x.descricao)}<br><span class="small muted">${esc(x.familia || 'Sem família')}</span></span>
    <span class="q">${num(x.quantidade)} ${esc(un(x))}${baixo(x) ? '<br><span class="badge danger">baixo</span>' : ''}</span></div>`;
  const quadro = quadroGiro(el.querySelector('#ticker'), linha, { velocidade: 24, minimo: 8 });
  const desenhar = () => {
    const l = filtrar();
    if (!l.length) return quadro.vazio(itens.length ? 'Nenhum item para os filtros.' : 'Nenhum item disponível. Um administrador precisa publicar a planilha de estoque.');
    quadro.definir(l);
  };
  const giro = el.querySelector('#giro');
  if (reduzido()) giro.classList.add('hidden'); // lista completa com rolagem comum: não há giro para pausar
  giro.onclick = () => { const p = quadro.alternar(); giro.textContent = p ? '▶ Retomar giro' : '❚❚ Pausar giro'; };
  el.querySelector('#busca').oninput = debounce(desenhar);
  el.querySelector('#familia').onchange = desenhar;
  el.querySelector('#sobaixo').onchange = desenhar;
  desenhar();

  el.querySelector('#importar')?.addEventListener('click', () => abrirImportador({
    titulo: 'Atualizar base de estoque',
    descricao: 'Envie a planilha de estoque. A nova base substitui a anterior para toda a equipe.',
    campos: CAMPOS,
    aba: (nomes) => nomes.find((n) => !/leia/i.test(n)) || nomes[0],
    modelo: { arquivo: 'Modelo - Estoque ACRO.xlsx', abas: { Estoque: [['Código', 'Descrição', 'Saldo Disp.', 'Família'], ['00137', 'LUVA ACO 1/2 ACRO', 25, 'LUVA E PRESILHA DE AÇO']] } },
    processar: (objs) => {
      const erros = [];
      const linhas = objs.filter((o) => o.codigo || o.descricao || o.quantidade != null).map((o, i) => {
        const l = { codigo: String(o.codigo ?? '').trim(), descricao: String(o.descricao ?? '').trim(), familia: o.familia || '', unidade: o.unidade || '', quantidade: paraNumero(o.quantidade) };
        if (!l.codigo || !l.descricao || l.quantidade === null) erros.push(`A linha ${i + 2} precisa ter código, descrição e quantidade válidos.`);
        return l;
      });
      if (!linhas.length) erros.push('A planilha não contém itens de estoque.');
      return { dados: linhas, erros, previa: `<div class="alert info">${linhas.length} itens lidos · ${linhas.filter(baixo).length} com estoque baixo.</div>` + tabelaPrevia(linhas, [['codigo', 'Código'], ['descricao', 'Descrição'], ['familia', 'Família'], ['quantidade', 'Qtde']]) };
    },
    confirmar: async (linhas, _f, arq) => { await db.substituirBase('estoque', 'principal', 'atual', [{ responsavel: null, linhas }], arq.name); render(el, ctx); return 'Base de estoque atualizada.'; },
  }));
}

/** Unidade padrão (regra do portal v168): cabo de aço ("CA…") em metros; demais em unidades. */
export const unidadePadrao = (descricao) => (String(descricao || '').trim().toUpperCase().startsWith('CA') ? 'm' : 'un.');

/** Quadro compacto de estoque em giro, exibido no início do portal. */
export async function giroInicio(el) {
  const [base] = await db.bases('estoque', { referencia: 'atual' });
  const itens = (base?.linhas || []).map((x) => ({ ...x, quantidade: paraNumero(x.quantidade) ?? 0 }));
  el.innerHTML = `<div class="card" style="height:100%"><div class="card-head" style="margin-bottom:8px"><div><div class="eyebrow">Estoque · giro automático</div><h3 style="margin:0">Disponibilidade de itens</h3></div>
    <a class="btn secondary sm" href="#/estoque">Abrir</a></div>
    <div class="ticker" style="height:300px"><div class="ticker-inner" id="mini"></div></div>
    <div class="row mini-pe"><p class="small muted">${itens.length ? `${num(itens.length)} itens · ${num(itens.filter((x) => x.quantidade < CONFIG.ESTOQUE_BAIXO).length)} com estoque baixo` : 'Base de estoque ainda não publicada.'}</p><span class="spacer"></span><button class="btn ghost sm" id="mini-giro" aria-label="Pausar giro do estoque">❚❚</button></div></div>`;
  const lista = el.querySelector('#mini');
  const linha = (x) => `<div class="item ${x.quantidade < CONFIG.ESTOQUE_BAIXO ? 'baixo' : ''}" style="grid-template-columns:80px 1fr 80px"><strong class="small">${esc(x.codigo)}</strong><span class="small">${esc(x.descricao)}</span><span class="q small">${num(x.quantidade)} ${esc(x.unidade || unidadePadrao(x.descricao))}</span></div>`;
  const quadro = quadroGiro(lista.parentElement, linha, { velocidade: 21, minimo: 6 });
  const b = el.querySelector('#mini-giro');
  if (!itens.length) { b.remove(); return quadro.vazio('Nenhum item disponível.'); }
  quadro.definir(itens);
  if (reduzido() || itens.length <= 6) return b.remove();
  b.onclick = () => { const p = quadro.alternar(); b.textContent = p ? '▶' : '❚❚'; b.setAttribute('aria-label', p ? 'Retomar giro do estoque' : 'Pausar giro do estoque'); };
}

/**
 * Quadro com giro contínuo. Mantém só 16 linhas na página e as reaproveita: a que sai
 * por cima volta por baixo com o item seguinte. Assim 3 mil itens pesam o mesmo que 16.
 * Com "reduzir movimento" (ou poucos itens) vira uma lista completa com rolagem comum.
 */
function quadroGiro(quadro, linha, { velocidade, minimo }) {
  const LINHAS = 16;
  const lista = quadro.querySelector('.ticker-inner');
  let itens = [], inicio = 0, desloc = 0, alturas = 0, gira = false, pausado = false, sobre = false, visivel = true, raf = 0, antes = 0;
  const no = (k) => { const t = document.createElement('template'); t.innerHTML = linha(itens[((k % itens.length) + itens.length) % itens.length]).trim(); return t.content.firstElementChild; };
  const mover = (dy) => {
    desloc += dy;
    let h;
    while (desloc >= (h = alturas ||= lista.firstElementChild.offsetHeight) && h) { // uma linha saiu por cima
      desloc -= h; lista.firstElementChild.remove(); lista.append(no(inicio + LINHAS)); inicio++; alturas = 0;
    }
    while (desloc < 0) { // rolagem manual para trás
      inicio--; lista.lastElementChild.remove(); lista.prepend(no(inicio)); alturas = lista.firstElementChild.offsetHeight; desloc += alturas;
      if (!alturas) { desloc = 0; break; }
    }
    lista.style.transform = `translateY(${-desloc}px)`;
  };
  const passo = (t) => { mover(Math.min(100, t - antes) / 1000 * velocidade); antes = t; raf = requestAnimationFrame(passo); };
  const avaliar = () => {
    const deve = gira && !pausado && !sobre && visivel;
    if (deve && !raf) { antes = performance.now(); raf = requestAnimationFrame(passo); }
    if (!deve && raf) { cancelAnimationFrame(raf); raf = 0; }
  };
  quadro.tabIndex = 0;
  const parar = (v) => () => { sobre = v; avaliar(); };
  quadro.addEventListener('mouseenter', parar(true)); quadro.addEventListener('mouseleave', parar(false));
  quadro.addEventListener('focus', parar(true)); quadro.addEventListener('blur', parar(false));
  quadro.addEventListener('wheel', (e) => { if (gira && !raf) { mover(e.deltaY); e.preventDefault(); } }, { passive: false });
  quadro.addEventListener('keydown', (e) => { const d = { ArrowDown: 60, ArrowUp: -60 }[e.key]; if (gira && d) { mover(d); e.preventDefault(); } });
  const io = new IntersectionObserver(([e]) => { visivel = e.isIntersecting; avaliar(); }); // fora da tela, não gasta nada
  io.observe(quadro);
  aoSair(() => { gira = false; avaliar(); io.disconnect(); });
  const preparar = (girar) => {
    gira = girar; inicio = 0; desloc = 0; alturas = 0; lista.style.transform = '';
    quadro.classList.toggle('girando', girar); quadro.classList.toggle('estatico', !girar); quadro.scrollTop = 0;
  };
  return {
    vazio(msg) { preparar(false); lista.innerHTML = `<p class="empty">${msg}</p>`; avaliar(); },
    definir(novos) {
      itens = novos; preparar(!reduzido() && itens.length > minimo);
      lista.innerHTML = gira ? '' : itens.map(linha).join('');
      if (gira) for (let k = 0; k < LINHAS; k++) lista.append(no(k));
      avaliar();
    },
    alternar() { pausado = !pausado; avaliar(); return pausado; },
  };
}
