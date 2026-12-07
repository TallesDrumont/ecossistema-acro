# Documento de entrega — Ecossistema ACRO RJ · Comercial

Versão 1.1 · 07/12/2026

## 1. Como foi construído

| Item | Escolha | Custo |
|---|---|---|
| Interface | HTML, CSS e JavaScript puros, sem etapa de compilação. Uma área por arquivo em `js/modulos/`. | R$ 0 |
| Hospedagem | GitHub Pages ou, como alternativa privada, Cloudflare Pages | R$ 0 |
| Login, banco e arquivos | Supabase, plano gratuito (Auth + Postgres + Storage), sem cartão | R$ 0 |
| Planilhas | SheetJS 0.18.5 (Apache-2.0), lê e gera Excel no navegador | R$ 0 |
| Proposta Técnica | Gerador do portal antigo, portado para o navegador: preenche o papel timbrado da equipe em Word e PDF (fflate e pdf-lib, MIT) | R$ 0 |
| Informe ACRO | Leitor de PDF do portal antigo, portado para o navegador (pdf-lib, MIT) | R$ 0 |
| Disponibilidade | GitHub Actions agendado evita a pausa do Supabase | R$ 0 |

As bibliotecas estão em `assets/vendor/`, com as licenças ao lado, e não dependem de CDN externo.

**Fontes usadas, nesta ordem de prioridade:**
1. **Dossiês do projeto Casa Nova:**
   - *Mapa do Portal Comercial* (03 e 04/12/2026);
   - dossiê *Ecossistema Comercial*;
   - dossiê geral;
   - dois dossiês do *Ecossistema Diligenciamento*;
   - dossiê do *Dash Semanal* (chegou incompleto, cortado na seção 1);
   - *Instruções do projeto*.
2. **Código-fonte da versão 168 do portal antigo**, a que está no ar (cópia no backup da Casa Nova). Dele vieram as regras de acesso, o cálculo da Análise Mensal, a leitura automática, o gerador da proposta, o leitor do Informe, os status e os textos.
3. **Planilhas da pasta *Ecossistema Comercial*:**
   - Mapaecossistema;
   - Relatório de Visitas;
   - carteiras;
   - faturamento anual;
   - previsibilidade;
   - dashboard gerencial.

## 2. Funcionalidades recriadas

