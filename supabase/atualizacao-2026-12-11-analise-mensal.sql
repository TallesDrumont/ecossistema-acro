-- =====================================================================
-- ATUALIZAÇÃO DE 11/12/2026 — Análise Mensal pelo Mapaecossistema + segurança
-- ---------------------------------------------------------------------
-- Como aplicar: Supabase → SQL Editor → New query → cole TODO este arquivo
-- → Run. Pode ser rodado de novo sem problema (não apaga dados).
--
-- 1) Segurança: conta criada fora do portal (cadastro aberto no Supabase
--    Auth ou pelo painel) entra DESATIVADA e SEM ÁREAS. Só o cadastro do
--    portal (Administração → Usuários) define nome, papel e áreas.
--    Mesmo assim, mantenha "Allow new users to sign up" DESLIGADO em
--    Authentication → Sign In / Providers.
-- 2) Análise Mensal: gravação "tudo ou nada" de cada mês (importar_mapa),
--    versão anterior guardada para desfazer (restaurar_importacao) e
--    auditoria das importações (tabela importacoes).
-- 3) Responsável pelos dados: só o perfil Talles Silva atualiza (e desfaz)
--    a Análise Mensal, e só pelo portal. Outros administradores e gestores
--    consultam, mas não gravam. A marcação só muda por este SQL Editor.
-- Já incluído em supabase/schema.sql para instalações novas.
-- =====================================================================

-- Responsável pelos dados (11/12/2026): único perfil que atualiza a Análise Mensal
-- pelo Mapaecossistema. Só muda pelo SQL Editor do Supabase (ver proteger_responsavel_dados).
alter table public.perfis add column if not exists responsavel_dados boolean not null default false;

create or replace function public.eh_responsavel_dados() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select responsavel_dados from perfis where id = auth.uid() and ativo), false) $$;

-- Perfil criado automaticamente ao cadastrar usuário no Auth.
-- Segurança (11/12/2026): só o cadastro feito pelo portal (_criar_usuario, chamado em
-- Administração → Usuários ou no primeiro acesso) marca a variável eco.criando_usuario.
-- Conta criada por qualquer outro caminho (cadastro aberto no Supabase Auth, painel)
-- entra DESATIVADA e SEM ÁREAS, ignorando papel e nome enviados no cadastro.
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_portal boolean := coalesce(current_setting('eco.criando_usuario', true), '') = '1';
  v_papel text := coalesce(new.raw_user_meta_data->>'papel', 'vendedor');
  v_acessos text[];
begin
  if not v_portal then
    insert into perfis (id, nome, email, papel, acessos, amplo, ativo)
    values (new.id, split_part(new.email, '@', 1), lower(new.email), 'vendedor', '{}', '{}', false)
    on conflict (id) do nothing;
    return new;
  end if;
  v_acessos := case v_papel
    when 'admin'      then array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks','admin']
    when 'gestor'     then array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']
    when 'aprendiz'   then array['informe','analise','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas']
    when 'tecnico'    then array['informe','proposta','estoque','documentos','notas','tarefas']
    else                   array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']
  end;
  insert into perfis (id, nome, email, papel, acessos, responsavel_dados)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)), lower(new.email), v_papel, v_acessos,
          lower(new.email) = 'talles.silva@acrocabo.com.br')
  on conflict (id) do nothing;
  return new;
end $$;

-- Núcleo interno: cria o usuário no Auth (já confirmado) e o perfil.
create or replace function public._criar_usuario(p_email text, p_codigo text, p_nome text, p_papel text)
returns uuid language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
  k       record;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'E-mail inválido.'; end if;
  if coalesce(length(p_codigo), 0) < 4 then raise exception 'O código precisa ter pelo menos 4 caracteres.'; end if;
  if p_papel not in ('admin','gestor','vendedor','sdr','assistente','aprendiz','tecnico') then raise exception 'Papel inválido.'; end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then raise exception 'Já existe um usuário com este e-mail.'; end if;

  -- Marca o cadastro como feito pelo portal (lido pelo gatilho criar_perfil; vale só nesta transação).
  perform set_config('eco.criando_usuario', '1', true);
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
          crypt(p_codigo, gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}'::jsonb,
          jsonb_build_object('nome', trim(p_nome), 'papel', p_papel), now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
          jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true), 'email', now(), now(), now());
  perform set_config('eco.criando_usuario', '', true);

  -- O gatilho ao_criar_usuario já criou o perfil; a equipe conhecida recebe nome, papel e áreas da v168.
  select * into k from perfil_conhecido(v_email);
  if found then
    update perfis set nome = k.nome, papel = k.papel, funcao = coalesce(k.funcao, funcao), acessos = k.acessos, amplo = k.amplo where id = v_id;
  end if;
  if areas_pessoais_desligadas() then
    update perfis set acessos = array(select a from unnest(acessos) a where a not in ('gestao','sdr','feedbacks','notas')) where id = v_id;
  end if;
  return v_id;
