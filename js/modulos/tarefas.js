/* =====================================================================
   CHECKLIST DE TAREFAS — planner de rotina.
   • Jovem Aprendiz: registra as próprias tarefas (vendedor, datas, descrição).
   • Vendedor: vê, somente leitura, as tarefas em que foi selecionado.
   • Gestão: visão geral dos aprendizes.
   Farol: aguardando entrega · atendida no prazo (verde até a Data Final)
          · atendida com atraso (vermelho). Ao registrar a entrega, a
          descrição fica bloqueada. Só o administrador apaga todas.
   ===================================================================== */
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, norm, dataBR, hojeISO, toast, erro, confirmar, opcoes, lerForm, modal } from '../util.js';
import { ICONES } from '../catalogo.js';

// Farol do portal v168: aguardando entrega · atendida no prazo · atendida com atraso.
const farol = (d) => {
  if (!d.entrega) return ['azul', 'Aguardando entrega'];
  return d.entrega <= d.final ? ['verde', 'Atendida no prazo'] : ['vermelho', 'Atendida com atraso'];
};

export async function render(el, ctx) {
  const ehAprendiz = ctx.perfil.papel === 'aprendiz';
  const tarefas = await db.registros('tarefas', { tipo: 'tarefa' });
  const nomes = Object.fromEntries(ctx.perfis.map((p) => [p.id, p.nome]));
  // Opções do campo Vendedor: todos os perfis ativos, exceto Jovens Aprendizes (regra v168).
  const vendedores = ctx.perfis.filter((p) => p.ativo && p.papel !== 'aprendiz').map((p) => p.nome);
  const aprendizes = [...new Set(tarefas.map((t) => nomes[t.dono]).filter(Boolean))];
  let filtroAp = '', filtroFarol = '';

  const subt = ctx.gestao ? 'Consulte o histórico de atividades de cada Jovem Aprendiz.' : ehAprendiz ? 'Registre suas atividades e mantenha seu histórico em um só lugar.' : 'Acompanhe as tarefas em que você foi selecionado como vendedor.';
  el.innerHTML = cabecalho('Planner de rotina', 'Checklist de Tarefas', subt) + `
    ${ehAprendiz ? `<div class="card" style="margin-bottom:16px"><h3>Nova anotação</h3>
      <form id="f" class="form-grid">
        <label class="field"><span>Data de Início *</span><input class="input" type="date" name="inicio" value="${hojeISO()}" required></label>
        <label class="field"><span>Data Final *</span><input class="input" type="date" name="final" required></label>
        <label class="field"><span>Vendedor *</span><select class="input" name="vendedor" required>${opcoes(vendedores, '', 'Selecione…')}</select></label>
        <label class="field"><span>Data de Entrega</span><input class="input" type="date" name="entrega"></label>
        <label class="field full"><span>Descrição *</span><textarea class="input" name="descricao" required placeholder="Descreva a tarefa com clareza…"></textarea></label>
        <div class="full row"><button class="btn">${ICONES.mais} Registrar tarefa</button><span class="small muted">Data de início, data final, vendedor e descrição são obrigatórios. A entrega pode ser registrada depois.</span></div>
      </form></div>` : ''}
    <div class="card"><div class="card-head"><div><h3>${ctx.gestao ? 'Visão geral dos aprendizes' : ehAprendiz ? 'Relatórios de tarefas' : 'Tarefas atribuídas a você'}</h3>
      <p class="small muted">${ctx.gestao ? 'Os registros são organizados pelo perfil do aprendiz que os criou.' : ehAprendiz ? 'Seu histórico permanece vinculado ao seu perfil.' : 'Visualização somente leitura dos registros atribuídos ao seu perfil.'} Antes da entrega, você pode atualizar a descrição. Ao registrar a data de entrega, a descrição fica bloqueada. O farol fica verde até a Data Final e vermelho depois; enquanto a entrega não for informada, ficará aguardando.</p></div>
      <div class="row">${ctx.gestao ? `<select class="input" id="fap">${opcoes(aprendizes, '', 'Todos os aprendizes')}</select>` : ''}
        <select class="input" id="ffa">${opcoes(['Aguardando entrega', 'Atendida no prazo', 'Atendida com atraso'], '', 'Todos os faróis')}</select>
        ${ctx.admin && tarefas.length ? `<button class="btn danger sm" id="limpar">${ICONES.lixo} Excluir todas</button>` : ''}</div></div>
      <div id="lista"></div></div>`;

  el.querySelector('#f')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const v = lerForm(ev.target);
    if (v.final < v.inicio) return toast('A data final não pode ser anterior à data de início.', 'erro');
    if (v.entrega && v.entrega < v.inicio) return toast('A data de entrega não pode ser anterior ao início.', 'erro');
    try { await db.criar('tarefas', { tipo: 'tarefa', dados: v, responsavel: v.vendedor, visibilidade: 'responsavel' }); toast('Tarefa registrada no seu histórico.'); render(el, ctx); }
    catch (e) { erro(e, 'Não foi possível salvar a tarefa.'); }
  });

  const desenhar = () => {
    const l = tarefas.filter((t) => (!filtroAp || nomes[t.dono] === filtroAp) && (!filtroFarol || farol(t.dados)[1] === filtroFarol))
      .sort((a, b) => (b.dados.inicio || '').localeCompare(a.dados.inicio || ''));
    const podeEditar = (t) => t.dono === ctx.perfil.id;
    el.querySelector('#lista').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr>
      ${ctx.gestao || !ehAprendiz ? '<th>Jovem Aprendiz</th>' : ''}<th>Vendedor</th><th>Descrição</th><th>Início</th><th>Final</th><th>Entrega</th><th>Farol</th><th></th></tr></thead><tbody>
      ${l.map((t) => { const [c, txt] = farol(t.dados); return `<tr>${ctx.gestao || !ehAprendiz ? `<td data-label="Aprendiz">${esc(nomes[t.dono] || '—')}</td>` : ''}
        <td data-label="Vendedor">${esc(t.responsavel)}</td><td data-label="Descrição" style="white-space:pre-wrap">${esc(t.dados.descricao)}</td>
        <td data-label="Início">${dataBR(t.dados.inicio)}</td><td data-label="Final">${dataBR(t.dados.final)}</td><td data-label="Entrega">${dataBR(t.dados.entrega)}</td>
        <td data-label="Farol"><span class="farol ${c}">${txt}</span></td>
        <td>${podeEditar(t) ? `<button class="btn ghost sm" data-ed="${t.id}" title="Editar">${ICONES.editar}</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` : `<p class="empty">${tarefas.length ? 'Nenhuma tarefa registrada para este filtro.' : ehAprendiz ? 'Seu planner começa aqui. As tarefas que você salvar aparecerão neste espaço.' : 'Nenhuma tarefa foi atribuída a você.'}</p>`;
    el.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = () => editar(tarefas.find((t) => t.id === b.dataset.ed))));
  };

  const editar = (t) => {
    const travada = !!t.dados.entrega;
    const m = modal({
      titulo: 'Atualizar tarefa',
      corpo: `<form id="fe" class="form-grid">
        <label class="field"><span>Data de entrega</span><input class="input" type="date" name="entrega" value="${esc(t.dados.entrega || '')}"></label>
        <label class="field full"><span>Descrição${travada ? ' (bloqueada após a entrega)' : ''}</span><textarea class="input" name="descricao" required ${travada ? 'disabled' : ''}>${esc(t.dados.descricao)}</textarea></label></form>`,
      rodape: '<button class="btn danger" data-del>Excluir</button><span class="spacer"></span><button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar</button>',
    });
    m.el.querySelector('[data-ok]').onclick = async () => {
      const f = m.el.querySelector('#fe'); if (!f.reportValidity()) return;
      const v = { entrega: f.entrega.value };
      if (!travada) v.descricao = f.descricao.value.trim();
      try { await db.atualizar(t.id, { dados: { ...t.dados, ...v } }); toast(v.entrega ? 'Data de entrega registrada. O Farol foi atualizado.' : 'Descrição atualizada.'); m.fechar(); render(el, ctx); }
      catch (e) { erro(e, 'Falha ao atualizar a tarefa.'); }
    };
    m.el.querySelector('[data-del]').onclick = async () => {
      try { await db.apagar(t.id); toast('1 tarefa excluída.'); m.fechar(); render(el, ctx); } catch (e) { erro(e, 'Não foi possível excluir a tarefa.'); }
    };
  };

  el.querySelector('#fap')?.addEventListener('change', (e) => { filtroAp = e.target.value; desenhar(); });
  el.querySelector('#ffa').onchange = (e) => { filtroFarol = e.target.value; desenhar(); };
  el.querySelector('#limpar')?.addEventListener('click', async () => {
    if (!(await confirmar(`Excluir todas as ${tarefas.length} tarefas registradas, inclusive as que não aparecem no filtro atual? Essa ação não pode ser desfeita.`, { perigo: true, ok: 'Excluir todas' }))) return;
    try { for (const t of tarefas) await db.apagar(t.id); toast(`${tarefas.length} tarefas excluídas.`); render(el, ctx); } catch (e) { erro(e, 'Não foi possível excluir as tarefas.'); }
  });
  desenhar();
}
