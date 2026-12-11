# Ecossistema ACRO RJ · Comercial

Portal web da equipe comercial da ACRO RJ. Ele reúne em um só lugar os acessos, os resultados e as informações da equipe. Funciona em qualquer navegador, no computador ou no celular, sem instalar nada e sem depender de uma conta no Claude.

Versão 1.1 (dezembro de 2026). Recria o portal antigo (versão 168, publicada em 02/12/2026) a partir do código-fonte dele e dos dossiês do projeto Casa Nova.

**Endereço do portal:** https://tallesdrumont.github.io/ecossistema-acro/

- **Hospedagem:** GitHub Pages, gratuita.
- **Login e dados:** Supabase, no plano gratuito, sem cartão de crédito.
- **Bibliotecas:** abertas e já incluídas na pasta `assets/vendor`. O site não depende de CDN nem de chaves de API pagas.

---

## 1. Como abrir (teste rápido, sem publicar)

O portal usa módulos JavaScript. Por isso precisa ser aberto por um endereço `http://`, e não com dois cliques no arquivo.

**Windows (PowerShell), dentro da pasta do projeto:**
```powershell
python -m http.server 8080
```
Depois acesse **http://localhost:8080** no navegador.

Sem o Supabase configurado, o portal abre em **modo demonstração**:
- uma faixa verde no topo avisa desse modo;
- os dados ficam só naquele navegador;
- a tela de login permite escolher qualquer um dos 12 perfis da equipe, todos com o código `demo`. Assim dá para conferir o que cada pessoa vê.

## 2. Como publicar (uso real)

O passo a passo completo, clique a clique, está em **[docs/PUBLICACAO.md](docs/PUBLICACAO.md)**. Em resumo:

1. Crie um projeto gratuito no Supabase.
2. Rode `supabase/schema.sql` no SQL Editor.
3. Copie a *Project URL* e a chave *anon public* para `js/config.js`.
4. Abra o portal: o administrador (Talles ou Thiago) faz o **Primeiro acesso** e escolhe o próprio código. Depois cadastra os colegas em **Administração → Usuários → Novo usuário**, com e-mail e código. Nome, papel e áreas da equipe são aplicados automaticamente, como no portal antigo.
5. Crie um repositório no GitHub, envie esta pasta e ative o GitHub Pages (Settings → Pages → `main` / root).

## 3. Como atualizar

| O que mudou | Onde atualizar |
|---|---|
| Ritmo Comercial (semanal) | **Análise Mensal → botão Ritmo Comercial** (ou *Atualizar Ritmo Comercial*, no quadro da página inicial): `Mapaecossistema.xlsx`, aba *Visão Semanal do Setor*, com o ano de referência |
| Análise Mensal (mensal) | **Análise Mensal → Importar Análise Mensal**: aba *Análise Mensal*, com o mês de referência |
| Carteira, faturamento anual, visitas, estoque, orçamentos, diligenciamento | Botão de importação de cada área. Sempre há prévia, e nada é gravado antes de **Confirmar**. |
| Informe ACRO | **Informe ACRO → Publicar PDF do informe**: o portal lê as notícias do PDF, mostra a prévia e publica |
| Relatórios (GRAN SERVICE) | Somente a Cristiani, na própria área |
| Papel timbrado da Proposta Técnica | **Ficha Técnica → Atualizar modelo da equipe** (Word + PDF) |
| Usuários, códigos, papéis e áreas | Portal → **Administração → Usuários**: *Novo usuário* (e-mail + código), *Redefinir código* e áreas de cada pessoa. Cada um troca o próprio código clicando nas iniciais, no topo. Áreas restritas só podem ser liberadas por quem já as tem. |
| Link do Google Forms, assinatura da proposta | Portal → **Administração → Configurações** |
| Nomes alternativos das planilhas, limites, status | Arquivo `js/config.js`. Depois envie ao GitHub: a página se atualiza sozinha em 1 a 2 minutos. |
| Código / visual | Arquivos em `js/` e `assets/css/app.css`. Envie ao GitHub do mesmo jeito. |

Para enviar alterações ao GitHub sem usar comandos, abra o repositório no site. Para um arquivo: clique nele → ✏️ *Edit* → *Commit changes*. Para vários arquivos: *Add file → Upload files*.

## 4. Estrutura do projeto

```
index.html                    Página única do portal
assets/css/app.css            Visual (paleta oficial do portal antigo)
assets/img/acro-logo.png      Logo oficial (copiado do portal antigo)
assets/modelos/               Papel timbrado da Proposta Técnica (Word e PDF)
assets/vendor/                Bibliotecas abertas empacotadas, com licenças:
                                xlsx (SheetJS), sb (supabase-js),
                                acro-proposta (gerador Word/PDF do portal antigo: fflate + pdf-lib),
                                acro-informe (leitor do PDF do Informe: pdf-lib)
js/config.js                  ← Configuração (Supabase, links, limites, apelidos)
js/app.js                     Login, sessão de 8 h, menu, rotas e página inicial
js/catalogo.js                Áreas, papéis, áreas restritas e visões amplas
js/regras.js                  Regras de acesso (espelho do banco)
js/db.js                      Camada de dados (escolhe Supabase ou demonstração)
js/backend-supabase.js        Produção
js/backend-local.js           Modo demonstração (12 perfis da equipe)
js/comum.js / util.js         Componentes e utilidades (importador de Excel, janelas, formatos)
js/modulos/*.js               Uma área por arquivo (ritmo.js = Ritmo Comercial)
supabase/schema.sql           Banco, regras de acesso (RLS) e armazenamento de arquivos
supabase/carga-perfis.sql     Papéis e áreas de cada pessoa da equipe
.github/workflows/            Agendamento gratuito que evita a pausa do Supabase
docs/PUBLICACAO.md            Passo a passo de publicação
docs/ENTREGA.md               Funcionalidades, comparação com os dossiês, pendências e adaptações
```

## 5. Segurança, em poucas linhas

O site é público, mas os dados não estão nele. Cada consulta ao Supabase exige login, e as regras do banco (RLS) decidem o que cada perfil pode ler ou alterar, como no portal antigo:
- cada vendedor vê os próprios dados; Thiago e Talles (administradores) veem todos os vendedores;
- **Painel de Gestão:** só o Thiago. **Gestão SDR:** só o Silvio. **Relatórios:** só a Cristiani. Nem o administrador entra nessas áreas nem consegue se dar acesso a elas;
- **Feedbacks:** o Thiago escreve e lê todos; cada pessoa lê os seus;
- **Notas:** só o autor lê, nem o administrador;
- **Aprendizes:** veem carteiras e planos de ação sem valores de faturamento.
- **Análise Mensal (faturamento, metas e Ritmo):** só o Talles Silva, responsável pelos dados, atualiza pelo portal, na área **Atualização de Dados** (envio do Mapaecossistema), que só aparece no perfil dele. Os outros administradores consultam e veem quem atualizou e quando. O banco recusa gravação por qualquer outro perfil ou fora do portal. Trocar o responsável só pelo SQL Editor do Supabase: `update perfis set responsavel_dados = true where email = '...';`

Atenção: quem é dono do projeto no Supabase consegue abrir as tabelas pelo painel do Supabase, inclusive as das áreas restritas. Leia a seção "Governança" em `docs/ENTREGA.md` antes de colocar dados dessas áreas no banco.