end $$;

revoke all on function public._criar_usuario(text, text, text, text) from public, anon, authenticated;


-- Responsável pelos dados: ninguém muda pelo site, nem administrador.
-- Troca só pelo SQL Editor: update perfis set responsavel_dados = true where email = '...';
create or replace function public.proteger_responsavel_dados() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('postgres','supabase_admin','service_role') then return new; end if;
  if tg_op = 'INSERT' then new.responsavel_dados := false; return new; end if;
  if new.responsavel_dados is distinct from old.responsavel_dados then
    raise exception 'O responsável pelos dados só pode ser alterado pelo SQL Editor do Supabase.';
  end if;
  return new;
end $$;
drop trigger if exists perfis_responsavel_dados on public.perfis;
create trigger perfis_responsavel_dados before insert or update on public.perfis for each row execute function public.proteger_responsavel_dados();

-- Ritmo semanal e indicadores mensais da Análise Mensal: gravados só pela função
-- importar_mapa (validação, versão anterior e auditoria), nunca direto pela API.
create or replace function public.base_via_mapa(p_modulo text, p_tipo text) returns boolean
language sql immutable as $$ select p_modulo = 'analise' and p_tipo in ('semanal','mensal') $$;

drop policy if exists bases_gravar on public.bases;
drop policy if exists bases_inserir on public.bases;
create policy bases_inserir on public.bases for insert to authenticated with check (pode_gravar_base(modulo) and not base_via_mapa(modulo, tipo));
drop policy if exists bases_atualizar on public.bases;
create policy bases_atualizar on public.bases for update to authenticated
  using (pode_gravar_base(modulo) and not base_via_mapa(modulo, tipo)) with check (pode_gravar_base(modulo) and not base_via_mapa(modulo, tipo));
drop policy if exists bases_apagar on public.bases;
create policy bases_apagar on public.bases for delete to authenticated using (pode_gravar_base(modulo) and not base_via_mapa(modulo, tipo));

-- ---------------------------------------------------------------------
-- 11. ANÁLISE MENSAL PELO MAPAECOSSISTEMA (11/12/2026)
-- Gravação "tudo ou nada" de um mês (Ritmo semanal + indicadores mensais),
-- com validação no servidor, versão anterior guardada (para desfazer) e
-- auditoria (quem, quando, arquivo, hash SHA-256). A planilha nunca chega
-- ao banco: só os números já conferidos no navegador.
-- ---------------------------------------------------------------------
create table if not exists public.importacoes (
  id            uuid primary key default gen_random_uuid(),
  modulo        text not null,
  referencia    text not null,
  arquivo       text,
  hash          text,
  resumo        jsonb not null default '{}'::jsonb,
  importado_por text,
  importado_em  timestamptz not null default now(),
  desfeita_em   timestamptz,
  desfeita_por  text
);
create index if not exists importacoes_ref_idx on public.importacoes (modulo, referencia, importado_em desc);

create table if not exists public.bases_versoes (
  id             uuid primary key default gen_random_uuid(),
  importacao_id  uuid not null references public.importacoes(id) on delete cascade,
  modulo         text not null,
  tipo           text not null,
  referencia     text not null,
  responsavel    text,
  linhas         jsonb not null,
  arquivo        text,
  importado_por  text,
  importado_em   timestamptz
);
create index if not exists bases_versoes_imp_idx on public.bases_versoes (importacao_id);