| Área | O que faz | Quem vê |
|---|---|---|
| **Login** | E-mail corporativo + código individual. Sessão de 8 horas. Troca do próprio código. Primeiro acesso do administrador e cadastro de colaboradores feitos no próprio portal. | Todos |
| **Início** | Carrossel do Informe, giro do estoque, acessos rápidos conforme o perfil, Formulário de visitas (registra só a abertura), quadro do Ritmo Comercial e guia de ajuda | Todos (Ritmo: menos aprendizes) |
| **Informe ACRO** | Publicação pelo PDF da edição: o portal lê as notícias, mostra a prévia e publica. Carrossel com giro de 13 s, pausa, anterior/próxima, link da fonte, PDF da edição e arquivo de edições. Edição manual de notícias. | Todos (publicação: gestão) |
| **Análise Mensal** | Ver detalhamento abaixo da tabela. | Vendedor: o seu. Administradores: todos. Aprendiz: carteira e planos sem valores. |
| **Orçamentos reprovados** | Importação com tratamento: só status Reprovado e com motivo, consolidado por OrcId. KPIs, motivos, evolução mensal, famílias, unidades e tabela pesquisável. | Vendedor: os próprios. Administradores: todos. |
| **Relatórios** | Faturamento por período, produto e composição fiscal, conferência do total da planilha | **Somente a Cristiani** |
| **Relatório de Visitas** | Histórico com filtros por mês, vendedor e texto. Detalhe completo: produtos, oportunidades, concorrentes, resultados, interesse de 1 a 5. A importação junta com o que existe e ignora relatórios repetidos. Visitas compartilhadas (Janailson e Thais) aparecem para todos. | Vendedor: as suas e as compartilhadas. Thiago, Silvio e Talles: todas. |
| **Ficha Técnica / Proposta** | Ver detalhamento abaixo da tabela. | Todos |
| **Diligenciamento** | Consulta de PV, cliente e datas, com situação calculada: em andamento, em atraso, finalizado, finalizado pelo status, finalizado com atraso ou cancelado. | Vendedor: os próprios. Administradores: todos. |
| **Estoque** | Código, descrição e saldo, unidade m quando a descrição começa com "CA" (cabos) e un. para o resto, como na v168. Quadro com rolagem automática, busca e destaque de estoque baixo. | Todos |
| **Gestão SDR** | Painel com status (Stand-by, Em prospecção, Visita agendada, Visita realizada, Suspenso, Finalizado), métricas, base de empresas, cadastro com histórico e importação sem duplicar | **Somente o Silvio** |
| **Documentação de Clientes** | Envio de arquivos por cliente, com busca | Todos os perfis logados |
| **Notas** | Anotações privadas com até 5 anexos | **Somente o autor** |
| **Checklist de Tarefas** | O aprendiz registra tarefas para um vendedor, com farol: aguardando entrega, atendida no prazo, atendida com atraso. A descrição trava depois da entrega. | Aprendiz, vendedor atribuído, administradores |
| **Feedbacks** | Registro por colaborador e semestre (AAAA.S), com filtros | Thiago escreve e lê todos; cada pessoa lê os seus |
| **Painel de Gestão** | Ver detalhamento abaixo da tabela. | **Somente o Thiago** |
| **Administração** | Ver detalhamento abaixo da tabela. | Administradores |

**Análise Mensal em detalhe** (regras do código da v168 e do dossiê geral)
- **Ritmo Comercial:**
  - importado da aba *Visão Semanal do Setor*, com ano de referência e coluna Mês;
  - a chave é vendedor + ano + mês + semana, e a prévia mostra inclusões, atualizações e linhas sem mudança;
  - Thiago Abreu é o consolidado do setor, visto por Thiago, Silvio e Talles.
- **Faturamento registrado e meta do mês:** saem da última semana do Ritmo daquele mês (acumulado do mês e Meta Mensal).
- **Indicadores da aba Análise Mensal:** ticket médio, conversão e projeção. O mês da planilha precisa bater com a referência escolhida.
- **Projeção:** usa a previsão de faturamento registrada pelo vendedor, quando existe.
- **Visitas:** contadas no mês até hoje.
- **Leitura automática:** portada do código da v168.
- **Histórico mensal:** por vendedor.
- **Carteira de clientes e prospects:**
  - importação com prévia de inclusões, alterações e remoções;
  - o vendedor muda Status e Observação, e o administrador muda tudo, com histórico.
- **Planos de ação 5W2H:**
  - o cliente relacionado é obrigatório;
  - o aprendiz cria planos e marca a conclusão, sem ver valores.
- **Faturamento anual:** variação entre anos e clientes em queda ou em crescimento.
- **Gerar PDF:** pela impressão do navegador.

**Ficha Técnica / Proposta em detalhe**
- **Ficha:** campos e materiais da v168 (cabo de aço, linga, manilha, sapatilho, presilha, anel de carga, gancho, soquete, outros).
- **Conformidade:** CONFORME / NÃO CONFORME. Quando não conforme, há colunas CLIENTE × ACRO CABOS.
- **Imagens por tópico:** até 4, com 5 MB cada e 20 MB no total.
- **Download:** em **Word e em PDF no papel timbrado oficial da equipe**. Usa o mesmo gerador do portal antigo, agora no navegador.
- **Biblioteca:** antes de baixar, o portal pergunta "Deseja enviar para a biblioteca?". A biblioteca é compartilhada.
- **Modelo da equipe:** qualquer perfil logado pode publicar uma nova versão do papel timbrado (Word + PDF), como na v168.

