-- =====================================================================
-- Ecossistema ACRO RJ · Comercial — banco de dados (Supabase, plano gratuito)
-- ---------------------------------------------------------------------
-- Como usar: Supabase → SQL Editor → New query → cole TODO este arquivo
-- → Run. Pode ser executado de novo sem perder dados (é idempotente).
--
-- Regras de acesso (iguais às do portal v168, conforme o Mapa do Portal):
--  • Cada vendedor vê só os próprios dados; administradores (Thiago e
--    Talles) veem todos os vendedores.
--  • ÁREAS RESTRITAS — gestao (Thiago), sdr (Silvio) e relatorios
--    (Cristiani): só quem tem a área explicitamente liberada entra.
--    Administrador NÃO tem acesso automático e não consegue se conceder
--    essas áreas pelo portal.
--  • Feedbacks: quem tem a área "gestao" escreve e vê todos; cada
--    colaborador vê só os próprios.
--  • Notas: só o autor (nem o administrador).
--  • Jovem Aprendiz: vê carteiras e planos 5W2H (sem valores) e registra
--    planos para os vendedores; não vê faturamento.
--  • "Visão ampla" (perfis.amplo): libera ver dados de todos em uma área
--    específica. Ex.: Silvio Silva → {visitas, setor}.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. PERFIS
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id          uuid primary key references auth.users(id) on delete cascade,
  nome        text not null,
  email       text,
  papel       text not null default 'vendedor'
              check (papel in ('admin','gestor','vendedor','sdr','assistente','aprendiz','tecnico')),
  funcao      text,
  acessos     text[] not null default '{}',
  amplo       text[] not null default '{}',
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);
alter table public.perfis add column if not exists amplo text[] not null default '{}';

create or replace function public.area_restrita(area text) returns boolean
language sql immutable as $$ select area in ('gestao','sdr','relatorios') $$;

create or replace function public.eu_papel() returns text
language sql stable security definer set search_path = public as $$
  select papel from perfis where id = auth.uid() and ativo $$;

create or replace function public.eu_nome() returns text
language sql stable security definer set search_path = public as $$
  select nome from perfis where id = auth.uid() and ativo $$;

create or replace function public.eh_gestao() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel in ('admin','gestor') from perfis where id = auth.uid() and ativo), false) $$;

create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select papel = 'admin' from perfis where id = auth.uid() and ativo), false) $$;

-- Acesso à área. Administrador entra em tudo, exceto nas áreas restritas e em
-- Notas e Feedbacks, que precisam estar liberadas no próprio perfil
-- (assim o script desligar-areas-restritas.sql vale também para administradores).
create or replace function public.tem_acesso(area text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select area = any(acessos) or (papel = 'admin' and not area_restrita(area) and area not in ('notas','feedbacks'))
                   from perfis where id = auth.uid() and ativo), false) $$;

-- Vê os dados de todos os vendedores nesta área?
create or replace function public.ve_tudo(area text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when area_restrita(area) then tem_acesso(area)
              else coalesce((select papel in ('admin','gestor') or area = any(amplo)
                             from perfis where id = auth.uid() and ativo), false) end $$;

-- Perfil que representa o consolidado do setor (Ritmo Comercial).
-- plpgsql: o corpo só é verificado na execução, então a função pode ser criada
-- antes da tabela config (definida mais abaixo).
create or replace function public.consolidado_setor() returns text
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select valor #>> '{}' from config where chave = 'consolidado_setor'), 'Thiago Abreu');
end $$;

-- Perfil criado automaticamente ao cadastrar usuário no Auth.
create or replace function public.criar_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_papel text := coalesce(new.raw_user_meta_data->>'papel', 'vendedor');
  v_acessos text[];
begin
  v_acessos := case v_papel
    when 'admin'      then array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks','admin']
    when 'gestor'     then array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']
    when 'aprendiz'   then array['informe','analise','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas']
    when 'tecnico'    then array['informe','proposta','estoque','documentos','notas','tarefas']
    else                   array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']
  end;
  insert into perfis (id, nome, email, papel, acessos)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)), lower(new.email), v_papel, v_acessos)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users for each row execute function public.criar_perfil();

