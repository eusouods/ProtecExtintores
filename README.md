# ProtecExtintores

Sistema de manutenção e venda de extintores: site/PWA com painéis (admin, funcionário, vendedor e cliente), API na Cloudflare e app Android nativo para a equipe.

O histórico completo de versões está em [`CHANGELOG.md`](CHANGELOG.md).

## Estrutura

| Pasta | O que é |
|---|---|
| `site/` | Site e painéis (PWA). É publicado no GitHub Pages. |
| `api-cloudflare/` | API (Cloudflare Worker) com banco D1 e arquivos no R2. |
| `app/` | App Android nativo da equipe (Kotlin + Jetpack Compose). |
| `scripts/` | Testes e verificações. |
| `.github/workflows/` | Publicação do site, verificação de código e geração do APK. |

## Publicar o site

Envie as alterações para a branch `main`. O workflow **Publicar ProtecExtintores no GitHub Pages** roda os testes e publica a pasta `site/`. Acompanhe em Actions.

## Publicar a API (Cloudflare)

No PowerShell, dentro da pasta `api-cloudflare`:

```powershell
npm.cmd ci
npx.cmd wrangler d1 migrations apply protecextintores-db --remote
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

**Painel de gestão.** Abra `https://SUA-API.workers.dev/api/master/painel` e entre com a chave. Ali você vê o total de empresas, cria empresas, renomeia, **bloqueia e reativa**, copia o link de cada uma e redefine a senha do administrador de uma empresa. A sessão dura 30 minutos e a chave não fica guardada no navegador. Bloquear tira o acesso de todos (administrador, funcionários e clientes da loja), mas mantém os dados e o backup diário; a empresa principal não pode ser bloqueada.

**Pelo CMD**, se preferir (na raiz do projeto):

```powershell
set PROTEC_MASTER_KEY=a-mesma-chave-do-segredo
node scripts/criar-empresa.mjs
node scripts/criar-empresa.mjs --listar
```

Cada empresa abre o site pelo link `https://SEU-SITE/?empresa=endereco-da-empresa` (o navegador lembra a escolha). Sem o parâmetro, abre a empresa principal.

**Cobrança do aluguel.** No mesmo painel:

- **Planos:** crie planos com nome e valor mensal (o valor é seu, nada vem pronto). Mudar o valor vale só para as próximas cobranças.
- **Cobrança de cada empresa** (botão "Cobrança" no cartão da empresa): escolha o plano, o dia do vencimento (1 a 28), os dias de tolerância, o teste grátis e se o sistema deve bloquear sozinho quando atrasar.
- **Cobranças mensais:** são criadas sozinhas 7 dias antes de cada vencimento (rotina diária do Cloudflare, ou o botão "Atualizar cobranças"), uma por empresa e por mês. Você também pode criar uma avulsa.
- **Pagamento:** cadastre seu Pix em "Meu Pix" e cada cobrança em aberto ganha o botão "Copiar Pix" (copia e cola já com o valor) para você mandar ao cliente. Quando o dinheiro cair no seu banco, clique em "Marcar como pago".
- **Atraso:** passada a tolerância, a empresa é **bloqueada sozinha** e **liberada na hora** quando a cobrança atrasada for paga ou cancelada. Bloqueios feitos por você, à mão, nunca são desfeitos pelo sistema. A empresa principal nunca é cobrada nem bloqueada.
- **Resumo:** recebido no mês, a receber no mês, em atraso e a previsão mensal.

**Painel sem identidade e só para equipe.** Nenhuma empresa, inclusive a principal, nasce com nome, logo, CNPJ ou contatos: o site abre direto na entrada de **administrador, funcionário e vendedor**, com o nome neutro "Painel". Não existe loja, área de cliente nem pedido público (a API recusa essas rotas). O dono de cada painel entra em **Configurações** e define o nome e o logo da empresa, que passam a aparecer na tela de entrada e no painel. No menu do administrador não aparecem "Produtos da loja", "Pedidos", "Garantias" e "Avaliações". O nome digitado ao criar a empresa no painel de gestão é só a etiqueta de gestão. Na primeira vez que a API nova recebe uma requisição, o nome e o logo antigos de uma empresa já existente são limpos uma única vez, depois de guardar uma cópia em `backups/antes-identidade-neutra.json` (nunca apagada pela rotina de backups). O logo antigo da Protec está em `extras/`, fora do site, para você enviar de novo em Configurações se quiser.

Limites atuais: o app Android nativo continua apontando para a empresa principal; o pagamento é confirmado por você (não há cobrança automática por provedor de pagamentos); os planos não limitam o uso (funcionários, serviços).

## Backups

- A API grava um backup **por dia** (06:00 UTC) no R2, em `backups/estado-AAAA-MM-DD.json`, e aplica a retenção de `api-cloudflare/src/backup-retention.mjs`: 14 dias completos, 1 por semana por 8 semanas e 1 por mês por 12 meses.
- Os backups ficam no mesmo provedor do banco. Baixe cópias periódicas pelo painel do admin e guarde fora da Cloudflare.

## Testes

Com Node.js 22 ou mais recente, na raiz do projeto:

```powershell
node scripts/verify-site.mjs
node scripts/verify-theme.mjs
node scripts/test-service-rules.mjs
node scripts/test-offline-rules.mjs
node scripts/test-equipment-registry.mjs
node scripts/test-backup-retention.mjs
node scripts/test-multi-company.mjs   # isolamento entre empresas (antes: npm.cmd ci dentro de api-cloudflare)
node scripts/test-master-panel.mjs     # painel e API de gestão de empresas
node scripts/test-billing.mjs          # planos, cobranças, bloqueio por atraso e Pix
node scripts/test-identity.mjs         # identidade em branco, limpeza única, logo do dono e rotas de cliente fechadas
```

`scripts/test-site-navigation.mjs` precisa do Chrome instalado. `scripts/test-team-only-site.mjs` e `scripts/test-master-panel-ui.mjs` são opcionais e precisam do jsdom (`npm.cmd install --no-save jsdom` dentro de `api-cloudflare`). `scripts/test-offline-api.mjs` usa somente uma API local de testes; não aponte para dados reais.

## Observação

`PREPARAR-GITHUB.mjs` é um gerador antigo de lotes para envio pelo navegador e ainda cita a pasta `android-app/`, que não existe mais. Não use até ele ser atualizado.
