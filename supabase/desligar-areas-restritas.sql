-- =====================================================================
-- Fase 1 da publicação: Gestão, Feedbacks, SDR e Notas DESLIGADAS.
-- Vale para quem já existe e para quem for cadastrado depois.
--
-- Motivo: o dono do projeto no Supabase consegue abrir qualquer tabela
-- pelo painel. Pelo Mapa do Portal, guardar essas áreas aqui pede o
-- acordo do Thiago (Gestão e Feedbacks), do Silvio (SDR) e da equipe (Notas).
--
-- Para LIGAR depois do acordo: rode supabase/carga-perfis.sql.
-- =====================================================================
insert into config (chave, valor) values ('areas_pessoais_desligadas', 'true'::jsonb)
on conflict (chave) do update set valor = excluded.valor, atualizado_em = now();

update perfis
set acessos = array(select a from unnest(acessos) a where a not in ('gestao', 'sdr', 'feedbacks', 'notas'));

select nome, papel, acessos from perfis order by nome;
