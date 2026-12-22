/* =====================================================================
   Ponto de entrada: login, estrutura (menu + barra superior),
   roteamento por endereço (#/area) e página inicial.
   ===================================================================== */
import { CONFIG } from './config.js';
import { db, iniciarBackend } from './db.js';
import { AREAS, ICONES, PAPEIS, areaPorId } from './catalogo.js';
import { esc, $, toast, erro, modal, limparTimers } from './util.js';
import * as R from './regras.js';
import { animar, abrirEntrada, cabo, esqueleto, marcarMenu, observarConteudo } from './movimento.js';

const app = document.getElementById('app');
const LOGO = 'assets/img/acro-logo.png';
const logoHTML = (cls = 'logo') => `<img class="${cls}" src="${LOGO}" alt="ACRO Cabos de Aço" onerror="this.outerHTML='<div class=&quot;logo-text&quot;>ACRO<span>.</span></div>'">`;

/** Contexto entregue a cada área. As regras espelham o banco (js/regras.js). */
const ctx = {
  perfil: null,
  perfis: [],
  get gestao() { return R.ehGestao(ctx.perfil); },
  get admin() { return R.ehAdmin(ctx.perfil); },
  get aprendiz() { return R.ehAprendiz(ctx.perfil); },
  get responsavelDados() { return R.ehResponsavelDados(ctx.perfil); },
  pode: (area) => R.temAcesso(ctx.perfil, area),
  veTudo: (area) => R.veTudo(ctx.perfil, area),
  ir: (rota) => { location.hash = `#/${rota}`; },
};

// Sessão de 8 horas, como no portal anterior.
const SESSAO_HORAS = 8;
const CHAVE_LOGIN = 'eco-acro-login-em';
const sessaoExpirada = () => {
  const t = Number(localStorage.getItem(CHAVE_LOGIN) || 0);
  return !t || Date.now() - t > SESSAO_HORAS * 3600 * 1000;
};
async function encerrarSessao(msg) {
  try { await db.sair(); } catch { /* ignora */ }
  localStorage.removeItem(CHAVE_LOGIN);
  ctx.perfil = null;
  // Recarrega a página para que nenhum rascunho ou filtro do usuário anterior
  // continue na memória do navegador (computador compartilhado).
  try { sessionStorage.setItem('eco-msg-login', msg || ''); } catch { /* ignora */ }
  location.replace(location.pathname);
}

// Carregadores das áreas (cada arquivo exporta render(el, ctx)).
const ROTAS = {
  inicio: () => ({ render: inicio }),
  informe: () => import('./modulos/informe.js'),
  analise: () => import('./modulos/analise.js'),
  orcamentos: () => import('./modulos/orcamentos.js'),
  relatorios: () => import('./modulos/relatorios.js'),
  visitas: () => import('./modulos/visitas.js'),
  proposta: () => import('./modulos/proposta.js?v=20261222f'),
  diligenciamento: () => import('./modulos/diligenciamento.js'),
  estoque: () => import('./modulos/estoque.js'),
  sdr: () => import('./modulos/sdr.js'),
  documentos: () => import('./modulos/documentos.js'),
  notas: () => import('./modulos/notas.js'),
  tarefas: () => import('./modulos/tarefas.js'),
  feedbacks: () => import('./modulos/feedbacks.js'),
  gestao: () => import('./modulos/gestao.js'),
  dados: () => import('./modulos/dados.js'),
  admin: () => import('./modulos/admin.js'),
};

