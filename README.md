# gestor-projetos

An Electron application with React and TypeScript

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

```bash
$ npm install
```

### Development

```bash
$ npm run dev
```

### Cotações e credenciais

Copie `.env.example` para `.env` na raiz do projeto durante o desenvolvimento e preencha
`SERPAPI_KEY` e `MELHOR_ENVIO_TOKEN` com credenciais válidas. Para consultar anúncios e fretes
do Mercado Livre, configure também `MERCADOLIVRE_ACCESS_TOKEN` com um token OAuth válido de uma
conta vendedora autorizada no aplicativo cadastrado no portal de desenvolvedores do Mercado Livre.
O recurso atualiza o preço pelo anúncio e consulta as opções do Mercado Envios para o CEP
informado; links de catálogo são resolvidos para a oferta principal. A consulta de preço
tentará usar o endpoint público sem token quando possível, mas o cálculo de frete exige o token.
Como o token OAuth expira, atualize-o no `.env` quando a API informar que ele venceu. A cotação do Melhor Envio usa o ambiente
`sandbox` do Melhor Envio por padrão; defina `MELHOR_ENVIO_ENV=production` para usar a API
de produção. Em uma versão empacotada, coloque o arquivo `.env` em `app.getPath('userData')`.
Não compartilhe nem versione arquivos `.env`; credenciais expostas devem ser revogadas e
substituídas.

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```