alter table public.importacoes enable row level security;
alter table public.bases_versoes enable row level security;
drop policy if exists importacoes_ler on public.importacoes;
create policy importacoes_ler on public.importacoes for select to authenticated using (pode_gravar_base(modulo) or eh_responsavel_dados());
-- Sem políticas de gravação: só as funções abaixo (security definer) gravam.
-- bases_versoes não tem nenhuma política: ninguém lê pela API.
revoke all on public.importacoes, public.bases_versoes from anon;
revoke insert, update, delete on public.importacoes from authenticated;
revoke all on public.bases_versoes from authenticated;
grant select on public.importacoes to authenticated;

-- Valida o conteúdo enviado: só campos conhecidos, só números (ou vazio),
-- sem negativos, responsáveis que existem no portal, semanas de 1 a 6.
create or replace function public._validar_mapa(p jsonb, p_tipo text) returns void
language plpgsql stable set search_path = public as $$
declare
  g jsonb; l jsonb; k text; v jsonb; permitidos text[];
begin
  if p is null then return; end if;
  permitidos := case p_tipo
    when 'semanal' then array['semana','semanal','acumMes','acumTri','previsibilidade','previsibilidadeCoordenacao','metaTrimestral','metaMensal','passivo','metaTotal']
    when 'mensal'  then array['faturamentoInformado','ticket','conversao','projecao','pedidos','faturamentoBase']
  end;
  if permitidos is null then raise exception 'Tipo inválido: %.', p_tipo; end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) = 0 or jsonb_array_length(p) > 60 then
    raise exception 'Dados "%" em formato inválido.', p_tipo;
  end if;
  if (select count(*) from jsonb_array_elements(p)) <> (select count(distinct e->>'responsavel') from jsonb_array_elements(p) e) then
    raise exception 'Responsável repetido nos dados "%".', p_tipo;
  end if;
  for g in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(g) <> 'object' or jsonb_typeof(g->'responsavel') is distinct from 'string' or jsonb_typeof(g->'linhas') is distinct from 'array' then
      raise exception 'Dados "%" em formato inválido.', p_tipo;
    end if;
    if not exists (select 1 from perfis where nome = g->>'responsavel' and ativo) then
      raise exception 'Responsável desconhecido: %.', g->>'responsavel';
    end if;
    if jsonb_array_length(g->'linhas') = 0 or jsonb_array_length(g->'linhas') > 6 then
      raise exception 'Quantidade de linhas inválida para %.', g->>'responsavel';
    end if;
    if p_tipo = 'semanal' and (select count(*) from jsonb_array_elements(g->'linhas')) <> (select count(distinct e->>'semana') from jsonb_array_elements(g->'linhas') e) then
      raise exception 'Semana repetida para %.', g->>'responsavel';
    end if;
    for l in select value from jsonb_array_elements(g->'linhas') loop
      if jsonb_typeof(l) <> 'object' then raise exception 'Linha inválida para %.', g->>'responsavel'; end if;
      for k, v in select key, value from jsonb_each(l) loop
        if not (k = any(permitidos)) then raise exception 'Campo não permitido: %.', k; end if;
        if jsonb_typeof(v) not in ('number', 'null') then raise exception 'O campo % precisa ser número.', k; end if;
        if jsonb_typeof(v) = 'number' and ((v #>> '{}')::numeric < 0 or (v #>> '{}')::numeric > 1e12) then
          raise exception 'Valor fora do intervalo em % (%).', k, g->>'responsavel';
        end if;
      end loop;
      if p_tipo = 'semanal' and coalesce((l->>'semana')::numeric, 0) not in (1, 2, 3, 4, 5, 6) then
        raise exception 'Semana inválida para %.', g->>'responsavel';
      end if;
      if p_tipo = 'mensal' and (l->>'conversao') is not null and (l->>'conversao')::numeric > 1 then
        raise exception 'Taxa de conversão acima de 100%% para %.', g->>'responsavel';
      end if;
    end loop;
  end loop;
end $$;

-- Grava um mês em uma transação: guarda a versão atual, substitui e registra.
-- p_semanal / p_mensal nulos = aquele conjunto não é alterado.
create or replace function public.importar_mapa(p_referencia text, p_semanal jsonb, p_mensal jsonb,
                                                p_arquivo text default null, p_hash text default null, p_resumo jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id    uuid;
  v_nome  text := eu_nome();
  v_tipos text[] := array_remove(array[case when p_semanal is not null then 'semanal' end, case when p_mensal is not null then 'mensal' end], null);
begin
  if not eh_responsavel_dados() then raise exception 'Somente o responsável pelos dados atualiza a Análise Mensal.'; end if;
  if p_referencia is null or p_referencia !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Referência inválida: %.', p_referencia; end if;
  if cardinality(v_tipos) = 0 then raise exception 'Nada para gravar.'; end if;
  perform _validar_mapa(p_semanal, 'semanal');
  perform _validar_mapa(p_mensal, 'mensal');
  perform pg_advisory_xact_lock(hashtext('importar_mapa:' || p_referencia));

  insert into importacoes (modulo, referencia, arquivo, hash, resumo, importado_por)
  values ('analise', p_referencia, left(p_arquivo, 200), left(p_hash, 64),
          coalesce(p_resumo, '{}'::jsonb) || jsonb_build_object('tipos', to_jsonb(v_tipos)), v_nome)
  returning id into v_id;

  insert into bases_versoes (importacao_id, modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por, importado_em)
  select v_id, modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por, importado_em
    from bases where modulo = 'analise' and referencia = p_referencia and tipo = any(v_tipos);
  delete from bases where modulo = 'analise' and referencia = p_referencia and tipo = any(v_tipos);

  if p_semanal is not null then
    insert into bases (modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por)
    select 'analise', 'semanal', p_referencia, e->>'responsavel', e->'linhas', left(p_arquivo, 200), v_nome from jsonb_array_elements(p_semanal) e;
  end if;
  if p_mensal is not null then
    insert into bases (modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por)
    select 'analise', 'mensal', p_referencia, e->>'responsavel', e->'linhas', left(p_arquivo, 200), v_nome from jsonb_array_elements(p_mensal) e;
  end if;
  return v_id;
end $$;

-- Desfaz a ÚLTIMA importação ainda válida de um mês: devolve a versão anterior.
create or replace function public.restaurar_importacao(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  imp   importacoes;
  v_tipos text[];
begin
  select * into imp from importacoes where id = p_id;
  if not found then raise exception 'Importação não encontrada.'; end if;
  if not eh_responsavel_dados() then raise exception 'Somente o responsável pelos dados desfaz importações da Análise Mensal.'; end if;
  perform pg_advisory_xact_lock(hashtext('importar_mapa:' || imp.referencia));
  if imp.desfeita_em is not null then raise exception 'Esta importação já foi desfeita.'; end if;
  if exists (select 1 from importacoes o where o.modulo = imp.modulo and o.referencia = imp.referencia and o.desfeita_em is null
               and (o.importado_em, o.id) > (imp.importado_em, imp.id)) then
    raise exception 'Só a última importação deste mês pode ser desfeita.';
  end if;
  v_tipos := array(select jsonb_array_elements_text(coalesce(imp.resumo->'tipos', '["semanal","mensal"]'::jsonb)));
  delete from bases where modulo = imp.modulo and referencia = imp.referencia and tipo = any(v_tipos);
  insert into bases (modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por, importado_em)
  select modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por, coalesce(importado_em, now())
    from bases_versoes where importacao_id = p_id;
  update importacoes set desfeita_em = now(), desfeita_por = eu_nome() where id = p_id;
end $$;

revoke all on function public._validar_mapa(jsonb, text) from public, anon, authenticated;
revoke all on function public.importar_mapa(text, jsonb, jsonb, text, text, jsonb) from public, anon;
revoke all on function public.restaurar_importacao(uuid) from public, anon;
grant execute on function public.importar_mapa(text, jsonb, jsonb, text, text, jsonb) to authenticated;
grant execute on function public.restaurar_importacao(uuid) to authenticated;

-- Responsável pelos dados: Talles Silva (atualizações da Análise Mensal pelo portal).
update public.perfis p set responsavel_dados = true
  from auth.users u
 where u.id = p.id and lower(coalesce(p.email, u.email)) = 'talles.silva@acrocabo.com.br' and not p.responsavel_dados;
