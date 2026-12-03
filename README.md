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
```

`scripts/test-site-navigation.mjs` precisa do Chrome instalado. `scripts/test-offline-api.mjs` usa somente uma API local de testes; não aponte para dados reais.

## Observação

`PREPARAR-GITHUB.mjs` é um gerador antigo de lotes para envio pelo navegador e ainda cita a pasta `android-app/`, que não existe mais. Não use até ele ser atualizado.
