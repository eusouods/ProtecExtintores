# Painel de Extintores | Versão 106

Esta entrega atualiza o site e a API. A instalação da base atual não precisa de uma nova migração SQL para estas correções.

## Antes da atualização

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

Use a mesma revisão nos três destinos. Os comandos abaixo são para o responsável pela publicação. As credenciais de Cloudflare e GitHub ficam fora do projeto.

1. Após os testes, publique a API dentro de `api-cloudflare` com `npx.cmd wrangler deploy`. Preserve o D1, o R2 e os segredos atuais. Confirme o campo `panelRelease` igual a 106 em `/api/capabilities`.
2. Para a interface Cloudflare, em uma cópia limpa na raiz, execute `node frontend-cloudflare/prepare-assets.mjs`. A pasta gerada precisa ser nova. Depois, dentro de `frontend-cloudflare`, execute `..\api-cloudflare\node_modules\.bin\wrangler.cmd deploy`. A pasta `.assets` é gerada a partir de `site/` e não deve ser enviada ao Git.
3. Publique a mesma revisão no GitHub Pages pelo fluxo atual da branch `main`. O workflow executa a mesma suíte local antes de publicar. Este fluxo, sozinho, não atualiza os dois Workers.
4. Na raiz, rode `node scripts/check-published.mjs`. Essa verificação de leitura compara a versão da API e os arquivos públicos dos dois endereços com a cópia local. Se houver divergência, confira os deployments antes de distribuir atalhos.

A versão do aplicativo Android nativo é independente. Os testes em navegador usam dimensões móveis simuladas e não substituem a instalação em aparelho físico.
