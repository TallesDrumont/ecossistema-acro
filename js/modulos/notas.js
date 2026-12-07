/* =====================================================================
   NOTAS — espaço individual e privado.
   Visibilidade "privado": nem a gestão nem o administrador conseguem ler
   (regra garantida no banco). Anexos ficam no bucket "privado", em uma
   pasta com o id do próprio usuário.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, norm, dataHoraBR, tamanho, toast, erro, confirmar, debounce, lerForm, uid, modal, abrirArquivo } from '../util.js';
import { ICONES } from '../catalogo.js';

const MAX_ANEXOS = 5;

export async function render(el, ctx) {
  const notas = await db.registros('notas', { tipo: 'nota' });
  el.innerHTML = cabecalho(`Espaço individual · ${ctx.perfil.nome}`, 'Notas',
    'Registre informações importantes sobre empresas e guarde arquivos pessoais em um espaço acessível somente por você.') + `
    <div class="alert ok">🔒 Suas notas e anexos são privados e vinculados ao seu login.</div>
    <div class="grid grid-2">
      <div class="card"><h3>Nova anotação</h3>${formNota()}</div>
      <div class="card"><div class="card-head"><h3>Minhas anotações</h3><input class="input" style="max-width:220px" id="q" placeholder="Buscar"></div><div id="lista"></div></div>
    </div>`;

  const ligarForm = (f, reg) => {
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const v = lerForm(f);
      const arqs = [...(f.anexos?.files || [])];
      const atuais = reg?.dados.anexos || [];
      if (atuais.length + arqs.length > MAX_ANEXOS) return toast(`Cada nota pode ter até ${MAX_ANEXOS} anexos.`, 'erro');
      if (arqs.some((a) => a.size > CONFIG.LIMITE_ANEXO_NOTA_MB * 1048576)) return toast(`Selecione arquivos de até ${CONFIG.LIMITE_ANEXO_NOTA_MB} MB cada.`, 'erro');
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const anexos = [...atuais];
        for (const a of arqs) {
          const caminho = `${ctx.perfil.id}/${uid()}-${a.name.replace(/[^\w.\-]+/g, '_')}`;
          await db.enviarArquivo('privado', caminho, a);
          anexos.push({ nome: a.name, tamanho: a.size, caminho });
        }
        const dados = { ...(reg?.dados || {}), ...v, anexos };
        if (reg) await db.atualizar(reg.id, { dados }); else await db.criar('notas', { tipo: 'nota', dados, visibilidade: 'privado', responsavel: null });
        toast('Anotação salva.'); document.querySelector('.modal-back')?.remove(); render(el, ctx);
      } catch (e) { erro(e, 'Não foi possível salvar a nota.'); btn.disabled = false; }
    };
  };
  ligarForm(el.querySelector('form'));

  const desenhar = () => {
    const q = norm(el.querySelector('#q').value);
    const l = notas.filter((n) => !q || norm(`${n.dados.titulo} ${n.dados.empresa} ${n.dados.texto}`).includes(q));
    el.querySelector('#lista').innerHTML = l.length ? l.map((n) => `<div class="card" style="box-shadow:none;margin-bottom:10px">
      <div class="row"><strong>${esc(n.dados.titulo || 'Sem título')}</strong>${n.dados.empresa ? `<span class="badge">${esc(n.dados.empresa)}</span>` : ''}<span class="spacer"></span>
        <button class="btn ghost sm" data-ed="${n.id}">${ICONES.editar}</button><button class="btn ghost sm" data-del="${n.id}">${ICONES.lixo}</button></div>
      <p style="white-space:pre-wrap;margin:6px 0">${esc(n.dados.texto || '')}</p>
      ${(n.dados.anexos || []).map((a, i) => `<span class="row small" style="gap:6px"><button class="btn ghost sm" data-ab="${n.id}|${i}">📎 ${esc(a.nome)}</button><span class="muted">${tamanho(a.tamanho)}</span>
        <button class="btn ghost sm" data-rm="${n.id}|${i}" title="Remover anexo">✕</button></span>`).join('')}
      <p class="small muted" style="margin:4px 0 0">Atualizada em ${dataHoraBR(n.atualizado_em)}</p></div>`).join('')
      : '<p class="empty">Você ainda não tem anotações. Use o formulário ao lado para criar a primeira.</p>';
    el.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => {
      const n = notas.find((x) => x.id === b.dataset.ed);
      const m = modal({ titulo: 'Editar anotação', corpo: formNota(n.dados) });
      ligarForm(m.el.querySelector('form'), n);
    }));
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const n = notas.find((x) => x.id === b.dataset.del);
      if (!(await confirmar('Apagar esta anotação e seus anexos?', { perigo: true, ok: 'Apagar' }))) return;
      try { for (const a of n.dados.anexos || []) await db.removerArquivo('privado', a.caminho); await db.apagar(n.id); toast('Anotação apagada.'); render(el, ctx); }
      catch (e) { erro(e, 'Não foi possível apagar a nota.'); }
    }));
    el.querySelectorAll('[data-ab]').forEach((b) => (b.onclick = async () => {
      const [id, i] = b.dataset.ab.split('|'); const a = notas.find((x) => x.id === id).dados.anexos[i];
      try { await abrirArquivo(db.urlArquivo('privado', a.caminho)); } catch (e) { erro(e); }
    }));
    el.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = async () => {
      const [id, i] = b.dataset.rm.split('|'); const n = notas.find((x) => x.id === id); const a = n.dados.anexos[i];
      if (!(await confirmar(`Remover o anexo "${a.nome}"?`, { perigo: true, ok: 'Remover' }))) return;
      try { await db.removerArquivo('privado', a.caminho); await db.atualizar(n.id, { dados: { ...n.dados, anexos: n.dados.anexos.filter((_, k) => k !== Number(i)) } }); render(el, ctx); }
      catch (e) { erro(e, 'Não foi possível remover o anexo.'); }
    }));
  };
  el.querySelector('#q').oninput = debounce(desenhar);
  desenhar();
}

const formNota = (d = {}) => `<form class="form-grid">
  <label class="field full"><span>Título</span><input class="input" name="titulo" value="${esc(d.titulo || '')}" placeholder="Ex.: Retorno da proposta"></label>
  <label class="field full"><span>Empresa relacionada</span><input class="input" name="empresa" value="${esc(d.empresa || '')}" placeholder="Nome da empresa relacionada"></label>
  <label class="field full"><span>Anotação</span><textarea class="input" name="texto" placeholder="Escreva suas observações…">${esc(d.texto || '')}</textarea></label>
  <label class="field full"><span>Anexos</span><input class="input" type="file" name="anexos" multiple>
    <span class="hint">Até ${MAX_ANEXOS} arquivos por anotação, com até ${CONFIG.LIMITE_ANEXO_NOTA_MB} MB cada. Formatos diversos.</span></label>
  <div class="full"><button class="btn" type="submit">Salvar anotação</button></div></form>`;
