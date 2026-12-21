# Painel de Extintores

Sistema de manutenção e fornecimento de extintores para administrador, funcionário e vendedor. A gestão das empresas é separada. A API roda na Cloudflare e há um aplicativo Android nativo para a equipe.

Consulte o [guia de atualização da versão 106](VERSAO-106.md) e o [histórico de versões](CHANGELOG.md).

O [painel da equipe](https://eusouods.github.io/ProtecExtintores/) e a [gestão de empresas](https://eusouods.github.io/ProtecExtintores/gestor/) ficam exclusivamente no GitHub Pages. A Cloudflare atende somente a API e seus serviços de dados. A antiga rota `/gestor` da API redireciona para o gestor no GitHub Pages.

Antes da desativação do antigo Worker de interface, confira as pendências em cada aparelho. Os rascunhos locais não passam de um domínio para outro. No gestor, use **Copiar link** para atualizar os favoritos da equipe ou **Abrir site** para instalar o atalho da empresa selecionada.

## Estrutura

| Pasta | O que é |
|---|---|
| `site/` | Painel web, PWA e gestor de empresas publicados no GitHub Pages. |
| `api-cloudflare/` | API (Cloudflare Worker) com banco D1 e arquivos no R2. |
| `app/` | App Android nativo da equipe (Kotlin + Jetpack Compose). |
| `scripts/` | Testes e verificações. |
| `.github/workflows/` | Publicação do site, verificação de código e geração do APK. |

## Publicar o site

O GitHub Pages publica `site/` após os testes na branch `main`. Atualize a API a partir da mesma revisão conforme o [roteiro de publicação](VERSAO-106.md#publicação-coordenada).

## Publicar a API (Cloudflare)

No PowerShell, dentro da pasta `api-cloudflare`:

```powershell
npm.cmd ci
# Aplique migrações somente se a base ainda tiver migrações pendentes.
npx.cmd wrangler deploy
```

Não recrie banco, bucket ou segredos existentes. Atualize o site **e** a API juntos para que telas e regras do servidor fiquem na mesma versão.

## Gerar o APK

Actions → **Build Android APK** → Run workflow → `main`. O APK é assinado com segredos do repositório (veja abaixo). Atualizar por cima de um app instalado exige a mesma assinatura. Valide em um aparelho físico antes de distribuir.

## Assinatura do app e segredos

- A chave de assinatura **nunca** deve ficar no repositório. Os arquivos `*.p12`, `*.jks` e `*.keystore` estão no `.gitignore`.
- O workflow usa estes segredos do GitHub: `PROTEC_KEYSTORE_BASE64`, `PROTEC_STORE_PASSWORD`, `PROTEC_KEY_ALIAS` e `PROTEC_KEY_PASSWORD`.
- Guarde uma cópia da chave e das senhas em um cofre seguro fora do GitHub. Sem a chave não é possível atualizar o app já instalado.

## Várias empresas (multiempresa)

A API atende mais de uma empresa. A **empresa principal** é a original: usa as mesmas tabelas e arquivos de sempre, e os endereços antigos (`/api/...`, `/media/...`) continuam valendo. Cada **empresa nova** ganha tabelas próprias (`t<N>_...`) e uma pasta própria de arquivos (`c<N>/`), então uma não consegue ler nem gravar dados da outra. O endereço dela é `/t/<endereço-da-empresa>/api/...`.

Para ligar a gestão de empresas (uma vez só), crie uma chave de gestão com pelo menos 16 caracteres e guarde como segredo da API:

```powershell
npx.cmd wrangler secret put MASTER_KEY
```

Sem esse segredo, a gestão simplesmente não existe.

Abra a [gestão de empresas](https://eusouods.github.io/ProtecExtintores/gestor/) e entre com a chave. Ali você vê o total de empresas, cria empresas, renomeia, **bloqueia e reativa**, copia o link de cada uma e redefine a senha do administrador de uma empresa. A sessão fica somente na memória da página. Ao recarregar, é preciso entrar novamente. Bloquear tira o acesso de todos (administrador, funcionários e vendedores), mas mantém os dados e o backup diário. A empresa principal não pode ser bloqueada.

**Pelo CMD**, se preferir (na raiz do projeto):

```powershell
set PROTEC_MASTER_KEY=a-mesma-chave-do-segredo
node scripts/criar-empresa.mjs
node scripts/criar-empresa.mjs --listar
```

O endereço `https://eusouods.github.io/ProtecExtintores/?empresa=endereco-da-empresa` seleciona a filial. Sem o parâmetro, a raiz abre a empresa principal. Ao trocar de empresa, entre novamente. O atalho de uma filial deve ser instalado a partir do link dela.

**Cobrança do aluguel.** No mesmo painel:

- **Planos:** crie planos com nome e valor mensal (o valor é seu, nada vem pronto). Mudar o valor vale só para as próximas cobranças.
- **Cobrança de cada empresa** (botão "Cobrança" no cartão da empresa): escolha o plano, o dia do vencimento (1 a 28), os dias de tolerância, o teste grátis e se o sistema deve bloquear sozinho quando atrasar.
- **Cobranças mensais:** são criadas sozinhas 7 dias antes de cada vencimento (rotina diária do Cloudflare, ou o botão "Atualizar cobranças"), uma por empresa e por mês. Você também pode criar uma avulsa.
- **Pagamento:** cadastre seu Pix em "Meu Pix" e cada cobrança em aberto ganha o botão "Copiar Pix" (copia e cola já com o valor) para você mandar ao cliente. Quando o dinheiro cair no seu banco, clique em "Marcar como pago".
- **Atraso:** passada a tolerância, a empresa é **bloqueada sozinha** e **liberada na hora** quando a cobrança atrasada for paga ou cancelada. Bloqueios feitos por você, à mão, nunca são desfeitos pelo sistema. A empresa principal nunca é cobrada nem bloqueada.
- **Resumo:** recebido no mês, a receber no mês, em atraso e a previsão mensal.

**Identidade e área pública.** Nenhuma empresa, inclusive a principal, nasce com nome, logo, CNPJ ou contatos: o dono configura esses dados em **Configurações**. O acesso é exclusivo da equipe. Loja, pedidos públicos e acompanhamento por clientes estão desativados. O login exibe o nome e o logo da empresa quando configurados. O nome digitado ao criar uma empresa no painel de gestão é só a etiqueta de gestão. Na primeira vez que a API nova recebe uma requisição, o nome e o logo antigos de uma empresa já existente são limpos uma única vez, depois de guardar uma cópia em `backups/antes-identidade-neutra.json` (nunca apagada pela rotina de backups). O logo antigo da Protec está em `extras/`, fora do site, para você enviar de novo em Configurações se quiser.

Limites atuais: o app Android nativo continua apontando para a empresa principal; o pagamento é confirmado por você (não há cobrança automática por provedor de pagamentos); os planos não limitam o uso (funcionários, serviços).

## Backups

- A API grava um backup **por dia** (06:00 UTC) no R2, em `backups/estado-AAAA-MM-DD.json`, e aplica a retenção de `api-cloudflare/src/backup-retention.mjs`: 14 dias completos, 1 por semana por 8 semanas e 1 por mês por 12 meses.
- Os backups ficam no mesmo provedor do banco. Baixe cópias periódicas pelo painel do admin e guarde fora da Cloudflare.

## Testes

Com Node.js 22.13 ou superior, Chrome ou Edge e o projeto aberto na raiz, execute o mesmo conjunto usado nos workflows.

```powershell
npm.cmd ci --prefix api-cloudflare --ignore-scripts
node scripts/check-all.mjs
```

O teste da API de sincronização usa um servidor temporário local com dados fictícios. O comando `node scripts/check-published.mjs` é separado e só consulta os endereços públicos após o lançamento.

## Observação

`PREPARAR-GITHUB.mjs` é um gerador antigo de lotes para envio pelo navegador e ainda cita a pasta `android-app/`, que não existe mais. Não use até ele ser atualizado.
