-- =====================================================================
-- ATUALIZAÇÃO DE 15/12/2026 — Papel "Diligenciamento"
-- ---------------------------------------------------------------------
-- Como aplicar: Supabase → SQL Editor → New query → cole TODO este arquivo
-- → Run. Pode ser rodado de novo sem problema (não apaga dados).
-- (Já aplicado no projeto ecossistema-acro em 15/12/2026.)
--
-- Novo papel para quem faz o diligenciamento de pedidos (RJ ou PR).
-- No cadastro (Administração → Usuários → Novo usuário) ele recebe só as
-- áreas do dia a dia do diligenciador:
--   Informe ACRO, Diligenciamento, Estoque, Documentação de Clientes,
--   Notas, Checklist de Tarefas e Feedbacks
-- e a visão ampla "Diligenciamento — todos os pedidos". Não recebe Análise
-- Mensal, Orçamentos, Visitas nem Ficha Técnica (o administrador pode
-- liberar depois no perfil, se precisar).
-- A área Diligenciamento dá acesso ao portal de Diligenciamento
-- (https://tallesdrumont.github.io/acro-diligenciamento/) com o mesmo
-- e-mail e código.
-- Já incluído em supabase/schema.sql para instalações novas.
-- =====================================================================

-- 1) Papel aceito na tabela de perfis
alter table public.perfis drop constraint if exists perfis_papel_check;
alter table public.perfis add constraint perfis_papel_check
  check (papel in ('admin','gestor','vendedor','sdr','assistente','aprendiz','tecnico','diligenciamento'));

-- 2) Áreas padrão de cada papel no cadastro feito pelo portal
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
    when 'diligenciamento' then array['informe','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']
    else                   array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']
  end;
  insert into perfis (id, nome, email, papel, acessos, amplo, responsavel_dados)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)), lower(new.email), v_papel, v_acessos,
          case when v_papel = 'diligenciamento' then array['diligenciamento'] else '{}'::text[] end,
          lower(new.email) = 'talles.silva@acrocabo.com.br')
  on conflict (id) do nothing;
  return new;
end $$;

-- 3) Cadastro de usuário: aceita o novo papel
create or replace function public._criar_usuario(p_email text, p_codigo text, p_nome text, p_papel text)
returns uuid language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  v_id    uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
  k       record;
begin
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'E-mail inválido.'; end if;
  if coalesce(length(p_codigo), 0) < 4 then raise exception 'O código precisa ter pelo menos 4 caracteres.'; end if;
  if p_papel not in ('admin','gestor','vendedor','sdr','assistente','aprendiz','tecnico','diligenciamento') then raise exception 'Papel inválido.'; end if;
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