**Painel de Gestão em detalhe** (só o Thiago)
- **Estrutura:** organograma.
- **Atividades:** macrofluxo.
- **Metas e projeções.**
- **Iniciativas:** item, título, objetivo, responsável, executores, prazo, prioridade, status e como.
- **Treinamentos:** Feito / Aguardando / Não precisa ser feito.
- **Cronograma de feedback:** Feito / Aguardando.
- **Plano de carreira.**

**Administração em detalhe**
- **Usuários:**
  - *Novo usuário* com e-mail e código; os 12 da equipe recebem nome, papel e áreas automaticamente;
  - *Redefinir código*, exceto de administradores e de quem tem área restrita (essas pessoas trocam o próprio código);
  - papel, função, áreas e visão ampla de cada pessoa;
  - áreas restritas aparecem travadas para quem não as tem.
- **Registro de acessos:**
  - só agregados, guardados por 35 dias;
  - traz o aviso "ausência de registro não prova inatividade".
- **Auditoria das importações.**
- **Configurações.**

## 3. Comparação com os dossiês

| Regra do dossiê | Situação no portal novo |
|---|---|
| Mapa: 12 perfis, administradores Thiago e Talles veem todos os vendedores | ✅ `carga-perfis.sql` e modo demonstração |
| Mapa: sessão de 8 horas | ✅ |
| Mapa: Gestão só o Thiago; SDR só o Silvio; nem o Talles vê Feedbacks dos outros, SDR e notas dos outros | ✅ No banco: o administrador não lê, não grava e não consegue se dar acesso (testado) |
| Mapa: Relatórios só a Cristiani | ✅ |
| Mapa: consolidado do setor e visitas de todos para Thiago, Silvio e Talles | ✅ Campo "visão ampla" |
| Mapa: aprendizes sem valores; criam planos e marcam conclusão | ✅ |
| Mapa: tarefas — Talles pode apagar todas | ✅ "Excluir todas" aparece para administradores (Thiago e Talles) |
| Mapa: uso do portal guardado por cerca de 35 dias | ✅ Só agregados, sem julgamento de desempenho |
| Mapa: rotina semanal com "Previsibilidade <Mês>" virando "Previsibilidade" | ✅ O importador reconhece o cabeçalho sem edição manual |
| Dossiê geral: faturamento registrado = acumulado mensal do Ritmo | ✅ |
| Dossiê geral: projeção usa a Previsão de Faturamento | ✅ |
| Dossiê geral: visitas contadas no mês | ✅ |
| Dossiê geral: planos de ação com o cliente relacionado | ✅ Campo obrigatório |
| Dossiê geral: histórico mensal consolidado por vendedor | ✅ |
| Dossiê do Diligenciamento: FINALIZADO e FATURADO contam como concluído, sem comprovar a entrega física; cancelamento pelo status | ✅ Com aviso na página |
| Dossiê do Dash Semanal: remover o indicador "previsibilidade/meta" | ✅ O portal não mostra esse percentual |
| Dossiê Ecossistema Comercial: diversos itens marcados como **VERIFICAR** ou **NÃO DISPONÍVEL** | Não há regra a seguir; o portal usa o código da v168 |

## 4. Segurança e regras de acesso

As regras ficam **no banco** (Row Level Security), não só na tela. O `schema.sql` foi rodado duas vezes seguidas, junto com o `carga-perfis.sql`, em um Postgres 16 local com as funções básicas do Supabase simuladas. Com perfis reais da equipe, foram conferidos estes cenários:

- **Talles (administrador):**
  - ✅ não consegue se dar a área Gestão nem dar SDR a outra pessoa; o banco recusa;
  - ✅ não grava em Gestão, SDR, Relatórios ou Feedbacks;
  - ✅ não lê Gestão, Feedbacks dos outros, SDR, Relatórios nem Notas dos outros.
