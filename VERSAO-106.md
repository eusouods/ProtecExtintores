# Painel de Extintores | Versão 106

Esta entrega atualiza o site e a API. A instalação da base atual não precisa de uma nova migração SQL para estas correções.

## Antes da atualização

- O [painel](https://eusouods.github.io/ProtecExtintores/) e o [gestor](https://eusouods.github.io/ProtecExtintores/gestor/) ficam exclusivamente no GitHub Pages. A Cloudflare continua responsável pela API e pelos dados. A rota `/gestor` da API redireciona para o GitHub Pages.
- O antigo Worker de interface será desativado. Antes da troca, sincronize os envios e salve os rascunhos importantes em cada aparelho no endereço antigo. O navegador separa o armazenamento por domínio. Rascunhos e envios locais não migram automaticamente para o GitHub Pages.
- No cartão da empresa, **Abrir site** e **Copiar link** usam o mesmo endereço do GitHub Pages. Atualize os favoritos e os atalhos instalados. Para a matriz, use a raiz do painel. Para uma filial, mantenha o parâmetro `?empresa=nome-da-filial` do link copiado.
- Confira os envios pendentes de cada aparelho e finalize ou anote os rascunhos importantes. No navegador, abra **Dados e backup** e salve o arquivo completo com senha. Guarde-o em local independente do provedor. A tarefa diária guarda o estado da empresa e não substitui o arquivo com acessos e mídias.
- O navegador passa a usar uma base local separada por empresa e o ID da conta. A base antiga é mantida no aparelho. Seus rascunhos não são importados automaticamente porque não há confirmação de qual empresa os criou. Não limpe o armazenamento antes de conferir as pendências.
- Em **Configurações**, informe o nome da empresa, a cidade e a chave Pix. Se o vendedor já tiver um acerto pendente, reabra o mesmo acerto e confira o recebedor. Não crie uma segunda cobrança.
- Confira o saldo físico de peças e extintores. A correção preserva o histórico fechado. Eventuais divergências anteriores exigem conferência.

## O que muda

- A conclusão mantém o progresso de cada envio e recupera a confirmação após interrupção. Se outra pessoa alterou a ordem, revise a versão atual antes de continuar. Para pedidos sem manutenção, o técnico confirma os itens e o administrador continua responsável pelo fechamento.
- Na troca de peças, confira o número de série antes de anexar o vídeo. Uma peça cadastrada na lista padrão e no catálogo de custos tem uma única baixa.
- O primeiro fechamento administrativo dá baixa nos extintores novos com estoque controlado. Estoque insuficiente impede a finalização. Itens sem vínculo, sem controle iniciado ou seminovos sem cadastro correspondente exigem conferência manual, indicada no resumo da ordem.
- As linhas financeiras usam a tarifa interna nas ordens da equipe. O valor cobrado ao cliente fica separado. Ajustes e divergências históricas aparecem no detalhe sem reescrever o passado.
- Os atalhos de filial têm endereço e identificador próprios. Após atualizar, reabra o link com `?empresa=...` e confira o nome no atalho. Um ícone antigo associado à raiz pode precisar ser substituído depois de conferir os rascunhos.
- O login busca a identidade uma vez. Estoque, dados e backup, configuração fiscal e Pix carregam sob demanda. A consulta de alertas usa uma resposta reduzida. Os ajustes de navegação abrangem teclado, campos de preços e acessos, contraste, abas estreitas, identificação da empresa e Minha conta.

## Validação local

Na raiz do projeto, use Node.js 22.13 ou superior com Chrome ou Edge instalado. Para outro caminho de navegador, defina `PROTEC_TEST_CHROME`.

```powershell
npm.cmd ci --prefix api-cloudflare --ignore-scripts
node scripts/check-all.mjs
```

O comando prepara os arquivos do gestor e da interface, verifica a sintaxe e executa os testes. A API de teste usa banco SQLite em memória e arquivos simulados. A simulação de pagamento termina na conferência administrativa. Não há transação bancária.

## Publicação coordenada

Use a mesma revisão para a API e o GitHub Pages. As credenciais de Cloudflare e GitHub ficam fora do projeto.

1. Após os testes, publique a API dentro de `api-cloudflare` com `npx.cmd wrangler deploy`. Preserve o D1, o R2 e os segredos atuais. Confirme o campo `panelRelease` igual a 106 em `/api/capabilities`.
2. Publique a mesma revisão no GitHub Pages pelo fluxo da branch `main`. O workflow executa a suíte de testes antes de publicar o painel e o gestor. A atualização da API é independente.
3. Na raiz, rode `node scripts/check-published.mjs` para comparar a versão da API e os arquivos públicos do GitHub Pages com a cópia local. Confira os links da matriz e das filiais antes de distribuir os novos atalhos.
4. Na transição, após conferir as pendências e o acesso pelo GitHub Pages, desative o acesso público ao antigo Worker de interface. Mantenha o Worker da API ativo.

A versão do aplicativo Android nativo é independente. Os testes em navegador usam dimensões móveis simuladas e não substituem a instalação em aparelho físico.