-- Áreas restritas só podem ser concedidas por quem já as tem (ou pelo SQL Editor).
-- Sem "security definer" de propósito: assim current_user é quem fez a alteração
-- (authenticated pelo site; postgres no SQL Editor). tem_acesso() já é definer.
create or replace function public.proteger_areas_restritas() returns trigger
language plpgsql security invoker set search_path = public as $$
declare a text;
begin
  if current_user in ('postgres','supabase_admin','service_role') then return new; end if;
  foreach a in array array['gestao','sdr','relatorios'] loop
    if a = any(new.acessos) and not (a = any(coalesce(old.acessos, '{}'))) and not tem_acesso(a) then
      raise exception 'Somente quem já tem a área "%" pode concedê-la a outra pessoa.', a;
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists perfis_restritas on public.perfis;
create trigger perfis_restritas before update on public.perfis for each row execute function public.proteger_areas_restritas();

alter table public.perfis enable row level security;
drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (true);
drop policy if exists perfis_admin on public.perfis;
create policy perfis_admin on public.perfis for update to authenticated using (eh_admin()) with check (eh_admin());

-- ---------------------------------------------------------------------
-- 2. REGISTROS — dados editáveis das áreas (JSON flexível; subtipo em dados._tipo)
--    visibilidade: privado (só o dono) · equipe (todos da área) ·
--                  responsavel (dono, responsável e quem vê tudo) · gestao
-- ---------------------------------------------------------------------
create table if not exists public.registros (
  id             uuid primary key default gen_random_uuid(),
  modulo         text not null,
  dono           uuid references public.perfis(id) on delete set null default auth.uid(),
  responsavel    text,
  visibilidade   text not null default 'equipe' check (visibilidade in ('privado','equipe','responsavel','gestao')),
  dados          jsonb not null default '{}'::jsonb,
  excluido       boolean not null default false,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid default auth.uid()
);
create index if not exists registros_modulo_idx on public.registros (modulo, excluido);
create index if not exists registros_resp_idx on public.registros (modulo, responsavel);
create index if not exists registros_tipo_idx on public.registros (modulo, (dados->>'_tipo'));

create or replace function public.pode_ver_registro(r public.registros) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when r.visibilidade = 'privado' then r.dono = auth.uid()
    when r.modulo = 'feedbacks' then tem_acesso('gestao') or r.responsavel = eu_nome()
    when area_restrita(r.modulo) then tem_acesso(r.modulo)
    when r.modulo = 'analise' and eu_papel() = 'aprendiz' and r.dados->>'_tipo' in ('carteira','plano') then true
    else tem_acesso(r.modulo) and (
         ve_tudo(r.modulo) or r.dono = auth.uid() or r.visibilidade = 'equipe'
      or (r.visibilidade = 'responsavel' and r.responsavel = eu_nome()))
  end $$;

alter table public.registros enable row level security;
drop policy if exists registros_ler on public.registros;
create policy registros_ler on public.registros for select to authenticated using (pode_ver_registro(registros));

drop policy if exists registros_criar on public.registros;
create policy registros_criar on public.registros for insert to authenticated
  with check (
    dono = auth.uid()
    and (visibilidade = 'privado' or tem_acesso(modulo))
    and (modulo <> 'feedbacks' or tem_acesso('gestao'))
    and (modulo <> 'informe' or eh_gestao())
    and (modulo <> 'analise' or dados->>'_tipo' <> 'carteira' or eh_gestao())
  );

drop policy if exists registros_editar on public.registros;
create policy registros_editar on public.registros for update to authenticated
  using (
    case
      when visibilidade = 'privado' then dono = auth.uid()
      when modulo = 'feedbacks' then tem_acesso('gestao')
      when area_restrita(modulo) then tem_acesso(modulo)
      when modulo = 'analise' and eu_papel() = 'aprendiz' then dados->>'_tipo' = 'plano'
      else eh_gestao() or dono = auth.uid()
        or (tem_acesso(modulo) and visibilidade = 'equipe' and modulo = 'documentos')
        or (tem_acesso(modulo) and visibilidade = 'responsavel' and responsavel = eu_nome())
    end)
  with check (true);

drop policy if exists registros_apagar on public.registros;
create policy registros_apagar on public.registros for delete to authenticated
  using (
    dono = auth.uid()
    or (area_restrita(modulo) and tem_acesso(modulo))
    or (eh_admin() and not area_restrita(modulo) and modulo not in ('feedbacks','notas'))
  );

