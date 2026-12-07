-- =====================================================================
-- Fase 1 da publicação: Gestão, Feedbacks, SDR e Notas DESLIGADAS.
-- Rode no SQL Editor DEPOIS de carga-perfis.sql (e de novo sempre que
-- cadastrar alguém novo, porque o perfil novo nasce com Feedbacks e Notas).
--
-- Motivo: o dono do projeto no Supabase consegue abrir qualquer tabela
-- pelo painel. Pelo Mapa do Portal, guardar essas áreas aqui pede o
-- acordo do Thiago (Gestão e Feedbacks), do Silvio (SDR) e da equipe (Notas).
--
-- Para LIGAR depois do acordo: rode de novo supabase/carga-perfis.sql.
-- =====================================================================
update perfis
set acessos = array(select a from unnest(acessos) a where a not in ('gestao', 'sdr', 'feedbacks', 'notas'));

select nome, papel, acessos from perfis order by nome;
