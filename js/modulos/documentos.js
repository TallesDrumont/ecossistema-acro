/* =====================================================================
   DOCUMENTAÇÃO DE CLIENTES — base compartilhada da equipe.
   Arquivos no Supabase Storage (bucket "documentos"); metadados em
   registros. Todos com acesso à área veem os arquivos de todos.
   ===================================================================== */
import { CONFIG } from '../config.js';
import { db } from '../db.js';
import { cabecalho } from '../comum.js';
import { esc, norm, dataBR, tamanho, toast, erro, confirmar, debounce, paginar, lerForm, hojeISO, uid, abrirArquivo } from '../util.js';
import { ICONES } from '../catalogo.js';

let pagina = 1, busca = '';

export async function render(el, ctx) {
  const docs = await db.registros('documentos', { tipo: 'arquivo' });
  el.innerHTML = cabecalho('Base compartilhada da equipe', 'Documentação de Clientes', 'Cadastre documentos e consulte os arquivos enviados por todos os vendedores.') + `
    <div class="card" style="margin-bottom:16px"><h3>Enviar documento</h3>
      <form id="f" class="form-grid">
        <label class="field"><span>Nome do cliente *</span><input class="input" name="cliente" required></label>
        <label class="field"><span>Data *</span><input class="input" type="date" name="data" value="${hojeISO()}" required></label>
        <label class="field"><span>Vendedor *</span><input class="input" name="vendedor" value="${esc(ctx.perfil.nome)}" required></label>
        <label class="field"><span>Arquivo *</span><input class="input" type="file" name="arquivo" required>
          <span class="hint">Até ${CONFIG.LIMITE_DOCUMENTO_MB} MB por arquivo. Todos os vendedores terão acesso.</span></label>
        <div class="full"><button class="btn">${ICONES.upload} Enviar arquivo</button></div>
      </form></div>
    <div class="card"><div class="card-head"><h3>Arquivos da equipe</h3>
      <input class="input" style="max-width:340px" id="q" placeholder="Buscar por cliente, vendedor ou arquivo" value="${esc(busca)}"></div><div id="lista"></div></div>`;

  el.querySelector('#f').onsubmit = async (ev) => {
    ev.preventDefault();
    const f = ev.target; const arq = f.arquivo.files[0]; const v = lerForm(f);
    if (!arq || !arq.size) return toast('Selecione um arquivo não vazio.', 'erro');
    if (arq.size > CONFIG.LIMITE_DOCUMENTO_MB * 1048576) return toast(`Selecione um arquivo de até ${CONFIG.LIMITE_DOCUMENTO_MB} MB.`, 'erro');
    if (docs.some((d) => norm(d.dados.cliente) === norm(v.cliente) && d.dados.data === v.data && norm(d.dados.vendedor) === norm(v.vendedor) && d.dados.nomeArquivo === arq.name)) {
      return toast('Este arquivo já está cadastrado para o mesmo cliente, data e vendedor. Nenhuma duplicação foi criada.', 'erro');
    }
    const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const caminho = `${norm(v.cliente).replace(/[^A-Z0-9]+/g, '-').slice(0, 60)}/${uid()}-${arq.name.replace(/[^\w.\-]+/g, '_')}`;
      await db.enviarArquivo('documentos', caminho, arq);
      await db.criar('documentos', { tipo: 'arquivo', visibilidade: 'equipe', dados: { ...v, nomeArquivo: arq.name, tamanho: arq.size, caminho, enviadoPor: ctx.perfil.nome } });
      toast('Arquivo enviado e disponível para toda a equipe.'); render(el, ctx);
    } catch (e) { erro(e, 'Não foi possível enviar o arquivo.'); btn.disabled = false; btn.textContent = 'Enviar arquivo'; }
  };

  const desenhar = () => {
    const q = norm(busca);
    const l = docs.filter((d) => !q || norm(`${d.dados.cliente} ${d.dados.vendedor} ${d.dados.nomeArquivo}`).includes(q));
    const pg = paginar(l, pagina, 20);
    el.querySelector('#lista').innerHTML = l.length ? `<div class="table-wrap"><table class="tbl responsive"><thead><tr><th>Cliente</th><th>Arquivo</th><th>Data</th><th>Vendedor</th><th></th></tr></thead><tbody>
      ${pg.itens.map((d) => `<tr><td data-label="Cliente"><strong>${esc(d.dados.cliente)}</strong></td><td data-label="Arquivo">${esc(d.dados.nomeArquivo)}<br><span class="small muted">${tamanho(d.dados.tamanho || 0)} · Enviado por ${esc(d.dados.enviadoPor || '')}</span></td>
        <td data-label="Data">${dataBR(d.dados.data)}</td><td data-label="Vendedor">${esc(d.dados.vendedor)}</td>
        <td><button class="btn secondary sm" data-abrir="${d.id}">${ICONES.download} Abrir</button>${d.dono === ctx.perfil.id || ctx.admin ? `<button class="btn ghost sm" data-del="${d.id}">${ICONES.lixo}</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>${pg.html}` : `<p class="empty">${busca ? 'Nenhum arquivo para esta busca.' : 'Nenhum documento enviado ainda.'}</p>`;
    el.querySelectorAll('[data-abrir]').forEach((b) => (b.onclick = async () => {
      const d = docs.find((x) => x.id === b.dataset.abrir);
      try { await abrirArquivo(db.urlArquivo('documentos', d.dados.caminho)); } catch (e) { erro(e); }
    }));
    el.querySelectorAll('[data-del]').forEach((b) => (b.onclick = async () => {
      const d = docs.find((x) => x.id === b.dataset.del);
      if (!(await confirmar(`Excluir "${d.dados.nomeArquivo}" de ${d.dados.cliente}?`, { perigo: true, ok: 'Excluir' }))) return;
      try { await db.removerArquivo('documentos', d.dados.caminho); await db.apagar(d.id); toast('Documento excluído.'); render(el, ctx); } catch (e) { erro(e); }
    }));
    el.querySelectorAll('[data-pag]').forEach((b) => (b.onclick = () => { pagina = Number(b.dataset.pag); desenhar(); }));
  };
  el.querySelector('#q').oninput = debounce((e) => { busca = e.target.value; pagina = 1; desenhar(); });
  desenhar();
}