-- ---------------------------------------------------------------------
-- 3. HISTÓRICO — auditoria automática
-- ---------------------------------------------------------------------
create table if not exists public.historico (
  id           bigint generated always as identity primary key,
  registro_id  uuid,
  modulo       text,
  acao         text,
  antes        jsonb,
  depois       jsonb,
  motivo       text,
  usuario      uuid default auth.uid(),
  usuario_nome text,
  quando       timestamptz not null default now()
);
create index if not exists historico_reg_idx on public.historico (registro_id);
create index if not exists historico_mod_idx on public.historico (modulo, quando desc);

create or replace function public.registrar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_acao text;
begin
  if tg_op = 'INSERT' then
    v_acao := 'criado';
  elsif tg_op = 'UPDATE' then
    -- Área e dono nunca mudam. Quem não é gestão nem dono não muda
    -- visibilidade nem responsável (não consegue "repassar" registros).
    new.modulo := old.modulo;
    new.dono := old.dono;
    if not eh_gestao() and old.dono is distinct from auth.uid() then
      new.visibilidade := old.visibilidade;
      new.responsavel := old.responsavel;
    end if;
    new.atualizado_em := now();
    new.atualizado_por := auth.uid();
    v_acao := case when new.excluido and not old.excluido then 'excluido'
                   when old.excluido and not new.excluido then 'restaurado' else 'alterado' end;
  else
    if old.visibilidade <> 'privado' then
      insert into historico (registro_id, modulo, acao, antes, usuario_nome)
        values (old.id, old.modulo, 'apagado', old.dados, eu_nome());
    end if;
    return old;
  end if;
  if new.visibilidade <> 'privado' then
    insert into historico (registro_id, modulo, acao, antes, depois, motivo, usuario_nome)
      values (new.id, new.modulo, v_acao, case when tg_op = 'UPDATE' then old.dados end, new.dados, new.dados->>'_motivo', eu_nome());
  end if;
  return new;
end $$;
drop trigger if exists registros_hist_ins on public.registros;
create trigger registros_hist_ins after insert on public.registros for each row execute function public.registrar_historico();
drop trigger if exists registros_hist_upd on public.registros;
create trigger registros_hist_upd before update on public.registros for each row execute function public.registrar_historico();
drop trigger if exists registros_hist_del on public.registros;
create trigger registros_hist_del before delete on public.registros for each row execute function public.registrar_historico();

alter table public.historico enable row level security;
drop policy if exists historico_ler on public.historico;
create policy historico_ler on public.historico for select to authenticated
  using (
    exists (select 1 from registros r where r.id = historico.registro_id)
    or (area_restrita(modulo) and tem_acesso(modulo))
    or (modulo = 'feedbacks' and tem_acesso('gestao'))
    or (eh_gestao() and not area_restrita(modulo) and modulo not in ('feedbacks','notas'))
  );

-- ---------------------------------------------------------------------
-- 4. BASES — planilhas importadas (por área + conjunto + referência + responsável)
--    responsavel nulo = visível a todos da área.
-- ---------------------------------------------------------------------
create table if not exists public.bases (
  id            uuid primary key default gen_random_uuid(),
  modulo        text not null,
  tipo          text not null default 'principal',
  referencia    text not null default 'atual',
  responsavel   text,
  linhas        jsonb not null default '[]'::jsonb,
  arquivo       text,
  importado_por text,
  importado_em  timestamptz not null default now()
);
alter table public.bases add column if not exists tipo text not null default 'principal';
create index if not exists bases_mod_idx on public.bases (modulo, tipo, referencia);

