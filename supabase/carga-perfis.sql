-- =====================================================================
-- Carga dos perfis da equipe (regras do portal v168, Mapa do Portal).
-- Normalmente NÃO é preciso rodar: quem é cadastrado pelo portal já recebe
-- nome, papel e áreas automaticamente (função perfil_conhecido em schema.sql).
-- Rode no SQL Editor só para reaplicar as regras a quem já existe.
-- Rodar este arquivo LIGA Gestão, Feedbacks, SDR e Notas (fase 2, depois do
-- acordo do Thiago, do Silvio e da equipe). Pode ser executado de novo.
-- =====================================================================
insert into config (chave, valor) values ('areas_pessoais_desligadas', 'false'::jsonb)
on conflict (chave) do update set valor = excluded.valor, atualizado_em = now();

update perfis p
set nome = k.nome, papel = k.papel, funcao = coalesce(k.funcao, p.funcao), acessos = k.acessos, amplo = k.amplo
from perfil_conhecido(null) k
where lower(p.email) = k.email;

select nome, email, papel, acessos, amplo from perfis order by nome;