// ------------------------------------------------------------------ início
async function boot() {
  try {
    await iniciarBackend();
    ctx.perfil = await db.perfilAtual();
    if (ctx.perfil && sessaoExpirada()) return encerrarSessao('Sua sessão de 8 horas terminou. Entre novamente.');
    let aviso = '';
    try { aviso = sessionStorage.getItem('eco-msg-login') || ''; sessionStorage.removeItem('eco-msg-login'); } catch { /* ignora */ }
    if (ctx.perfil) await entrarNoPortal(); else telaLogin(aviso);
    setInterval(() => { if (ctx.perfil && sessaoExpirada()) encerrarSessao('Sua sessão de 8 horas terminou. Entre novamente.'); }, 5 * 60 * 1000);
  } catch (e) {
    app.innerHTML = `<div class="login-wrap"><div class="login-card"><h2>Portal indisponível</h2><p class="muted">${esc(e.message)}</p>
      <p class="small muted">Se o problema continuar, o banco gratuito pode estar pausado por inatividade: o administrador reativa em supabase.com (Project → Restore).</p></div></div>`;
  }
}

function faixaDemo() {
  return db.demo ? `<div class="demo-banner">MODO DEMONSTRAÇÃO · os dados ficam apenas neste navegador. Configure o Supabase em js/config.js para uso real.</div>` : '';
}

