/* =====================================================================
   INFORME ACRO — notícias que movimentam o setor, com giro automático.
   • Carrossel no início do portal e nesta área (edição mais recente).
   • A gestão publica a edição enviando o PDF do Informe (texto
     selecionável, 1 a 3 páginas, até 12 notícias). O PDF é lido no
     navegador com o mesmo leitor do portal v168 e guardado para consulta.
   • Também é possível publicar ou corrigir notícias manualmente.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, modal, lerForm, toast, erro, confirmar, dataBR, hojeISO, aoSair, limparTimers, uid, abrirArquivo } from '../util.js';
import { ICONES } from '../catalogo.js';

const LIB_INFORME = '../../assets/vendor/acro-informe.min.js'; // leitor de PDF (pdf-lib, MIT)

async function carregar() {
  const noticias = (await db.registros('informe', { tipo: 'noticia' }))
    .sort((a, b) => (b.dados.edicao || '').localeCompare(a.dados.edicao || '') || (a.dados.ordem ?? 0) - (b.dados.ordem ?? 0));
  const edicoes = await db.registros('informe', { tipo: 'edicao' });
  const atual = noticias[0]?.dados.edicao;
  return { noticias, atuais: noticias.filter((n) => n.dados.edicao === atual), atual, pdf: edicoes.find((e) => e.dados.edicao === atual) };
}

/** Monta o carrossel (giro de N segundos, pausa, anterior/próxima). */
function carrossel(box, atuais, { compacto = false, pdf = null } = {}) {
  let i = 0, pausado = false, timer = null, inicioGiro = 0;
  const ms = CONFIG.GIRO_INFORME_SEGUNDOS * 1000;
  const desenhar = () => {
    if (!atuais.length) { box.innerHTML = '<div class="card empty">Nenhuma notícia publicada ainda.</div>'; return; }
    const n = atuais[i].dados;
    box.innerHTML = `<article class="informe ${compacto ? 'compacto' : ''}" aria-roledescription="carrossel" aria-label="Notícias que movimentam o setor">
      <div class="row"><span class="data">INFORME ACRO · ${esc(dataBR(n.edicao))}</span><span class="spacer"></span>
        <span class="small" style="color:#cfe6da">${i + 1} / ${atuais.length}</span></div>
      <div class="eyebrow" style="color:#cfe6da;margin-top:8px">O que está acontecendo · ${esc(n.fonte || '')}</div>
      <h2>${esc(n.titulo)}</h2><p style="color:#e2f0e8">${esc(n.resumo)}</p>
      <div class="bloco"><h4>Impacto para movimentação de cargas, içamento, amarração e inspeções</h4>
        <strong class="small">Possibilidades de atuação:</strong>
        <ul>${(n.impactos || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
      <div class="row" style="justify-content:center;margin-top:10px">
        <button class="btn secondary sm" data-ant aria-label="Notícia anterior">‹</button>
        <button class="btn lime sm" data-pausa>${pausado ? '▶ Retomar rolagem automática' : '❚❚ Pausar rolagem automática'}</button>
        <button class="btn secondary sm" data-prox aria-label="Próxima notícia">›</button>
        ${n.link ? `<a class="btn ghost sm" style="color:var(--lime)" href="${esc(n.link)}" target="_blank" rel="noopener">${esc(n.dominio || n.fonte || 'Fonte')}</a>` : ''}
        ${pdf ? '<button class="btn ghost sm" style="color:var(--lime)" data-pdf>Abrir PDF do informe</button>' : ''}
      </div>
      <div class="dots">${atuais.map((_, k) => `<button aria-label="Selecionar notícia ${k + 1}" class="${k === i ? 'active' : ''}" data-ir="${k}"></button>`).join('')}</div>
      <div class="timerbar"><div class="tb"></div></div>
    </article>`;
    box.querySelector('[data-ant]').onclick = () => ir(i - 1);
    box.querySelector('[data-prox]').onclick = () => ir(i + 1);
    box.querySelector('[data-pausa]').onclick = () => { pausado = !pausado; agendar(); desenhar(); };
    box.querySelectorAll('[data-ir]').forEach((b) => (b.onclick = () => ir(Number(b.dataset.ir))));
    box.querySelector('[data-pdf]')?.addEventListener('click', () => abrirArquivo(db.urlArquivo('informe', pdf.dados.caminho)).catch((e) => erro(e)));
    const tb = box.querySelector('.tb');
    tb.style.transition = 'none'; tb.style.width = '0';
    if (!pausado && atuais.length > 1) requestAnimationFrame(() => { tb.style.transition = `width ${Math.max(0, ms - (Date.now() - inicioGiro))}ms linear`; tb.style.width = '100%'; });
  };
  const agendar = () => {
    clearTimeout(timer);
    if (pausado || atuais.length < 2) return;
    inicioGiro = Date.now();
    timer = setTimeout(() => ir(i + 1), ms);
  };
  const ir = (k) => { i = (k + atuais.length) % atuais.length; agendar(); desenhar(); };
  aoSair(() => clearTimeout(timer));
  agendar(); desenhar();
}

/** Carrossel compacto exibido no início do portal. */
export async function carrosselInicio(el) {
  const { atuais, pdf } = await carregar();
  carrossel(el, atuais, { compacto: true, pdf });
}