- **Thiago:** ✅ grava e lê Gestão e Feedbacks; ✅ não lê SDR, Relatórios nem Notas dos outros.
- **Silvio:** ✅ lê o SDR, todas as visitas e o consolidado do setor; ✅ não lê a análise dos outros vendedores.
- **Carolina:**
  - ✅ lê só a própria carteira, as próprias bases, o próprio feedback e as próprias notas;
  - ✅ não escreve feedback;
  - ✅ não consegue passar a carteira para outro vendedor.
- **Cristiani:** ✅ só ela lê e grava Relatórios.
- **Michel (aprendiz):** ✅ lê todas as carteiras e nenhuma base com valores; ✅ cria plano de ação; ✅ não altera a carteira.
- **Sem login:** ✅ nenhuma tabela pode ser lida.

Os testes encontraram e corrigiram um erro real: o gatilho que protege as áreas restritas era "security definer". Com isso, ele não reconhecia quem estava fazendo a alteração, e o administrador conseguia se dar acesso à Gestão. Corrigido.

## 5. Governança das áreas restritas

O portal antigo guarda os dados em um servidor ao qual nem o Talles tem acesso direto. No Supabase, **o dono do projeto abre qualquer tabela pelo painel**, inclusive Gestão, Feedbacks, SDR e Notas. Pelo Mapa do Portal, isso muda quem pode ler essas áreas e pede o acordo do Thiago, do Silvio e de cada colega.

O portal novo **não migra dados dessas áreas**: elas começam vazias. Antes de usá-las, combine um dos caminhos da Etapa 0 de `docs/PUBLICACAO.md`:
- conta da empresa;
- Thiago e Silvio como membros do projeto;
- ou as áreas desligadas até haver acordo.

## 6. Adaptações feitas para manter o custo zero

| No portal antigo (v168) | No novo | Motivo |
|---|---|---|
| Cloudflare Workers com banco D1 e arquivos R2 | Site estático + Supabase gratuito, com regras de acesso no banco | Sem servidor próprio para manter |
| Códigos guardados como segredos do site (SHA-256) | Login do Supabase; o Supabase guarda só o resumo (hash) de cada código | O site não guarda códigos |
| Importação e geração de documentos no servidor | Feitas no navegador, com o mesmo código da v168 portado. Só o resultado é gravado. | Dispensa servidor |
| Diligenciamento lido pela API do painel de diligenciamento, com token secreto | Importação de Excel ou CSV pela gestão | O token não pode ficar em um site estático |
| Relatórios como retrato fixo no código | Importação pela própria Cristiani | Os dados não ficam no código público |
| Dados base da Gestão cifrados no código (colaboradores, treinamentos, cronograma, macrofluxo) | Cadastrados pelo Thiago no próprio portal | A chave de cifra seria visível em um site estático |
| Cadastro de usuários pelo portal | Também pelo portal: funções do banco gravam o código só como resumo bcrypt, no formato do Supabase Auth | Evita a chave `service_role`, que nunca pode ficar no site, e dispensa o painel do Supabase |
| Sempre disponível | O banco gratuito pausa após 7 dias sem uso. Um agendamento gratuito evita a pausa, e a restauração é manual e sem perda. | Limite do plano gratuito |
| Edição só de Status e Observação pelo vendedor garantida no servidor | Garantida na tela. No banco, o vendedor altera só a própria carteira e não consegue reatribuí-la. | Restringir coluna por coluna exigiria funções de servidor |

## 7. Pendências e limitações

