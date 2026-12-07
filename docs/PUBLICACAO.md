# Publicação passo a passo (custo zero)

Tempo estimado: **30 a 40 minutos** na primeira vez. Você vai precisar de:
- um e-mail para criar as contas gratuitas do **GitHub** e do **Supabase**; nenhum dos dois pede cartão de crédito;
- a pasta do projeto `ecossistema-comercial`.

---

## Etapa 0 — Antes de começar: governança

Quem cria o projeto no Supabase vira dono dele e consegue abrir qualquer tabela pelo painel do Supabase, inclusive Gestão, Feedbacks, SDR e Notas. No portal antigo, nem o Talles via esses dados.

Antes de usar essas áreas no portal novo, combine com o Thiago (Gestão e Feedbacks), com o Silvio (SDR) e com a equipe (Notas). Há três caminhos:
1. o projeto do Supabase é criado em uma conta da empresa, e não em uma conta pessoal;
2. o Thiago e o Silvio entram como membros do projeto e acompanham quem tem acesso ao painel;
3. as áreas restritas ficam desligadas até haver acordo. Basta não liberar `gestao` e `sdr` em `carga-perfis.sql`.

O logo oficial e o papel timbrado da proposta já estão incluídos em `assets/`.

## Etapa 1 — Banco de dados e login (Supabase)

1. Acesse **https://supabase.com** → *Start your project* → entre com o GitHub ou com o e-mail.
2. Clique em **New project**:
   - *Name:* `ecossistema-acro`;
   - *Database Password:* gere uma senha forte e guarde-a (ela não é usada no site);
   - *Region:* **South America (São Paulo)**;
   - *Plan:* **Free**.
3. Aguarde cerca de 2 minutos até o projeto ficar pronto.
4. No menu lateral, abra **SQL Editor** → **New query**. Cole todo o conteúdo de `supabase/schema.sql` e clique em **Run**. Deve aparecer *Success*. O arquivo pode ser rodado de novo sem apagar dados, por exemplo depois de uma atualização do portal.
5. Abra **Authentication → Sign In / Providers** (ou *Providers → Email*) e ajuste:
   - **Email**: deixe ligado;
   - **Allow new users to sign up**: **desligue**. Assim, só o administrador cadastra pessoas.
   - **Confirm email**: pode desligar, porque os usuários são criados já confirmados.
6. Abra **Project Settings → API** (ou *Data API*) e copie dois valores:
   - **Project URL**, no formato `https://xxxx.supabase.co`;
   - a chave **anon public**. Nunca use a chave `service_role`.
7. No arquivo `js/config.js`, preencha:
   ```js
   SUPABASE_URL: 'https://xxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJhbGciOi...',
   ```
   A chave anon é pública por natureza: ela não dá acesso a nada sem login. Quem protege os dados são as regras do `schema.sql`.

## Etapa 2 — Usuários

1. No Supabase, abra **Authentication → Users → Add user → Create new user**, uma vez para cada pessoa:
   - *Email:* o e-mail corporativo, no formato `nome.sobrenome@acrocabo.com.br`;
   - *Password:* o **código individual** da pessoa, com no mínimo 6 caracteres. Quem cadastra combina o código com cada colega; o portal não guarda nem mostra códigos;
   - ✅ **Auto Confirm User**.

   Pessoas do portal antigo: Tamara Pereira, Cristiani Ramos, Jonatan Souza, Carolina Conceição, Carlos Oliveira, Rômulo Pestana, Ana Freitas, Silvio Silva, Thiago Abreu, Talles Silva, Michel Silva e Mariany Barros.
2. Abra **SQL Editor → New query**, cole o conteúdo de `supabase/carga-perfis.sql` e clique em **Run**. O arquivo:
   - aplica nome, papel e áreas de cada pessoa, como no portal antigo;
   - libera Gestão só para o Thiago, SDR só para o Silvio e Relatórios só para a Cristiani;
   - termina com uma tabela de conferência.

   Se algum e-mail for diferente, ajuste no arquivo antes de rodar. O arquivo pode ser rodado de novo.
   Enquanto não houver o acordo da Etapa 0, rode em seguida `supabase/desligar-areas-restritas.sql`. Ele desliga Gestão, Feedbacks, SDR e Notas para todos. Rode-o de novo sempre que cadastrar alguém.
3. Os ajustes seguintes (papel, função, áreas e visão ampla) são feitos no próprio portal, em **Administração**. Áreas restritas (Gestão, SDR, Relatórios) só podem ser liberadas por quem já as tem, ou pelo SQL Editor.

> **Importante:** o **nome** do perfil precisa ser igual ao usado nas planilhas (ex.: `Carolina Conceição`). Acentos e maiúsculas/minúsculas são ignorados. Os apelidos do portal antigo já estão em `APELIDOS` (`js/config.js`), como "Talles Drumont" → "Talles Silva" e "Carolina Carneiro" → "Carolina Conceição".