// ------------------------------------------------------------------ login
function telaLogin(msg = '') {
  const demo = db.demo;
  const usuarios = demo ? db.usuariosDemo() : [];
  app.innerHTML = `${faixaDemo()}
  <div class="login-wrap"><div class="login-card">${cabo()}
    ${logoHTML()}
    <div class="eyebrow">Acesso exclusivo</div>
    <h1 style="margin-top:6px">${esc(CONFIG.NOME_PORTAL)}</h1>
    <p class="muted small">Entre com seu e-mail corporativo e utilize seu código individual como senha.</p>
    ${msg ? `<div class="alert danger" role="alert">${esc(msg)}</div>` : ''}
    <form id="form-login">
      ${demo ? `<label class="field"><span>Entrar como (demonstração)</span>
        <select class="input" id="demo-user">${usuarios.map((u) => `<option value="${esc(u.email)}">${esc(u.nome)} · ${esc(PAPEIS[u.papel])}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>E-mail</span><input class="input" name="email" type="email" autocomplete="username" placeholder="nome.sobrenome@acrocabo.com.br" required></label>
      <label class="field"><span>Senha</span>
        <div class="row" style="flex-wrap:nowrap"><input class="input" name="senha" type="password" autocomplete="current-password" placeholder="Digite seu código" required>
        <button class="btn secondary" type="button" id="ver-senha" aria-label="Mostrar código">👁</button></div></label>
      <button class="btn" style="width:100%" type="submit">Entrar no portal</button>
    </form>
    <p class="login-note">🔒 Acesso individual e protegido. Logins e áreas consultadas são registrados para acompanhamento do uso e melhoria da plataforma.</p>
  </div></div>`;
  if (msg) animar($('.login-card .alert'), [{ translate: '-6px 0' }, { translate: '4px 0' }, { translate: '0 0' }], { duration: 240 });
  else animar($('.login-card'), [{ opacity: 0, translate: '0 18px' }, { opacity: 1, translate: '0 0' }], { duration: 420 });
  const f = $('#form-login');
  if (demo) {
    const sel = $('#demo-user');
    const preencher = () => { f.email.value = sel.value; f.senha.value = 'demo'; };
    sel.onchange = preencher; preencher();
  }
  $('#ver-senha').onclick = () => { f.senha.type = f.senha.type === 'password' ? 'text' : 'password'; };
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Entrando…'; $('.login-card').classList.add('ocupado');
    try { ctx.perfil = await db.entrar(f.email.value, f.senha.value); localStorage.setItem(CHAVE_LOGIN, String(Date.now())); await entrarNoPortal(); }
    catch (e) { telaLogin(e.message); }
  };
  // Portal recém-publicado, ainda sem administrador: oferece o primeiro acesso.
  if (!demo) db.haAdministrador().then((ha) => { if (!ha) telaPrimeiroAcesso(); }).catch(() => {});
}

/** Primeiro acesso: o administrador previsto (Talles ou Thiago) define o próprio
 *  código direto no portal. O banco só aceita enquanto não houver administrador. */
function telaPrimeiroAcesso(msg = '') {
  app.innerHTML = `
  <div class="login-wrap"><div class="login-card">${cabo()}
    ${logoHTML()}
    <div class="eyebrow">Primeiro acesso</div>
    <h1 style="margin-top:6px">Configurar o administrador</h1>
    <p class="muted small">O portal ainda não tem administrador. Talles Silva ou Thiago Abreu: informe seu e-mail corporativo e escolha seu código de acesso (pode ser o mesmo do portal antigo). Depois disso, os demais colaboradores são cadastrados em Administração → Usuários.</p>
    ${msg ? `<div class="alert danger" role="alert">${esc(msg)}</div>` : ''}
    <form id="form-primeiro">
      <label class="field"><span>E-mail corporativo</span><input class="input" name="email" type="email" autocomplete="username" placeholder="nome.sobrenome@acrocabo.com.br" required></label>
      <label class="field"><span>Código de acesso (mínimo 4 caracteres)</span><input class="input" name="codigo" type="password" minlength="4" autocomplete="new-password" required></label>
      <label class="field"><span>Repita o código</span><input class="input" name="codigo2" type="password" minlength="4" autocomplete="new-password" required></label>
      <button class="btn" style="width:100%" type="submit">Criar acesso e entrar</button>
    </form>
    <p class="login-note">🔒 O código é guardado apenas em forma cifrada (resumo), sem possibilidade de leitura por ninguém.</p>
  </div></div>`;
  const f = $('#form-primeiro');
  f.onsubmit = async (ev) => {
    ev.preventDefault();
    if (f.codigo.value !== f.codigo2.value) return telaPrimeiroAcesso('Os dois códigos digitados não são iguais.');
    const btn = f.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Criando acesso…'; $('.login-card').classList.add('ocupado');
    try {
      ctx.perfil = await db.primeiroAdmin(f.email.value.trim().toLowerCase(), f.codigo.value);
      localStorage.setItem(CHAVE_LOGIN, String(Date.now()));
      await entrarNoPortal();
    } catch (e) { telaPrimeiroAcesso(e.message); }
  };
}

// ------------------------------------------------------------------ estrutura
async function entrarNoPortal() {
  ctx.perfis = await db.perfis();
  const p = ctx.perfil;
  const iniciais = p.nome.split(' ').map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  const grupos = [...new Set(AREAS.map((a) => a.grupo))];
  app.innerHTML = `${faixaDemo()}
  <div class="shell">
    <aside class="sidebar" id="sidebar">
      <div class="brand">${logoHTML('')}<div><strong>ACRO RJ · Central da equipe</strong><small>${esc(CONFIG.FILIAL)}</small></div></div>
      <nav class="nav" aria-label="Navegação do portal">
        <a href="#/inicio" data-rota="inicio">${ICONES.inicio} Início</a>
        ${grupos.map((g) => {
          const itens = AREAS.filter((a) => a.grupo === g && ctx.pode(a.id));
          return itens.length ? `<div class="nav-group">${esc(g)}</div>${itens.map((a) => `<a href="#/${a.id}" data-rota="${a.id}">${ICONES[a.id] || ''} ${esc(a.titulo)}</a>`).join('')}` : '';
        }).join('')}
      </nav>
    </aside>
    <div class="main">
      <header class="topbar">
        <button class="btn ghost menu-btn" id="abrir-menu" aria-label="Abrir menu">${ICONES.menu}</button>
        <div class="small muted">Portal Comercial · acesso rápido e centralizado</div>
        <div class="user">
          <span class="nome"><strong>${esc(p.nome)}</strong><br><span class="muted small">${esc(PAPEIS[p.papel] || p.papel)}</span></span>
          <button class="avatar" id="menu-usuario" title="Minha conta" style="border:0;cursor:pointer">${esc(iniciais)}</button>
          <button class="btn ghost sm" id="sair" title="Sair">${ICONES.sair}</button>
        </div>
      </header>
      <main class="content" id="conteudo" tabindex="-1"></main>
    </div>
  </div>`;
  $('#sair').onclick = () => encerrarSessao();
  $('#abrir-menu').onclick = () => $('#sidebar').classList.toggle('open');
  $('#sidebar').addEventListener('click', (e) => { if (e.target.closest('a')) $('#sidebar').classList.remove('open'); });
  $('#menu-usuario').onclick = minhaConta;
  observarConteudo($('#conteudo'));
  window.onscroll = () => $('.topbar')?.classList.toggle('rolou', scrollY > 8);
  window.onhashchange = rotear;
  rotear();
}

async function rotear() {
  if (!ctx.perfil) return;
  const id = (location.hash.replace(/^#\/?/, '').split('/')[0]) || 'inicio';
  const el = $('#conteudo');
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.rota === id));
  marcarMenu($('.nav'));
  if (id !== 'inicio' && (!ROTAS[id] || !ctx.pode(id))) {
    el.innerHTML = `<div class="card"><h2>Área indisponível</h2><p class="muted">Seu perfil não tem acesso a esta área. Se precisar dela, fale com o administrador do portal.</p><a class="btn" href="#/inicio">Voltar ao início</a></div>`;
    return;
  }
  el.innerHTML = esqueleto();
  abrirEntrada(id);
  document.title = `${id === 'inicio' ? 'Início' : areaPorId(id)?.titulo} · ${CONFIG.NOME_PORTAL}`;
  try {
    // Limpa temporizadores da área anterior (carrosséis, giros).
    limparTimers();
    const mod = await ROTAS[id]();
    await mod.render(el, ctx);
    if (id !== 'inicio') db.logAcesso(id);
    el.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="card"><h2>Não foi possível carregar a área</h2><p class="muted">${esc(e.message)}</p></div>`;
  }
}

// ------------------------------------------------------------------ página inicial
// Como no portal v168: Informe em carrossel e estoque em giro no topo,
// acessos rápidos no meio e o Ritmo Comercial (faturamento semanal) no fim.
async function inicio(el) {
  const p = ctx.perfil;
  const primeiro = p.nome.split(' ')[0];
  const areas = AREAS.filter((a) => ctx.pode(a.id) && a.id !== 'admin');
  el.innerHTML = `
    <div class="grid home-top" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr);margin-bottom:18px">
      <div id="home-informe">${ctx.pode('informe') ? esqueleto([402]) : ''}</div><div id="home-estoque">${ctx.pode('estoque') ? esqueleto([402]) : ''}</div>
    </div>
    <section class="hero">
      <div><div class="eyebrow" style="color:var(--lime)">Ecossistema Comercial</div>
      <h1>Olá, ${esc(primeiro)}. Seu espaço comercial.</h1>
      <p>Acessos, resultados e informações da equipe em um só lugar.</p></div>
      <div class="hero-meta" id="hero-meta"></div>${cabo()}
    </section>
    <div class="row" style="justify-content:space-between;margin-bottom:10px">
      <div><div class="eyebrow">Navegação do portal</div><h2>Acessos rápidos</h2><p class="muted small" style="margin:0">Consulte dados, registre atividades ou acompanhe o mercado.</p></div>
      <button class="btn secondary sm" id="ajuda">Guia rápido e ajuda com acesso</button>
    </div>
    <div class="tiles">
      ${areas.map((a) => `<a class="tile" href="#/${a.id}">
        <div class="ic">${ICONES[a.id] || ''}</div><strong>${esc(a.titulo)}</strong><span>${esc(a.descricao)}</span>
        <span class="go">Acessar área <i class="seta">→</i></span></a>`).join('')}
      ${ctx.pode('visitas') ? `<a class="tile" id="tile-forms" target="_blank" rel="noopener" href="#">
        <div class="ic">${ICONES.externo}</div><strong>Formulário de visitas</strong><span>Abre o Google Forms. O portal registra a abertura, não a confirmação do envio.</span>
        <span class="go">Abrir formulário <i class="seta">→</i></span></a>` : ''}
    </div>
    <div id="home-ritmo" style="margin-top:22px"></div>
    <footer class="row small muted" style="justify-content:space-between;margin-top:24px"><span>Ecossistema ACRO RJ - Comercial</span><span>Portal Comercial • acesso rápido e centralizado</span></footer>`;
  $('#ajuda', el).onclick = () => modal({
    titulo: 'Guia rápido',
    corpo: `<p><strong>Menu:</strong> escolha um dos acessos rápidos para abrir uma área do Ecossistema. No celular, o menu fica no botão ☰.</p>
      <p><strong>Análise Mensal:</strong> selecione o mês da análise; gestores também podem selecionar a base do colaborador.</p>
      <p><strong>Não encontrou seus dados?</strong> Os dados exibidos variam conforme o perfil e as permissões. Confira o perfil conectado e o período selecionado; se ainda faltar informação, solicite à gestão a conferência das permissões e da atualização da base. A falta de registro no portal não permite concluir que a atividade não ocorreu fora dele.</p>
      <p><strong>Visitas:</strong> “Relatório de Visitas” abre o histórico interno. “Formulário de visitas” abre o Google Forms; o portal registra somente a abertura e não confirma o envio.</p>
      <p><strong>Código de acesso:</strong> para trocar, clique nas suas iniciais no topo. A sessão dura 8 horas.</p>`,
  });
  const forms = $('#tile-forms', el);
  if (forms) {
    forms.href = (await db.config('link_formulario_visitas').catch(() => null)) || CONFIG.LINK_FORMULARIO_VISITAS;
    forms.onclick = () => db.logAcesso('formulario_visitas');
  }
  // Blocos carregados em paralelo; uma falha em um não impede os outros.
  const blocos = [
    ctx.pode('informe') && import('./modulos/informe.js').then((m) => m.carrosselInicio($('#home-informe', el), ctx)),
    ctx.pode('estoque') && import('./modulos/estoque.js').then((m) => m.giroInicio($('#home-estoque', el), ctx)),
    ctx.pode('analise') && import('./modulos/ritmo.js').then((m) => m.painelRitmo($('#home-ritmo', el), ctx, { compacto: true }).then((linhas) => m.metaNoTopo($('#hero-meta', el), ctx, linhas))),
  ].filter(Boolean);
  (await Promise.allSettled(blocos)).forEach((r) => r.status === 'rejected' && console.error(r.reason));
}

function minhaConta() {
  const p = ctx.perfil;
  const m = modal({
    titulo: 'Minha conta',
    corpo: `<p><strong>${esc(p.nome)}</strong><br><span class="muted">${esc(p.email || '')} · ${esc(PAPEIS[p.papel])}${p.funcao ? ' · ' + esc(p.funcao) : ''}</span></p>
      <form id="f-senha"><label class="field"><span>Novo código de acesso (mínimo 4 caracteres)</span><input class="input" name="senha" type="password" minlength="4" required autocomplete="new-password"></label>
      <label class="field"><span>Repita o novo código</span><input class="input" name="senha2" type="password" minlength="4" required autocomplete="new-password"></label>
      <button class="btn">Alterar meu código</button></form>`,
  });
  m.el.querySelector('#f-senha').onsubmit = async (ev) => {
    ev.preventDefault();
    if (ev.target.senha.value !== ev.target.senha2.value) return toast('Os dois códigos digitados não são iguais.', 'erro');
    try { await db.alterarSenha(ev.target.senha.value); toast('Código alterado.'); m.fechar(); } catch (e) { erro(e); }
  };
}

boot();
