# Movimento dos painéis

O GitHub Pages serve o arquivo local `site/interface-motion.js`. O site continua com a navegação padrão se esse recurso não carregar. Os perfis de administração, equipe e vendas compartilham as transições. O gestor carrega o mesmo arquivo com verificação de integridade.

- Motion Mini usa animações nativas de entrada de áreas e troca de etapas.
- Ola interpola os números no resumo financeiro. O valor final continua disponível no rótulo do cartão.
- Anime.js calcula no build a curva dos indicadores de navegação. O CSS leva o marcador ao destino, inclusive durante cliques consecutivos.
- gifenc e pngjs são usados só na prévia local, com os dados simulados do teste de navegação.

O sistema respeita a preferência de redução de movimento. Os indicadores de seleção e o foco continuam visíveis sem animações.

## Atualização

A partir da raiz do repositório, com Node 22 ou superior, execute os comandos abaixo após alterar o código do movimento.

```sh
npm ci --prefix scripts/motion --ignore-scripts
npm run build --prefix scripts/motion
node scripts/build-pages-master.mjs
node scripts/release-offline.mjs
node scripts/test-pages-master.mjs
node scripts/test-site-navigation.mjs
```

O build inclui os avisos das bibliotecas distribuídas e verifica o tamanho do arquivo compactado. Versione o arquivo gerado e o índice do gestor juntos. O GitHub Pages usa os arquivos já compilados.

## Prévia opcional

O teste usa um perfil temporário do navegador, sem as credenciais de produção. Para exportar um GIF do assistente fiscal, informe o caminho de saída em `PROTEC_MOTION_PREVIEW` ao executar o teste de navegação. No PowerShell, por exemplo

```powershell
$env:PROTEC_MOTION_PREVIEW = "$env:TEMP\protec-configuracoes.gif"
node scripts/test-site-navigation.mjs
Remove-Item Env:PROTEC_MOTION_PREVIEW
```