## Etapa 3 — Hospedagem do site (GitHub Pages)

1. Acesse **https://github.com** e crie uma conta, se ainda não tiver.
2. Clique em **New repository**:
   - *Name:* `ecossistema-acro`;
   - *Public*. O GitHub Pages gratuito exige repositório público. Nenhum dado fica no repositório, só o código; veja a alternativa privada no fim deste guia.
   - Clique em *Create repository*.
3. Na página do repositório, clique em **uploading an existing file** e arraste **o conteúdo** da pasta do portal: o `index.html`, as pastas `assets`, `js`, `supabase`, `docs`, `.github` e o arquivo `.nojekyll`. Depois clique em **Commit changes**.
   > A pasta `.github` e o arquivo `.nojekyll` começam com ponto e podem ficar ocultos no Windows. Ative "Itens ocultos" no Explorador de Arquivos.
4. Abra **Settings → Pages**:
   - *Source:* **Deploy from a branch**;
   - *Branch:* `main` e `/ (root)`;
   - clique em **Save**.
5. Em 1 a 2 minutos o endereço aparece no topo da página, por exemplo `https://seu-usuario.github.io/ecossistema-acro/`. Esse é o link do portal para a equipe.
6. No Supabase, abra **Authentication → URL Configuration** → *Site URL* e cole esse mesmo endereço.

## Etapa 4 — Manter o banco ativo (recomendado)

O plano gratuito do Supabase **pausa o projeto após 7 dias sem uso**. Com a equipe acessando todo dia isso não acontece. Para garantir nas férias e nos feriados:

1. Não há nada para configurar: o agendamento lê a Project URL e a chave anon de `js/config.js`.
2. Para testar, abra **Actions** → *Manter Supabase ativo* → **Enable workflow** → **Run workflow**.

O agendamento roda às segundas e quintas. Se o projeto chegar a pausar, entre em supabase.com → projeto → **Restore**: os dados não se perdem.

> O GitHub desliga agendamentos de repositórios sem nenhum commit por 60 dias. Se receber esse aviso por e-mail, clique em *Enable workflow* de novo.

## Etapa 5 — Primeira carga de dados

Entre no portal com o perfil admin. Em cada área, use o botão de importação: o portal mostra a prévia e só grava depois de **Confirmar**. Importe sempre cópias das planilhas, nunca os arquivos originais.

| Ordem | Área → botão | Planilha |
|---|---|---|
| 1 | Análise Mensal → **Ritmo Comercial** | `Mapaecossistema.xlsx`, aba *Visão Semanal do Setor*. Informe o ano (ex.: 2026). O cabeçalho "Previsibilidade Dezembro" é reconhecido sozinho. |
| 2 | Análise Mensal → **Importar Análise Mensal** | `Mapaecossistema.xlsx`, aba *Análise Mensal*. Informe o mês de referência. |
| 3 | Análise Mensal → Carteira → **Atualizar carteira** | `Base_atualizacao_carteira_clientes.xlsx`, com uma aba por vendedor |
| 4 | Análise Mensal → Faturamento anual | `Análise de Faturamento Anual.Cliente.xlsx` |
| 5 | Relatório de Visitas → Importar | Respostas do Google Forms (`Relatório de Visitas.xlsx`). A importação junta com o que já existe e ignora relatórios repetidos. |
| 6 | Informe ACRO → **Publicar PDF do informe** | PDF da edição no modelo do Informe ACRO |
| 7 | Estoque, Orçamentos, Diligenciamento | Planilhas do ERP. Cada área oferece uma *planilha-modelo* para download. |
| — | Relatórios | Somente a Cristiani importa |

## Atualizar o site depois

Altere o arquivo no GitHub (✏️ *Edit* → *Commit changes*) ou envie a versão nova por *Add file → Upload files*. O GitHub Pages republica sozinho em 1 a 2 minutos. Se o navegador mostrar a versão antiga, use Ctrl+F5.

## Alternativa: repositório privado

Se a empresa preferir que nem o código fique público, use o **Cloudflare Pages**. Ele é gratuito, aceita repositório privado do GitHub e não pede cartão:
1. Acesse dash.cloudflare.com → *Workers & Pages* → *Create* → *Pages* → *Connect to Git* e escolha o repositório.
2. *Build command:* deixe vazio. *Output directory:* `/`.
3. O endereço gerado é `https://ecossistema-acro.pages.dev`. Atualize o *Site URL* no Supabase.

## Limites do plano gratuito (para planejar)

| Recurso | Limite gratuito | Uso esperado |
|---|---|---|
| Banco (Supabase) | 500 MB | Bases e registros em texto: alguns MB por ano |
| Arquivos (Supabase Storage) | 1 GB | Documentos de clientes, anexos de notas e propostas. É o limite a acompanhar. |
| Usuários | 50.000/mês | Equipe de ~15 pessoas |
| Site (GitHub Pages) | 1 GB e 100 GB de tráfego/mês | O portal tem ~1 MB |
