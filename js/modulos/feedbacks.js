/* =====================================================================
   FEEDBACKS DA EQUIPE — gestão de desenvolvimento.
   • Gestor de feedbacks (quem tem a área Gestão — Thiago Abreu):
     cadastra, edita e consulta registros de todos.
   • Colaborador: consulta os próprios registros (somente leitura).
   Período no formato AAAA.S (ex.: 2026.1 = 1º semestre).
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, dataBR, toast, erro, opcoes, lerForm, modal, hojeISO, confirmar } from '../util.js';
import { ICONES } from '../catalogo.js';

const semestreAtual = () => { const d = new Date(); return `${d.getFullYear()}.${d.getMonth() < 6 ? 1 : 2}`; };

export async function render(el, ctx) {
  const gerente = ctx.pode('gestao');
  const regs = await db.registros('feedbacks', { tipo: 'feedback' });
  const pessoas = ctx.perfis.filter((p) => p.ativo && p.papel !== 'aprendiz' && p.nome !== ctx.perfil.nome).map((p) => p.nome);
  const periodos = [...new Set(regs.map((r) => r.dados.periodo))].sort().reverse();
  let fPessoa = '', fPeriodo = '', de = '', ate = '';

  el.innerHTML = cabecalho('Gestão de desenvolvimento', 'Feedbacks da equipe',
    gerente ? 'Cadastre, edite e consulte os registros por data de postagem.' : 'Consulte seus registros de desenvolvimento em modo somente leitura.',
    gerente ? `<button class="btn" id="novo">${ICONES.mais} Adicionar comentário</button>` : '') + `
    <div class="card"><div class="toolbar">
      ${gerente ? `<select class="input" id="fp" aria-label="Filtrar feedbacks por colaborador">${opcoes(pessoas, '', 'Todos os colaboradores')}</select>` : ''}
      <select class="input" id="fs" aria-label="Filtrar feedbacks por ano e semestre">${opcoes(periodos, '', 'Todos os períodos')}</select>
      <label class="small">De <input class="input" type="date" id="de"></label><label class="small">Até <input class="input" type="date" id="ate"></label>
    </div><div id="lista"></div></div>`;

  const desenhar = () => {
    if (de && ate && de > ate) { el.querySelector('#lista').innerHTML = '<div class="alert warn">A data inicial não pode ser posterior à data final.</div>'; return; }
    const l = regs.filter((r) => (!fPessoa || r.responsavel === fPessoa) && (!fPeriodo || r.dados.periodo === fPeriodo)
      && (!de || r.dados.data >= de) && (!ate || r.dados.data <= ate)).sort((a, b) => (b.dados.data || '').localeCompare(a.dados.data || ''));
    el.querySelector('#lista').innerHTML = l.length ? l.map((r) => `<div class="card" style="box-shadow:none;margin-bottom:10px">
      <div class="row"><strong>${esc(r.responsavel)}</strong><span class="badge">${esc(r.dados.periodo)}</span><span class="small muted">Postado em ${dataBR(r.dados.data)} por ${esc(r.dados.autor || '')}</span>
      <span class="spacer"></span>${gerente ? `<button class="btn ghost sm" data-ed="${r.id}">${ICONES.editar}</button><button class="btn ghost sm" data-del="${r.id}">${ICONES.lixo}</button>` : ''}</div>
      <p style="white-space:pre-wrap;margin:8px 0 0">${esc(r.dados.comentario)}</p></div>`).join('')
      : '<p class="empty">Nenhum feedback encontrado para o período selecionado.</p>';
    el.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => editar(regs.find((r) => r.id === b.dataset.ed))));
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      if (!(await confirmar('Excluir este feedback?', { perigo: true, ok: 'Excluir' }))) return;
      try { await db.atualizar(b.dataset.del, { excluido: true }); toast('Feedback excluído.'); render(el, ctx); } catch (e) { erro(e); }
    }));
  };

  const editar = (reg) => {
    const d = reg?.dados || {};
    const m = modal({
      titulo: 'Registro de feedback',
      corpo: `<form id="f" class="form-grid">
        <label class="field"><span>Colaborador *</span><select class="input" name="_pessoa" required>${opcoes(pessoas, reg?.responsavel, 'Selecione…')}</select></label>
        <label class="field"><span>Ano e semestre *</span><input class="input" name="periodo" required pattern="\\d{4}\\.[12]" value="${esc(d.periodo || semestreAtual())}" placeholder="2026.2"></label>
        <label class="field full"><span>Comentário do feedback *</span><textarea class="input" name="comentario" required placeholder="Registre o feedback de forma clara e objetiva.">${esc(d.comentario || '')}</textarea></label>
      </form><p class="small muted">A data de postagem será registrada automaticamente.</p>`,
      rodape: '<button class="btn secondary" data-fechar>Fechar formulário</button><button class="btn" data-ok>Salvar feedback</button>',
    });
    m.el.querySelector('[data-ok]').onclick = async () => {
      const f = m.el.querySelector('#f');
      if (!f.reportValidity()) return toast('Informe o ano e o semestre, por exemplo 2026.1 ou 2026.2.', 'erro');
      const { _pessoa, ...v } = lerForm(f);
      try {
        if (reg) await db.atualizar(reg.id, { dados: { ...d, ...v }, responsavel: _pessoa });
        else await db.criar('feedbacks', { tipo: 'feedback', dados: { ...v, data: hojeISO(), autor: ctx.perfil.nome }, responsavel: _pessoa, visibilidade: 'responsavel' });
        toast('Feedback salvo com sucesso.'); m.fechar(); render(el, ctx);
      } catch (e) { erro(e, 'Não foi possível salvar o feedback.'); }
    };
  };

  el.querySelector('#novo')?.addEventListener('click', () => editar(null));
  el.querySelector('#fp')?.addEventListener('change', (e) => { fPessoa = e.target.value; desenhar(); });
  el.querySelector('#fs').onchange = (e) => { fPeriodo = e.target.value; desenhar(); };
  el.querySelector('#de').onchange = (e) => { de = e.target.value; desenhar(); };
  el.querySelector('#ate').onchange = (e) => { ate = e.target.value; desenhar(); };
  desenhar();
}