1. **Publicação:** feita em 07/12/2026 (seção 9). Depois do cadastro, confira com um usuário de cada papel.
2. **Usuários:** cadastrados pelo próprio portal (Primeiro acesso e Administração). Os códigos do portal antigo não podem ser copiados, porque só existem como resumo SHA-256 nos segredos do site antigo; quem cadastra digita o código de cada pessoa, que pode ser o mesmo de antes.
3. **Dados do portal antigo não migrados:** carteira com status e observações, planos 5W2H, previsões, visitas, Informe, documentos, propostas e tarefas. Eles ficam no banco D1 da v168, atrás do login. O Talles pode reimportar as planilhas de origem. Dados digitados no portal antigo só entram se forem exportados em Excel.
4. **Áreas restritas:** começam vazias e dependem do acordo da seção 5.
5. **Painel de Gestão:** colaboradores, cursos, cronograma, macrofluxo e requisitos de carreira precisam ser recadastrados pelo Thiago. Na v168 eles estavam cifrados no código.
6. **Planilhas do ERP:** não havia exemplo de Estoque, Orçamentos reprovados e Diligenciamento na pasta. Os importadores reconhecem os cabeçalhos da v168 e sinônimos comuns, mas os testes usaram planilhas sintéticas. Confira na primeira importação real.
7. **Informe ACRO:** o leitor do PDF é o da v168, mas foi testado com um PDF sintético no modelo do Informe. Não havia edição real na pasta. Confira a prévia da primeira edição antes de publicar.
8. **Repositório público:** o GitHub Pages gratuito exige repositório público. Além do código, ele mostra os e-mails corporativos da equipe (lista de perfis em `schema.sql`). Nenhum código de acesso ou dado comercial fica no repositório.
9. **Pasta `.github`:** o agendamento que mantém o Supabase ativo está no zip. Ele não foi gravado na pasta do computador, porque o sistema bloqueia arquivos com esse nome. Envie a pasta do zip ao GitHub.

**O que foi verificado e o que não foi**
- **Verificado no modo demonstração**, em Chrome no computador e em largura de celular, com as planilhas reais da pasta:
  - menus e acessos dos perfis Talles, Thiago, Silvio, Carolina, Cristiani e Michel;
  - Ritmo Comercial: Carlos com R$ 18.700,94 de R$ 354.454,00, ou 5,3%;
  - Análise Mensal, carteira, faturamento anual e visitas: 106 relatórios, com "Carolina Carneiro" mapeada;
  - estoque, orçamentos, diligenciamento e o PDF do Informe;
  - a Proposta em Word (arquivo válido) e em PDF (papel timbrado conferido visualmente);
  - feedback, notas privadas e Gestão;
  - nenhum erro de JavaScript no console.
- **Verificado em Postgres local:** as regras de acesso da seção 4.
- **Não verificado:**
  - um login real e as regras do Storage no Supabase publicado, que dependem do primeiro usuário;
  - a execução do agendamento no GitHub Actions;
  - a abertura do Word gerado no Microsoft Word;
  - outros navegadores além do Chrome.

## 8. Divergências encontradas

