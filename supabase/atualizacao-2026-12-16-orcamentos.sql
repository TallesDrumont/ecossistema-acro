-- =====================================================================
-- ORÇAMENTOS: atualização somente pelo responsável pelos dados (16/12/2026)
-- Rodar no SQL Editor do Supabase, depois de
-- atualizacao-2026-12-11-analise-mensal.sql. Pode rodar de novo.
-- =====================================================================
begin;

-- A base de orçamentos deixa de ser gravada direto pela API.
create or replace function public.base_via_mapa(p_modulo text, p_tipo text) returns boolean
language sql immutable as $$
  select (p_modulo = 'analise' and p_tipo in ('semanal','mensal')) or p_modulo = 'orcamentos' $$;

-- Grava a base inteira em uma transação: guarda a versão atual, substitui e registra.
create or replace function public.importar_orcamentos(p_grupos jsonb, p_arquivo text default null, p_resumo jsonb default '{}'::jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id   uuid;
  v_nome text := eu_nome();
  permitidos constant text[] := array['orc','cliente','st','motivo','item','descricao','familia','qt','unit','total',
                                      'emissao','validade','decisao','filial','tipo','prospect','conferir'];
begin
  if not eh_responsavel_dados() then raise exception 'Somente o responsável pelos dados atualiza os orçamentos.'; end if;
  if p_grupos is null or jsonb_typeof(p_grupos) <> 'array' or jsonb_array_length(p_grupos) not between 1 and 100 then
    raise exception 'Dados de orçamentos em formato inválido.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_grupos) g
              where jsonb_typeof(g->'responsavel') is distinct from 'string' or trim(g->>'responsavel') = ''
                 or jsonb_typeof(g->'linhas') is distinct from 'array') then
    raise exception 'Dados de orçamentos em formato inválido.';
  end if;
  if (select count(*) <> count(distinct g->>'responsavel') from jsonb_array_elements(p_grupos) g) then
    raise exception 'Vendedor repetido nos dados.';
  end if;
  if (select sum(jsonb_array_length(g->'linhas')) from jsonb_array_elements(p_grupos) g) not between 1 and 100000 then
    raise exception 'Quantidade de linhas fora do limite.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_grupos) g, jsonb_array_elements(g->'linhas') l
              where jsonb_typeof(l) <> 'object') then
    raise exception 'Linha inválida.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_grupos) g, jsonb_array_elements(g->'linhas') l, jsonb_object_keys(l) k
              where not (k = any(permitidos))) then
    raise exception 'Campo não permitido nos orçamentos.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_grupos) g, jsonb_array_elements(g->'linhas') l
              where coalesce(l->>'st', '') not in ('A','R','P') or coalesce(l->>'orc', '') = ''
                 or jsonb_typeof(l->'total') is distinct from 'number' or jsonb_typeof(l->'qt') is distinct from 'number') then
    raise exception 'Linha de orçamento sem número, status, quantidade ou valor válido.';
  end if;

  perform pg_advisory_xact_lock(hashtext('importar_orcamentos'));
  insert into importacoes (modulo, referencia, arquivo, resumo, importado_por)
  values ('orcamentos', 'atual', left(p_arquivo, 200), coalesce(p_resumo, '{}'::jsonb) || '{"tipos":["principal"]}'::jsonb, v_nome)
  returning id into v_id;
  insert into bases_versoes (importacao_id, modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por, importado_em)
  select v_id, modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por, importado_em
    from bases where modulo = 'orcamentos' and referencia = 'atual';
  delete from bases where modulo = 'orcamentos' and referencia = 'atual';
  insert into bases (modulo, tipo, referencia, responsavel, linhas, arquivo, importado_por)
  select 'orcamentos', 'principal', 'atual', g->>'responsavel', g->'linhas', left(p_arquivo, 200), v_nome
    from jsonb_array_elements(p_grupos) g;
  return v_id;
end $$;

revoke all on function public.importar_orcamentos(jsonb, text, jsonb) from public, anon;
grant execute on function public.importar_orcamentos(jsonb, text, jsonb) to authenticated;

commit;