export async function render(el, ctx) {
  limparTimers();
  const { noticias, atuais, atual, pdf } = await carregar();
  el.innerHTML = cabecalho('Informe ACRO', 'Notícias que movimentam o setor',
    `Giro automático · ${CONFIG.GIRO_INFORME_SEGUNDOS} segundos por notícia. Edição de ${dataBR(atual)}.`,
    ctx.gestao ? `<label class="btn">${ICONES.upload} Publicar PDF do informe<input type="file" id="pdfimp" accept="application/pdf,.pdf" hidden></label>
      <button class="btn secondary" id="nova">${ICONES.mais} Notícia manual</button>` : '') +
    `<div id="carrossel"></div><div class="card" style="margin-top:16px" id="arquivo"></div>`;
  carrossel(el.querySelector('#carrossel'), atuais, { pdf });

  const a = el.querySelector('#arquivo');
  a.innerHTML = `<div class="card-head"><h3>Todas as notícias publicadas</h3></div>
    ${noticias.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Edição</th><th>Título</th><th>Fonte</th>${ctx.gestao ? '<th></th>' : ''}</tr></thead><tbody>
    ${noticias.map((n) => `<tr><td data-label="Edição">${dataBR(n.dados.edicao)}</td><td data-label="Título">${esc(n.dados.titulo)}</td><td data-label="Fonte">${esc(n.dados.fonte || '')}</td>
      ${ctx.gestao ? `<td><button class="btn ghost sm" data-ed="${n.id}">${ICONES.editar}</button><button class="btn ghost sm" data-del="${n.id}">${ICONES.lixo}</button></td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Sem notícias.</p>'}`;
  a.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => editar(noticias.find((n) => n.id === b.dataset.ed))));
  a.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmar('Excluir esta notícia do Informe?', { perigo: true, ok: 'Excluir' }))) return;
    try { await db.atualizar(b.dataset.del, { excluido: true }); toast('Notícia excluída.'); render(el, ctx); } catch (e) { erro(e); }
  }));

  const editar = (reg) => {
    const d = reg?.dados || { edicao: hojeISO(), impactos: [] };
    const m = modal({
      titulo: reg ? 'Editar notícia' : 'Publicar notícia', largo: true,
      corpo: `<form class="form-grid" id="f">
        <label class="field"><span>Data da edição *</span><input class="input" type="date" name="edicao" value="${esc(d.edicao)}" required></label>
        <label class="field"><span>Fonte</span><input class="input" name="fonte" value="${esc(d.fonte || '')}" placeholder="Ex.: Brasil Energia"></label>
        <label class="field full"><span>Link da fonte</span><input class="input" name="link" type="url" value="${esc(d.link || '')}"></label>
        <label class="field full"><span>Título *</span><input class="input" name="titulo" value="${esc(d.titulo || '')}" required></label>
        <label class="field full"><span>O que está acontecendo (síntese) *</span><textarea class="input" name="resumo" required>${esc(d.resumo || '')}</textarea></label>
        <label class="field full"><span>Possibilidades de atuação (uma por linha)</span><textarea class="input" name="impactos">${esc((d.impactos || []).join('\n'))}</textarea></label>
      </form>`,
      rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-salvar>Publicar</button>',
    });
    m.el.querySelector('[data-salvar]').onclick = async () => {
      const f = m.el.querySelector('#f'); if (!f.reportValidity()) return;
      const v = lerForm(f);
      const dados = { ...v, impactos: v.impactos.split('\n').map((x) => x.trim()).filter(Boolean) };
      try {
        if (reg) await db.atualizar(reg.id, { dados: { ...reg.dados, ...dados } });
        else await db.criar('informe', { tipo: 'noticia', dados, visibilidade: 'equipe' });
        toast('Informe publicado.'); m.fechar(); render(el, ctx);
      } catch (e) { erro(e, 'Não foi possível publicar o informe.'); }
    };
  };
  el.querySelector('#nova')?.addEventListener('click', () => editar(null));

  // Publicação pelo PDF (mesmo leitor do portal v168).
  el.querySelector('#pdfimp')?.addEventListener('change', async (ev) => {
    const arq = ev.target.files[0]; ev.target.value = '';
    if (!arq) return;
    try {
      if (arq.size > 10 * 1048576) throw new Error('O PDF deve ter até 10 MB.');
      const { parseNewsPdf } = await import(LIB_INFORME);
      const ed = await parseNewsPdf(await arq.arrayBuffer());
      const m = modal({
        titulo: `Prévia do Informe · ${ed.editionLabel}`, largo: true,
        corpo: `<div class="alert info">${ed.items.length} notícia(s) reconhecida(s). Confira antes de publicar; a edição passa a aparecer no carrossel de toda a equipe.</div>
          ${ed.items.map((n, k) => `<div class="card" style="box-shadow:none;margin-bottom:8px"><div class="small muted">${k + 1}. ${esc(n.source)} · ${esc(n.domain)}</div><strong>${esc(n.title)}</strong><p class="small">${esc(n.summary)}</p><ul class="small">${n.impacts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}`,
        rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Publicar edição</button>',
      });
      m.el.querySelector('[data-ok]').onclick = async () => {
        try {
          const caminho = `${ed.editionDate}/${uid()}.pdf`;
          await db.enviarArquivo('informe', caminho, arq);
          await db.criar('informe', { tipo: 'edicao', visibilidade: 'equipe', dados: { edicao: ed.editionDate, rotulo: ed.editionLabel, caminho, arquivo: arq.name } });
          await db.criarVarios('informe', ed.items.map((n, k) => ({ tipo: 'noticia', visibilidade: 'equipe', dados: {
            edicao: ed.editionDate, ordem: k, fonte: n.source, dominio: n.domain, link: `https://${n.domain.replace(/^https?:\/\//, '')}`,
            titulo: n.title, resumo: n.summary, impactos: n.impacts } })));
          toast('Informe publicado para toda a equipe.'); m.fechar(); render(el, ctx);
        } catch (e) { erro(e, 'Não foi possível publicar o informe.'); }
      };
    } catch (e) { erro(e, 'Não foi possível ler o PDF do informe.'); }
  });
}
