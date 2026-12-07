/* =====================================================================
   ADMINISTRAÇÃO — exclusivo do papel "admin".
   Usuários e acessos · Registro de acessos · Auditoria das importações ·
   Configurações gerais.
   Criar usuário (e-mail + código) é feito no painel do Supabase
   (Authentication → Users → Add user); o perfil aparece aqui na hora.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { AREAS, PAPEIS, acessosPadrao, VISOES_AMPLAS } from '../catalogo.js';
import * as R from '../regras.js';
import { esc, norm, dataHoraBR, modal, toast, erro, opcoes, lerForm, confirmar, nomeMes, debounce } from '../util.js';

let aba = 'usuarios';
const BASES = [['estoque', 'principal', 'Estoque'], ['diligenciamento', 'principal', 'Diligenciamento'], ['visitas', 'principal', 'Relatório de Visitas'], ['orcamentos', 'principal', 'Orçamentos reprovados'],
  ['analise', 'mensal', 'Análise Mensal'], ['analise', 'semanal', 'Ritmo Comercial (semanal)'], ['analise', 'anual', 'Faturamento anual']];

export async function render(el, ctx) {
  if (!ctx.admin) { el.innerHTML = '<div class="card">Acesso exclusivo do administrador.</div>'; return; }
  el.innerHTML = cabecalho('Sistema', 'Administração', 'Usuários, acessos, importações e configurações do portal.') + `
    <div class="tabs">${[['usuarios', 'Usuários e acessos'], ['log', 'Registro de acessos'], ['importacoes', 'Auditoria das importações'], ['config', 'Configurações']]
      .map(([id, t]) => `<button data-a="${id}" class="${aba === id ? 'active' : ''}">${t}</button>`).join('')}</div><div id="c"></div>`;
  el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => { aba = b.dataset.a; render(el, ctx); }));
  const c = el.querySelector('#c');
  await ({ usuarios, log, importacoes, config }[aba])(c, ctx, () => render(el, ctx));
}

// ------------------------------------------------------------------ usuários
async function usuarios(c, ctx, recarregar) {
  const perfis = await db.perfis();
  c.innerHTML = `
    ${db.demo ? '' : `<div class="alert info"><strong>Para cadastrar alguém:</strong> no Supabase, abra Authentication → Users → <em>Add user</em> → <em>Create new user</em>, informe o e-mail corporativo e o código individual como senha e marque “Auto Confirm User”. O perfil aparece nesta lista na hora, com acessos de vendedor; ajuste aqui o papel e as áreas (ou rode <code>supabase/carga-perfis.sql</code>). Para redefinir um código, use “Reset password” / “Update user” no mesmo painel.</div>`}
    <div class="card"><div class="toolbar"><input class="input search" id="q" placeholder="Buscar nome ou e-mail"></div><div id="t"></div></div>`;
  const draw = () => {
    const q = norm(c.querySelector('#q').value);
    const l = perfis.filter((p) => !q || norm(`${p.nome} ${p.email}`).includes(q));
    c.querySelector('#t').innerHTML = `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Função</th><th>Áreas</th><th>Situação</th></tr></thead><tbody>
      ${l.map((p) => `<tr class="clickable" data-id="${p.id}"><td data-label="Nome"><strong>${esc(p.nome)}</strong></td><td data-label="E-mail">${esc(p.email || '')}</td><td data-label="Papel">${esc(PAPEIS[p.papel] || p.papel)}</td>
        <td data-label="Função">${esc(p.funcao || '—')}</td><td data-label="Áreas" class="small">${p.papel === 'admin' ? 'Todas as não restritas' : p.acessos.length}${(p.acessos || []).filter(R.restrita).map((a) => ` <span class="badge warn">${esc(a)}</span>`).join('')}</td><td data-label="Situação"><span class="badge ${p.ativo ? 'ok' : 'danger'}">${p.ativo ? 'Ativo' : 'Desativado'}</span></td></tr>`).join('')}
      </tbody></table></div>`;
    c.querySelectorAll('tr[data-id]').forEach((tr) => (tr.onclick = () => editar(perfis.find((p) => p.id === tr.dataset.id))));
  };
  const editar = (p) => {
    const m = modal({
      titulo: `Perfil · ${p.nome}`, largo: true,
      corpo: `<form id="f" class="form-grid">
        <label class="field"><span>Nome (igual ao usado nas planilhas)</span><input class="input" name="nome" value="${esc(p.nome)}" required></label>
        <label class="field"><span>Papel</span><select class="input" name="papel">${opcoes(Object.entries(PAPEIS), p.papel)}</select></label>
        <label class="field"><span>Função / cargo (plano de carreira)</span><input class="input" name="funcao" value="${esc(p.funcao || '')}" placeholder="Ex.: VENDEDOR PL"></label>
        <label class="field"><span>Situação</span><select class="input" name="ativo">${opcoes([['true', 'Ativo'], ['false', 'Desativado']], String(p.ativo))}</select></label>
        <fieldset class="full" style="border:1px solid var(--line);border-radius:12px;padding:12px"><legend class="small"><strong>Áreas liberadas</strong></legend>
          <div class="grid grid-3" style="gap:6px">${AREAS.map((a) => {
            const bloqueada = a.restrita && !R.podeConceder(ctx.perfil, a.id) && !p.acessos.includes(a.id);
            return `<label class="small row" style="gap:6px;flex-wrap:nowrap" ${bloqueada ? 'title="Somente quem já tem esta área pode concedê-la"' : ''}><input type="checkbox" name="ac_${a.id}" ${p.acessos.includes(a.id) ? 'checked' : ''} ${bloqueada ? 'disabled' : ''}> ${esc(a.titulo)}${a.restrita ? ' 🔒' : ''}</label>`;
          }).join('')}</div>
          <button type="button" class="btn ghost sm" id="padrao" style="margin-top:8px">Aplicar áreas padrão do papel</button></fieldset>
        <fieldset class="full" style="border:1px solid var(--line);border-radius:12px;padding:12px;margin-top:10px"><legend class="small"><strong>Visão ampla (ver dados de todos os vendedores)</strong></legend>
          <div class="grid grid-2" style="gap:6px">${VISOES_AMPLAS.map(([k, t]) => `<label class="small row" style="gap:6px;flex-wrap:nowrap"><input type="checkbox" name="am_${k}" ${(p.amplo || []).includes(k) ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
          <p class="hint">Administradores já veem todos os vendedores nas áreas não restritas. Ex.: Silvio Silva → todas as visitas e consolidado do setor.</p></fieldset>
      </form><p class="small muted">🔒 Áreas restritas (Painel de Gestão, Gestão SDR, Relatórios): o administrador não entra automaticamente e só quem já tem a área pode concedê-la. Notas privadas continuam invisíveis para todos, inclusive o administrador.</p>`,
      rodape: '<button class="btn secondary" data-fechar>Cancelar</button><button class="btn" data-ok>Salvar perfil</button>',
    });
    const f = m.el.querySelector('#f');
    m.el.querySelector('#padrao').onclick = () => { const pad = acessosPadrao(f.papel.value); AREAS.filter((a) => !a.restrita).forEach((a) => (f[`ac_${a.id}`].checked = pad.includes(a.id))); };
    m.el.querySelector('[data-ok]').onclick = async () => {
      if (!f.reportValidity()) return;
      const v = lerForm(f);
      const acessos = AREAS.filter((a) => v[`ac_${a.id}`]).map((a) => a.id);
      const amplo = VISOES_AMPLAS.filter(([k]) => v[`am_${k}`]).map(([k]) => k);
      if (p.id === ctx.perfil.id && (v.papel !== 'admin' || v.ativo === 'false') && !(await confirmar('Você está retirando o seu próprio acesso de administrador. Continuar?', { perigo: true }))) return;
      try { await db.salvarPerfil(p.id, { nome: v.nome, papel: v.papel, funcao: v.funcao, ativo: v.ativo === 'true', acessos, amplo }); toast('Perfil salvo.'); m.fechar(); recarregar(); }
      catch (e) { erro(e, 'Não foi possível salvar o perfil.'); }
    };
  };
  c.querySelector('#q').oninput = debounce(draw);
  draw();
}

// ------------------------------------------------------------------ log de acessos
async function log(c) {
  const l = await db.acessos(500);
  const nomeArea = (a) => AREAS.find((x) => x.id === a)?.titulo || (a === 'login' ? 'Login' : a === 'formulario_visitas' ? 'Formulário de visitas (Google Forms)' : a);
  // Somente agregados de uso; ausência de registro não prova inatividade.
  const porPessoa = Object.entries(l.reduce((acc, x) => { acc[x.nome] = (acc[x.nome] || 0) + 1; return acc; }, {})).sort((a, b) => b[1] - a[1]);
  c.innerHTML = `<div class="grid grid-2"><div class="card"><h3>Últimos acessos</h3>
    ${l.length ? `<div class="table-wrap" style="max-height:520px;overflow:auto"><table class="tbl"><thead><tr><th>Quando</th><th>Quem</th><th>Área</th></tr></thead><tbody>
    ${l.map((x) => `<tr><td>${dataHoraBR(x.quando)}</td><td>${esc(x.nome)}</td><td>${esc(nomeArea(x.area))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Sem registros.</p>'}</div>
    <div class="card"><h3>Acessos por pessoa (últimos ${l.length})</h3><p class="small muted">Registros dos últimos 35 dias. A ausência de registro não prova inatividade.</p>${porPessoa.map(([n, q]) => `<div class="row" style="justify-content:space-between;border-top:1px solid var(--line);padding:6px 0"><span>${esc(n)}</span><strong>${q}</strong></div>`).join('')}</div></div>`;
}

// ------------------------------------------------------------------ importações
async function importacoes(c) {
  const linhas = [];
  for (const [m, t, nome] of BASES) {
    const bs = await db.bases(m, { tipo: t });
    const porRef = {};
    for (const b of bs) { const k = b.referencia; (porRef[k] ||= { qtd: 0, b }).qtd += b.linhas.length; }
    for (const [ref, x] of Object.entries(porRef)) linhas.push({ nome, ref, qtd: x.qtd, arquivo: x.b.arquivo, por: x.b.importado_por, em: x.b.importado_em });
  }
  linhas.sort((a, b) => (b.em || '').localeCompare(a.em || ''));
  c.innerHTML = `<div class="card"><h3>Auditoria das importações (${linhas.length})</h3><p class="small muted">Última versão publicada de cada base. Para atualizar, use o botão de importação dentro de cada área.</p>
    ${linhas.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Base</th><th>Referência</th><th class="num">Linhas</th><th>Arquivo de origem</th><th>Importado por</th><th>Quando</th></tr></thead><tbody>
    ${linhas.map((x) => `<tr><td data-label="Base">${esc(x.nome)}</td><td data-label="Referência">${esc(/^\d{4}-\d{2}$/.test(x.ref) ? nomeMes(x.ref) : x.ref)}</td><td class="num" data-label="Linhas">${x.qtd}</td>
      <td data-label="Arquivo">${esc(x.arquivo || '')}</td><td data-label="Por">${esc(x.por || '')}</td><td data-label="Quando">${dataHoraBR(x.em)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nenhuma base importada ainda.</p>'}</div>`;
}

// ------------------------------------------------------------------ configurações
async function config(c, ctx, recarregar) {
  const link = (await db.config('link_formulario_visitas')) || CONFIG.LINK_FORMULARIO_VISITAS;
  const ass = (await db.config('assinatura_proposta')) || CONFIG.ASSINATURA_PROPOSTA;
  c.innerHTML = `<div class="card"><h3>Configurações gerais</h3><form id="f" class="form-grid">
      <label class="field full"><span>Link do formulário de visitas (Google Forms)</span><input class="input" type="url" name="link" value="${esc(link)}"></label>
      <label class="field"><span>Assinatura da Proposta Técnica · nome</span><input class="input" name="assNome" value="${esc(ass.nome)}"></label>
      <label class="field"><span>Assinatura · cargo</span><input class="input" name="assCargo" value="${esc(ass.cargo)}"></label>
      <div class="full"><button class="btn">Salvar configurações</button></div></form>
      <p class="small muted">Outras opções (limites de arquivos, status da carteira, nomes alternativos das planilhas) ficam em <code>js/config.js</code>.</p></div>
    ${db.demo ? `<div class="card"><h3>Dados de demonstração</h3><p class="muted">Apaga tudo o que foi gravado neste navegador e recria os usuários de teste.</p><button class="btn danger" id="reset">Limpar dados de demonstração</button></div>` : ''}`;
  c.querySelector('#f').onsubmit = async (ev) => {
    ev.preventDefault(); const v = lerForm(ev.target);
    try { await db.salvarConfig('link_formulario_visitas', v.link); await db.salvarConfig('assinatura_proposta', { nome: v.assNome, cargo: v.assCargo }); toast('Configurações salvas.'); }
    catch (e) { erro(e); }
  };
  c.querySelector('#reset')?.addEventListener('click', async () => {
    if (!(await confirmar('Apagar todos os dados de demonstração deste navegador?', { perigo: true, ok: 'Apagar' }))) return;
    await db.limparDemo(); location.hash = ''; location.reload();
  });
}
