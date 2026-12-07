-- =====================================================================
-- Carga inicial dos perfis — rode no SQL Editor DEPOIS de criar os
-- usuários em Authentication → Users. Pode ser executado de novo.
-- Reproduz as regras do portal v168 (Mapa do Portal Comercial, 04/12/2026).
-- Ajuste os e-mails se algum for diferente.
-- =====================================================================

-- Áreas comuns a todos os colaboradores (exceto aprendizes)
update perfis set papel = 'vendedor',
  acessos = array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks'],
  amplo = '{}'
where email in ('tamara.pereira@acrocabo.com.br','cristiani.ramos@acrocabo.com.br','jonatan.souza@acrocabo.com.br',
                'carolina.conceicao@acrocabo.com.br','carlos.oliveira@acrocabo.com.br','romulo.pestana@acrocabo.com.br',
                'ana.freitas@acrocabo.com.br');

-- Nomes exatamente como nas planilhas
update perfis set nome = 'Tamara Pereira'     where email = 'tamara.pereira@acrocabo.com.br';
update perfis set nome = 'Cristiani Ramos'    where email = 'cristiani.ramos@acrocabo.com.br';
update perfis set nome = 'Jonatan Souza'      where email = 'jonatan.souza@acrocabo.com.br';
update perfis set nome = 'Carolina Conceição' where email = 'carolina.conceicao@acrocabo.com.br';
update perfis set nome = 'Carlos Oliveira'    where email = 'carlos.oliveira@acrocabo.com.br';
update perfis set nome = 'Rômulo Pestana'     where email = 'romulo.pestana@acrocabo.com.br';
update perfis set nome = 'Ana Freitas'        where email = 'ana.freitas@acrocabo.com.br';

-- Relatórios (GRAN SERVICE): somente Cristiani Ramos
update perfis set acessos = array_append(array_remove(acessos, 'relatorios'), 'relatorios')
where email = 'cristiani.ramos@acrocabo.com.br';

-- Talles Silva (no portal antigo, "Talles Drumont"): administrador; vê todos os vendedores
-- e o consolidado do setor. NÃO acessa Gestão, SDR, Relatórios nem feedbacks dos outros.
update perfis set nome = 'Talles Silva', papel = 'admin',
  acessos = array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks','admin'],
  amplo = array['setor']
where email = 'talles.silva@acrocabo.com.br';

-- Thiago Abreu: administrador e dono do Painel de Gestão e dos feedbacks
update perfis set nome = 'Thiago Abreu', papel = 'admin', funcao = 'COORDENADOR COMERCIAL',
  acessos = array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks','gestao','admin'],
  amplo = array['setor']
where email = 'thiago.abreu@acrocabo.com.br';

-- Silvio Silva: SDR (área exclusiva), vê todas as visitas e o consolidado do setor
update perfis set nome = 'Silvio Silva', papel = 'sdr',
  acessos = array['informe','analise','orcamentos','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas','feedbacks','sdr'],
  amplo = array['visitas','setor']
where email = 'silvio.silva@acrocabo.com.br';

-- Jovens Aprendizes: sem valores de faturamento e sem feedbacks
update perfis set papel = 'aprendiz', funcao = 'JOVEM APRENDIZ',
  acessos = array['informe','analise','visitas','proposta','diligenciamento','estoque','documentos','notas','tarefas'],
  amplo = '{}'
where email in ('michel.silva@acrocabo.com.br','mariany.barros@acrocabo.com.br');
update perfis set nome = 'Michel Silva'   where email = 'michel.silva@acrocabo.com.br';
update perfis set nome = 'Mariany Barros' where email = 'mariany.barros@acrocabo.com.br';

select nome, email, papel, acessos, amplo from perfis order by nome;