| # | Onde | O que foi encontrado | Como o portal trata |
|---|---|---|---|
| 1 | Mapa do Portal × código da v168 (Diligenciamento) | O Mapa diz que só administradores veem o Diligenciamento. No código da v168, todos entram: cada um vê os próprios pedidos e os administradores filtram todos. | Segue o código: cada um vê os seus. **Decisão da gestão:** para seguir o Mapa, basta tirar a área "Diligenciamento" dos vendedores em Administração. |
| 2 | Diligenciamento | Na v168 vinha por API do painel de diligenciamento; no novo, por importação de planilha | Adaptação de custo zero (seção 6). O CSV exportado pelo painel (`ACRO-pedidos-AAAA-MM-DD.csv`) pode ser importado se tiver PV, cliente, vendedor e datas. |
| 3 | Carteiras | Três versões com contagens diferentes. **09/10** (`Base_atualizacao_carteira_clientes.xlsx`): Carolina 214, Carlos 80, Cristiani 118, Tamara 68, Jonatan 326. **`Base de dados.xlsx`**: as mesmas abas, com colunas de concorrente. **30/10** (`Estoque.xlsx`): 211, 69, 278, 60, 333, mais Rômulo com 211 e Ana Freitas vazia. | O teste usou a de 09/10. Importe a versão correta; a prévia mostra inclusões e remoções por vendedor. |
| 4 | `Estoque.xlsx` | Apesar do nome, contém a carteira de clientes, não o estoque | O importador de Estoque recusa o arquivo. Use a planilha de estoque do ERP. |
| 5 | `Mapaecossistema.xlsx`: metas | *Base de Calculo* traz R$ 453.631,69 (Carlos e outros) e R$ 217.566,70 (Carolina). A *Visão Semanal* traz R$ 354.454 e R$ 170.000. | Segue a v168: Meta Mensal da Visão Semanal. A meta com passivo aparece à parte. |
| 6 | `Mapaecossistema.xlsx`: metas trimestrais | Meta trimestral zero para todos na semana 1 de dezembro | Percentual trimestral mostrado como "Sem meta", com aviso na prévia |
| 7 | `Mapaecossistema.xlsx`: previsibilidade | Duas colunas "Previsibilidade Dezembro" na Visão Semanal (1.709.273 e 1.687.000 no consolidado) | Usa a primeira, como a v168. **Confirmar com a gestão qual vale.** |
| 8 | `Relatório de Visitas.xlsx` | Vendedor "CAROLINA CARNEIRO" | Mapeado para Carolina Conceição pelo apelido da v168 |
| 9 | `Faturamentorecalculadofeeling.xlsx` | Previsões em formato diferente do Mapaecossistema | Não é importado; cada vendedor registra a própria previsão. |
| 10 | Nome do Talles | "Talles Drumont" na v168 e "Talles Silva" no Mapa | Perfil "Talles Silva", com apelido para planilhas antigas |
| 11 | Dossiê do Dash Semanal | Chegou cortado na seção 1 | Sem regras além da remoção do indicador previsibilidade/meta |

## 9. Publicação (07/12/2026)

| Item | Valor |
|---|---|
| Link do portal | https://tallesdrumont.github.io/ecossistema-acro/ |
| Repositório (público, só código) | https://github.com/TallesDrumont/ecossistema-acro |
| Banco | Supabase, organização "ACRO RJ Comercial" (plano Free), projeto `ecossistema-acro`, região São Paulo |
| Project URL | https://qmqgahurngqotgxaeiso.supabase.co |
| Cadastro aberto | Desligado: só entra quem for cadastrado pelo administrador, no próprio portal |
| Site URL (Auth) | https://tallesdrumont.github.io/ecossistema-acro/ |

**Conferido depois da publicação:**
- o `schema.sql` foi aplicado: 6 tabelas, 25 regras de acesso, 4 pastas de arquivos;
- sem login, a API recusa a leitura das tabelas;
- o cadastro aberto responde "signup_disabled";
- a consulta leve do agendamento (`ping`) responde "ok";
- o link abre a tela de login real, sem a faixa de demonstração e sem erros no console.

**Cadastro pelo portal (conferido):** sem login, só respondem a consulta "há administrador?" e o Primeiro acesso, que aceita apenas os e-mails de Talles e Thiago e se fecha depois do primeiro administrador. Cadastrar e redefinir códigos exige administrador. As áreas da fase 1 (Gestão, Feedbacks, SDR e Notas desligadas) já estão aplicadas e valem para quem for cadastrado.

**Ainda não feito:**
- o Primeiro acesso do administrador e o cadastro dos colegas, feitos por vocês no próprio portal;
- a primeira execução do agendamento no GitHub Actions. Ele roda às segundas e quintas. A execução manual não apareceu na lista; confira em Actions.

A senha do banco foi gerada pelo próprio Supabase e não foi guardada. O portal não usa essa senha. Se precisar dela, redefina em Project Settings → Database.