create or replace function public.pode_gravar_base(area text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when area_restrita(area) then tem_acesso(area) else eh_gestao() end $$;

alter table public.bases enable row level security;
drop policy if exists bases_ler on public.bases;
create policy bases_ler on public.bases for select to authenticated
  using (tem_acesso(modulo) and (
       ve_tudo(modulo) or responsavel is null or responsavel = eu_nome()
    or (modulo = 'analise' and responsavel = consolidado_setor() and 'setor' = any(coalesce((select amplo from perfis where id = auth.uid()), '{}')))));
drop policy if exists bases_gravar on public.bases;
drop policy if exists bases_inserir on public.bases;
create policy bases_inserir on public.bases for insert to authenticated with check (pode_gravar_base(modulo));
drop policy if exists bases_atualizar on public.bases;
create policy bases_atualizar on public.bases for update to authenticated using (pode_gravar_base(modulo)) with check (pode_gravar_base(modulo));
drop policy if exists bases_apagar on public.bases;
create policy bases_apagar on public.bases for delete to authenticated using (pode_gravar_base(modulo));

-- ---------------------------------------------------------------------
-- 5. CONFIGURAÇÕES
-- ---------------------------------------------------------------------
create table if not exists public.config (
  chave text primary key,
  valor jsonb,
  atualizado_em timestamptz default now()
);
alter table public.config enable row level security;
drop policy if exists config_ler on public.config;
create policy config_ler on public.config for select to authenticated using (true);
drop policy if exists config_gravar on public.config;
create policy config_gravar on public.config for all to authenticated
  using (eh_admin() or (chave = 'proposta_modelo' and tem_acesso('proposta')))
  with check (eh_admin() or (chave = 'proposta_modelo' and tem_acesso('proposta')));

-- ---------------------------------------------------------------------
-- 6. REGISTRO DE ACESSOS (guardado por ~35 dias, como no portal anterior)
-- ---------------------------------------------------------------------
create table if not exists public.acessos_log (
  id      bigint generated always as identity primary key,
  usuario uuid default auth.uid(),
  nome    text,
  area    text,
  quando  timestamptz not null default now()
);
alter table public.acessos_log enable row level security;
drop policy if exists log_inserir on public.acessos_log;
create policy log_inserir on public.acessos_log for insert to authenticated with check (usuario = auth.uid());
drop policy if exists log_ler on public.acessos_log;
create policy log_ler on public.acessos_log for select to authenticated using (eh_admin());

create or replace function public.limpar_acessos_antigos() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from acessos_log where quando < now() - interval '35 days';
  return null;
end $$;
drop trigger if exists acessos_limpeza on public.acessos_log;
create trigger acessos_limpeza after insert on public.acessos_log for each statement execute function public.limpar_acessos_antigos();

-- ---------------------------------------------------------------------
-- 7. ARQUIVOS (Supabase Storage, 1 GB no plano gratuito)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documentos','documentos', false, 20971520),
       ('privado','privado', false, 10485760),
       ('propostas','propostas', false, 20971520),
       ('informe','informe', false, 10485760)
on conflict (id) do nothing;

drop policy if exists arq_documentos_ler on storage.objects;
create policy arq_documentos_ler on storage.objects for select to authenticated using (bucket_id = 'documentos' and tem_acesso('documentos'));
drop policy if exists arq_documentos_enviar on storage.objects;
create policy arq_documentos_enviar on storage.objects for insert to authenticated with check (bucket_id = 'documentos' and tem_acesso('documentos'));
drop policy if exists arq_documentos_apagar on storage.objects;
create policy arq_documentos_apagar on storage.objects for delete to authenticated using (bucket_id = 'documentos' and (owner = auth.uid() or eh_admin()));

drop policy if exists arq_privado on storage.objects;
create policy arq_privado on storage.objects for all to authenticated
  using (bucket_id = 'privado' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'privado' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists arq_propostas_ler on storage.objects;
create policy arq_propostas_ler on storage.objects for select to authenticated using (bucket_id = 'propostas' and tem_acesso('proposta'));
drop policy if exists arq_propostas_enviar on storage.objects;
create policy arq_propostas_enviar on storage.objects for insert to authenticated with check (bucket_id = 'propostas' and tem_acesso('proposta'));
drop policy if exists arq_propostas_apagar on storage.objects;
create policy arq_propostas_apagar on storage.objects for delete to authenticated using (bucket_id = 'propostas' and (owner = auth.uid() or eh_admin()));

drop policy if exists arq_informe_ler on storage.objects;
create policy arq_informe_ler on storage.objects for select to authenticated using (bucket_id = 'informe' and tem_acesso('informe'));
drop policy if exists arq_informe_enviar on storage.objects;
create policy arq_informe_enviar on storage.objects for insert to authenticated with check (bucket_id = 'informe' and eh_gestao());
drop policy if exists arq_informe_apagar on storage.objects;
create policy arq_informe_apagar on storage.objects for delete to authenticated using (bucket_id = 'informe' and eh_gestao());

-- ---------------------------------------------------------------------
-- 8. "Mantenha ativo" (GitHub Actions) — evita a pausa do plano gratuito
-- ---------------------------------------------------------------------
create or replace function public.ping() returns text language sql stable as $$ select 'ok'::text $$;
grant execute on function public.ping() to anon;

-- =====================================================================
-- Depois de criar os usuários no Auth, rode supabase/carga-perfis.sql
-- para aplicar papéis, áreas e visões amplas de cada pessoa.
-- =====================================================================
-- 9. Permissoes da API, explicitas: valem com a opcao Grant API access ligada ou desligada.
-- Quem decide o que cada pessoa le e o RLS acima; sem login, anon, nao ha acesso a nenhuma tabela.
grant usage on schema public to anon, authenticated;
revoke all on public.perfis, public.registros, public.historico, public.bases, public.config, public.acessos_log from anon;
grant select, insert, update, delete on public.perfis, public.registros, public.historico, public.bases, public.config, public.acessos_log to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- ---------------------------------------------------------------------
-- 10. USUÁRIOS E CÓDIGOS PELO PRÓPRIO PORTAL
-- Cadastro de pessoas e de códigos feito no portal: o primeiro
-- administrador na tela de login ("Primeiro acesso") e os demais em
-- Administração → Usuários. O código é gravado só como resumo bcrypt,
-- no mesmo formato do Supabase Auth: ninguém consegue lê-lo de volta.
-- ---------------------------------------------------------------------

-- Equipe conhecida (Mapa do Portal, v168): nome, papel e áreas aplicados
-- automaticamente quando a pessoa é cadastrada. Fonte única também de
-- supabase/carga-perfis.sql.
create or replace function public.perfil_conhecido(p_email text)
returns table (email text, nome text, papel text, funcao text, acessos text[], amplo text[])
language sql immutable set search_path = public as $$
  with comum(a) as (select array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks']),
       aprendiz(a) as (select array['informe','analise','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas'])
  select v.* from comum, aprendiz, lateral (values
    ('tamara.pereira@acrocabo.com.br',     'Tamara Pereira',     'vendedor', null::text,              comum.a,                          '{}'::text[]),
    ('cristiani.ramos@acrocabo.com.br',    'Cristiani Ramos',    'vendedor', null,                    comum.a || array['relatorios'],   '{}'),
    ('jonatan.souza@acrocabo.com.br',      'Jonatan Souza',      'vendedor', null,                    comum.a,                          '{}'),
    ('carolina.conceicao@acrocabo.com.br', 'Carolina Conceição', 'vendedor', null,                    comum.a,                          '{}'),
    ('carlos.oliveira@acrocabo.com.br',    'Carlos Oliveira',    'vendedor', null,                    comum.a,                          '{}'),
    ('romulo.pestana@acrocabo.com.br',     'Rômulo Pestana',     'vendedor', null,                    comum.a,                          '{}'),
    ('ana.freitas@acrocabo.com.br',        'Ana Freitas',        'vendedor', null,                    comum.a,                          '{}'),
    ('talles.silva@acrocabo.com.br',       'Talles Silva',       'admin',    null,                    comum.a || array['admin'],        array['setor']),
    ('thiago.abreu@acrocabo.com.br',       'Thiago Abreu',       'admin',    'COORDENADOR COMERCIAL', comum.a || array['gestao','admin'], array['setor']),
    ('silvio.silva@acrocabo.com.br',       'Silvio Silva',       'sdr',      null,                    comum.a || array['sdr'],          array['visitas','setor']),
    ('michel.silva@acrocabo.com.br',       'Michel Silva',       'aprendiz', 'JOVEM APRENDIZ',        aprendiz.a,                       '{}'),
    ('mariany.barros@acrocabo.com.br',     'Mariany Barros',     'aprendiz', 'JOVEM APRENDIZ',        aprendiz.a,                       '{}')
  ) as v(email, nome, papel, funcao, acessos, amplo)
  where p_email is null or v.email = lower(trim(p_email)) $$;

-- Fase 1 (enquanto não há o acordo): Gestão, Feedbacks, SDR e Notas desligadas.
create or replace function public.areas_pessoais_desligadas() returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select (valor #>> '{}')::boolean from config where chave = 'areas_pessoais_desligadas'), false);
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

-- Administrador cadastra alguém (Administração → Usuários → Novo usuário).
create or replace function public.admin_criar_usuario(p_email text, p_codigo text, p_nome text, p_papel text default 'vendedor')
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not eh_admin() then raise exception 'Somente administradores cadastram usuários.'; end if;
  if coalesce(trim(p_nome), '') = '' and not exists (select 1 from perfil_conhecido(p_email)) then raise exception 'Informe o nome.'; end if;
  return _criar_usuario(p_email, p_codigo, coalesce(nullif(trim(p_nome), ''), split_part(p_email, '@', 1)), coalesce(p_papel, 'vendedor'));
end $$;

-- Administrador redefine o código de alguém. Não vale para administradores
-- nem para quem tem área restrita: essas pessoas trocam o próprio código.
create or replace function public.admin_redefinir_codigo(p_usuario uuid, p_codigo text)
returns void language plpgsql security definer set search_path = public, extensions, auth as $$
declare v public.perfis;
begin
  if not eh_admin() then raise exception 'Somente administradores redefinem códigos.'; end if;
  if coalesce(length(p_codigo), 0) < 4 then raise exception 'O código precisa ter pelo menos 4 caracteres.'; end if;
  select * into v from public.perfis where id = p_usuario;
  if not found then raise exception 'Usuário não encontrado.'; end if;
  if p_usuario <> auth.uid() and (v.papel = 'admin' or v.acessos && array['gestao','sdr','relatorios']) then
    raise exception 'O código de administradores e de quem tem área restrita só pode ser trocado pela própria pessoa, em Minha conta.';
  end if;
  update auth.users set encrypted_password = crypt(p_codigo, gen_salt('bf')), updated_at = now() where id = p_usuario;
end $$;

-- Cada pessoa troca o próprio código (Minha conta).
create or replace function public.alterar_meu_codigo(p_codigo text)
returns void language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if auth.uid() is null then raise exception 'Entre no portal primeiro.'; end if;
  if coalesce(length(p_codigo), 0) < 4 then raise exception 'O código precisa ter pelo menos 4 caracteres.'; end if;
  update auth.users set encrypted_password = crypt(p_codigo, gen_salt('bf')), updated_at = now() where id = auth.uid();
end $$;

-- Primeiro acesso: só funciona enquanto não houver nenhum administrador,
-- e só para os e-mails dos administradores previstos (Talles e Thiago).
create or replace function public.ha_administrador() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where papel = 'admin') $$;

create or replace function public.configurar_primeiro_admin(p_email text, p_codigo text)
returns uuid language plpgsql security definer set search_path = public as $$
declare k record;
begin
  perform pg_advisory_xact_lock(424242);
  if exists (select 1 from perfis where papel = 'admin') then
    raise exception 'O portal já tem administrador. Entre com seu e-mail e código.';
  end if;
  select * into k from perfil_conhecido(p_email);
  if not found or k.papel <> 'admin' then raise exception 'Este e-mail não está autorizado a fazer o primeiro acesso.'; end if;
  return _criar_usuario(p_email, p_codigo, k.nome, 'admin');
end $$;

revoke all on function public._criar_usuario(text, text, text, text) from public, anon, authenticated;
revoke all on function public.admin_criar_usuario(text, text, text, text) from public, anon;
revoke all on function public.admin_redefinir_codigo(uuid, text) from public, anon;
revoke all on function public.alterar_meu_codigo(text) from public, anon;
revoke all on function public.configurar_primeiro_admin(text, text) from public, authenticated;
grant execute on function public.admin_criar_usuario(text, text, text, text) to authenticated;
grant execute on function public.admin_redefinir_codigo(uuid, text) to authenticated;
grant execute on function public.alterar_meu_codigo(text) to authenticated;
grant execute on function public.ha_administrador() to anon, authenticated;
grant execute on function public.configurar_primeiro_admin(text, text) to anon;
revoke all on function public.perfil_conhecido(text) from public, anon;
revoke all on function public.areas_pessoais_desligadas() from public, anon;
