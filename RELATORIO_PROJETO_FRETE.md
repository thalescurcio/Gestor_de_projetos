# Relatório completo do projeto — Gestor de Projetos

## Leitura integral do código + análise aprofundada da **função de cálculo de frete**

> **Destino:** envio a uma IA externa (DeepSeek) para orientar os **próximos passos**,
> com foco especial na função de **cálculo de frete**.
> **Gerado em:** 2026-12-03 · **Branch:** `master` · **Projeto:** `gestor-projetos` v1.0.0.
> **Método:** leitura de **todos** os arquivos-fonte do repositório (rastreamento via `git ls-files`
>
> - verificação no disco), inspeção de migrações SQL, preload, IPC, renderer, tipos compartilhados,
>   configs e documentação; execução de `npm run typecheck` e `npm run lint`; inspeção do `git diff`
>   das alterações não commitadas. **Nenhum segredo é incluído** (ver §9.4).
>   **Idioma:** português (BR). Identificadores de código permanecem em inglês, como no projeto.

---

## 0. Índice

1. [Resumo executivo](#1-resumo-executivo)
2. [Objetivo do aplicativo e regras do projeto](#2-objetivo-do-aplicativo-e-regras-do-projeto)
3. [Stack, infraestrutura e qualidade](#3-stack-infraestrutura-e-qualidade)
4. [Arquitetura](#4-arquitetura)
5. [Inventário completo de arquivos](#5-inventário-completo-de-arquivos)
6. [Banco de dados (SQLite)](#6-banco-de-dados-sqlite)
7. [Superfície IPC completa](#7-superfície-ipc-completa)
8. [**Função de cálculo de frete — análise detalhada**](#8-função-de-cálculo-de-frete--análise-detalhada)
9. [Estado de saúde, alterações pendentes e observações](#9-estado-de-saúde-alterações-pendentes-e-observações)
10. [Lacunas e riscos no cálculo de frete](#10-lacunas-e-riscos-no-cálculo-de-frete)
11. [Próximas etapas sugeridas (orientação)](#11-próximas-etapas-sugeridas-orientação)
12. [Perguntas sugeridas para a IA externa (DeepSeek)](#12-perguntas-sugeridas-para-a-ia-externa-deepseek)
13. [Apêndice A — Código-fonte completo (verbatim)](#apêndice-a--código-fonte-completo-verbatim)
14. [Apêndice B — Exclusões e o que não foi lido](#apêndice-b--exclusões-e-o-que-não-foi-lido)

---

## 1. Resumo executivo

- **Gestor de Projetos** é um **app desktop Electron + React + TypeScript (strict)**, empacotado com
  **electron-vite** e **electron-builder**, com banco **SQLite** via **better-sqlite3** no processo
  principal. Toda comunicação com o banco é **via IPC**; o renderer **nunca** acessa o SQLite
  (regra do `AGENTS.md`). Preload expõe `window.api` via `contextBridge`, com **validação de tipos
  em runtime** (`unknown` + type-guards) tanto no preload quanto no main; **nada de `any`**.
- **O app NÃO calcula frete internamente.** A "função do cálculo de frete" é uma **integração com a
  API externa Melhor Envio**: `calculateShippingRates()` em `src/main/services/melhor-envio.ts`,
  exposta ao renderer pelo canal IPC **`quotations:shipping`**, via
  `window.api.quotations.calculateShipping(input)`. O app envia **origem/destino (CEP)** + **valor
  do produto** + **dimensões/peso da embalagem** e recebe **opções de transportadoras** (preço +
  prazo). **Não há tabela de frete própria, fallback offline, cache nem persistência das opções.**
- **Onde vive:** `src/main/services/melhor-envio.ts` (serviço HTTP), `src/main/ipc/quotations.ts`
  (`quotations:shipping`, validação), `src/shared/quotation.ts` (`ShippingRequest`/`ShippingOption`),
  `src/preload/index.ts` (bridge + validação `isShippingOption`), e UI em
  `src/renderer/src/components/project-workspace/PartQuotationsTab.tsx` (aba **"Cotações de Peças"**).
- **Fluxo de frete:** buscar produto (SerpAPI/Google Shopping) → selecionar produto → preencher
  **CEP origem/entrega + peso + dimensões** → `calculateShipping` → escolher **opção de envio** →
  **salvar cotação** (`quotations` com `shipping_cost` + `total_cost`) → **rascunho de despesa**
  (`project_expenses`, tipo `supply`, valor `total_cost`) pré-preenchido para o usuário revisar e
  salvar. O frete **estimado** registrado é `shippingOption.price`; **não** é registrado o
  transportador/prazo/serviço no banco.
- **Estado atual:** `npm run typecheck` **passa**, `npm run lint` **passa**; **não há testes**
  automatizados. Há **alterações não commitadas** no `master` (4 arquivos + `DELEGAR_IAS.md`
  untracked) — todas relacionadas ao fluxo de frete/cotação→despesa. Ver §9.
- **Função `calculateShippingRates` em detalhe:** ver §8. Resumo técnico:
  - `POST {base}/me/shipment/calculate` (Melhor Envio API v2; **sandbox** por padrão; **production**
    com `MELHOR_ENVIO_ENV=production`); `base` = `https://sandbox.melhorenvio.com.br/api/v2` ou
    `https://www.melhorenvio.com.br/api/v2`.
  - Auth `Authorization: Bearer ${MELHOR_ENVIO_TOKEN}`; `Accept`/`Content-Type: application/json`;
    `User-Agent: GestorDeProjetos/1.0`; `timeout: 20000`.
  - Corpo: `from.postal_code`, `to.postal_code` (CEP só dígitos), `products: [{ id:'quotation',
width, height, length, weight, insurance_value: product_price, quantity: 1 }]`
    (dimensões **cm**, peso **kg**, seguro = **preço do produto**, **um único pacote**).
  - Entrada validada: CEP `/^\d{5}-?\d{3}$/`; `product_price >= 0`; **width/height/length/weight > 0**;
    números finitos. Saída mapeada e **ordenada por preço ascendente**; opções inválidas descartadas;
    `delivery_days` inteiro ≥ 0 ou `null`.
- **Lacunas principais para evoluir o frete:** ver §10. Em resumo: sem cálculo próprio/fallback;
  sem persistência da opção de frete escolhida; sem peso/dimensões sugeridos; sempre **1 pacote/
  quantidade 1**; sem **múltiplos itens/lotes**; sem **volume/peso cubado** próprio; sem **seguro**
  além do `insurance_value = product_price`; sem **taxas/ICMS**; sem **cache/rate-limit/throttle**;
  sem **retry**; sem **frete automático em despesas**; `shipping_cost` guardado em `REAL` sem
  reconciliação; **origem (CEP do remetente) não é persistida**; **CEP não é validado contra base
  real**; sem **frete em relatórios/PDF** (Fase 4 não implementada).

---

## 2. Objetivo do aplicativo e regras do projeto

**Objetivo** (`README.md`, `AGENTS.md`): app desktop de **gestão de projetos**; hoje implementa
projetos, colaboradores, equipe, reuniões, diário, tarefas, documentos, despesas e **cotações de
peças com cálculo de frete**. UI em **português do Brasil**; código/variáveis/comentários em
**inglês**; tabelas/colunas em **inglês snake_case**.

**Regras (`AGENTS.md`):**

1. **Toda comunicação com o banco de dados passa por IPC.** O renderer **nunca** acessa SQLite.
2. **Nunca usar `any`** no TypeScript. Preferir `unknown` + validação.
3. **Estrutura:** `src/main/` (Electron + banco + IPC), `src/preload/` (bridge segura),
   `src/renderer/` (React), `src/shared/` (tipos compartilhados).
4. Stack declarada: Electron + React + TypeScript strict; SQLite better-sqlite3; **Tailwind CSS +
   shadcn/ui**; electron-vite. **Nota:** Tailwind/shadcn **não estão instalados** nem no
   `package.json` nem no código; a UI usa **CSS puro** (`main.css` + `base.css`). Divergência de doc.
5. **Roadmap (`AGENTS.md`):** Fase 0 CRUD Projetos; Fase 1 Colaboradores/Atividades; Fase 2
   Despesas/Documentos; Fase 3 Links de pesquisa/Etapas burocráticas/Agenda; Fase 4 Relatórios PDF.
   **Nota:** o código real **diverge** do roadmap (já implementa cotações+frete; **não** implementa
   etapas burocráticas, agenda, relatórios PDF, nem links de pesquisa persistentes).

**Comandos** (`COMANDOS.md`, `package.json` scripts): `npm run dev`, `npm run lint`,
`npm run typecheck`, `npm run build`, `npm run build:win|mac|linux`, `npm run format`, `npm start`.
`npm run build` = `typecheck` + `electron-vite build`. **Sem script de testes.** Workflow git
sugerido no `COMANDOS.md`. `abrir-codex.ps1` define `CODEX_HOME` para `.codex_pessoal`.
**`DELEGAR_IAS.md`** (untracked): orienta qual IA usar para quê (Copilot/Codex UI+DB; OpenCode
terminal; Antigravity/Windsurf manual).

**Cotações e credenciais** (`README.md`): copiar `.env.example` → `.env`; preencher `SERPAPI_KEY` e
`MELHOR_ENVIO_TOKEN`; Melhor Envio **sandbox** por padrão; `MELHOR_ENVIO_ENV=production` para
produção; em versão empacotada `.env` em `app.getPath('userData')`; **não versionar `.env`**;
credenciais expostas devem ser revogadas. `.env.example` contém `SERPAPI_KEY=`,
`MELHOR_ENVIO_TOKEN=`, `MELHOR_ENVIO_ENV=sandbox`.

---

## 3. Stack, infraestrutura e qualidade

**Runtime:** Electron **^44.7.2**; `electron-vite ^6`; Vite **^8.3.4**; React **^19.3.0**;
ReactDOM **^19.3.0**; TypeScript **^5.9.3** (strict via `@electron-toolkit/tsconfig`);
`@vitejs/plugin-react ^6.1.2`. **Build:** electron-builder **^26.15.3** (`electron-builder.yml`).
**Banco:** better-sqlite3 **^13.2.0** (+ `@types/better-sqlite3 ^9.6.0`).
**HTTP externo:** **axios ^1.22.0**; **dotenv ^18.0.10**.
**Electron helpers:** `@electron-toolkit/preload ^3.0.2`, `@electron-toolkit/utils ^4.0.0`.
**Qualidade:** ESLint **^9.39.5** (`@electron-toolkit/eslint-config-ts`, `-prettier`,
`eslint-plugin-react`, `-react-hooks`, `-react-refresh`), Prettier **^3.9.10**
(`singleQuote`, `semi:false`, `printWidth:100`, `trailingComma:none`), `.editorconfig`
(UTF-8, LF, indent 2, final newline, trim trailing ws). **postinstall:** `install-electron &&
electron-builder install-app-deps`. `npmRebuild:false`. `appId: com.electron.app`;
`productName: gestor-projetos`; electron-builder **exclui `.env`, `.env.*`**, fontes, configs;
`asarUnpack resources/**`; alvos win NSIS / mac dmg (notarize:false) / linux AppImage+snap+deb;
`publish` genérico `https://example.com/auto-updates`. `.gitignore`: `node_modules`, `dist`, `out`,
`.env`, `.env.*`, `!.env.example`, `.eslintcache`, `.DS_Store`, `*.log*`.
**CSP** (`src/renderer/index.html`): `default-src 'self'; script-src 'self'; style-src 'self'
'unsafe-inline'; img-src 'self' data:`. **Sem** `connect-src` externo → renderer não chama APIs
externas; tudo via main. Janela `BrowserWindow` 900×670, `autoHideMenuBar`, `sandbox:false`,
`contextIsolated` (via `process.contextIsolated`), `setWindowOpenHandler`→`shell.openExternal`.
`setAppUserModelId('com.electron')`; `optimizer.watchWindowShortcuts`; `dotenv` carregado em
`app.whenReady` com caminho `app.getPath('userData')/.env` se empacotado senão `app.getAppPath()/.env`.
`ipcMain.on('ping'→'pong')` de teste. DB fechado em `before-quit`.
**TS configs:** `tsconfig.json` referências; `tsconfig.node.json` (main+preload; `composite`;
`electron-vite/node`); `tsconfig.web.json` (renderer; `jsx:react-jsx`; alias `@renderer/*`).
**Alias** `@renderer` no electron-vite. `main` = `out/main/index.js`. `opencode.json` (config da IA
OpenCode; `anthropic.apiKey` **placeholder `SUA_CHAVE_AQUI`**). `.vscode` (Prettier + ESLint +
launch debug main/renderer `REMOTE_DEBUGGING_PORT 9222`).
**Saúde verificada:** `npm run typecheck` ✔; `npm run lint` ✔; **sem testes**; `.eslintcache`
gerado; `out/` presente (não versionado); **warnings CRLF/LF** no git (Windows).

---

## 4. Arquitetura

```
Renderer (React, sem Node, contextIsolated, CSP 'self')
   └─ window.api.*  (preload contextBridge; valida respostas do IPC com type-guards; sem `any`)
        └─ ipcRenderer.invoke('canal', payload)  ──►  IPC
Main (Electron)
   └─ ipcMain.handle('canal', ...)  (valida `unknown`; lança Error em PT-BR; SQL parametrizado)
        ├─ better-sqlite3 (síncrono) → userData/gestor.db  (foreign_keys=ON; migrações 001..005)
        ├─ serviço Melhor Envio (axios) → API v2 /me/shipment/calculate  (CÁLCULO DE FRETE)
        ├─ serviço SerpApi (axios) → google_shopping (BUSCA DE PRODUTOS)
        ├─ project-documents → copia arquivos p/ userData/project-documents/<id>/<uuid>.<ext>
        └─ shell.openPath / dialog.showOpenDialog
Shared (src/shared/*.ts): tipos puros compartilhados (AppApi, Quotation, Shipping*, etc.)
```

**Preload:** `api` tipado como `AppApi`; `contextBridge.exposeInMainWorld('window','api')` +
`'electron'`; fallback se `!contextIsolated`. Type-guards em runtime para **todo** retorno
(`isProject`, `isCollaborator`, `isQuotation`, `isShippingOption`, `isProductSearchResult`,
`isProjectExpense`, `isDailyActivity`, `isMeetingReport`, `isProjectDocument`, `isCollaboratorTask`,
`isProjectCollaborator`, `isArrayOf`, `isPositiveId`). **Nota:** nem todos os retornos IPC têm
guard no preload (ex. `quotations:delete`, `project-collaborators:remove`, `documents:*.open`).
**Main:** handlers `registerProjectsHandlers`, `registerCollaboratorsHandlers`,
`registerProjectWorkspaceHandlers`, `registerProjectDocumentHandlers`, `registerQuotationsHandlers`.
Entradas `unknown` + `asRecord` + `require*`/`is*`. SQL **parametrizado** (sem concatenação).
**DB:** `initializeDatabase()`; `app.getPath('userData')/gestor.db`; `schema_migrations`;
migrações SQL embutidas `?raw`; `transaction`. `projects`, `collaborators`, `project_collaborators`,
`meeting_reports`, `daily_activities`, `project_documents`, `project_expenses`, `collaborator_tasks`,
`quotations`. **FKs `ON DELETE CASCADE`/`SET NULL`.** **Sem API de exclusão** para projetos,
colaboradores, despesas, atividades, reuniões, documentos; **quotations tem `quotations:delete`.**
**Renderer:** `App` (projetos; `ProjectFormDialog`; `ProjectWorkspace`); `CollaboratorsPage` (**não
renderizada** por `App`; código morto); `Versions` (**não usada**; código morto); hooks
`useProjects`, `useCollaborators`, `useProjectWorkspace`. **ProjectWorkspace** com abas **Equipe /
Reuniões / Diário / Despesas / Cotações de Peças** + estado `expenseDraft`. `CollaboratorProjectArea`
(atividades+tarefas por colaborador). **CSS puro.**

---

## 5. Inventário completo de arquivos

> Linhas aproximadas (contagem de linhas não-vazias + vazias; pode variar em CRLF). Binários/lock/
> gerados/`.git`/`node_modules`/`out`/`.codex_pessoal` listados em [Apêndice B](#apêndice-b--exclusões-e-o-que-não-foi-lido).

### 5.1 Processo principal (`src/main`)

| Arquivo                                             | Linhas | Função                                                                                                             |
| --------------------------------------------------- | -----: | ------------------------------------------------------------------------------------------------------------------ |
| `src/main/index.ts`                                 |     81 | Bootstrap Electron; dotenv; DB; registra handlers; `ping`; janela; `before-quit`.                                  |
| `src/main/db/database.ts`                           |     45 | `initializeDatabase()`; better-sqlite3; `foreign_keys`; `schema_migrations`; migrações `?raw`.                     |
| `src/main/db/migrations/001_init.sql`               |      8 | `projects`.                                                                                                        |
| `src/main/db/migrations/002_collaborators.sql`      |      8 | `collaborators`.                                                                                                   |
| `src/main/db/migrations/003_project_workspace.sql`  |     59 | `project_collaborators`, `meeting_reports`, `daily_activities`, `project_documents`, `project_expenses` + índices. |
| `src/main/db/migrations/004_collaborator_tasks.sql` |     14 | `collaborator_tasks` + índice.                                                                                     |
| `src/main/db/migrations/005_quotations.sql`         |     15 | `quotations` + índice. **(frete: `shipping_cost`, `total_cost`)**                                                  |
| `src/main/ipc/projects.ts`                          |     98 | `projects:list/create/update`.                                                                                     |
| `src/main/ipc/collaborators.ts`                     |    134 | `collaborators:list/create/update`; `createCollaboratorRecord`.                                                    |
| `src/main/ipc/project-workspace.ts`                 |    521 | equipe/reuniões/atividades/despesas/tarefas.                                                                       |
| `src/main/ipc/project-documents.ts`                 |    202 | `project-documents:list/upload/open`; storage seguro; MIME.                                                        |
| `src/main/ipc/quotations.ts`                        |    162 | `quotations:*`; **`quotations:shipping`**; **validação de frete**; `roundCurrency`.                                |
| `src/main/services/melhor-envio.ts`                 |    114 | **`calculateShippingRates()` — CÁLCULO DE FRETE**; `toShippingOption`; `normalizeCep`.                             |
| `src/main/services/serpapi.ts`                      |    133 | `searchProducts()` Google Shopping; `parsePrice`; `sanitizeError`.                                                 |

### 5.2 Preload (`src/preload`)

| Arquivo                  | Linhas | Função                                                                               |
| ------------------------ | -----: | ------------------------------------------------------------------------------------ |
| `src/preload/index.ts`   |    446 | `window.api`; `calculateShipping`; `isShippingOption`; type-guards; `contextBridge`. |
| `src/preload/index.d.ts` |      8 | `Window.api: AppApi`.                                                                |

### 5.3 Tipos compartilhados (`src/shared`)

| Arquivo                           | Linhas | Função                                                                                                                                        |
| --------------------------------- | -----: | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/shared/quotation.ts`         |     56 | `ProductSearchResult`, **`ShippingRequest`, `ShippingOption`**, `Quotation`, `CreateQuotationInput`, `DeleteQuotationInput`, `QuotationsApi`. |
| `src/shared/project.ts`           |     34 | `Project`, `ProjectStatus`, `CreateProjectInput`, `UpdateProjectInput`, `AppApi`.                                                             |
| `src/shared/project-workspace.ts` |    144 | `ProjectCollaborator`, `MeetingReport`, `DailyActivity`, `ProjectDocument`, `ProjectExpense`, `CollaboratorTask`, `ProjectWorkspaceApi`.      |
| `src/shared/collaborator.ts`      |     18 | `Collaborator`, `CreateCollaboratorInput`, `UpdateCollaboratorInput`.                                                                         |

### 5.4 Renderer (`src/renderer`)

| Arquivo                                                                     | Linhas | Função                                                                   |
| --------------------------------------------------------------------------- | -----: | ------------------------------------------------------------------------ |
| `src/renderer/index.html`                                                   |     16 | Shell; CSP; `#root`.                                                     |
| `src/renderer/src/main.tsx`                                                 |      9 | `createRoot(...).render(<StrictMode><App/></StrictMode>)`.               |
| `src/renderer/src/App.tsx`                                                  |    121 | Lista projetos; `ProjectFormDialog`; `ProjectWorkspace`.                 |
| `src/renderer/src/env.d.ts`                                                 |      1 | `/// <reference types="vite/client" />`.                                 |
| `src/renderer/src/components/ProjectWorkspace.tsx`                          |    129 | Abas; `expenseDraft`; `PartQuotationsTab`.                               |
| `src/renderer/src/components/ProjectFormDialog.tsx`                         |    173 | CRUD projeto (`<dialog>`).                                               |
| `src/renderer/src/components/CollaboratorFormDialog.tsx`                    |    175 | CRUD colaborador.                                                        |
| `src/renderer/src/components/CollaboratorsPage.tsx`                         |    113 | Página colaboradores (**não usada**).                                    |
| `src/renderer/src/components/Versions.tsx`                                  |     12 | Versões Electron/Chromium/Node (**não usada**).                          |
| `src/renderer/src/components/project-workspace/PartQuotationsTab.tsx`       |    534 | **Cotações de Peças + CÁLCULO DE FRETE + salvar + rascunho de despesa.** |
| `src/renderer/src/components/project-workspace/ProjectExpensesTab.tsx`      |    280 | Despesas; rascunho de cotação.                                           |
| `src/renderer/src/components/project-workspace/ProjectTeamTab.tsx`          |    220 | Equipe.                                                                  |
| `src/renderer/src/components/project-workspace/DailyLogTab.tsx`             |    339 | Diário + documentos.                                                     |
| `src/renderer/src/components/project-workspace/MeetingReportsTab.tsx`       |    171 | Reuniões.                                                                |
| `src/renderer/src/components/project-workspace/CollaboratorProjectArea.tsx` |    361 | Área por colaborador.                                                    |
| `src/renderer/src/hooks/useProjects.ts`                                     |     74 | hook projetos.                                                           |
| `src/renderer/src/hooks/useCollaborators.ts`                                |     88 | hook colaboradores.                                                      |
| `src/renderer/src/hooks/useProjectWorkspace.ts`                             |    295 | hook workspace.                                                          |
| `src/renderer/src/assets/main.css`                                          |  ~1100 | CSS app (incl. estilos `.quotation-*`, frete).                           |
| `src/renderer/src/assets/base.css`                                          |     58 | CSS base.                                                                |
| `src/renderer/src/assets/electron.svg`                                      |     10 | asset.                                                                   |
| `src/renderer/src/assets/wavy-lines.svg`                                    |     25 | asset.                                                                   |

### 5.5 Raiz / config / docs

`.env.example`, `.gitignore`, `.editorconfig`, `.prettierrc.yaml`, `.prettierignore`, `package.json`,
`package-lock.json`, `electron.vite.config.ts`, `electron-builder.yml`, `eslint.config.mjs`,
`tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`, `README.md`, `COMANDOS.md`, `AGENTS.md`,
`DELEGAR_IAS.md`, `opencode.json`, `abrir-codex.ps1`, `.vscode/*`, `build/entitlements.mac.plist`,
`build/icon.*`, `resources/icon.png`, `.env` (local, **não lido**), `.codex_pessoal/*` (**não
lido**; nota §9.4), `out/*` (build gerado), `.eslintcache`.

---

## 6. Banco de dados (SQLite)

Arquivo `userData/gestor.db`. `PRAGMA foreign_keys=ON`. Tabela `schema_migrations(name,applied_at)`.
Migrações `001..005`. CRUD via better-sqlite3 síncrono. Sem ORM. `CURRENT_TIMESTAMP`. `REAL` para
dinheiro (sem centavos inteiros; arredondamento na aplicação `roundCurrency`).

**`001_init.sql` — `projects`:** `id INTEGER PK AUTOINCREMENT`; `name TEXT NOT NULL`;
`description TEXT NOT NULL DEFAULT ''`; `status TEXT NOT NULL DEFAULT 'active'`; `created_at`;
`updated_at`. **Nota:** app usa `Ativo|Pausado|Concluído`; default do schema é `'active'`;
`ProjectFormDialog.getInitialStatus` mapeia `active→Ativo`, `paused→Pausado`,
`completed→Concluído`; **não há migração** corrigindo linhas antigas; `status` **não** tem `CHECK`.

**`002_collaborators.sql` — `collaborators`:** `id`; `name`; `email`; `role`;
`default_hourly_rate REAL NOT NULL DEFAULT 0 CHECK(>=0)`; `is_active INTEGER NOT NULL DEFAULT 1
CHECK(0,1)`. (Campo `default_hourly_rate` existe; **nenhuma lógica de frete/pagamento** o usa.)

**`003_project_workspace.sql`:**

- `project_collaborators(project_id, collaborator_id, assigned_at, PK(project_id,collaborator_id))`
  FKs CASCADE.
- `meeting_reports(id, project_id, meeting_date, title, report, created_at, updated_at)`.
- `daily_activities(id, project_id, collaborator_id NULL→SET NULL, activity_date, description, ...)`.
- `project_documents(id, project_id, collaborator_id NULL→SET NULL, daily_activity_id NULL→SET NULL,
original_name, storage_path UNIQUE, mime_type, file_size CHECK(>=0), uploaded_at)`.
- `project_expenses(id, project_id, expense_date, expense_type CHECK('supply','third_party'),
description, justification, amount REAL CHECK(>=0), third_party_name NULL, created_at, updated_at)`.
  **Frete pode virar `expense_type='supply'`** no app, mas no banco **não há tipo 'frete'**.

**`004_collaborator_tasks.sql` — `collaborator_tasks`:** `id, project_id, collaborator_id,
title, description, due_date, status CHECK('pending','in_progress','completed'), created_at,
updated_at`.

**`005_quotations.sql` — `quotations`** _(relevante para frete)_:

```sql
CREATE TABLE quotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  product_price REAL NOT NULL CHECK (product_price >= 0),
  shipping_cost REAL NOT NULL CHECK (shipping_cost >= 0),   -- FRETE ESTIMADO
  total_cost REAL NOT NULL CHECK (total_cost >= 0),          -- produto + frete
  delivery_cep TEXT NOT NULL,                                -- só dígitos
  url TEXT NOT NULL,                                         -- HTTPS
  status TEXT NOT NULL DEFAULT 'quoted',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX idx_quotations_project_created ON quotations (project_id, created_at DESC);
```

**Não persistidos** (apenas trânsito): `origin_cep`, `package_*`, peso, dimensões, `insurance_value`,
`service_id`, `service_name`, `carrier`, `delivery_days`, opções alternativas, `delivery_range`,
`custom_price`, token, ambiente sandbox/production, data/hora da cotação da API, etc.

---

## 7. Superfície IPC completa

Pré-formato `canal` → handler (main) → bridge preload. Payloads `unknown` + validação; erros
`Error` com mensagem **PT-BR**; rejeições de promise propagadas ao renderer (`try/catch`).

**projects:** `projects:list` → `projects.list`; `projects:create` → `projects.create`;
`projects:update` → `projects.update`.
**collaborators:** `collaborators:list/create/update` → `collaborators.*`.
**project-workspace:**
`project-collaborators:list/assign/create/remove` → `projectWorkspace.team.*`;
`meeting-reports:list/create/update` → `meetings.*`;
`daily-activities:list/create/update` → `activities.*`;
`project-documents:list/upload/open` → `documents.*`;
`project-expenses:list/create/update` → `expenses.*`;
`collaborator-tasks:list/create/update` → `tasks.*`.
**quotations:**
`quotations:list`; `quotations:create`; `quotations:delete`; `quotations:search` (SerpApi);
**`quotations:shipping`** _(CÁLCULO DE FRETE)_; → `window.api.quotations.*`.
**`window.api.quotations.calculateShipping(input)`** → `ipcRenderer.invoke('quotations:shipping',
input)` → valida retorno com `isArrayOf(options, isShippingOption)`.
**Outros:** `ipcMain.on('ping')`. `electronAPI` exposta como `window.electron`.
**Project documents:** upload via `dialog.showOpenDialog` no **main**; copia p/ `userData/
project-documents/<projectId>/<uuid><ext>`; `getMimeType`; rollback de cópia se INSERT falha;
`project-documents:open` com **proteção de path traversal**; `shell.openPath`. Lista nunca expõe
`storage_path` ao renderer.

---

## 8. Função de cálculo de frete — análise detalhada

### 8.1 O que é e onde está

A função de cálculo de frete **não é uma função pura local**: é um **serviço que chama a API
externa Melhor Envio**. Não há algoritmo próprio de tarifas, tabelas de transportadoras, nem
cálculo offline.

- **Serviço (main):** `calculateShippingRates(input: ShippingRequest): Promise<ShippingOption[]>`
  — `src/main/services/melhor-envio.ts` (linhas 4–73; helpers 75–128).
- **IPC (main):** `ipcMain.handle('quotations:shipping', (_event, value: unknown) => {
const input = validateShippingRequest(value); return calculateShippingRates(input) })`
  — `src/main/ipc/quotations.ts` (linhas 74–77; `validateShippingRequest` 107–120;
  `requireCep` 160–165; `requireAmount` 146–151; `requirePositiveNumber` 153–158;
  `roundCurrency` 179–181; `normalizeCep` 183–185).
- **Bridge (preload):** `calculateShipping: async (input: ShippingRequest): Promise<ShippingOption[]>`
  — `src/preload/index.ts` (linhas 271–277; `isShippingOption` 315–328); exposto em
  `QuotationsApi.calculateShipping`.
- **Tipos (shared):** `ShippingRequest`, `ShippingOption` — `src/shared/quotation.ts` (linhas 9–25).
- **UI (renderer):** `PartQuotationsTab.handleCalculateShipping` —
  `src/renderer/src/components/project-workspace/PartQuotationsTab.tsx` (linhas ~125–158;
  estado/resultados; `estimatedTotal` ~227–230; salvar ~160–205).

### 8.2 Contrato de dados

**Entrada `ShippingRequest`** (`src/shared/quotation.ts` L9–17):

```ts
interface ShippingRequest {
  origin_cep: string // CEP remetente; /^\d{5}-?\d{3}$/; normalizado p/ só dígitos
  delivery_cep: string // CEP destinatário; /^\d{5}-?\d{3}$/; normalizado p/ só dígitos
  product_price: number // preço do produto (R$); >= 0; usado como insurance_value
  package_width_cm: number // largura da embalagem em cm; > 0
  package_height_cm: number // altura da embalagem em cm; > 0
  package_length_cm: number // comprimento da embalagem em cm; > 0
  package_weight_kg: number // peso da embalagem em kg; > 0
}
```

**Saída `ShippingOption[]`** (`src/shared/quotation.ts` L19–25), **ordenada por `price` asc**:

```ts
interface ShippingOption {
  service_id: number // id do serviço na transportadora; inteiro seguro > 0
  service_name: string // nome do serviço (ex.: PAC, SEDEX)
  carrier: string // nome da transportadora (company.name); fallback 'Transportadora'
  price: number // preço do frete (R$); custom_price ?? price; >= 0
  delivery_days: number | null // prazo em dias úteis; inteiro >=0; senão null
}
```

### 8.3 Validação de entrada (main, antes da API)

`validateShippingRequest(value: unknown)` (`quotations.ts` L107–120) recebe `unknown`:

- `asRecord` → objeto não-nulo, senão `Os dados para cálculo do frete são inválidos.`
- **`origin_cep`/`delivery_cep`:** `requireCep` — string; `/^\d{5}-?\d{3}$/` após `trim`;
  senão `Informe um CEP válido com 8 dígitos.` (**não valida existência real nem UF**; aceita hífen).
- **`product_price`:** `requireAmount` — `number`, `Number.isFinite`, `>= 0`;
  senão `O preço do produto deve ser um valor igual ou maior que zero.` (**não arredonda**;
  `0` permitido → `insurance_value=0`).
- **`package_width_cm`/`package_height_cm`/`package_length_cm`/`package_weight_kg`:**
  `requirePositiveNumber` — `number`, `Number.isFinite`, `> 0`; senão
  `Informe um valor válido para <campo>.` (**não arredonda; sem mínimos/máximos do Melhor Envio;
  sem checagem de `NaN/Infinity` extra além de `isFinite`**).
- **Renderer** (`PartQuotationsTab`) converte strings com `Number(...)`, aplica `min`/`step`,
  `required`, `pattern` no HTML; defaults `10/10/10` cm + `0.5` kg; **mesmo assim** o main revalida
  tudo. O renderer **não** é fonte de verdade.

### 8.4 Normalização

- `normalizeCep(value)` → `value.replace(/\D/g, '')` (remove hífen/qualquer não-dígito) tanto no
  corpo enviado à API (`from`/`to`) quanto no `delivery_cep` salvo em `quotations`.
- **CEP de origem** (`origin_cep`) é usado **só** para a chamada; **não persistido**.
- **`roundCurrency`** (`Math.round((value + Number.EPSILON) * 100) / 100`) é aplicado **apenas** ao
  salvar cotação (`product_price`, `shipping_cost`, `total_cost`) e no `total_cost`, **não** ao
  preço de frete retornado pela API nem ao `shipping_cost` recebido em `quotations:create` pelo
  renderer (esse já deve vir arredondado da UI; main arredonda antes de inserir).

### 8.5 Chamada externa à API Melhor Envio

**Credenciais/ambiente:**

- `token = process.env.MELHOR_ENVIO_TOKEN?.trim()`; se vazio →
  `Configure MELHOR_ENVIO_TOKEN no arquivo .env para calcular o frete.`
- `environment = process.env.MELHOR_ENVIO_ENV?.trim() || 'sandbox'`;
  `production` → `https://www.melhorenvio.com.br/api/v2`;
  `sandbox` → `https://sandbox.melhorenvio.com.br/api/v2`;
  qualquer outro → `MELHOR_ENVIO_ENV deve ser "sandbox" ou "production".`
- **dotenv** carrega `.env` em `app.whenReady` (`app.getPath('userData')/.env` se empacotado,
  senão `app.getAppPath()/.env`). **`MELHOR_ENVIO_TOKEN` só é lida no processo main; nunca exposta
  ao renderer.** (`.env.example`, README; `.env` real ignorado pelo git; electron-builder exclui
  `.env*`.) **Na máquina local há `.env` com `SERPAPI_KEY`, `MELHOR_ENVIO_TOKEN`,
  `MELHOR_ENVIO_ENV` definidos; valores NÃO foram lidos nem incluídos.**

**Requisição:** `axios.post<unknown>(`${baseUrl}/me/shipment/calculate`, body, config)`.

- `baseUrl` + endpoint **`/me/shipment/calculate`** (Melhor Envio **API v2**; rota autenticada `/me`).
- **body:**

```json
{
  "from": { "postal_code": "<origin_cep só dígitos>" },
  "to":   { "postal_code": "<delivery_cep só dígitos>" },
  "products": [{
    "id": "quotation",
    "width":  <package_width_cm>,
    "height": <package_height_cm>,
    "length": <package_length_cm>,
    "weight": <package_weight_kg>,
    "insurance_value": <product_price>,
    "quantity": 1
  }]
}
```

**Um único pacote; `quantity:1`; sem `id` real do produto; sem `price`/`cost`; sem `dimensions`
agregadas; sem `weight` mínimo; sem `insurance_value` separado do preço.**

- **headers:** `Accept: application/json`, `Authorization: Bearer <token>`,
  `Content-Type: application/json`, `User-Agent: GestorDeProjetos/1.0`.
- **timeout:** `20000` ms. **Sem retry. Sem cache. Sem throttle/rate-limit. Sem idempotency.**

### 8.6 Mapeamento da resposta

- `response.data` **deve ser `Array`**, senão `O Melhor Envio retornou uma resposta de frete inválida.`
- `toShippingOption(value: unknown): ShippingOption | null`:
  - objeto não-nulo;
  - `serviceId = parseFiniteNumber(record.id)`; exige `Number.isSafeInteger && > 0`;
  - `price = parseFiniteNumber(record.custom_price ?? record.price)`; exige `>= 0`;
    **`custom_price` tem prioridade sobre `price`**;
  - `serviceName = getNonEmptyString(record.name)` (não-vazio);
  - `carrier = getNonEmptyString(record.company?.name) ?? 'Transportadora'`;
  - `deliveryDays = parseFiniteNumber(record.delivery_time ?? record.delivery_range?.max ??
record.delivery_range?.min)`; aceita **string numérica**; só mantém se `Number.isSafeInteger
&& >= 0`, senão `null`; **prazo final = `delivery_time`, senão `delivery_range.max`, senão
    `delivery_range.min`.**
  - opções que não satisfazem requisitos são **descartadas** (`null` filter);
  - `parseFiniteNumber` aceita `number` finito ou string numérica não-vazia.
- **Ordenação:** `.sort((l, r) => l.price - r.price)` (menor frete primeiro). **A UI pré-seleciona a
  primeira** (`setSelectedShippingId(options[0].service_id)`).

### 8.7 Tratamento de erros

- **Token ausente:** erro antes da chamada.
- **Ambiente inválido:** erro antes da chamada.
- **HTTP/axios:** `axios.isAxiosError`; `status = error.response?.status`;
  - `401`/`403` → `O token do Melhor Envio é inválido ou não tem permissão para calcular fretes.`
  - `422` → `O Melhor Envio rejeitou os CEPs ou as dimensões informadas. Confira os dados.`
  - outro `status` → `O Melhor Envio não conseguiu calcular o frete (HTTP <status>). Tente novamente mais tarde.`
  - sem `status` (rede/timeout) → `Não foi possível conectar ao Melhor Envio. Verifique a conexão e tente novamente.`
  - **`{ cause: error }`.**
- **Não-axios `Error`** (ex.: resposta inválida / token) → **relançado** (`if (error instanceof
Error && !axios.isAxiosError(error)) throw error`).
- **Preload:** retorno inválido → `A resposta do IPC quotations:shipping é inválida.`
- **Renderer:** `catch` → `setShippingError(cause.message)`; fallback `Não foi possível calcular o
frete.`; `role="alert"`. Sem estado de frete persistente; **nenhuma opção "inventada"** se API falha.

### 8.8 Preload `isShippingOption` (checagem extra)

`service_id` number + `Number.isSafeInteger`; `service_name`/`carrier` string; `price` number +
`isFinite`; `delivery_days === null || (number + isFinite)`. **Nota:** preload **não** re-verifica
`service_id > 0`, `price >= 0`, nem `delivery_days` inteiro/≥0 (já garantido pelo main); é defesa
em profundidade parcial.

### 8.9 UI — `PartQuotationsTab` (aba "Cotações de Peças")

- **Busca de produto:** `window.api.quotations.searchProducts(query)` (**SerpApi Google Shopping**;
  `engine=google_shopping`, `gl=br`, `hl=pt`; `q` 2–150; ordena por preço; `slice(0,30)`; preço
  `extracted_price ?? price` com **parser de moeda BR/US**; link HTTPS; `store` =
  `source ?? seller ?? merchant ?? 'Loja não informada'`; `thumbnail`; `SERPAPI_KEY`). **O frete é
  calculado pelo Melhor Envio "independentemente do e-commerce"** (texto da UI); preço do produto
  vem do resultado SerpApi selecionado. **Ver nota §8.12.**
- **Estado de frete:** `shippingOptions`, `selectedShippingId`, `hasCalculatedShipping`,
  `isCalculatingShipping`, `shippingError`, `packageDetails` (strings no form; `initialPackage`
  `origin_cep:''`, `delivery_cep:''`, `package_width_cm:'10'`, `package_height_cm:'10'`,
  `package_length_cm:'10'`, `package_weight_kg:'0.5'`). **Qualquer alteração** reseta opções,
  seleção, `hasCalculatedShipping`, `shippingError`.
- **`handleCalculateShipping`** (submit do form **"Calcular frete"**; `if (!selectedProduct) return`):
  monta `ShippingRequest { origin_cep, delivery_cep, product_price: selectedProduct.price,
package_width_cm: Number(...), package_height_cm: Number(...), package_length_cm: Number(...),
package_weight_kg: Number(...) }`; `await window.api.quotations.calculateShipping(request)`;
  `setShippingOptions(options)`; `hasCalculatedShipping=true`; **pré-seleciona `options[0]`**;
  botão desabilitado durante `isCalculatingShipping`/`isSaving`; texto **"Calculando frete..."**;
  disclaimer **"Estimativa logística; o frete final do checkout pode variar conforme a loja e o
  endereço de origem do vendedor."**
- **Campos do form:** CEP origem/entrega (`pattern="\d{5}-?\d{3}"`, `inputMode=numeric`,
  placeholder `00000-000`, `required`); Peso (kg) `min 0.01 step 0.01`; Largura/Altura/Comprimento
  (cm) `min 0.1 step 0.1`. (Grid responsivo.)
- **Resultados:** `<fieldset>` radios `name="quotation-shipping-option"`; **`carrier · service_name`**;
  `Prazo estimado: N dia útil/dias úteis`; **preço**; `key=service_id`. Vazio:
  `Nenhuma opção de frete foi encontrada...` ou `Preencha os dados da embalagem...`.
- **Total estimado:** `selectedProduct && selectedShipping` →
  `estimatedTotal = Math.round((selectedProduct.price + selectedShipping.price + Number.EPSILON)
  - 100) / 100`; exibe `Total estimado: <produto> + <frete>`e`<total>`. **Mesma fórmula de
`roundCurrency`.** Botão **"Salvar cotação e revisar em Despesas"**.
- **`handleSaveQuotation`:** exige `selectedProduct` + `selectedShippingId` + `shippingOption`;
  `window.api.quotations.create({ project_id, product_name: selectedProduct.title,
platform: selectedProduct.store, product_price: selectedProduct.price,
shipping_cost: shippingOption.price,   // FRETE
delivery_cep: packageDetails.delivery_cep, url: selectedProduct.link })`; `total_cost` **não**
  enviado (main recalcula); salva em `quotations`; reseta estado; **`onQuotationSaved(expenseDraft)`**.
- **Rascunho de despesa** (`ProjectExpenseInput`; `expense_type:'supply'`; `amount: quotation.total_cost`;
  `expense_date: hoje`; `description: selectedProduct.title`; `justification` montada:
  `Cotação de <store>. Frete estimado via <carrier> (<service_name>) para o CEP <delivery_cep>.
Produto: <R$>; frete: <R$>. Link: <url>`; `third_party_name:null`). **`ProjectWorkspace`**
  recebe `onQuotationSaved` → `openExpenseDraft` → `setExpenseDraft` + `activeTab='expenses'`.
  **`ProjectExpensesTab`** abre formulário pré-preenchido (`initialExpenseDraft`), aviso
  "Cotação pré-preenchida... só será registrada em Despesas quando você salvar este formulário.";
  **despesa só é criada se o usuário salvar.** `onExpenseDraftDismiss`.
- **Cotações salvas:** `quotations.list(projectId)`; tabela; **`quotations:delete`**; **sem edição**;
  `status` sempre `'quoted'`. Frete exibido `shipping_cost`; `total_cost`.

### 8.10 Persistência de frete (`quotations`)

`quotations:create` (`quotations.ts` L26–51): `validateCreateQuotationInput` → `assertProjectExists`
→ INSERT `shipping_cost` (arredondado) + `total_cost = roundCurrency(round(product)+round(shipping))`

- `delivery_cep` normalizado + `url` HTTPS + `status` default `'quoted'`. **Não** recebe nem grava
  `origin_cep`, pacote, `service_id`, `carrier`, `service_name`, `delivery_days`, `insurance_value`.
  **`shipping_cost` é independente do cálculo** na camada de persistência: o main **aceita qualquer
  `shipping_cost >= 0`** do renderer; a UI preenche com `shippingOption.price`, mas **não há
  verificação** de que o valor realmente veio de `quotations:shipping`. **`shipping_cost` real do
  checkout pode diferir** (disclaimer). **`status` nunca é atualizado.** **Sem transação** ligando
  `quotations` + `project_expenses`. **Frete não entra automaticamente em `project_expenses`.**
  **`total_cost`** só `produto + frete`. Ver §8.9 (rascunho).

### 8.11 Cálculo de frete NÃO faz / não garante

- **Não calcula** peso cubado/volumétrico; **não estima** peso/dimensões; **não valida** limites
  mínimos/máximos das transportadoras (ex.: 0,1 kg; 1/3/30/100 cm; peso máx; "não recomendada");
  **não trata** embalagem extra; **não soma** múltiplos itens; **`quantity` sempre 1**; **um único
  pacote**.
- **Não cobra/insere** seguro além de `insurance_value=product_price`; **não inclui** taxas, ICMS,
  IOF, GRIS, TDA, reembolso, ad valorem extra, COD, "mao propria", AR, notificação; **não
  diferencia** pagamento do frete (remetente/destinatário); **não suporta** retirada em loja;
  **não suporta** devolução/logística reversa.
- **Não valida CEP** contra base postal real (regex 8 dígitos); **não verifica** se origem/destino
  são serviçáveis; **não infere** `origin_cep` do projeto/colaborador/loja; **não persiste**
  `origin_cep`.
- **Não cacheia** resultados; **não tem retry**; **não tem rate-limit/throttle**; **não enfileira**;
  **cada clique** = 1 chamada paga à API; **sem idempotência**; **sem tratamento de concorrência**
  (respostas fora de ordem; última escrita vence no estado React).
- **Não persiste** opção escolhida (`service_id`/`carrier`/`service_name`/`delivery_days`); guarda
  só `shipping_cost` numérico; **não reconcilia** com frete real pago; **não gera etiqueta/envio**
  (não usa `/me/shipment/*` de criação, checkout, etiqueta, rastreio); **não rastreia** encomenda.
- **Não soma** frete em totals de projeto/despesas automaticamente; **não integra** Fase 4
  (Relatórios PDF — **não implementada**); **não há frete sem produto selecionado**; **não há
  frete no fluxo de despesas manuais** (só na cotação); **não há moeda** ≠ BRL; **não há i18n**.
- **Não funciona offline**; **depende 100%** do Melhor Envio + token sandbox/production + rede;
  **sandbox pode retornar dados de teste** diferentes de produção.

### 8.12 Fluxo de ponta a ponta (frete)

```
PartQuotationsTab
  ├─ (1) busca produto → quotations:search (SerpApi) → ProductSearchResult
  ├─ (2) selecionar produto → selectedProduct (preço = insurance_value)
  ├─ (3) preencher CEP origem/entrega + peso + dimensões
  ├─ (4) "Calcular opções de frete" → window.api.quotations.calculateShipping(ShippingRequest)
  │       → preload (invoke 'quotations:shipping', valida resposta isShippingOption)
  │       → main validateShippingRequest (unknown) → calculateShippingRates
  │       → Melhor Envio POST /me/shipment/calculate → ShippingOption[] (ordenado, filtrado)
  ├─ (5) escolher opção (radio) → selectedShippingId (default: mais barato)
  ├─ (6) total estimado = produto + frete (roundCurrency)
  └─ (7) "Salvar cotação e revisar em Despesas"
        → quotations:create (shipping_cost=frete; total=produto+frete; CEP destino; HTTPS; projeto)
        → project_expenses (RASCUNHO 'supply', amount=total_cost) → usuário revisa/salva
```

**Nota sobre SerpApi + frete:** o preço do produto vem de **Google Shopping**, mas o frete é
calculado pelo **Melhor Envio** usando **CEPs + dimensões informadas**, **não** o frete nativo da
loja nem o CEP real do vendedor; por isso a UI mostra **"estimativa logística; o frete final do
checkout pode variar"**. O produto real da loja pode ter **origem/dimensões/peso diferentes** do
informado.

### 8.13 Configuração e segurança do frete

- **`.env`:** `MELHOR_ENVIO_TOKEN` (Bearer; **nunca** enviado ao renderer; só main; `.trim()`);
  `MELHOR_ENVIO_ENV` (`sandbox`|`production`; default `sandbox`); `SERPAPI_KEY` (busca de produto).
- **`.env.example`,** `.gitignore .env*`, electron-builder exclui `.env`, README. **Em produção
  empacotada:** `.env` em `userData`. **`MELHOR_ENVIO_ENV` não é validado no boot**, só na chamada.
- **Validação defesa-em-profundidade:** main revalida tudo (`unknown`); preload revalida saída;
  SQL parametrizado; sem `any`. **Renderer não tem autorização adicional:** qualquer código no
  renderer pode invocar `quotations:shipping`; **sem limite de chamadas** → risco de **custo/
  abuso da API**. **`quotations:create` não exige que `shipping_cost` venha de `quotations:shipping`.**
- **CSP** impede renderer de chamar Melhor Envio direto; tudo via main. **sandbox vs production**
  explícito. **Mensagens de erro não vazam token** (`sanitizeError` é usado na SerpApi, **não** no
  Melhor Envio; mas token não é incluído na mensagem).

### 8.14 Código-fonte da função (verbatim, referência rápida)

Ver **Apêndice A** (`src/main/services/melhor-envio.ts`, `src/main/ipc/quotations.ts`,
`src/shared/quotation.ts`, `005_quotations.sql`, `src/preload/index.ts`, `PartQuotationsTab.tsx`,
`ProjectExpensesTab.tsx`, `ProjectWorkspace.tsx`, `src/main/services/serpapi.ts`, etc.). Trecho
central (`melhor-envio.ts`):

```ts
export async function calculateShippingRates(input: ShippingRequest): Promise<ShippingOption[]> {
  const token = process.env.MELHOR_ENVIO_TOKEN?.trim()
  if (!token) throw new Error('Configure MELHOR_ENVIO_TOKEN no arquivo .env para calcular o frete.')
  const environment = process.env.MELHOR_ENVIO_ENV?.trim() || 'sandbox'
  const baseUrl =
    environment === 'production'
      ? 'https://www.melhorenvio.com.br/api/v2'
      : environment === 'sandbox'
        ? 'https://sandbox.melhorenvio.com.br/api/v2'
        : null
  if (!baseUrl) throw new Error('MELHOR_ENVIO_ENV deve ser "sandbox" ou "production".')
  try {
    const response = await axios.post<unknown>(
      `${baseUrl}/me/shipment/calculate`,
      {
        from: { postal_code: normalizeCep(input.origin_cep) },
        to: { postal_code: normalizeCep(input.delivery_cep) },
        products: [
          {
            id: 'quotation',
            width: input.package_width_cm,
            height: input.package_height_cm,
            length: input.package_length_cm,
            weight: input.package_weight_kg,
            insurance_value: input.product_price,
            quantity: 1
          }
        ]
      },
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'GestorDeProjetos/1.0'
        },
        timeout: 20000
      }
    )
    if (!Array.isArray(response.data))
      throw new Error('O Melhor Envio retornou uma resposta de frete inválida.')
    return response.data
      .map(toShippingOption)
      .filter((o): o is ShippingOption => o !== null)
      .sort((a, b) => a.price - b.price)
  } catch (error) {
    /* 401/403, 422, HTTP, rede; { cause } */ throw error
  }
}
```

---

## 9. Estado de saúde, alterações pendentes e observações

### 9.1 Verificações executadas

- `npm run typecheck` (`tsc --noEmit` node + web): **passou**.
- `npm run lint` (`eslint --cache .`): **passou**.
- **Sem testes**; nenhum `*.test.*`/`*.spec.*`; sem runner; `build` só typecheck + electron-vite.

### 9.2 Alterações **não commitadas** no `master` (relevantes para o frete)

`git status` + `git diff` (94 inserções, 11 remoções, 4 arquivos) + untracked `DELEGAR_IAS.md`:

1. **`src/renderer/src/components/ProjectWorkspace.tsx`** (+`ProjectExpenseInput`; `expenseDraft`
   state; `openExpenseDraft`; passa `onQuotationSaved`→`PartQuotationsTab`, `initialExpenseDraft`/
   `onExpenseDraftDismiss`→`ProjectExpensesTab`; botão "Salvar cotação e revisar em Despesas").
2. **`.../PartQuotationsTab.tsx`** (`onQuotationSaved` prop; `getToday`; `expenseDraft`;
   texto de frete/estimativa; `isQuotationDraft`; rótulo do botão; CSS classes).
3. **`.../ProjectExpensesTab.tsx`** (`initialExpenseDraft`, `onExpenseDraftDismiss`, `isQuotationDraft`;
   form pré-preenchido; `amount.toFixed(2)`; aviso; `resetForm`/`openEditForm` dismiss).
4. **`src/renderer/src/assets/main.css`** (`.quotation-shipping-disclaimer`, `.quotation-draft-notice`).
5. **`DELEGAR_IAS.md`** (untracked; guia de IAs; não afeta código).

> Commitar/formatar ou `git restore` conforme intenção; **não é seguro assumir** que `master` ==
> código em execução até reconstruir (`out/` pode estar defasado).

### 9.3 Inconsistências / dívidas técnicas relevantes

- **`AGENTS.md` diz Tailwind + shadcn/ui**; **não instalados**; CSS puro. **Roadmap** (Fases 3/4)
  não bate com o real (cotações+frete já existem; etapas burocráticas/agenda/PDF não).
- **`projects.status`:** schema default `'active'` vs app `Ativo/Pausado/Concluído`; sem `CHECK`;
  sem migração; UI mapeia aliases. **`status` de `quotations`** sempre `'quoted'`, sem `CHECK`.
- **Código morto:** `CollaboratorsPage`, `Versions`. **`projects:delete`, `collaborators:delete`,
  `project-expenses:delete`, `daily-activities:delete`, `meeting-reports:delete`,
  `project-documents:delete`, `collaborator-tasks:delete` inexistentes.**
- **`meeting-reports:update`/`daily-activities:update`/`project-expenses:update`/
  `collaborator-tasks:update` não re-checam `assertProjectExists`** (dependem da FK/PK na cláusula
  WHERE); **`quotations:delete`** só `id`+`project_id`.
- **`Versions`** não usado; **`CollaboratorsPage`** não roteada (`App` não expõe aba de
  colaboradores globais; colaboradores são geridos por projeto + `useCollaborators` na equipe).
- **Fase 1 "horas e pagamentos"**: `default_hourly_rate` existe, mas **não há** registro de horas
  nem cálculo de pagamento; `daily_activities` não tem `hours`.
- **Dinheiro em `REAL`** + arredondamento JS (sem centavos inteiros no schema).
- **`schema_migrations`** só `name`; sem `down`; sem `CHECK` extra; `updated_at` manual
  (`CURRENT_TIMESTAMP` nas escritas; `meeting_reports`/`daily_activities` atualizam `updated_at`).
- **CSP** restrita; `sandbox:false` no Electron (preload não-sandboxed; `contextIsolated` on).
- **Line endings CRLF/LF** no Windows; `.editorconfig` pede LF. **`.eslintcache`** gerado.
- **`opencode.json`** com placeholder `SUA_CHAVE_AQUI` (não segredo real, mas tracked).
- **`out/`** build gerado presente; `.gitignore` exclui.

### 9.4 Segurança / segredos (não incluídos no relatório)

- **`.env`** existe localmente com `SERPAPI_KEY`, `MELHOR_ENVIO_TOKEN`, `MELHOR_ENVIO_ENV`
  **definidos** (`MELHOR_ENVIO_TOKEN`/`SERPAPI_KEY` não-vazios); **valores NÃO lidos, NÃO impressos,
  NÃO incluídos.** `.env` é **ignorado pelo git** e **excluído do bundle**. Não compartilhar; se
  exposto, **revogar**.
- **`.codex_pessoal/auth.json`, `auth.json.lock`, `auth.lock`, `.lock`, scripts `apply_patch*.bat`**
  aparecem em `git ls-files` (**tracked!**) sob `.codex_pessoal/`. **Não foram lidos nem incluídos.**
  **Recomendação:** `git rm -r --cached .codex_pessoal`, adicionar `.codex_pessoal/` ao `.gitignore`,
  **revogar** qualquer credencial que esteja nesses arquivos, e limpar do histórico se necessário.
  `.codex_pessoal` é da **ferramenta de IA**, não do app. (Ver `COMANDOS.md`/`abrir-codex.ps1`.)
- **Token do Melhor Envio** só no main; **não** exposto ao renderer; **não** logado. `sanitizeError`
  oculta `api_key` na **SerpApi**; Melhor Envio não injeta token em mensagens.

---

## 10. Lacunas e riscos no cálculo de frete

**Funcional:** (1) sem cálculo próprio/fallback offline; (2) sem persistência da `ShippingOption`
escolhida; (3) sem reconciliação com frete real pago; (4) sem `origin_cep` persistido; (5) sem
pacote/weight/dimensions persistidos; (6) sempre `quantity:1`, **um pacote**; (7) sem múltiplos
itens/lotes; (8) sem `weight_kg`/dimensões por peça inferidos do produto; (9) sem peso cubado
próprio; (10) sem limites das transportadoras; (11) sem `insurance_value` ≠ `product_price`;
(12) sem taxas extra (ICMS/IOF/GRIS/TDA/COD/AR/"mao propria"/ad valorem); (13) sem retirada; (14)
sem logística reversa; (15) sem validação real de CEP; (16) sem inferência de `origin_cep`; (17)
sem frete em `project_expenses` automático; (18) sem tipo de despesa `freight`; (19) sem **Fase 4
PDF**; (20) sem `status` de cotação; (21) sem edição de cotação; (22) sem histórico de opções; (23)
sem moeda ≠ BRL; (24) sem frete quando não há produto SerpApi selecionado (sempre exige produto).
**Robustez:** (25) sem cache; (26) sem retry/backoff; (27) sem rate-limit/throttle/queue; (28)
sem proteção contra abuso/custo (renderer pode chamar a API à vontade); (29) sem idempotência; (30)
sem tratamento de respostas fora de ordem; (31) sem `AbortController`/cancelamento; (32) timeout
fixo 20s; (33) **`shipping_cost` não verificado** contra `quotations:shipping`; (34) preload
revalida só parcialmente; (35) `total_cost` recalculado no server mas **total exibido** no cliente
recalculado separadamente; (36) **consistência `quotations` + `project_expenses` não transacional**;
(37) sem migration/testes para frete; (38) dependência 100% do Melhor Envio + `MELHOR_ENVIO_ENV`
correto; (39) **sandbox vs production**; (40) `delivery_days` sem regra de "dias úteis".
**Dados:** `REAL` para dinheiro; arredondamento JS; `parseFiniteNumber` aceita strings; `custom_price`
prioritário; `delivery_range.max`; fallback `carrier`; etc.

---

## 11. Próximas etapas sugeridas (orientação)

> Mantendo as regras (`IPC-only`, `unknown`, sem `any`, PT-BR UI/EN code, `shipping_*`, sem
> quebrar `typecheck`/`lint`, sem testes existentes). **Ordem sugerida; confirmar prioridade.**

### 11.1 Estabilizar e testar o que já existe (baixo risco, alto valor)

1. **Commitar ou reverter** as 4 alterações não commitadas + `DELEGAR_IAS.md`; **reconstruir**
   (`npm run build`) para `out/` refletir `src/`; **rodar `npm run typecheck && npm run lint`.**
2. **Adicionar testes** (Vitest/Jest) especialmente para **frete**: `validateShippingRequest`
   (CEP, `NaN/Infinity`, `<=0`, `product_price=0`, hífen, strings), `toShippingOption`
   (`custom_price`, `price`, `delivery_time`, `delivery_range`, ordenação, descarte, `carrier`
   fallback, `delivery_days=null`), `normalizeCep`, `roundCurrency`, `calculateShippingRates`
   (mock axios; token ausente; `MELHOR_ENVIO_ENV` inválido; 401/403; 422; rede; resposta não-array;
   `cause`; timeout; `insurance_value`; corpo enviado), preload `isShippingOption`, fluxo
   `PartQuotationsTab` (render/interação), `quotations:create` (`total_cost`, `shipping_cost`,
   `delivery_cep`, HTTPS, projeto inexistente), transação com despesa.
3. **Resolver dívidas** (§9.3): Tailwind/shadcn doc; `projects.status` migration + `CHECK`;
   `quotations.status` `CHECK`; código morto; `assertProjectExists`; `printWidth`; CRLF; `AGENTS.md`.
4. **Segurança** (§9.4): `.codex_pessoal`, `opencode.json`, `.env`, `sandbox:false`, CSP, etc.

### 11.2 Evoluir a função de frete (feature work)

5. **Extrair módulo de domínio de frete** (ex.: `src/main/services/shipping.ts` ou
   `src/shared/shipping.ts`) com `ShippingRequest`, `ShippingOption`, validação, normalização,
   `roundCurrency`, `totalCost`, mapeamento, **interface `ShippingProvider`** (Melhor Envio agora;
   fallback/outros depois); manter IPC fino. **Não reimplementar tabela de frete** sem requisito.
6. **Persistir a opção de frete escolhida** em `quotations` (ex.: `origin_cep`, `service_id`,
   `service_name`, `carrier`, `delivery_days`, `insurance_value`, `package_*`, `freight_total`,
   `quoted_at`, `source`, `environment`, `shipping_provider`) via **migração 006**; guardar
   `delivery_range`/`custom_price`?; persistir `origin_cep`; permitir **re-cotação**.
7. **Frete → despesas atomicamente:** transação `quotations` + `project_expenses`; novo
   `expense_type='freight'` (migração + `CHECK` + UI + preload); opção de **registrar frete como
   despesa separada** vs `total_cost`; não duplicar; auditar. (Hoje só rascunho manual.)
8. **Fluxo de compra completo (Melhor Envio):** `calculate` → `create cart` → `checkout` →
   **etiqueta** → **rastreio**; considerar `/me/shipment/...`; status; webhook; **Fase 3/4**.
9. **Robustez:** cache curto por `(origin,dest,package,price,provider,env,token?)`; **retry**
   com backoff; **throttle**/queue; `AbortController`; `rate limiting` por usuário; **validar**
   `MELHOR_ENVIO_ENV` no boot; **circuit breaker**; logs sanitizados; `cause`.
10. **Múltiplos itens/pacotes:** `products[]`, `quantity`, agrupar em N pacotes; **peso cubado**;
    `insurance_value` total; `product_price` real (não SerpApi quando incerto); permitir **frete
    manual**; permitir **frete sem produto SerpApi**; **CEP de origem** padrão (config/usuário/
    colaborador/loja) + validar base postal; **CEP destino** auto-completar; suportar **UF**;
    **mínimos das transportadoras**; **carrier services**; **dias úteis**.
11. **Validação server-side do `shipping_cost`:** re-chamar `calculateShippingRates` no
    `quotations:create` ou persistir token/origin/pacote e verificar; **não confiar** no renderer;
    proteger custo da API.
12. **Relatórios/totais:** somar `shipping_cost`/`total_cost`; **Fase 4 PDF**; exportar; `status`;
    `projects` delete; `quotations` edit; `expense` delete; `undo`.
13. **i18n/moeda:** revisar `Intl` `pt-BR`/BRL; moeda; `REAL`→centavos `INTEGER`.
14. **Docs:** corrigir `AGENTS.md`; documentar contrato `ShippingRequest/Option`, env, sandbox,
    erros, limites, persistência, segurança; ADR.

### 11.3 O que **não** fazer sem decisão

- Não trocar Melhor Envio por cálculo manual sem requisito; não expor token no renderer; não
  remover validação `unknown`; não usar `any`; não acessar SQLite no renderer; não perder
  PT-BR/EN; não quebrar contratos IPC; não persistir `shipping_cost` sem reconciliar; não
  assumir sandbox=produção; não versionar `.env`/segredos.

---

## 12. Perguntas sugeridas para a IA externa (DeepSeek)

Envie este relatório + (opcional) diffs + peça orientação. Perguntas úteis:

1. Considerando `calculateShippingRates` + `quotations:shipping` + `PartQuotationsTab`, **qual é a
   próxima etapa mais valiosa e menos arriscada** para evoluir o **cálculo de frete**?
2. Como **modelar e persistir** a opção de frete escolhida (schema/migração, tipos, IPC, preload,
   renderer) mantendo compatibilidade e regras do projeto?
3. Como **integrar frete com `project_expenses`** atomicamente e sem duplicação? Qual `expense_type`?
4. Como **reduzir risco de custo/abuso** da API Melhor Envio (cache, throttle, retry, rate-limit,
   validação server-side do `shipping_cost`)?
5. Como tratar **múltiplos itens/embalagens/peso cubado/seguro/taxas** sem quebrar o contrato atual?
6. Como **testar** o frete (unit + integração + IPC + UI) dado que não há testes hoje?
7. Como tratar **sandbox vs production**, **token**, **`MELHOR_ENVIO_ENV`**, erros, `cause`, UX PT-BR?
8. Como evoluir para **etiqueta/rastreio (Fase 3/4)** e **relatórios PDF** incluindo frete?
9. Quais **inconsistências** devem ser corrigidas antes (schema `status`, `REAL` vs centavos,
   preload parcial, `AGENTS.md`, segurança `.codex_pessoal`, etc.)?
10. Plano **incremental** (PRs pequenos) com critérios de aceite e `typecheck`/`lint`/testes.

---

## Apêndice A — Código-fonte completo (verbatim)

> Gerado a partir do disco. **Exclui** `.env`, `.codex_pessoal/**`, `node_modules`, `.git`, `out`,
> `package-lock.json`, binários, `.eslintcache`, `opencode.json`, `resources/`, `build/` (exceto
> `entitlements.mac.plist`). Ver [Apêndice B](#apêndice-b--exclusões-e-o-que-não-foi-lido).
> **Nenhum segredo.** Cada bloco: caminho + conteúdo integral.

### `.editorconfig`

```text
root = true

[*]
charset = utf-8
indent_style = space
indent_size = 2
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
```

### `.env.example`

```text
SERPAPI_KEY=
MELHOR_ENVIO_TOKEN=
MELHOR_ENVIO_ENV=sandbox
```

### `.gitignore`

```text
node_modules
dist
out
.DS_Store
.eslintcache
*.log*
.env
.env.*
!.env.example
```

### `.prettierignore`

```text
out
dist
pnpm-lock.yaml
LICENSE.md
tsconfig.json
tsconfig.*.json
```

### `.prettierrc.yaml`

```yaml
singleQuote: true
semi: false
printWidth: 100
trailingComma: none
```

### `.vscode/extensions.json`

```json
{
  "recommendations": ["dbaeumer.vscode-eslint"]
}
```

### `.vscode/launch.json`

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Debug Main Process",
      "type": "node",
      "request": "launch",
      "cwd": "${workspaceRoot}",
      "runtimeExecutable": "${workspaceRoot}/node_modules/.bin/electron-vite",
      "windows": {
        "runtimeExecutable": "${workspaceRoot}/node_modules/.bin/electron-vite.cmd"
      },
      "runtimeArgs": ["--sourcemap"],
      "env": {
        "REMOTE_DEBUGGING_PORT": "9222"
      }
    },
    {
      "name": "Debug Renderer Process",
      "port": 9222,
      "request": "attach",
      "type": "chrome",
      "webRoot": "${workspaceFolder}/src/renderer",
      "timeout": 60000,
      "presentation": {
        "hidden": true
      }
    }
  ],
  "compounds": [
    {
      "name": "Debug All",
      "configurations": ["Debug Main Process", "Debug Renderer Process"],
      "presentation": {
        "order": 1
      }
    }
  ]
}
```

### `.vscode/settings.json`

```json
{
  "[typescript]": {
    "editor.defaultFormatter": "esbenp.prettier-vscode"
  },
  "[javascript]": {
    "editor.defaultFormatter": "esbenp.prettier-vscode"
  },
  "[json]": {
    "editor.defaultFormatter": "esbenp.prettier-vscode"
  }
}
```

### `abrir-codex.ps1`

```powershell
$env:CODEX_HOME="C:\Users\Dev modo corre 1\Documents\Gerenciador_de_Projetos\.codex_pessoal"
codex
```

### `AGENTS.md`

```md
# Gestor de Projetos (Desktop App)

## Stack

- Electron + React + TypeScript (strict)
- SQLite via better-sqlite3
- Tailwind CSS + shadcn/ui
- electron-vite

## Regras de Desenvolvimento

- Código, variáveis e comentários: inglês.
- UI e mensagens ao usuário: português do Brasil.
- Nomes de tabelas/colunas do banco: inglês, snake_case.
- Toda comunicação com o banco de dados deve passar por IPC. O renderer NUNCA acessa o SQLite diretamente.
- Nunca use o tipo `any` no TypeScript. Prefira `unknown` + validação.

## Estrutura de Pastas

- src/main/ → processo principal (Electron, banco de dados, IPC)
- src/preload/ → bridge segura
- src/renderer/ → React (UI)
- src/shared/ → tipos TS compartilhados entre main e renderer

## Fases do Projeto (Roadmap)

- Fase 0: Estrutura base, banco SQLite conectado e CRUD de Projetos.
- Fase 1: Colaboradores e Atividades (horas e pagamentos).
- Fase 2: Despesas mensais e Documentos.
- Fase 3: Links de pesquisa, Etapas burocráticas e Agenda.
- Fase 4: Relatórios em PDF.
```

### `build/entitlements.mac.plist`

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>com.apple.security.cs.allow-jit</key>
    <true/>
    <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
    <true/>
    <key>com.apple.security.cs.allow-dyld-environment-variables</key>
    <true/>
  </dict>
</plist>
```

### `COMANDOS.md`

````md
# 🛠️ Guia de Comandos - Gestor de Projetos

Este documento contém os comandos essenciais para o desenvolvimento diário do projeto.

## 1. Rodar o Programa (Desenvolvimento)

Sempre que quiser abrir a janela do aplicativo para testar as mudanças:

```bash
npm run dev

# 1. Ver quais arquivos foram modificados (opcional, mas útil)
git status

# 2. Adicionar todas as mudanças
git add .

# 3. Criar o ponto de restauração com uma mensagem
git commit -m "feat: descreva aqui o que foi feito"

# 4. Enviar para o repositório no GitHub
git push

# 5. Se uma IA estragar o código e você quiser voltar ao último commit salvo, rode:
git restore .

# 6. Se a IA disser que precisa de uma biblioteca nova:
npm install nome-da-biblioteca

# Abrir o OpenCode:
opencode

# Abrir o Codex (com conta pessoal isolada):
# 1. Configura a pasta isolada (necessário se fechar o terminal)
$env:CODEX_HOME="C:\Users\Dev modo corre 1\Documents\Gerenciador_de_Projetos\.codex_pessoal"

# 2. Abre o Codex
codex

# Checar erros de código (Lint):
npm run lint

# Gerar o instalador final do Windows:
npm run build
```
````

### `DELEGAR_IAS.md`

```md
Como você tem várias IAs, aqui está a melhor forma de usar cada uma agora:

Copilot / Codex (na barra lateral): São os melhores para criar a interface (React) e a lógica do banco de dados de forma integrada. Use um deles agora.

OpenCode (no terminal): Deixe ele de lado por um momento. Você usará ele quando precisar que a IA rode comandos no terminal (ex: "rode os testes e corrija os erros").

Antigravity / Windsurf: São ótimos se você quiser editar o código manualmente e ter o "autocomplete" inteligente.
```

### `electron.vite.config.ts`

```ts
import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react()]
  }
})
```

### `electron-builder.yml`

```yaml
appId: com.electron.app
productName: gestor-projetos
directories:
  buildResources: build
files:
  - '!**/.vscode/*'
  - '!src/*'
  - '!electron.vite.config.{js,ts,mjs,cjs}'
  - '!{.eslintcache,eslint.config.mjs,.prettierignore,.prettierrc.yaml,dev-app-update.yml,CHANGELOG.md,README.md}'
  - '!{.env,.env.*,.npmrc,pnpm-lock.yaml}'
  - '!{tsconfig.json,tsconfig.node.json,tsconfig.web.json}'
asarUnpack:
  - resources/**
win:
  executableName: gestor-projetos
nsis:
  artifactName: ${name}-${version}-setup.${ext}
  shortcutName: ${productName}
  uninstallDisplayName: ${productName}
  createDesktopShortcut: always
mac:
  entitlementsInherit: build/entitlements.mac.plist
  extendInfo:
    - NSCameraUsageDescription: Application requests access to the device's camera.
    - NSMicrophoneUsageDescription: Application requests access to the device's microphone.
    - NSDocumentsFolderUsageDescription: Application requests access to the user's Documents folder.
    - NSDownloadsFolderUsageDescription: Application requests access to the user's Downloads folder.
  notarize: false
dmg:
  artifactName: ${name}-${version}.${ext}
linux:
  target:
    - AppImage
    - snap
    - deb
  maintainer: electronjs.org
  category: Utility
appImage:
  artifactName: ${name}-${version}.${ext}
npmRebuild: false
publish:
  provider: generic
  url: https://example.com/auto-updates
```

### `eslint.config.mjs`

```js
import { defineConfig } from 'eslint/config'
import tseslint from '@electron-toolkit/eslint-config-ts'
import eslintConfigPrettier from '@electron-toolkit/eslint-config-prettier'
import eslintPluginReact from 'eslint-plugin-react'
import eslintPluginReactHooks from 'eslint-plugin-react-hooks'
import eslintPluginReactRefresh from 'eslint-plugin-react-refresh'

export default defineConfig(
  { ignores: ['**/node_modules', '**/dist', '**/out'] },
  tseslint.configs.recommended,
  eslintPluginReact.configs.flat.recommended,
  eslintPluginReact.configs.flat['jsx-runtime'],
  {
    settings: {
      react: {
        version: 'detect'
      }
    }
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': eslintPluginReactHooks,
      'react-refresh': eslintPluginReactRefresh
    },
    rules: {
      ...eslintPluginReactHooks.configs.recommended.rules,
      ...eslintPluginReactRefresh.configs.vite.rules
    }
  },
  eslintConfigPrettier
)
```

### `package.json`

```json
{
  "name": "gestor-projetos",
  "version": "1.0.0",
  "description": "An Electron application with React and TypeScript",
  "main": "./out/main/index.js",
  "author": "example.com",
  "homepage": "https://electron-vite.org",
  "scripts": {
    "format": "prettier --write .",
    "lint": "eslint --cache .",
    "typecheck:node": "tsc --noEmit -p tsconfig.node.json --composite false",
    "typecheck:web": "tsc --noEmit -p tsconfig.web.json --composite false",
    "typecheck": "npm run typecheck:node && npm run typecheck:web",
    "start": "electron-vite preview",
    "dev": "electron-vite dev",
    "build": "npm run typecheck && electron-vite build",
    "postinstall": "install-electron && electron-builder install-app-deps",
    "build:unpack": "npm run build && electron-builder --dir",
    "build:win": "npm run build && electron-builder --win",
    "build:mac": "electron-vite build && electron-builder --mac",
    "build:linux": "electron-vite build && electron-builder --linux"
  },
  "dependencies": {
    "@electron-toolkit/preload": "^3.0.2",
    "@electron-toolkit/utils": "^4.0.0",
    "axios": "^1.22.0",
    "better-sqlite3": "^13.2.0",
    "dotenv": "^18.0.10"
  },
  "devDependencies": {
    "@electron-toolkit/eslint-config-prettier": "^3.0.1",
    "@electron-toolkit/eslint-config-ts": "^4.0.0",
    "@electron-toolkit/tsconfig": "^2.0.0",
    "@types/better-sqlite3": "^9.6.0",
    "@types/node": "^24.19.2",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.1.2",
    "electron": "^44.7.2",
    "electron-builder": "^26.15.3",
    "electron-vite": "^6.0.0",
    "eslint": "^9.39.5",
    "eslint-plugin-react": "^7.37.5",
    "eslint-plugin-react-hooks": "^7.1.1",
    "eslint-plugin-react-refresh": "^0.5.7",
    "prettier": "^3.9.10",
    "react": "^19.3.0",
    "react-dom": "^19.3.0",
    "typescript": "^5.9.3",
    "vite": "^8.3.4"
  }
}
```

### `README.md`

````md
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
`SERPAPI_KEY` e `MELHOR_ENVIO_TOKEN` com credenciais válidas. A cotação usa o ambiente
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
````

### `src/main/db/database.ts`

```ts
/// <reference types="vite/client" />

import { app } from 'electron'
import Database from 'better-sqlite3'
import { join } from 'node:path'
import initialMigration from './migrations/001_init.sql?raw'
import collaboratorsMigration from './migrations/002_collaborators.sql?raw'
import projectWorkspaceMigration from './migrations/003_project_workspace.sql?raw'
import collaboratorTasksMigration from './migrations/004_collaborator_tasks.sql?raw'
import quotationsMigration from './migrations/005_quotations.sql?raw'

const migrations = [
  { name: '001_init.sql', sql: initialMigration },
  { name: '002_collaborators.sql', sql: collaboratorsMigration },
  { name: '003_project_workspace.sql', sql: projectWorkspaceMigration },
  { name: '004_collaborator_tasks.sql', sql: collaboratorTasksMigration },
  { name: '005_quotations.sql', sql: quotationsMigration }
]

export function initializeDatabase(): Database.Database {
  const database = new Database(join(app.getPath('userData'), 'gestor.db'))

  try {
    database.pragma('foreign_keys = ON')
    database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `)

    const findMigration = database.prepare<[string], { name: string }>(
      'SELECT name FROM schema_migrations WHERE name = ?'
    )
    const recordMigration = database.prepare<[string]>(
      'INSERT INTO schema_migrations (name) VALUES (?)'
    )

    for (const migration of migrations) {
      if (findMigration.get(migration.name)) continue

      database.transaction(() => {
        database.exec(migration.sql)
        recordMigration.run(migration.name)
      })()
    }

    return database
  } catch (error) {
    database.close()
    throw error
  }
}
```

### `src/main/db/migrations/001_init.sql`

```sql
CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
```

### `src/main/db/migrations/002_collaborators.sql`

```sql
CREATE TABLE collaborators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  default_hourly_rate REAL NOT NULL DEFAULT 0 CHECK (default_hourly_rate >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1))
);
```

### `src/main/db/migrations/003_project_workspace.sql`

```sql
CREATE TABLE project_collaborators (
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER NOT NULL REFERENCES collaborators(id) ON DELETE CASCADE,
  assigned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, collaborator_id)
);

CREATE TABLE meeting_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  meeting_date TEXT NOT NULL,
  title TEXT NOT NULL,
  report TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE daily_activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  activity_date TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE project_documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER REFERENCES collaborators(id) ON DELETE SET NULL,
  daily_activity_id INTEGER REFERENCES daily_activities(id) ON DELETE SET NULL,
  original_name TEXT NOT NULL,
  storage_path TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  file_size INTEGER NOT NULL CHECK (file_size >= 0),
  uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE project_expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  expense_date TEXT NOT NULL,
  expense_type TEXT NOT NULL CHECK (expense_type IN ('supply', 'third_party')),
  description TEXT NOT NULL,
  justification TEXT NOT NULL,
  amount REAL NOT NULL CHECK (amount >= 0),
  third_party_name TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_project_collaborators_collaborator
  ON project_collaborators (collaborator_id);
CREATE INDEX idx_meeting_reports_project_date
  ON meeting_reports (project_id, meeting_date DESC);
CREATE INDEX idx_daily_activities_project_date
  ON daily_activities (project_id, activity_date DESC);
CREATE INDEX idx_daily_activities_collaborator
  ON daily_activities (collaborator_id);
CREATE INDEX idx_project_documents_project
  ON project_documents (project_id, uploaded_at DESC);
CREATE INDEX idx_project_expenses_project_date
  ON project_expenses (project_id, expense_date DESC);
```

### `src/main/db/migrations/004_collaborator_tasks.sql`

```sql
CREATE TABLE collaborator_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  collaborator_id INTEGER NOT NULL REFERENCES collaborators(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_collaborator_tasks_project_assignee_due
  ON collaborator_tasks (project_id, collaborator_id, due_date, id);
```

### `src/main/db/migrations/005_quotations.sql`

```sql
CREATE TABLE quotations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  product_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  product_price REAL NOT NULL CHECK (product_price >= 0),
  shipping_cost REAL NOT NULL CHECK (shipping_cost >= 0),
  total_cost REAL NOT NULL CHECK (total_cost >= 0),
  delivery_cep TEXT NOT NULL,
  url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'quoted',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_quotations_project_created
  ON quotations (project_id, created_at DESC);
```

### `src/main/index.ts`

```ts
import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import dotenv from 'dotenv'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { initializeDatabase } from './db/database'
import { registerCollaboratorsHandlers } from './ipc/collaborators'
import { registerProjectDocumentHandlers } from './ipc/project-documents'
import { registerProjectWorkspaceHandlers } from './ipc/project-workspace'
import { registerProjectsHandlers } from './ipc/projects'
import { registerQuotationsHandlers } from './ipc/quotations'

function createWindow(): void {
  // Create the browser window.
  const mainWindow = new BrowserWindow({
    width: 900,
    height: 670,
    show: false,
    autoHideMenuBar: true,
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// This method will be called when Electron has finished
// initialization and is ready to create browser windows.
// Some APIs can only be used after this event occurs.
app.whenReady().then(() => {
  const envPath = app.isPackaged
    ? join(app.getPath('userData'), '.env')
    : join(app.getAppPath(), '.env')
  dotenv.config({ path: envPath })

  // Set app user model id for windows
  electronApp.setAppUserModelId('com.electron')

  // Default open or close DevTools by F12 in development
  // and ignore CommandOrControl + R in production.
  // see https://github.com/alex8088/electron-toolkit/tree/master/packages/utils
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const database = initializeDatabase()
  registerProjectsHandlers(database)
  registerCollaboratorsHandlers(database)
  registerProjectWorkspaceHandlers(database)
  registerProjectDocumentHandlers(database)
  registerQuotationsHandlers(database)
  app.on('before-quit', () => database.close())

  // IPC test
  ipcMain.on('ping', () => console.log('pong'))

  createWindow()

  app.on('activate', function () {
    // On macOS it's common to re-create a window in the app when the
    // dock icon is clicked and there are no other windows open.
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

// In this file you can include the rest of your app's specific main process
// code. You can also put them in separate files and require them here.
```

### `src/main/ipc/collaborators.ts`

```ts
import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../shared/collaborator'

interface CollaboratorRow {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: number
}

export function registerCollaboratorsHandlers(database: Database.Database): void {
  ipcMain.handle('collaborators:list', (): Collaborator[] =>
    database
      .prepare<[], CollaboratorRow>(
        `SELECT id, name, email, role, default_hourly_rate, is_active
         FROM collaborators
         ORDER BY name COLLATE NOCASE ASC, id ASC`
      )
      .all()
      .map(toCollaborator)
  )

  ipcMain.handle('collaborators:create', (_event, input: unknown): Collaborator =>
    createCollaboratorRecord(database, input)
  )

  ipcMain.handle('collaborators:update', (_event, input: unknown): Collaborator => {
    if (!isUpdateCollaboratorInput(input)) {
      throw new Error('Os dados do colaborador são inválidos.')
    }

    const validatedInput = validateCollaboratorInput(input)
    const result = database
      .prepare<[string, string, string, number, number, number]>(
        `UPDATE collaborators
           SET name = ?, email = ?, role = ?, default_hourly_rate = ?, is_active = ?
           WHERE id = ?`
      )
      .run(
        validatedInput.name,
        validatedInput.email,
        validatedInput.role,
        validatedInput.default_hourly_rate,
        validatedInput.is_active ? 1 : 0,
        input.id
      )

    if (result.changes === 0) {
      throw new Error('O colaborador não foi encontrado.')
    }

    return getCollaborator(database, input.id)
  })
}

export function createCollaboratorRecord(
  database: Database.Database,
  input: unknown
): Collaborator {
  if (!isCreateCollaboratorInput(input)) {
    throw new Error('Os dados do colaborador são inválidos.')
  }

  const validatedInput = validateCollaboratorInput(input)
  const result = database
    .prepare<[string, string, string, number, number]>(
      `INSERT INTO collaborators (name, email, role, default_hourly_rate, is_active)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(
      validatedInput.name,
      validatedInput.email,
      validatedInput.role,
      validatedInput.default_hourly_rate,
      validatedInput.is_active ? 1 : 0
    )
  const collaboratorId = Number(result.lastInsertRowid)

  if (!Number.isSafeInteger(collaboratorId) || collaboratorId < 1) {
    throw new Error('Não foi possível identificar o colaborador criado.')
  }

  return getCollaborator(database, collaboratorId)
}

function isCreateCollaboratorInput(value: unknown): value is CreateCollaboratorInput {
  if (typeof value !== 'object' || value === null) return false

  const input = value as Record<string, unknown>
  return (
    typeof input.name === 'string' &&
    typeof input.email === 'string' &&
    typeof input.role === 'string' &&
    typeof input.default_hourly_rate === 'number' &&
    Number.isFinite(input.default_hourly_rate) &&
    input.default_hourly_rate >= 0 &&
    typeof input.is_active === 'boolean'
  )
}

function isUpdateCollaboratorInput(value: unknown): value is UpdateCollaboratorInput {
  if (typeof value !== 'object' || value === null) return false

  const input = value as Record<string, unknown>
  return (
    typeof input.id === 'number' &&
    Number.isSafeInteger(input.id) &&
    input.id > 0 &&
    isCreateCollaboratorInput(value)
  )
}

function validateCollaboratorInput(input: CreateCollaboratorInput): CreateCollaboratorInput {
  const validatedInput = {
    ...input,
    name: input.name.trim(),
    email: input.email.trim(),
    role: input.role.trim()
  }

  if (!validatedInput.name) throw new Error('Informe o nome do colaborador.')
  if (!validatedInput.email) throw new Error('Informe o e-mail do colaborador.')
  if (!validatedInput.role) throw new Error('Informe a função do colaborador.')

  return validatedInput
}

function getCollaborator(database: Database.Database, collaboratorId: number): Collaborator {
  const collaborator = database
    .prepare<[number], CollaboratorRow>(
      `SELECT id, name, email, role, default_hourly_rate, is_active
       FROM collaborators
       WHERE id = ?`
    )
    .get(collaboratorId)

  if (!collaborator) {
    throw new Error('Não foi possível recuperar o colaborador.')
  }

  return toCollaborator(collaborator)
}

function toCollaborator(row: CollaboratorRow): Collaborator {
  return {
    ...row,
    is_active: row.is_active === 1
  }
}
```

### `src/main/ipc/project-documents.ts`

```ts
import { app, dialog, ipcMain, shell } from 'electron'
import type Database from 'better-sqlite3'
import { copyFile, mkdir, stat, unlink } from 'node:fs/promises'
import { basename, extname, join, relative, resolve, sep } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { ProjectDocument, UploadProjectDocumentInput } from '../../shared/project-workspace'

interface ProjectDocumentRow extends ProjectDocument {
  storage_path: string
}

interface ProjectDocumentListRow extends ProjectDocument {
  collaborator_name: string | null
}

export function registerProjectDocumentHandlers(database: Database.Database): void {
  ipcMain.handle('project-documents:list', (_event, projectId: unknown): ProjectDocument[] => {
    if (!isPositiveId(projectId)) {
      throw new Error('O identificador do projeto é inválido.')
    }

    return database
      .prepare<[number], ProjectDocumentListRow>(
        `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
                d.daily_activity_id, d.original_name, d.mime_type, d.file_size, d.uploaded_at
         FROM project_documents d
         LEFT JOIN collaborators c ON c.id = d.collaborator_id
         WHERE d.project_id = ?
         ORDER BY d.uploaded_at DESC, d.id DESC`
      )
      .all(projectId)
  })

  ipcMain.handle(
    'project-documents:upload',
    async (_event, value: unknown): Promise<ProjectDocument | null> => {
      if (!isUploadProjectDocumentInput(value)) {
        throw new Error('Os dados do documento são inválidos.')
      }

      const relatedCollaboratorId = validateDocumentRelations(database, value)
      const result = await dialog.showOpenDialog({
        properties: ['openFile'],
        title: 'Selecionar documento do projeto'
      })

      if (result.canceled || result.filePaths.length === 0) return null

      const sourcePath = result.filePaths[0]
      const sourceStats = await stat(sourcePath)
      if (!sourceStats.isFile()) {
        throw new Error('O item selecionado não é um arquivo.')
      }

      const userDataPath = app.getPath('userData')
      const projectDirectory = join(userDataPath, 'project-documents', String(value.project_id))
      const originalName = basename(sourcePath)
      const fileExtension = extname(originalName).toLowerCase()
      const storagePath = join(
        'project-documents',
        String(value.project_id),
        `${randomUUID()}${fileExtension}`
      )
      const destinationPath = resolve(userDataPath, storagePath)

      await mkdir(projectDirectory, { recursive: true })
      await copyFile(sourcePath, destinationPath)

      try {
        const insertResult = database
          .prepare<[number, number | null, number | null, string, string, string, number]>(
            `INSERT INTO project_documents
               (project_id, collaborator_id, daily_activity_id, original_name,
                storage_path, mime_type, file_size)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            value.project_id,
            relatedCollaboratorId,
            value.daily_activity_id,
            originalName,
            storagePath,
            getMimeType(fileExtension),
            sourceStats.size
          )

        return getProjectDocument(database, Number(insertResult.lastInsertRowid))
      } catch (cause) {
        try {
          await unlink(destinationPath)
        } catch (cleanupCause) {
          throw new Error(
            `Não foi possível registrar o documento (${getErrorMessage(cause)}) nem remover a cópia temporária (${getErrorMessage(cleanupCause)}).`,
            { cause: cleanupCause }
          )
        }
        throw cause
      }
    }
  )

  ipcMain.handle('project-documents:open', async (_event, documentId: unknown): Promise<void> => {
    if (!isPositiveId(documentId)) {
      throw new Error('O identificador do documento é inválido.')
    }

    const document = database
      .prepare<[number], ProjectDocumentRow>(
        `SELECT id, project_id, collaborator_id, daily_activity_id,
                original_name, storage_path, mime_type, file_size, uploaded_at
         FROM project_documents WHERE id = ?`
      )
      .get(documentId)

    if (!document) throw new Error('O documento não foi encontrado.')

    const userDataPath = app.getPath('userData')
    const storageRoot = resolve(userDataPath, 'project-documents')
    const filePath = resolve(userDataPath, document.storage_path)
    const pathFromStorageRoot = relative(storageRoot, filePath)

    if (
      pathFromStorageRoot === '' ||
      pathFromStorageRoot.startsWith(`..${sep}`) ||
      pathFromStorageRoot === '..' ||
      resolve(filePath) !== filePath
    ) {
      throw new Error('O caminho salvo para o documento não é válido.')
    }

    const openError = await shell.openPath(filePath)
    if (openError) throw new Error(`Não foi possível abrir o documento: ${openError}`)
  })
}

function isUploadProjectDocumentInput(value: unknown): value is UploadProjectDocumentInput {
  if (typeof value !== 'object' || value === null) return false

  const input = value as Record<string, unknown>
  return (
    isPositiveId(input.project_id) &&
    (input.collaborator_id === null || isPositiveId(input.collaborator_id)) &&
    (input.daily_activity_id === null || isPositiveId(input.daily_activity_id))
  )
}

function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function validateDocumentRelations(
  database: Database.Database,
  input: UploadProjectDocumentInput
): number | null {
  const project = database
    .prepare<[number], { id: number }>('SELECT id FROM projects WHERE id = ?')
    .get(input.project_id)
  if (!project) throw new Error('O projeto não foi encontrado.')

  if (input.collaborator_id !== null) {
    const assignment = database
      .prepare<[number, number], { collaborator_id: number }>(
        `SELECT collaborator_id FROM project_collaborators
         WHERE project_id = ? AND collaborator_id = ?`
      )
      .get(input.project_id, input.collaborator_id)
    if (!assignment) throw new Error('Associe o colaborador ao projeto antes de enviar documentos.')
  }

  if (input.daily_activity_id === null) return input.collaborator_id

  const activity = database
    .prepare<[number, number], { collaborator_id: number | null }>(
      `SELECT collaborator_id FROM daily_activities
       WHERE id = ? AND project_id = ?`
    )
    .get(input.daily_activity_id, input.project_id)
  if (!activity) throw new Error('O registro diário não pertence a este projeto.')
  if (
    activity.collaborator_id !== null &&
    input.collaborator_id !== null &&
    activity.collaborator_id !== input.collaborator_id
  ) {
    throw new Error('O colaborador selecionado não corresponde ao registro diário.')
  }

  const collaboratorId = input.collaborator_id ?? activity.collaborator_id
  if (collaboratorId !== null) {
    const assignment = database
      .prepare<[number, number], { collaborator_id: number }>(
        `SELECT collaborator_id FROM project_collaborators
         WHERE project_id = ? AND collaborator_id = ?`
      )
      .get(input.project_id, collaboratorId)
    if (!assignment) throw new Error('O colaborador do registro não está associado ao projeto.')
  }

  return collaboratorId
}

function getProjectDocument(database: Database.Database, documentId: number): ProjectDocument {
  const document = database
    .prepare<[number], ProjectDocument>(
      `SELECT d.id, d.project_id, d.collaborator_id, c.name AS collaborator_name,
              d.daily_activity_id, d.original_name, d.mime_type, d.file_size, d.uploaded_at
       FROM project_documents d
       LEFT JOIN collaborators c ON c.id = d.collaborator_id
       WHERE d.id = ?`
    )
    .get(documentId)
  if (!document) throw new Error('Não foi possível recuperar os metadados do documento.')
  return document
}

function getMimeType(extension: string): string {
  const types: Record<string, string> = {
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.txt': 'text/plain'
  }
  return types[extension] ?? 'application/octet-stream'
}

function getErrorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'erro desconhecido'
}
```

### `src/main/ipc/projects.ts`

```ts
import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type {
  CreateProjectInput,
  Project,
  ProjectStatus,
  UpdateProjectInput
} from '../../shared/project'

export function registerProjectsHandlers(database: Database.Database): void {
  ipcMain.handle('projects:list', (): Project[] =>
    database
      .prepare<[], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         ORDER BY created_at DESC, id DESC`
      )
      .all()
  )

  ipcMain.handle('projects:create', (_event, input: unknown): Project => {
    if (!isCreateProjectInput(input)) {
      throw new Error('Os dados do projeto são inválidos.')
    }

    const name = input.name.trim()
    if (name.length === 0) {
      throw new Error('Informe o nome do projeto.')
    }

    const result = database
      .prepare<[string, string, ProjectStatus]>(
        `INSERT INTO projects (name, description, status)
         VALUES (?, ?, ?)`
      )
      .run(name, input.description.trim(), input.status)
    const projectId = Number(result.lastInsertRowid)

    if (!Number.isSafeInteger(projectId)) {
      throw new Error('Não foi possível identificar o projeto criado.')
    }

    const project = database
      .prepare<[number], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         WHERE id = ?`
      )
      .get(projectId)

    if (!project) {
      throw new Error('O projeto foi criado, mas não foi possível recuperá-lo.')
    }

    return project
  })

  ipcMain.handle('projects:update', (_event, input: unknown): Project => {
    if (!isUpdateProjectInput(input)) {
      throw new Error('Os dados do projeto são inválidos.')
    }

    const name = input.name.trim()
    if (name.length === 0) {
      throw new Error('Informe o nome do projeto.')
    }

    const result = database
      .prepare<[string, string, ProjectStatus, number]>(
        `UPDATE projects
         SET name = ?, description = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ?`
      )
      .run(name, input.description.trim(), input.status, input.id)

    if (result.changes === 0) {
      throw new Error('O projeto não foi encontrado.')
    }

    const project = database
      .prepare<[number], Project>(
        `SELECT id, name, description, status, created_at, updated_at
         FROM projects
         WHERE id = ?`
      )
      .get(input.id)

    if (!project) {
      throw new Error('Não foi possível recuperar o projeto atualizado.')
    }

    return project
  })
}

function isCreateProjectInput(value: unknown): value is CreateProjectInput {
  if (typeof value !== 'object' || value === null) return false

  const input = value as Record<string, unknown>
  return (
    typeof input.name === 'string' &&
    typeof input.description === 'string' &&
    (input.status === 'Ativo' || input.status === 'Pausado' || input.status === 'Concluído')
  )
}

function isUpdateProjectInput(value: unknown): value is UpdateProjectInput {
  if (typeof value !== 'object' || value === null) return false

  const input = value as Record<string, unknown>
  return (
    Number.isSafeInteger(input.id) &&
    typeof input.id === 'number' &&
    input.id > 0 &&
    isCreateProjectInput(value)
  )
}
```

### `src/main/ipc/project-workspace.ts`

```ts
import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import { createCollaboratorRecord } from './collaborators'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  CollaboratorTaskStatus,
  DailyActivity,
  DailyActivityInput,
  MeetingReport,
  MeetingReportInput,
  ProjectCollaborator,
  ProjectCollaboratorInput,
  ProjectExpense,
  ProjectExpenseInput,
  UpdateDailyActivityInput,
  UpdateCollaboratorTaskInput,
  UpdateMeetingReportInput,
  UpdateProjectExpenseInput
} from '../../shared/project-workspace'

interface CollaboratorRow {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: number
  assigned_at: string
}

export function registerProjectWorkspaceHandlers(database: Database.Database): void {
  ipcMain.handle('project-collaborators:list', (_event, projectId: unknown) => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return listProjectCollaborators(database, validatedProjectId)
  })

  ipcMain.handle('project-collaborators:assign', (_event, value: unknown) => {
    if (!isProjectCollaboratorInput(value)) {
      throw new Error('Os dados do vínculo do colaborador são inválidos.')
    }

    assertProjectExists(database, value.project_id)
    assertCollaboratorExists(database, value.collaborator_id)
    database
      .prepare<[number, number]>(
        `INSERT OR IGNORE INTO project_collaborators (project_id, collaborator_id)
         VALUES (?, ?)`
      )
      .run(value.project_id, value.collaborator_id)

    return listProjectCollaborators(database, value.project_id)
  })

  ipcMain.handle('project-collaborators:create', (_event, value: unknown) => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados do colaborador são inválidos.')

    const projectId = requireId(input.project_id, 'projeto')
    return database.transaction(() => {
      assertProjectExists(database, projectId)
      const collaborator = createCollaboratorRecord(database, input)
      database
        .prepare<[number, number]>(
          `INSERT INTO project_collaborators (project_id, collaborator_id)
           VALUES (?, ?)`
        )
        .run(projectId, collaborator.id)

      return listProjectCollaborators(database, projectId)
    })()
  })

  ipcMain.handle('project-collaborators:remove', (_event, value: unknown): void => {
    if (!isProjectCollaboratorInput(value)) {
      throw new Error('Os dados do vínculo do colaborador são inválidos.')
    }

    const result = database
      .prepare<[number, number]>(
        `DELETE FROM project_collaborators
         WHERE project_id = ? AND collaborator_id = ?`
      )
      .run(value.project_id, value.collaborator_id)

    if (result.changes === 0) {
      throw new Error('O colaborador não está associado a este projeto.')
    }
  })

  ipcMain.handle('meeting-reports:list', (_event, projectId: unknown): MeetingReport[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], MeetingReport>(
        `SELECT id, project_id, meeting_date, title, report, created_at, updated_at
         FROM meeting_reports
         WHERE project_id = ?
         ORDER BY meeting_date DESC, id DESC`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('meeting-reports:create', (_event, value: unknown): MeetingReport => {
    if (!isMeetingReportInput(value)) {
      throw new Error('Os dados do relatório de reunião são inválidos.')
    }

    const input = validateMeetingReportInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, string]>(
        `INSERT INTO meeting_reports (project_id, meeting_date, title, report)
         VALUES (?, ?, ?, ?)`
      )
      .run(input.project_id, input.meeting_date, input.title, input.report)

    return getMeetingReport(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('meeting-reports:update', (_event, value: unknown): MeetingReport => {
    if (!isUpdateMeetingReportInput(value)) {
      throw new Error('Os dados do relatório de reunião são inválidos.')
    }

    const input = validateMeetingReportInput(value)
    const result = database
      .prepare<[string, string, string, number, number]>(
        `UPDATE meeting_reports
         SET meeting_date = ?, title = ?, report = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(input.meeting_date, input.title, input.report, value.id, input.project_id)

    if (result.changes === 0) throw new Error('O relatório de reunião não foi encontrado.')
    return getMeetingReport(database, input.project_id, value.id)
  })

  ipcMain.handle('daily-activities:list', (_event, projectId: unknown): DailyActivity[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return listDailyActivities(database, validatedProjectId)
  })

  ipcMain.handle('daily-activities:create', (_event, value: unknown): DailyActivity => {
    if (!isDailyActivityInput(value)) {
      throw new Error('Os dados do registro diário são inválidos.')
    }

    const input = validateDailyActivityInput(value)
    assertProjectExists(database, input.project_id)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[number, number | null, string, string]>(
        `INSERT INTO daily_activities (project_id, collaborator_id, activity_date, description)
         VALUES (?, ?, ?, ?)`
      )
      .run(input.project_id, input.collaborator_id, input.activity_date, input.description)

    return getDailyActivity(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('daily-activities:update', (_event, value: unknown): DailyActivity => {
    if (!isUpdateDailyActivityInput(value)) {
      throw new Error('Os dados do registro diário são inválidos.')
    }

    const input = validateDailyActivityInput(value)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[number | null, string, string, number, number]>(
        `UPDATE daily_activities
         SET collaborator_id = ?, activity_date = ?, description = ?,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.collaborator_id,
        input.activity_date,
        input.description,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('O registro diário não foi encontrado.')
    return getDailyActivity(database, input.project_id, value.id)
  })

  ipcMain.handle('project-expenses:list', (_event, projectId: unknown): ProjectExpense[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], ProjectExpense>(
        `SELECT id, project_id, expense_date, expense_type, description,
                justification, amount, third_party_name, created_at, updated_at
         FROM project_expenses
         WHERE project_id = ?
         ORDER BY expense_date DESC, id DESC`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('project-expenses:create', (_event, value: unknown): ProjectExpense => {
    if (!isProjectExpenseInput(value)) {
      throw new Error('Os dados da despesa são inválidos.')
    }

    const input = validateProjectExpenseInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, string, string, number, string | null]>(
        `INSERT INTO project_expenses
           (project_id, expense_date, expense_type, description, justification, amount, third_party_name)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.expense_date,
        input.expense_type,
        input.description,
        input.justification,
        input.amount,
        input.third_party_name
      )

    return getProjectExpense(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('project-expenses:update', (_event, value: unknown): ProjectExpense => {
    if (!isUpdateProjectExpenseInput(value)) {
      throw new Error('Os dados da despesa são inválidos.')
    }

    const input = validateProjectExpenseInput(value)
    const result = database
      .prepare<[string, string, string, string, number, string | null, number, number]>(
        `UPDATE project_expenses
         SET expense_date = ?, expense_type = ?, description = ?, justification = ?,
             amount = ?, third_party_name = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ?`
      )
      .run(
        input.expense_date,
        input.expense_type,
        input.description,
        input.justification,
        input.amount,
        input.third_party_name,
        value.id,
        input.project_id
      )

    if (result.changes === 0) throw new Error('A despesa não foi encontrada.')
    return getProjectExpense(database, input.project_id, value.id)
  })

  ipcMain.handle('collaborator-tasks:list', (_event, projectId: unknown): CollaboratorTask[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], CollaboratorTask>(
        `SELECT id, project_id, collaborator_id, title, description, due_date, status,
                created_at, updated_at
         FROM collaborator_tasks
         WHERE project_id = ?
         ORDER BY due_date ASC, id ASC`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('collaborator-tasks:create', (_event, value: unknown): CollaboratorTask => {
    if (!isCollaboratorTaskInput(value)) {
      throw new Error('Os dados da tarefa do colaborador são inválidos.')
    }

    const input = validateCollaboratorTaskInput(value)
    assertProjectExists(database, input.project_id)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[number, number, string, string, string, CollaboratorTaskStatus]>(
        `INSERT INTO collaborator_tasks
           (project_id, collaborator_id, title, description, due_date, status)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.project_id,
        input.collaborator_id,
        input.title,
        input.description,
        input.due_date,
        input.status
      )

    return getCollaboratorTask(database, input.project_id, Number(result.lastInsertRowid))
  })

  ipcMain.handle('collaborator-tasks:update', (_event, value: unknown): CollaboratorTask => {
    if (!isUpdateCollaboratorTaskInput(value)) {
      throw new Error('Os dados da tarefa do colaborador são inválidos.')
    }

    const input = validateCollaboratorTaskInput(value)
    assertCollaboratorAssigned(database, input.project_id, input.collaborator_id)
    const result = database
      .prepare<[string, string, string, CollaboratorTaskStatus, number, number, number]>(
        `UPDATE collaborator_tasks
         SET title = ?, description = ?, due_date = ?, status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND project_id = ? AND collaborator_id = ?`
      )
      .run(
        input.title,
        input.description,
        input.due_date,
        input.status,
        value.id,
        input.project_id,
        input.collaborator_id
      )

    if (result.changes === 0) throw new Error('A tarefa não foi encontrada para este colaborador.')
    return getCollaboratorTask(database, input.project_id, value.id)
  })
}

function isProjectCollaboratorInput(value: unknown): value is ProjectCollaboratorInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.project_id) && isPositiveId(record.collaborator_id)
}

function isMeetingReportInput(value: unknown): value is MeetingReportInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.meeting_date) &&
    typeof record.title === 'string' &&
    typeof record.report === 'string'
  )
}

function isUpdateMeetingReportInput(value: unknown): value is UpdateMeetingReportInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isMeetingReportInput(value)
}

function isDailyActivityInput(value: unknown): value is DailyActivityInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    (record.collaborator_id === null || isPositiveId(record.collaborator_id)) &&
    isDateString(record.activity_date) &&
    typeof record.description === 'string'
  )
}

function isUpdateDailyActivityInput(value: unknown): value is UpdateDailyActivityInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isDailyActivityInput(value)
}

function isProjectExpenseInput(value: unknown): value is ProjectExpenseInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isDateString(record.expense_date) &&
    (record.expense_type === 'supply' || record.expense_type === 'third_party') &&
    typeof record.description === 'string' &&
    typeof record.justification === 'string' &&
    typeof record.amount === 'number' &&
    Number.isFinite(record.amount) &&
    record.amount >= 0 &&
    (record.third_party_name === null || typeof record.third_party_name === 'string')
  )
}

function isUpdateProjectExpenseInput(value: unknown): value is UpdateProjectExpenseInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isProjectExpenseInput(value)
}

function isCollaboratorTaskInput(value: unknown): value is CollaboratorTaskInput {
  const record = asRecord(value)
  return (
    record !== null &&
    isPositiveId(record.project_id) &&
    isPositiveId(record.collaborator_id) &&
    typeof record.title === 'string' &&
    typeof record.description === 'string' &&
    isDateString(record.due_date) &&
    isCollaboratorTaskStatus(record.status)
  )
}

function isUpdateCollaboratorTaskInput(value: unknown): value is UpdateCollaboratorTaskInput {
  const record = asRecord(value)
  return record !== null && isPositiveId(record.id) && isCollaboratorTaskInput(value)
}

function validateMeetingReportInput(input: MeetingReportInput): MeetingReportInput {
  const validatedInput = { ...input, title: input.title.trim(), report: input.report.trim() }
  if (!validatedInput.title) throw new Error('Informe um título para a reunião.')
  if (!validatedInput.report) throw new Error('Informe o conteúdo do relatório.')
  return validatedInput
}

function validateDailyActivityInput(input: DailyActivityInput): DailyActivityInput {
  const validatedInput = { ...input, description: input.description.trim() }
  if (!validatedInput.description) throw new Error('Descreva o que foi feito nesta data.')
  return validatedInput
}

function validateProjectExpenseInput(input: ProjectExpenseInput): ProjectExpenseInput {
  const validatedInput = {
    ...input,
    description: input.description.trim(),
    justification: input.justification.trim(),
    third_party_name: input.third_party_name?.trim() || null
  }
  if (!validatedInput.description) throw new Error('Informe a descrição da despesa.')
  if (!validatedInput.justification) throw new Error('Informe a justificativa da despesa.')
  if (validatedInput.expense_type === 'third_party' && !validatedInput.third_party_name) {
    throw new Error('Informe o nome do trabalhador ou fornecedor terceiro.')
  }
  return validatedInput
}

function validateCollaboratorTaskInput(input: CollaboratorTaskInput): CollaboratorTaskInput {
  const validatedInput = {
    ...input,
    title: input.title.trim(),
    description: input.description.trim()
  }
  if (!validatedInput.title) throw new Error('Informe o que o colaborador deve fazer.')
  return validatedInput
}

function isCollaboratorTaskStatus(value: unknown): value is CollaboratorTaskStatus {
  return value === 'pending' || value === 'in_progress' || value === 'completed'
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

function isDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function requireId(value: unknown, entity: string): number {
  if (!isPositiveId(value)) throw new Error(`O identificador do ${entity} é inválido.`)
  return value
}

function assertProjectExists(database: Database.Database, projectId: number): void {
  const project = database
    .prepare<[number], { id: number }>('SELECT id FROM projects WHERE id = ?')
    .get(projectId)
  if (!project) throw new Error('O projeto não foi encontrado.')
}

function assertCollaboratorExists(database: Database.Database, collaboratorId: number): void {
  const collaborator = database
    .prepare<[number], { id: number }>('SELECT id FROM collaborators WHERE id = ?')
    .get(collaboratorId)
  if (!collaborator) throw new Error('O colaborador não foi encontrado.')
}

function assertCollaboratorAssigned(
  database: Database.Database,
  projectId: number,
  collaboratorId: number | null
): void {
  if (collaboratorId === null) return

  const assignment = database
    .prepare<[number, number], { collaborator_id: number }>(
      `SELECT collaborator_id FROM project_collaborators
       WHERE project_id = ? AND collaborator_id = ?`
    )
    .get(projectId, collaboratorId)
  if (!assignment) {
    throw new Error('Associe o colaborador ao projeto antes de registrar atividades ou documentos.')
  }
}

function listProjectCollaborators(
  database: Database.Database,
  projectId: number
): ProjectCollaborator[] {
  return database
    .prepare<[number], CollaboratorRow>(
      `SELECT c.id, c.name, c.email, c.role, c.default_hourly_rate, c.is_active, pc.assigned_at
       FROM project_collaborators pc
       JOIN collaborators c ON c.id = pc.collaborator_id
       WHERE pc.project_id = ?
       ORDER BY c.name COLLATE NOCASE ASC, c.id ASC`
    )
    .all(projectId)
    .map((row) => ({ ...row, is_active: row.is_active === 1 }))
}

function getMeetingReport(
  database: Database.Database,
  projectId: number,
  reportId: number
): MeetingReport {
  const report = database
    .prepare<[number, number], MeetingReport>(
      `SELECT id, project_id, meeting_date, title, report, created_at, updated_at
       FROM meeting_reports WHERE project_id = ? AND id = ?`
    )
    .get(projectId, reportId)
  if (!report) throw new Error('Não foi possível recuperar o relatório de reunião.')
  return report
}

function listDailyActivities(database: Database.Database, projectId: number): DailyActivity[] {
  return database
    .prepare<[number], DailyActivity>(
      `SELECT a.id, a.project_id, a.collaborator_id, c.name AS collaborator_name,
              a.activity_date, a.description, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ?
       ORDER BY a.activity_date DESC, a.id DESC`
    )
    .all(projectId)
}

function getDailyActivity(
  database: Database.Database,
  projectId: number,
  activityId: number
): DailyActivity {
  const activity = database
    .prepare<[number, number], DailyActivity>(
      `SELECT a.id, a.project_id, a.collaborator_id, c.name AS collaborator_name,
              a.activity_date, a.description, a.created_at, a.updated_at
       FROM daily_activities a
       LEFT JOIN collaborators c ON c.id = a.collaborator_id
       WHERE a.project_id = ? AND a.id = ?`
    )
    .get(projectId, activityId)
  if (!activity) throw new Error('Não foi possível recuperar o registro diário.')
  return activity
}

function getProjectExpense(
  database: Database.Database,
  projectId: number,
  expenseId: number
): ProjectExpense {
  const expense = database
    .prepare<[number, number], ProjectExpense>(
      `SELECT id, project_id, expense_date, expense_type, description,
              justification, amount, third_party_name, created_at, updated_at
       FROM project_expenses WHERE project_id = ? AND id = ?`
    )
    .get(projectId, expenseId)
  if (!expense) throw new Error('Não foi possível recuperar a despesa.')
  return expense
}

function getCollaboratorTask(
  database: Database.Database,
  projectId: number,
  taskId: number
): CollaboratorTask {
  const task = database
    .prepare<[number, number], CollaboratorTask>(
      `SELECT id, project_id, collaborator_id, title, description, due_date, status,
              created_at, updated_at
       FROM collaborator_tasks
       WHERE project_id = ? AND id = ?`
    )
    .get(projectId, taskId)
  if (!task) throw new Error('Não foi possível recuperar a tarefa do colaborador.')
  return task
}
```

### `src/main/ipc/quotations.ts`

```ts
import { ipcMain } from 'electron'
import type Database from 'better-sqlite3'
import type { CreateQuotationInput, Quotation, ShippingRequest } from '../../shared/quotation'
import { calculateShippingRates } from '../services/melhor-envio'
import { searchProducts } from '../services/serpapi'

interface ValidatedCreateQuotationInput extends CreateQuotationInput {
  total_cost: number
}

export function registerQuotationsHandlers(database: Database.Database): void {
  ipcMain.handle('quotations:list', (_event, projectId: unknown): Quotation[] => {
    const validatedProjectId = requireId(projectId, 'projeto')
    assertProjectExists(database, validatedProjectId)
    return database
      .prepare<[number], Quotation>(
        `SELECT id, project_id, product_name, platform, product_price, shipping_cost,
                total_cost, delivery_cep, url, status, created_at
         FROM quotations
         WHERE project_id = ?
         ORDER BY created_at DESC, id DESC`
      )
      .all(validatedProjectId)
  })

  ipcMain.handle('quotations:create', (_event, value: unknown): Quotation => {
    const input = validateCreateQuotationInput(value)
    assertProjectExists(database, input.project_id)
    const result = database
      .prepare<[number, string, string, number, number, number, string, string], Quotation>(
        `INSERT INTO quotations (
           project_id, product_name, platform, product_price, shipping_cost,
           total_cost, delivery_cep, url
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         RETURNING id, project_id, product_name, platform, product_price, shipping_cost,
                   total_cost, delivery_cep, url, status, created_at`
      )
      .get(
        input.project_id,
        input.product_name,
        input.platform,
        input.product_price,
        input.shipping_cost,
        input.total_cost,
        normalizeCep(input.delivery_cep),
        input.url
      )

    if (!result) throw new Error('Não foi possível recuperar a cotação criada.')
    return result
  })

  ipcMain.handle('quotations:delete', (_event, value: unknown): void => {
    const input = asRecord(value)
    if (!input) throw new Error('Os dados da cotação são inválidos.')

    const id = requireId(input.id, 'cotação')
    const projectId = requireId(input.project_id, 'projeto')
    const result = database
      .prepare<[number, number]>('DELETE FROM quotations WHERE id = ? AND project_id = ?')
      .run(id, projectId)

    if (result.changes === 0) throw new Error('A cotação não foi encontrada neste projeto.')
  })

  ipcMain.handle('quotations:search', (_event, value: unknown) => {
    if (typeof value !== 'string' || value.trim().length < 2 || value.trim().length > 150) {
      throw new Error('Informe um produto com 2 a 150 caracteres.')
    }

    return searchProducts(value.trim())
  })

  ipcMain.handle('quotations:shipping', (_event, value: unknown) => {
    const input = validateShippingRequest(value)
    return calculateShippingRates(input)
  })
}

function validateCreateQuotationInput(value: unknown): ValidatedCreateQuotationInput {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados da cotação são inválidos.')

  const projectId = requireId(input.project_id, 'projeto')
  const productName = requireText(input.product_name, 'produto', 300)
  const platform = requireText(input.platform, 'loja', 120)
  const productPrice = requireAmount(input.product_price, 'preço do produto')
  const shippingCost = requireAmount(input.shipping_cost, 'valor do frete')
  const deliveryCep = requireCep(input.delivery_cep)
  const url = requireHttpsUrl(input.url)
  const roundedProductPrice = roundCurrency(productPrice)
  const roundedShippingCost = roundCurrency(shippingCost)
  const totalCost = roundCurrency(roundedProductPrice + roundedShippingCost)

  return {
    project_id: projectId,
    product_name: productName,
    platform,
    product_price: roundedProductPrice,
    shipping_cost: roundedShippingCost,
    total_cost: totalCost,
    delivery_cep: deliveryCep,
    url
  }
}

function validateShippingRequest(value: unknown): ShippingRequest {
  const input = asRecord(value)
  if (!input) throw new Error('Os dados para cálculo do frete são inválidos.')

  return {
    origin_cep: requireCep(input.origin_cep),
    delivery_cep: requireCep(input.delivery_cep),
    product_price: requireAmount(input.product_price, 'preço do produto'),
    package_width_cm: requirePositiveNumber(input.package_width_cm, 'largura'),
    package_height_cm: requirePositiveNumber(input.package_height_cm, 'altura'),
    package_length_cm: requirePositiveNumber(input.package_length_cm, 'comprimento'),
    package_weight_kg: requirePositiveNumber(input.package_weight_kg, 'peso')
  }
}

function assertProjectExists(database: Database.Database, projectId: number): void {
  const project = database
    .prepare<[number], { id: number }>('SELECT id FROM projects WHERE id = ?')
    .get(projectId)

  if (!project) throw new Error('O projeto não foi encontrado.')
}

function requireId(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`O identificador do ${label} é inválido.`)
  }
  return value
}

function requireText(value: unknown, label: string, maximumLength: number): string {
  if (typeof value !== 'string') throw new Error(`Informe o nome de ${label}.`)
  const normalized = value.trim()
  if (normalized.length === 0 || normalized.length > maximumLength) {
    throw new Error(`O campo ${label} deve ter de 1 a ${maximumLength} caracteres.`)
  }
  return normalized
}

function requireAmount(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new Error(`O ${label} deve ser um valor igual ou maior que zero.`)
  }
  return value
}

function requirePositiveNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Informe um valor válido para ${label}.`)
  }
  return value
}

function requireCep(value: unknown): string {
  if (typeof value !== 'string' || !/^\d{5}-?\d{3}$/.test(value.trim())) {
    throw new Error('Informe um CEP válido com 8 dígitos.')
  }
  return value.trim()
}

function requireHttpsUrl(value: unknown): string {
  if (typeof value !== 'string') throw new Error('O link do produto é inválido.')

  try {
    const url = new URL(value)
    if (url.protocol !== 'https:') throw new Error()
    return url.toString()
  } catch {
    throw new Error('O link do produto precisa ser uma URL HTTPS válida.')
  }
}

function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function normalizeCep(value: string): string {
  return value.replace(/\D/g, '')
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}
```

### `src/main/services/melhor-envio.ts`

```ts
import axios from 'axios'
import type { ShippingOption, ShippingRequest } from '../../shared/quotation'

export async function calculateShippingRates(input: ShippingRequest): Promise<ShippingOption[]> {
  const token = process.env.MELHOR_ENVIO_TOKEN?.trim()
  if (!token) {
    throw new Error('Configure MELHOR_ENVIO_TOKEN no arquivo .env para calcular o frete.')
  }

  const environment = process.env.MELHOR_ENVIO_ENV?.trim() || 'sandbox'
  const baseUrl =
    environment === 'production'
      ? 'https://www.melhorenvio.com.br/api/v2'
      : environment === 'sandbox'
        ? 'https://sandbox.melhorenvio.com.br/api/v2'
        : null

  if (!baseUrl) {
    throw new Error('MELHOR_ENVIO_ENV deve ser "sandbox" ou "production".')
  }

  try {
    const response = await axios.post<unknown>(
      `${baseUrl}/me/shipment/calculate`,
      {
        from: { postal_code: normalizeCep(input.origin_cep) },
        to: { postal_code: normalizeCep(input.delivery_cep) },
        products: [
          {
            id: 'quotation',
            width: input.package_width_cm,
            height: input.package_height_cm,
            length: input.package_length_cm,
            weight: input.package_weight_kg,
            insurance_value: input.product_price,
            quantity: 1
          }
        ]
      },
      {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          'User-Agent': 'GestorDeProjetos/1.0'
        },
        timeout: 20000
      }
    )

    if (!Array.isArray(response.data)) {
      throw new Error('O Melhor Envio retornou uma resposta de frete inválida.')
    }

    return response.data
      .map(toShippingOption)
      .filter((option): option is ShippingOption => option !== null)
      .sort((left, right) => left.price - right.price)
  } catch (error) {
    if (error instanceof Error && !axios.isAxiosError(error)) throw error
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    throw new Error(
      status === 401 || status === 403
        ? 'O token do Melhor Envio é inválido ou não tem permissão para calcular fretes.'
        : status === 422
          ? 'O Melhor Envio rejeitou os CEPs ou as dimensões informadas. Confira os dados.'
          : status
            ? `O Melhor Envio não conseguiu calcular o frete (HTTP ${status}). Tente novamente mais tarde.`
            : 'Não foi possível conectar ao Melhor Envio. Verifique a conexão e tente novamente.',
      { cause: error }
    )
  }
}

function toShippingOption(value: unknown): ShippingOption | null {
  const record = asRecord(value)
  if (!record) return null

  const company = asRecord(record.company)
  const deliveryRange = asRecord(record.delivery_range)
  const serviceId = parseFiniteNumber(record.id)
  const price = parseFiniteNumber(record.custom_price ?? record.price)
  const deliveryDaysValue = record.delivery_time ?? deliveryRange?.max ?? deliveryRange?.min
  const deliveryDays = parseFiniteNumber(deliveryDaysValue)
  const serviceName = getNonEmptyString(record.name)
  const carrier = getNonEmptyString(company?.name)

  if (
    serviceId === null ||
    !Number.isSafeInteger(serviceId) ||
    serviceId <= 0 ||
    price === null ||
    price < 0 ||
    !serviceName
  ) {
    return null
  }

  return {
    service_id: serviceId,
    service_name: serviceName,
    carrier: carrier ?? 'Transportadora',
    price,
    delivery_days:
      deliveryDays !== null && Number.isSafeInteger(deliveryDays) && deliveryDays >= 0
        ? deliveryDays
        : null
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function getNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function parseFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value.trim().length === 0) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function normalizeCep(value: string): string {
  return value.replace(/\D/g, '')
}
```

### `src/main/services/serpapi.ts`

```ts
import axios from 'axios'
import type { ProductSearchResult } from '../../shared/quotation'

export async function searchProducts(query: string): Promise<ProductSearchResult[]> {
  const apiKey = process.env.SERPAPI_KEY?.trim()
  if (!apiKey) {
    throw new Error('Configure SERPAPI_KEY no arquivo .env para buscar produtos.')
  }

  try {
    const response = await axios.get<unknown>('https://serpapi.com/search.json', {
      params: {
        engine: 'google_shopping',
        q: query,
        gl: 'br',
        hl: 'pt',
        api_key: apiKey
      },
      timeout: 15000,
      validateStatus: () => true
    })

    const data = asRecord(response.data)
    const apiError = getNonEmptyString(data?.error)
    if (apiError) {
      throw new Error(`A SerpApi recusou a busca: ${sanitizeError(apiError, apiKey)}`)
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(
        `A SerpApi respondeu com HTTP ${response.status}. Verifique a chave, o plano e tente novamente.`
      )
    }

    if (!Array.isArray(data?.shopping_results)) {
      throw new Error(
        'A SerpApi respondeu, mas não enviou resultados do Google Shopping. Confira o acesso à API e tente novamente.'
      )
    }

    const rawResults = data.shopping_results
    if (rawResults.length === 0) return []

    const products = rawResults
      .map(toProductSearchResult)
      .filter((product): product is ProductSearchResult => product !== null)
      .sort((left, right) => left.price - right.price)
      .slice(0, 30)

    if (products.length === 0) {
      throw new Error(
        'A SerpApi encontrou ofertas, mas os dados vieram sem preço ou link reconhecível. Tente outro termo ou verifique o formato da resposta.'
      )
    }

    return products
  } catch (error) {
    if (error instanceof Error && !axios.isAxiosError(error)) throw error
    const status = axios.isAxiosError(error) ? error.response?.status : undefined
    const responseData = axios.isAxiosError(error) ? asRecord(error.response?.data) : null
    const apiError = getNonEmptyString(responseData?.error)

    if (apiError) {
      throw new Error(`A SerpApi recusou a busca: ${sanitizeError(apiError, apiKey)}`, {
        cause: error
      })
    }

    throw new Error(
      status
        ? `Não foi possível processar a resposta da SerpApi (HTTP ${status}). Verifique a chave e o acesso ao Google Shopping.`
        : 'Não foi possível conectar à SerpApi. Verifique a conexão e tente novamente.',
      { cause: error }
    )
  }
}

function toProductSearchResult(value: unknown): ProductSearchResult | null {
  const record = asRecord(value)
  if (!record) return null

  const title = getNonEmptyString(record.title) ?? getNonEmptyString(record.name)
  const store =
    getNonEmptyString(record.source) ??
    getNonEmptyString(record.seller) ??
    getNonEmptyString(record.merchant) ??
    'Loja não informada'
  const link = getHttpUrl(record.link) ?? getHttpUrl(record.product_link)
  const price = parsePrice(record.extracted_price) ?? parsePrice(record.price)
  const thumbnail = getHttpUrl(record.thumbnail)

  if (!title || !link || price === null) {
    return null
  }

  return { title, price, link, store, thumbnail }
}

function parsePrice(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null
  }
  if (typeof value !== 'string') return null

  const trimmed = value.trim()
  if (trimmed.includes('-')) return null
  const normalized = trimmed.replace(/[^\d.,]/g, '')
  if (!/\d/.test(normalized)) return null

  const lastComma = normalized.lastIndexOf(',')
  const lastDot = normalized.lastIndexOf('.')
  let numeric = normalized

  if (lastComma >= 0 && lastDot >= 0) {
    const decimalSeparator = lastComma > lastDot ? ',' : '.'
    const groupingSeparator = decimalSeparator === ',' ? '.' : ','
    numeric = normalized.split(groupingSeparator).join('')
    if (decimalSeparator === ',') numeric = numeric.replace(',', '.')
  } else if (lastComma >= 0 || lastDot >= 0) {
    const separatorIndex = lastComma >= 0 ? lastComma : lastDot
    const decimalDigits = normalized.length - separatorIndex - 1
    if (decimalDigits === 1 || decimalDigits === 2) {
      numeric = normalized.slice(0, separatorIndex).replace(/[.,]/g, '')
      numeric += `.${normalized.slice(separatorIndex + 1)}`
    } else {
      numeric = normalized.replace(/[.,]/g, '')
    }
  }

  const price = Number(numeric)
  return Number.isFinite(price) && price >= 0 ? price : null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function getNonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function sanitizeError(message: string, apiKey: string): string {
  return message
    .replaceAll(apiKey, '[chave ocultada]')
    .replace(/api_key=[^&\s]+/gi, 'api_key=[ocultada]')
    .slice(0, 300)
}

function getHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null

  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null
  } catch {
    return null
  }
}
```

### `src/preload/index.d.ts`

```ts
import { ElectronAPI } from '@electron-toolkit/preload'
import { AppApi } from '../shared/project'

declare global {
  interface Window {
    electron: ElectronAPI
    api: AppApi
  }
}
```

### `src/preload/index.ts`

```ts
import { contextBridge, ipcRenderer } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../shared/collaborator'
import type { AppApi, CreateProjectInput, Project, UpdateProjectInput } from '../shared/project'
import type {
  CreateQuotationInput,
  DeleteQuotationInput,
  ProductSearchResult,
  Quotation,
  ShippingOption,
  ShippingRequest
} from '../shared/quotation'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityInput,
  CreateProjectCollaboratorInput,
  MeetingReport,
  MeetingReportInput,
  ProjectCollaborator,
  ProjectCollaboratorInput,
  ProjectDocument,
  ProjectExpense,
  ProjectExpenseInput,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput,
  UpdateMeetingReportInput,
  UpdateProjectExpenseInput,
  UploadProjectDocumentInput
} from '../shared/project-workspace'

// Custom APIs for renderer
const api: AppApi = {
  projects: {
    list: async (): Promise<Project[]> => {
      const projects: unknown = await ipcRenderer.invoke('projects:list')

      if (!Array.isArray(projects) || !projects.every(isProject)) {
        throw new Error('A resposta do IPC projects:list tem um formato inválido.')
      }

      return projects
    },
    create: async (input: CreateProjectInput): Promise<Project> => {
      const project: unknown = await ipcRenderer.invoke('projects:create', input)

      if (!isProject(project)) {
        throw new Error('A resposta do IPC projects:create tem um formato inválido.')
      }

      return project
    },
    update: async (input: UpdateProjectInput): Promise<Project> => {
      const project: unknown = await ipcRenderer.invoke('projects:update', input)

      if (!isProject(project)) {
        throw new Error('A resposta do IPC projects:update tem um formato inválido.')
      }

      return project
    }
  },
  collaborators: {
    list: async (): Promise<Collaborator[]> => {
      const collaborators: unknown = await ipcRenderer.invoke('collaborators:list')

      if (!Array.isArray(collaborators) || !collaborators.every(isCollaborator)) {
        throw new Error('A resposta do IPC collaborators:list tem um formato inválido.')
      }

      return collaborators
    },
    create: async (input: CreateCollaboratorInput): Promise<Collaborator> => {
      const collaborator: unknown = await ipcRenderer.invoke('collaborators:create', input)

      if (!isCollaborator(collaborator)) {
        throw new Error('A resposta do IPC collaborators:create tem um formato inválido.')
      }

      return collaborator
    },
    update: async (input: UpdateCollaboratorInput): Promise<Collaborator> => {
      const collaborator: unknown = await ipcRenderer.invoke('collaborators:update', input)

      if (!isCollaborator(collaborator)) {
        throw new Error('A resposta do IPC collaborators:update tem um formato inválido.')
      }

      return collaborator
    }
  },
  projectWorkspace: {
    team: {
      list: async (projectId: number): Promise<ProjectCollaborator[]> => {
        const collaborators: unknown = await ipcRenderer.invoke(
          'project-collaborators:list',
          projectId
        )
        if (!isArrayOf(collaborators, isProjectCollaborator)) {
          throw new Error('A resposta do IPC project-collaborators:list é inválida.')
        }
        return collaborators
      },
      assign: async (input: ProjectCollaboratorInput): Promise<ProjectCollaborator[]> => {
        const collaborators: unknown = await ipcRenderer.invoke(
          'project-collaborators:assign',
          input
        )
        if (!isArrayOf(collaborators, isProjectCollaborator)) {
          throw new Error('A resposta do IPC project-collaborators:assign é inválida.')
        }
        return collaborators
      },
      create: async (input: CreateProjectCollaboratorInput): Promise<ProjectCollaborator[]> => {
        const collaborators: unknown = await ipcRenderer.invoke(
          'project-collaborators:create',
          input
        )
        if (!isArrayOf(collaborators, isProjectCollaborator)) {
          throw new Error('A resposta do IPC project-collaborators:create é inválida.')
        }
        return collaborators
      },
      remove: async (input: ProjectCollaboratorInput): Promise<void> => {
        await ipcRenderer.invoke('project-collaborators:remove', input)
      }
    },
    meetings: {
      list: async (projectId: number): Promise<MeetingReport[]> => {
        const reports: unknown = await ipcRenderer.invoke('meeting-reports:list', projectId)
        if (!isArrayOf(reports, isMeetingReport)) {
          throw new Error('A resposta do IPC meeting-reports:list é inválida.')
        }
        return reports
      },
      create: async (input: MeetingReportInput): Promise<MeetingReport> => {
        const report: unknown = await ipcRenderer.invoke('meeting-reports:create', input)
        if (!isMeetingReport(report)) {
          throw new Error('A resposta do IPC meeting-reports:create é inválida.')
        }
        return report
      },
      update: async (input: UpdateMeetingReportInput): Promise<MeetingReport> => {
        const report: unknown = await ipcRenderer.invoke('meeting-reports:update', input)
        if (!isMeetingReport(report)) {
          throw new Error('A resposta do IPC meeting-reports:update é inválida.')
        }
        return report
      }
    },
    activities: {
      list: async (projectId: number): Promise<DailyActivity[]> => {
        const activities: unknown = await ipcRenderer.invoke('daily-activities:list', projectId)
        if (!isArrayOf(activities, isDailyActivity)) {
          throw new Error('A resposta do IPC daily-activities:list é inválida.')
        }
        return activities
      },
      create: async (input: DailyActivityInput): Promise<DailyActivity> => {
        const activity: unknown = await ipcRenderer.invoke('daily-activities:create', input)
        if (!isDailyActivity(activity)) {
          throw new Error('A resposta do IPC daily-activities:create é inválida.')
        }
        return activity
      },
      update: async (input: UpdateDailyActivityInput): Promise<DailyActivity> => {
        const activity: unknown = await ipcRenderer.invoke('daily-activities:update', input)
        if (!isDailyActivity(activity)) {
          throw new Error('A resposta do IPC daily-activities:update é inválida.')
        }
        return activity
      }
    },
    documents: {
      list: async (projectId: number): Promise<ProjectDocument[]> => {
        const documents: unknown = await ipcRenderer.invoke('project-documents:list', projectId)
        if (!isArrayOf(documents, isProjectDocument)) {
          throw new Error('A resposta do IPC project-documents:list é inválida.')
        }
        return documents
      },
      upload: async (input: UploadProjectDocumentInput): Promise<ProjectDocument | null> => {
        const document: unknown = await ipcRenderer.invoke('project-documents:upload', input)
        if (document === null) return null
        if (!isProjectDocument(document)) {
          throw new Error('A resposta do IPC project-documents:upload é inválida.')
        }
        return document
      },
      open: async (documentId: number): Promise<void> => {
        await ipcRenderer.invoke('project-documents:open', documentId)
      }
    },
    expenses: {
      list: async (projectId: number): Promise<ProjectExpense[]> => {
        const expenses: unknown = await ipcRenderer.invoke('project-expenses:list', projectId)
        if (!isArrayOf(expenses, isProjectExpense)) {
          throw new Error('A resposta do IPC project-expenses:list é inválida.')
        }
        return expenses
      },
      create: async (input: ProjectExpenseInput): Promise<ProjectExpense> => {
        const expense: unknown = await ipcRenderer.invoke('project-expenses:create', input)
        if (!isProjectExpense(expense)) {
          throw new Error('A resposta do IPC project-expenses:create é inválida.')
        }
        return expense
      },
      update: async (input: UpdateProjectExpenseInput): Promise<ProjectExpense> => {
        const expense: unknown = await ipcRenderer.invoke('project-expenses:update', input)
        if (!isProjectExpense(expense)) {
          throw new Error('A resposta do IPC project-expenses:update é inválida.')
        }
        return expense
      }
    },
    tasks: {
      list: async (projectId: number): Promise<CollaboratorTask[]> => {
        const tasks: unknown = await ipcRenderer.invoke('collaborator-tasks:list', projectId)
        if (!isArrayOf(tasks, isCollaboratorTask)) {
          throw new Error('A resposta do IPC collaborator-tasks:list é inválida.')
        }
        return tasks
      },
      create: async (input: CollaboratorTaskInput): Promise<CollaboratorTask> => {
        const task: unknown = await ipcRenderer.invoke('collaborator-tasks:create', input)
        if (!isCollaboratorTask(task)) {
          throw new Error('A resposta do IPC collaborator-tasks:create é inválida.')
        }
        return task
      },
      update: async (input: UpdateCollaboratorTaskInput): Promise<CollaboratorTask> => {
        const task: unknown = await ipcRenderer.invoke('collaborator-tasks:update', input)
        if (!isCollaboratorTask(task)) {
          throw new Error('A resposta do IPC collaborator-tasks:update é inválida.')
        }
        return task
      }
    }
  },
  quotations: {
    list: async (projectId: number): Promise<Quotation[]> => {
      const quotations: unknown = await ipcRenderer.invoke('quotations:list', projectId)
      if (!isArrayOf(quotations, isQuotation)) {
        throw new Error('A resposta do IPC quotations:list é inválida.')
      }
      return quotations
    },
    create: async (input: CreateQuotationInput): Promise<Quotation> => {
      const quotation: unknown = await ipcRenderer.invoke('quotations:create', input)
      if (!isQuotation(quotation)) {
        throw new Error('A resposta do IPC quotations:create é inválida.')
      }
      return quotation
    },
    delete: async (input: DeleteQuotationInput): Promise<void> => {
      await ipcRenderer.invoke('quotations:delete', input)
    },
    searchProducts: async (query: string): Promise<ProductSearchResult[]> => {
      const products: unknown = await ipcRenderer.invoke('quotations:search', query)
      if (!isArrayOf(products, isProductSearchResult)) {
        throw new Error('A resposta do IPC quotations:search é inválida.')
      }
      return products
    },
    calculateShipping: async (input: ShippingRequest): Promise<ShippingOption[]> => {
      const options: unknown = await ipcRenderer.invoke('quotations:shipping', input)
      if (!isArrayOf(options, isShippingOption)) {
        throw new Error('A resposta do IPC quotations:shipping é inválida.')
      }
      return options
    }
  }
}

function isQuotation(value: unknown): value is Quotation {
  if (typeof value !== 'object' || value === null) return false
  const quotation = value as Record<string, unknown>
  return (
    isPositiveId(quotation.id) &&
    isPositiveId(quotation.project_id) &&
    typeof quotation.product_name === 'string' &&
    typeof quotation.platform === 'string' &&
    typeof quotation.product_price === 'number' &&
    Number.isFinite(quotation.product_price) &&
    typeof quotation.shipping_cost === 'number' &&
    Number.isFinite(quotation.shipping_cost) &&
    typeof quotation.total_cost === 'number' &&
    Number.isFinite(quotation.total_cost) &&
    typeof quotation.delivery_cep === 'string' &&
    typeof quotation.url === 'string' &&
    typeof quotation.status === 'string' &&
    typeof quotation.created_at === 'string'
  )
}

function isProductSearchResult(value: unknown): value is ProductSearchResult {
  if (typeof value !== 'object' || value === null) return false
  const product = value as Record<string, unknown>
  return (
    typeof product.title === 'string' &&
    typeof product.price === 'number' &&
    Number.isFinite(product.price) &&
    typeof product.link === 'string' &&
    typeof product.store === 'string' &&
    (product.thumbnail === null || typeof product.thumbnail === 'string')
  )
}

function isShippingOption(value: unknown): value is ShippingOption {
  if (typeof value !== 'object' || value === null) return false
  const option = value as Record<string, unknown>
  return (
    typeof option.service_id === 'number' &&
    Number.isSafeInteger(option.service_id) &&
    typeof option.service_name === 'string' &&
    typeof option.carrier === 'string' &&
    typeof option.price === 'number' &&
    Number.isFinite(option.price) &&
    (option.delivery_days === null ||
      (typeof option.delivery_days === 'number' && Number.isFinite(option.delivery_days)))
  )
}

function isProject(value: unknown): value is Project {
  if (typeof value !== 'object' || value === null) return false

  const project = value as Record<string, unknown>
  return (
    typeof project.id === 'number' &&
    Number.isSafeInteger(project.id) &&
    project.id > 0 &&
    typeof project.name === 'string' &&
    typeof project.description === 'string' &&
    typeof project.status === 'string' &&
    typeof project.created_at === 'string' &&
    typeof project.updated_at === 'string'
  )
}

function isCollaborator(value: unknown): value is Collaborator {
  if (typeof value !== 'object' || value === null) return false

  const collaborator = value as Record<string, unknown>
  return (
    typeof collaborator.id === 'number' &&
    Number.isSafeInteger(collaborator.id) &&
    collaborator.id > 0 &&
    typeof collaborator.name === 'string' &&
    typeof collaborator.email === 'string' &&
    typeof collaborator.role === 'string' &&
    typeof collaborator.default_hourly_rate === 'number' &&
    Number.isFinite(collaborator.default_hourly_rate) &&
    collaborator.default_hourly_rate >= 0 &&
    typeof collaborator.is_active === 'boolean'
  )
}

function isProjectCollaborator(value: unknown): value is ProjectCollaborator {
  if (typeof value !== 'object' || value === null) return false

  const collaborator = value as Record<string, unknown>
  return isCollaborator(value) && typeof collaborator.assigned_at === 'string'
}

function isMeetingReport(value: unknown): value is MeetingReport {
  if (typeof value !== 'object' || value === null) return false
  const report = value as Record<string, unknown>
  return (
    isPositiveId(report.id) &&
    isPositiveId(report.project_id) &&
    typeof report.meeting_date === 'string' &&
    typeof report.title === 'string' &&
    typeof report.report === 'string' &&
    typeof report.created_at === 'string' &&
    typeof report.updated_at === 'string'
  )
}

function isDailyActivity(value: unknown): value is DailyActivity {
  if (typeof value !== 'object' || value === null) return false
  const activity = value as Record<string, unknown>
  return (
    isPositiveId(activity.id) &&
    isPositiveId(activity.project_id) &&
    (activity.collaborator_id === null || isPositiveId(activity.collaborator_id)) &&
    (activity.collaborator_name === null || typeof activity.collaborator_name === 'string') &&
    typeof activity.activity_date === 'string' &&
    typeof activity.description === 'string' &&
    typeof activity.created_at === 'string' &&
    typeof activity.updated_at === 'string'
  )
}

function isProjectDocument(value: unknown): value is ProjectDocument {
  if (typeof value !== 'object' || value === null) return false
  const document = value as Record<string, unknown>
  return (
    isPositiveId(document.id) &&
    isPositiveId(document.project_id) &&
    (document.collaborator_id === null || isPositiveId(document.collaborator_id)) &&
    (document.collaborator_name === null || typeof document.collaborator_name === 'string') &&
    (document.daily_activity_id === null || isPositiveId(document.daily_activity_id)) &&
    typeof document.original_name === 'string' &&
    typeof document.mime_type === 'string' &&
    typeof document.file_size === 'number' &&
    Number.isSafeInteger(document.file_size) &&
    document.file_size >= 0 &&
    typeof document.uploaded_at === 'string'
  )
}

function isProjectExpense(value: unknown): value is ProjectExpense {
  if (typeof value !== 'object' || value === null) return false
  const expense = value as Record<string, unknown>
  return (
    isPositiveId(expense.id) &&
    isPositiveId(expense.project_id) &&
    typeof expense.expense_date === 'string' &&
    (expense.expense_type === 'supply' || expense.expense_type === 'third_party') &&
    typeof expense.description === 'string' &&
    typeof expense.justification === 'string' &&
    typeof expense.amount === 'number' &&
    Number.isFinite(expense.amount) &&
    expense.amount >= 0 &&
    (expense.third_party_name === null || typeof expense.third_party_name === 'string') &&
    typeof expense.created_at === 'string' &&
    typeof expense.updated_at === 'string'
  )
}

function isCollaboratorTask(value: unknown): value is CollaboratorTask {
  if (typeof value !== 'object' || value === null) return false
  const task = value as Record<string, unknown>
  return (
    isPositiveId(task.id) &&
    isPositiveId(task.project_id) &&
    isPositiveId(task.collaborator_id) &&
    typeof task.title === 'string' &&
    typeof task.description === 'string' &&
    typeof task.due_date === 'string' &&
    (task.status === 'pending' || task.status === 'in_progress' || task.status === 'completed') &&
    typeof task.created_at === 'string' &&
    typeof task.updated_at === 'string'
  )
}

function isArrayOf<T>(value: unknown, isItem: (item: unknown) => item is T): value is T[] {
  return Array.isArray(value) && value.every(isItem)
}

function isPositiveId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error(error)
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI
  // @ts-ignore (define in dts)
  window.api = api
}
```

### `src/renderer/index.html`

```html
<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <title>Electron</title>
    <!-- https://developer.mozilla.org/en-US/docs/Web/HTTP/CSP -->
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
    />
  </head>

  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

### `src/renderer/src/App.tsx`

```tsx
import { useState } from 'react'
import { ProjectWorkspace } from './components/ProjectWorkspace'
import { ProjectFormDialog } from './components/ProjectFormDialog'
import { useProjects } from './hooks/useProjects'
import type { Project } from '../../shared/project'

function App(): React.JSX.Element {
  const { projects, isLoading, isSaving, error, createProject, updateProject } = useProjects()
  const [projectToEdit, setProjectToEdit] = useState<(typeof projects)[number] | null>(null)
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)

  function closeForm(): void {
    setIsFormOpen(false)
    setProjectToEdit(null)
  }

  return (
    <main className="projects-page">
      {selectedProject ? (
        <ProjectWorkspace project={selectedProject} onBack={() => setSelectedProject(null)} />
      ) : (
        <>
          <header className="page-header">
            <div>
              <p className="page-eyebrow">Gestão de projetos</p>
              <h1>Projetos</h1>
              <p className="page-description">Acompanhe os projetos cadastrados.</p>
            </div>
            <div className="page-header-actions">
              <span className="project-count" aria-label={`${projects.length} projetos`}>
                {projects.length}
              </span>
              <button
                className="primary-button new-project-button"
                type="button"
                onClick={() => {
                  setProjectToEdit(null)
                  setIsFormOpen(true)
                }}
              >
                Novo Projeto
              </button>
            </div>
          </header>

          <section className="projects-panel" aria-labelledby="projects-heading">
            <div className="panel-heading">
              <h2 id="projects-heading">Todos os projetos</h2>
            </div>

            {isLoading ? (
              <p className="notice" role="status">
                Carregando projetos...
              </p>
            ) : error ? (
              <p className="notice error-notice" role="alert">
                Não foi possível carregar os projetos: {error}
              </p>
            ) : projects.length === 0 ? (
              <p className="notice empty-notice">Nenhum projeto cadastrado</p>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Nome</th>
                      <th scope="col">Descrição</th>
                      <th scope="col">Status</th>
                      <th scope="col">Criado em</th>
                      <th scope="col">Atualizado em</th>
                      <th scope="col">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projects.map((project) => (
                      <tr key={project.id}>
                        <th scope="row">{project.name}</th>
                        <td>{project.description || '—'}</td>
                        <td>
                          <span className="status-value">{project.status}</span>
                        </td>
                        <td>{project.created_at}</td>
                        <td>{project.updated_at}</td>
                        <td>
                          <div className="table-actions">
                            <button
                              className="secondary-button"
                              type="button"
                              onClick={() => setSelectedProject(project)}
                            >
                              Abrir
                            </button>
                            <button
                              className="secondary-button"
                              type="button"
                              onClick={() => {
                                setProjectToEdit(project)
                                setIsFormOpen(true)
                              }}
                            >
                              Editar
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {isFormOpen && (
              <ProjectFormDialog
                isSaving={isSaving}
                project={projectToEdit ?? undefined}
                onClose={closeForm}
                onSave={(input) => ('id' in input ? updateProject(input) : createProject(input))}
              />
            )}
          </section>
        </>
      )}
    </main>
  )
}

export default App
```

### `src/renderer/src/assets/base.css`

```css
:root {
  --ev-c-white: #ffffff;
  --ev-c-white-soft: #f8f8f8;
  --ev-c-white-mute: #f2f2f2;

  --ev-c-black: #1b1b1f;
  --ev-c-black-soft: #222222;
  --ev-c-black-mute: #282828;

  --ev-c-gray-1: #515c67;
  --ev-c-gray-2: #414853;
  --ev-c-gray-3: #32363f;

  --ev-c-text-1: rgba(255, 255, 245, 0.86);
  --ev-c-text-2: rgba(235, 235, 245, 0.6);
  --ev-c-text-3: rgba(235, 235, 245, 0.38);

  --ev-button-alt-border: transparent;
  --ev-button-alt-text: var(--ev-c-text-1);
  --ev-button-alt-bg: var(--ev-c-gray-3);
  --ev-button-alt-hover-border: transparent;
  --ev-button-alt-hover-text: var(--ev-c-text-1);
  --ev-button-alt-hover-bg: var(--ev-c-gray-2);
}

:root {
  --color-background: var(--ev-c-black);
  --color-background-soft: var(--ev-c-black-soft);
  --color-background-mute: var(--ev-c-black-mute);

  --color-text: var(--ev-c-text-1);
}

*,
*::before,
*::after {
  box-sizing: border-box;
  margin: 0;
  font-weight: normal;
}

ul {
  list-style: none;
}

body {
  min-height: 100vh;
  color: var(--color-text);
  background: var(--color-background);
  line-height: 1.6;
  font-family:
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    Roboto,
    Oxygen,
    Ubuntu,
    Cantarell,
    'Fira Sans',
    'Droid Sans',
    'Helvetica Neue',
    sans-serif;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
```

### `src/renderer/src/assets/electron.svg`

```xml
<svg viewBox="0 0 128 128" fill="none" xmlns="http://www.w3.org/2000/svg">
  <circle cx="64" cy="64" r="64" fill="#2F3242"/>
  <ellipse cx="63.9835" cy="23.2036" rx="4.48794" ry="4.495" stroke="#A2ECFB" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M51.3954 39.5028C52.3733 39.6812 53.3108 39.033 53.4892 38.055C53.6676 37.0771 53.0194 36.1396 52.0414 35.9612L51.3954 39.5028ZM28.6153 43.5751L30.1748 44.4741L30.1748 44.4741L28.6153 43.5751ZM28.9393 60.9358C29.4332 61.7985 30.5329 62.0976 31.3957 61.6037C32.2585 61.1098 32.5575 60.0101 32.0636 59.1473L28.9393 60.9358ZM37.6935 66.7457C37.025 66.01 35.8866 65.9554 35.1508 66.6239C34.415 67.2924 34.3605 68.4308 35.029 69.1666L37.6935 66.7457ZM53.7489 81.7014L52.8478 83.2597L53.7489 81.7014ZM96.9206 89.515C97.7416 88.9544 97.9526 87.8344 97.3919 87.0135C96.8313 86.1925 95.7113 85.9815 94.8904 86.5422L96.9206 89.515ZM52.0414 35.9612C46.4712 34.9451 41.2848 34.8966 36.9738 35.9376C32.6548 36.9806 29.0841 39.1576 27.0559 42.6762L30.1748 44.4741C31.5693 42.0549 34.1448 40.3243 37.8188 39.4371C41.5009 38.5479 46.1547 38.5468 51.3954 39.5028L52.0414 35.9612ZM27.0559 42.6762C24.043 47.9029 25.2781 54.5399 28.9393 60.9358L32.0636 59.1473C28.6579 53.1977 28.1088 48.0581 30.1748 44.4741L27.0559 42.6762ZM35.029 69.1666C39.6385 74.24 45.7158 79.1355 52.8478 83.2597L54.6499 80.1432C47.8081 76.1868 42.0298 71.5185 37.6935 66.7457L35.029 69.1666ZM52.8478 83.2597C61.344 88.1726 70.0465 91.2445 77.7351 92.3608C85.359 93.4677 92.2744 92.6881 96.9206 89.515L94.8904 86.5422C91.3255 88.9767 85.4902 89.849 78.2524 88.7982C71.0793 87.7567 62.809 84.8612 54.6499 80.1432L52.8478 83.2597ZM105.359 84.9077C105.359 81.4337 102.546 78.6127 99.071 78.6127V82.2127C100.553 82.2127 101.759 83.4166 101.759 84.9077H105.359ZM99.071 78.6127C95.5956 78.6127 92.7831 81.4337 92.7831 84.9077H96.3831C96.3831 83.4166 97.5892 82.2127 99.071 82.2127V78.6127ZM92.7831 84.9077C92.7831 88.3817 95.5956 91.2027 99.071 91.2027V87.6027C97.5892 87.6027 96.3831 86.3988 96.3831 84.9077H92.7831ZM99.071 91.2027C102.546 91.2027 105.359 88.3817 105.359 84.9077H101.759C101.759 86.3988 100.553 87.6027 99.071 87.6027V91.2027Z" fill="#A2ECFB"/>
  <path d="M91.4873 65.382C90.8456 66.1412 90.9409 67.2769 91.7002 67.9186C92.4594 68.5603 93.5951 68.465 94.2368 67.7058L91.4873 65.382ZM99.3169 43.6354L97.7574 44.5344L99.3169 43.6354ZM84.507 35.2412C83.513 35.2282 82.6967 36.0236 82.6838 37.0176C82.6708 38.0116 83.4661 38.8279 84.4602 38.8409L84.507 35.2412ZM74.9407 39.8801C75.9127 39.6716 76.5315 38.7145 76.323 37.7425C76.1144 36.7706 75.1573 36.1517 74.1854 36.3603L74.9407 39.8801ZM53.7836 46.3728L54.6847 47.931L53.7836 46.3728ZM25.5491 80.9047C25.6932 81.8883 26.6074 82.5688 27.5911 82.4247C28.5747 82.2806 29.2552 81.3664 29.1111 80.3828L25.5491 80.9047ZM94.2368 67.7058C97.8838 63.3907 100.505 58.927 101.752 54.678C103.001 50.4213 102.9 46.2472 100.876 42.7365L97.7574 44.5344C99.1494 46.9491 99.3603 50.0419 98.2974 53.6644C97.2323 57.2945 94.9184 61.3223 91.4873 65.382L94.2368 67.7058ZM100.876 42.7365C97.9119 37.5938 91.7082 35.335 84.507 35.2412L84.4602 38.8409C91.1328 38.9278 95.7262 41.0106 97.7574 44.5344L100.876 42.7365ZM74.1854 36.3603C67.4362 37.8086 60.0878 40.648 52.8826 44.8146L54.6847 47.931C61.5972 43.9338 68.5948 41.2419 74.9407 39.8801L74.1854 36.3603ZM52.8826 44.8146C44.1366 49.872 36.9669 56.0954 32.1491 62.3927C27.3774 68.63 24.7148 75.2115 25.5491 80.9047L29.1111 80.3828C28.4839 76.1026 30.4747 70.5062 35.0084 64.5802C39.496 58.7143 46.2839 52.7889 54.6847 47.931L52.8826 44.8146Z" fill="#A2ECFB"/>
  <path d="M49.0825 87.2295C48.7478 86.2934 47.7176 85.8059 46.7816 86.1406C45.8455 86.4753 45.358 87.5055 45.6927 88.4416L49.0825 87.2295ZM78.5635 96.4256C79.075 95.5732 78.7988 94.4675 77.9464 93.9559C77.0941 93.4443 75.9884 93.7205 75.4768 94.5729L78.5635 96.4256ZM79.5703 85.1795C79.2738 86.1284 79.8027 87.1379 80.7516 87.4344C81.7004 87.7308 82.71 87.2019 83.0064 86.2531L79.5703 85.1795ZM84.3832 64.0673H82.5832H84.3832ZM69.156 22.5301C68.2477 22.1261 67.1838 22.535 66.7799 23.4433C66.3759 24.3517 66.7848 25.4155 67.6931 25.8194L69.156 22.5301ZM45.6927 88.4416C47.5994 93.7741 50.1496 98.2905 53.2032 101.505C56.2623 104.724 59.9279 106.731 63.9835 106.731V103.131C61.1984 103.131 58.4165 101.765 55.8131 99.0249C53.2042 96.279 50.8768 92.2477 49.0825 87.2295L45.6927 88.4416ZM63.9835 106.731C69.8694 106.731 74.8921 102.542 78.5635 96.4256L75.4768 94.5729C72.0781 100.235 68.0122 103.131 63.9835 103.131V106.731ZM83.0064 86.2531C85.0269 79.7864 86.1832 72.1831 86.1832 64.0673H82.5832C82.5832 71.8536 81.4723 79.0919 79.5703 85.1795L83.0064 86.2531ZM86.1832 64.0673C86.1832 54.1144 84.4439 44.922 81.4961 37.6502C78.5748 30.4436 74.3436 24.8371 69.156 22.5301L67.6931 25.8194C71.6364 27.5731 75.3846 32.1564 78.1598 39.0026C80.9086 45.7836 82.5832 54.507 82.5832 64.0673H86.1832Z" fill="#A2ECFB"/>
  <path fill-rule="evenodd" clip-rule="evenodd" d="M103.559 84.9077C103.559 82.4252 101.55 80.4127 99.071 80.4127C96.5924 80.4127 94.5831 82.4252 94.5831 84.9077C94.5831 87.3902 96.5924 89.4027 99.071 89.4027C101.55 89.4027 103.559 87.3902 103.559 84.9077V84.9077Z" stroke="#A2ECFB" stroke-width="3.6" stroke-linecap="round"/>
  <path fill-rule="evenodd" clip-rule="evenodd" d="M28.8143 89.4027C31.2929 89.4027 33.3023 87.3902 33.3023 84.9077C33.3023 82.4252 31.2929 80.4127 28.8143 80.4127C26.3357 80.4127 24.3264 82.4252 24.3264 84.9077C24.3264 87.3902 26.3357 89.4027 28.8143 89.4027V89.4027V89.4027Z" stroke="#A2ECFB" stroke-width="3.6" stroke-linecap="round"/>
  <path fill-rule="evenodd" clip-rule="evenodd" d="M64.8501 68.0857C62.6341 68.5652 60.451 67.1547 59.9713 64.9353C59.4934 62.7159 60.9007 60.5293 63.1167 60.0489C65.3326 59.5693 67.5157 60.9798 67.9954 63.1992C68.4742 65.4186 67.066 67.6052 64.8501 68.0857Z" fill="#A2ECFB"/>
</svg>
```

### `src/renderer/src/assets/main.css`

```css
@import './base.css';

:root {
  color-scheme: light;
  --page-background: #f2f5f9;
  --surface: #ffffff;
  --surface-muted: #f7f9fc;
  --text-primary: #17283f;
  --text-secondary: #52657d;
  --text-muted: #718198;
  --border: #dce4ed;
  --accent: #2863a5;
  --accent-soft: #e8f1fb;
  --danger: #a52e38;
}

body {
  min-width: 360px;
  min-height: 100vh;
  color: var(--text-primary);
  background: var(--page-background);
  font-family: system-ui, 'Segoe UI', sans-serif;
}

#root {
  min-height: 100vh;
}

.projects-page {
  width: min(1120px, 100%);
  margin: 0 auto;
  padding: 64px 48px;
}

.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  margin-bottom: 36px;
}

.page-eyebrow {
  margin-bottom: 8px;
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
}

.page-header h1 {
  font-size: 32px;
  font-weight: 650;
  letter-spacing: -0.035em;
  line-height: 1.2;
}

.page-description {
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 15px;
}

.page-header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.project-count {
  display: grid;
  min-width: 48px;
  height: 48px;
  padding: 0 12px;
  place-items: center;
  border: 1px solid #c9d9eb;
  border-radius: 14px;
  color: var(--accent);
  background: var(--accent-soft);
  font-size: 16px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.table-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.primary-button,
.secondary-button {
  min-height: 42px;
  padding: 0 16px;
  border: 1px solid transparent;
  border-radius: 8px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background-color 140ms ease,
    border-color 140ms ease,
    color 140ms ease;
}

.primary-button {
  color: #ffffff;
  background: var(--accent);
}

.primary-button:hover:not(:disabled) {
  background: #204f83;
}

.secondary-button {
  border-color: var(--border);
  color: var(--text-primary);
  background: var(--surface);
}

.secondary-button:hover:not(:disabled) {
  background: var(--surface-muted);
}

.primary-button:active:not(:disabled),
.secondary-button:active:not(:disabled) {
  transform: translateY(1px);
}

.primary-button:disabled,
.secondary-button:disabled,
.dialog-close-button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.projects-panel {
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
}

.panel-heading {
  padding: 20px 24px;
  border-bottom: 1px solid var(--border);
}

.panel-heading h2 {
  font-size: 16px;
  font-weight: 600;
}

.notice {
  padding: 36px 24px;
  color: var(--text-secondary);
  font-size: 14px;
}

.empty-notice {
  padding-top: 52px;
  padding-bottom: 52px;
  text-align: center;
}

.error-notice {
  color: var(--danger);
}

.table-wrapper {
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
  font-size: 13px;
}

thead {
  background: var(--surface-muted);
}

th,
td {
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  vertical-align: middle;
}

thead th {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

tbody tr:last-child th,
tbody tr:last-child td {
  border-bottom: 0;
}

tbody th[scope='row'] {
  min-width: 150px;
  font-weight: 600;
}

tbody td {
  color: var(--text-secondary);
}

.status-value {
  display: inline-block;
  padding: 4px 9px;
  border-radius: 999px;
  color: var(--accent);
  background: var(--accent-soft);
  font-size: 12px;
  white-space: nowrap;
}

.status-value.is-active {
  color: #236742;
  background: #e7f4ec;
}

.status-value.is-inactive {
  color: #596779;
  background: #edf0f4;
}

.collaborators-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.collaborators-panel-heading p {
  margin-top: 5px;
  color: var(--text-secondary);
  font-size: 14px;
}

.collaborators-table {
  min-width: 680px;
}

.collaborators-table tbody th[scope='row'] {
  min-width: 180px;
}

.collaborator-email {
  display: block;
  margin-top: 3px;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 400;
}

.workspace {
  display: grid;
  gap: 20px;
}

.workspace-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
}

.workspace-heading h2 {
  margin-top: 12px;
  font-size: 28px;
  font-weight: 650;
  letter-spacing: -0.025em;
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.workspace-heading p {
  margin-top: 7px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.5;
}

.workspace-back-button {
  min-height: 36px;
  padding: 0;
  border: 0;
  color: var(--accent);
  background: transparent;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.workspace-back-button:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.workspace-tabs {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  border-bottom: 1px solid var(--border);
}

.workspace-tabs button {
  min-height: 44px;
  padding: 0 16px;
  border: 0;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  color: var(--text-secondary);
  background: transparent;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.workspace-tabs button:hover {
  color: var(--text-primary);
}

.workspace-tabs button[aria-pressed='true'] {
  border-bottom-color: var(--accent);
  color: var(--accent);
}

.workspace-panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.workspace-panel-heading p {
  margin-top: 5px;
  color: var(--text-secondary);
  font-size: 14px;
}

.collaborator-area {
  display: grid;
  gap: 20px;
}

.collaborator-area-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.collaborator-area-heading h3 {
  margin-top: 10px;
  font-size: 24px;
  font-weight: 650;
  letter-spacing: -0.02em;
  line-height: 1.25;
  overflow-wrap: anywhere;
}

.collaborator-area-heading p {
  margin-top: 5px;
  color: var(--text-secondary);
  font-size: 14px;
}

.collaborator-area .panel-heading h4 {
  font-size: 17px;
  font-weight: 650;
}

.collaborator-area .workspace-form h5 {
  font-size: 15px;
  font-weight: 650;
}

.collaborator-activity-list,
.collaborator-task-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.collaborator-activity-list li,
.collaborator-task-list li {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 24px;
  border-bottom: 1px solid var(--border);
}

.collaborator-activity-list li:last-child,
.collaborator-task-list li:last-child {
  border-bottom: 0;
}

.collaborator-activity-list li > div,
.collaborator-task-content {
  min-width: 0;
}

.collaborator-activity-list time,
.collaborator-task-content time {
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.collaborator-activity-list li p,
.collaborator-task-content > p {
  margin-top: 6px;
  color: var(--text-primary);
  font-size: 14px;
  line-height: 1.55;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.collaborator-task-content > time {
  display: block;
  margin-top: 8px;
  font-weight: 400;
}

.collaborator-task-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.collaborator-task-summary strong {
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 650;
  overflow-wrap: anywhere;
}

.task-status {
  display: inline-flex;
  min-height: 24px;
  align-items: center;
  padding: 3px 9px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
}

.task-status.is-pending {
  color: #704b00;
  background: #fff3d4;
}

.task-status.is-in_progress {
  color: #174b86;
  background: #e4f0ff;
}

.task-status.is-completed {
  color: #126342;
  background: #e1f4e9;
}

.inline-assignment {
  display: flex;
  align-items: center;
  gap: 10px;
}

.team-controls {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.inline-assignment select,
.daily-filter select {
  min-height: 42px;
  min-width: 220px;
  padding: 8px 10px;
  border: 1px solid #c8d3df;
  border-radius: 7px;
  color: var(--text-primary);
  background: var(--surface);
  font: inherit;
  font-size: 14px;
}

.helper-text {
  max-width: 340px;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.5;
}

.workspace-form {
  display: grid;
  gap: 18px;
  padding: 24px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-muted);
}

.workspace-form h4 {
  font-size: 16px;
  font-weight: 650;
}

.workspace-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.workspace-form-grid-three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.workspace-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.workspace-table {
  min-width: 720px;
}

.workspace-table tbody th[scope='row'] {
  min-width: 160px;
}

.meeting-report-list {
  display: grid;
}

.meeting-report {
  padding: 22px 24px;
  border-bottom: 1px solid var(--border);
}

.meeting-report:last-child {
  border-bottom: 0;
}

.meeting-report-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.meeting-date {
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
}

.meeting-report h4 {
  margin-top: 5px;
  font-size: 16px;
  font-weight: 650;
}

.meeting-report > p {
  margin-top: 14px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.daily-log-sections {
  display: grid;
  gap: 20px;
}

.daily-filter {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 18px 24px 0;
}

.daily-filter label {
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 600;
}

.activity-description {
  min-width: 260px;
  max-width: 480px;
  white-space: pre-wrap;
}

.document-upload-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: end;
  gap: 16px;
  padding: 22px 24px;
  border-bottom: 1px solid var(--border);
}

.document-upload-controls .primary-button {
  white-space: nowrap;
}

.document-list {
  padding: 0;
  margin: 0;
  list-style: none;
}

.document-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 24px;
  border-bottom: 1px solid var(--border);
}

.document-list li:last-child {
  border-bottom: 0;
}

.document-list li > div {
  min-width: 0;
  overflow-wrap: anywhere;
}

.document-list strong {
  display: block;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.document-list li span {
  display: block;
  margin-top: 4px;
  color: var(--text-secondary);
  font-size: 12px;
}

.expenses-table {
  min-width: 900px;
}

.quotation-sections {
  display: grid;
  gap: 20px;
}

.quotation-search-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 16px;
  padding: 22px 24px;
}

.quotation-search-form .primary-button {
  min-width: 140px;
}

.quotation-product-list {
  padding: 0;
  margin: 0;
  list-style: decimal inside;
}

.quotation-product {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 20px;
  padding: 16px 24px;
  border-top: 1px solid var(--border);
}

.quotation-product.is-selected {
  background: var(--accent-soft);
}

.quotation-product-info {
  display: grid;
  min-width: 0;
  gap: 5px;
}

.quotation-product-info a,
.quotations-table a {
  color: var(--accent);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}

.quotation-product-info span {
  color: var(--text-secondary);
  font-size: 13px;
}

.quotation-product > strong,
.quotation-shipping-option > strong,
.quotation-total > strong,
.quotations-table strong {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.quotation-shipping-form {
  display: grid;
  gap: 18px;
  padding: 22px 24px;
}

.quotation-shipping-disclaimer,
.quotation-draft-notice {
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.5;
}

.quotation-draft-notice {
  max-width: 70ch;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface);
}

.quotation-shipping-fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.quotation-shipping-actions {
  display: flex;
  justify-content: flex-end;
}

.quotation-shipping-options {
  display: grid;
  gap: 0;
  padding: 0 24px;
  border: 0;
}

.quotation-shipping-options legend {
  padding-bottom: 12px;
  font-size: 14px;
  font-weight: 600;
}

.quotation-shipping-option {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 14px;
  min-height: 64px;
  padding: 10px 0;
  border-top: 1px solid var(--border);
  cursor: pointer;
}

.quotation-shipping-option > span {
  display: grid;
  gap: 4px;
}

.quotation-shipping-option > span > span {
  color: var(--text-secondary);
  font-size: 13px;
}

.quotation-total {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 16px;
  padding: 18px 24px;
  border-top: 1px solid var(--border);
}

.quotation-total > span {
  color: var(--text-secondary);
}

.quotations-table {
  min-width: 940px;
}

.quotation-history-error {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 0 24px 20px;
}

.quotation-history-error .notice {
  padding: 0;
}

.project-dialog,
.collaborator-dialog {
  width: min(520px, calc(100vw - 32px));
  max-width: none;
  max-height: calc(100vh - 32px);
  margin: auto;
  padding: 0;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 12px;
  color: var(--text-primary);
  background: var(--surface);
}

.project-dialog::backdrop {
  background: rgb(10 15 25 / 68%);
  backdrop-filter: blur(3px);
}

.project-form,
.collaborator-form {
  padding: 28px;
}

.dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 24px;
}

.dialog-header h2 {
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.02em;
}

.dialog-header p {
  margin-top: 6px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.5;
}

.dialog-close-button {
  min-height: 36px;
  flex: 0 0 auto;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text-secondary);
  background: var(--surface);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
}

.dialog-close-button:hover:not(:disabled) {
  border-color: var(--border);
  background: var(--surface-muted);
}

.form-fields {
  display: grid;
  gap: 18px;
}

.form-field {
  display: grid;
  gap: 7px;
}

.form-field label {
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.form-field input,
.form-field textarea,
.form-field select {
  width: 100%;
  min-height: 42px;
  padding: 9px 11px;
  border: 1px solid #c8d3df;
  border-radius: 12px;
  color: var(--text-primary);
  background: var(--surface);
  font: inherit;
  font-size: 14px;
}

.project-form .form-field input,
.project-form .form-field textarea,
.project-form .form-field select {
  padding: 11px 13px;
  border-color: #d1d9e4;
  border-radius: 12px;
  transition:
    border-color 140ms ease,
    box-shadow 140ms ease;
}

.project-form .form-field input:focus,
.project-form .form-field textarea:focus,
.project-form .form-field select:focus {
  border-color: #22a06b;
  outline: none;
  box-shadow: 0 0 0 3px rgb(34 160 107 / 16%);
}

.project-save-button {
  color: #ffffff;
  background: #16834f;
}

.project-save-button:hover:not(:disabled) {
  background: #116b40;
}

.form-field textarea {
  min-height: 96px;
  resize: vertical;
}

.form-field input:disabled,
.form-field textarea:disabled,
.form-field select:disabled {
  color: var(--text-muted);
  background: var(--surface-muted);
  cursor: not-allowed;
}

.form-error {
  margin-top: 16px;
  color: var(--danger);
  font-size: 14px;
  line-height: 1.5;
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 28px;
  padding-top: 20px;
  border-top: 1px solid var(--border);
}

@media (max-width: 700px) {
  .projects-page {
    padding: 40px 24px;
  }

  .page-header {
    margin-bottom: 28px;
  }

  table {
    min-width: 720px;
  }

  .workspace-form-grid-three {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .document-upload-controls {
    grid-template-columns: 1fr 1fr;
  }

  .document-upload-controls .primary-button {
    grid-column: 1 / -1;
    justify-self: start;
  }

  .quotation-shipping-fields {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 420px) {
  .projects-page {
    padding: 32px 16px;
  }

  .page-header {
    align-items: flex-start;
  }

  .page-header-actions {
    align-items: flex-end;
    flex-direction: column-reverse;
    gap: 8px;
  }

  .project-form {
    padding: 22px;
  }

  .collaborator-form {
    padding: 22px;
  }

  .collaborators-panel-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .workspace-heading {
    flex-direction: column;
    gap: 12px;
  }

  .workspace-tabs button {
    padding: 0 12px;
  }

  .workspace-panel-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .inline-assignment {
    align-items: stretch;
    flex-direction: column;
    width: 100%;
  }

  .team-controls {
    align-items: stretch;
    flex-direction: column;
    width: 100%;
  }

  .inline-assignment select {
    width: 100%;
  }

  .workspace-form-grid,
  .workspace-form-grid-three,
  .document-upload-controls {
    grid-template-columns: 1fr;
  }

  .document-upload-controls .primary-button {
    grid-column: auto;
  }

  .daily-filter {
    align-items: stretch;
    flex-direction: column;
    padding-right: 16px;
    padding-left: 16px;
  }

  .daily-filter select {
    width: 100%;
  }

  .quotation-search-form,
  .quotation-shipping-fields {
    grid-template-columns: 1fr;
  }

  .quotation-search-form,
  .quotation-shipping-form {
    padding: 18px 16px;
  }

  .quotation-product {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 10px;
    padding: 16px;
  }

  .quotation-product > strong {
    grid-column: 1;
    grid-row: 2;
  }

  .quotation-product > button {
    grid-column: 2;
    grid-row: 1 / span 2;
  }

  .quotation-shipping-options {
    padding-right: 16px;
    padding-left: 16px;
  }

  .quotation-total {
    align-items: flex-start;
    justify-content: space-between;
    padding: 18px 16px;
  }

  .quotation-total > span {
    flex-basis: 100%;
  }

  .meeting-report,
  .workspace-form {
    padding: 18px 16px;
  }

  .collaborator-activity-list li,
  .collaborator-task-list li {
    gap: 12px;
    padding: 16px;
  }

  .document-list li {
    padding-right: 16px;
    padding-left: 16px;
  }
}

:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
}
```

### `src/renderer/src/assets/wavy-lines.svg`

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1422 800" opacity="0.3">
  <defs>
    <linearGradient x1="50%" y1="0%" x2="50%" y2="100%" id="oooscillate-grad">
      <stop stop-color="hsl(206, 75%, 49%)" stop-opacity="1" offset="0%"></stop>
      <stop stop-color="hsl(331, 90%, 56%)" stop-opacity="1" offset="100%"></stop>
    </linearGradient>
  </defs>
  <g stroke-width="1" stroke="url(#oooscillate-grad)" fill="none" stroke-linecap="round">
    <path d="M 0 448 Q 355.5 -100 711 400 Q 1066.5 900 1422 448" opacity="0.05"></path>
    <path d="M 0 420 Q 355.5 -100 711 400 Q 1066.5 900 1422 420" opacity="0.11"></path>
    <path d="M 0 392 Q 355.5 -100 711 400 Q 1066.5 900 1422 392" opacity="0.18"></path>
    <path d="M 0 364 Q 355.5 -100 711 400 Q 1066.5 900 1422 364" opacity="0.24"></path>
    <path d="M 0 336 Q 355.5 -100 711 400 Q 1066.5 900 1422 336" opacity="0.30"></path>
    <path d="M 0 308 Q 355.5 -100 711 400 Q 1066.5 900 1422 308" opacity="0.37"></path>
    <path d="M 0 280 Q 355.5 -100 711 400 Q 1066.5 900 1422 280" opacity="0.43"></path>
    <path d="M 0 252 Q 355.5 -100 711 400 Q 1066.5 900 1422 252" opacity="0.49"></path>
    <path d="M 0 224 Q 355.5 -100 711 400 Q 1066.5 900 1422 224" opacity="0.56"></path>
    <path d="M 0 196 Q 355.5 -100 711 400 Q 1066.5 900 1422 196" opacity="0.62"></path>
    <path d="M 0 168 Q 355.5 -100 711 400 Q 1066.5 900 1422 168" opacity="0.68"></path>
    <path d="M 0 140 Q 355.5 -100 711 400 Q 1066.5 900 1422 140" opacity="0.75"></path>
    <path d="M 0 112 Q 355.5 -100 711 400 Q 1066.5 900 1422 112" opacity="0.81"></path>
    <path d="M 0 84 Q 355.5 -100 711 400 Q 1066.5 900 1422 84" opacity="0.87"></path>
    <path d="M 0 56 Q 355.5 -100 711 400 Q 1066.5 900 1422 56" opacity="0.94"></path>
  </g>
</svg>
```

### `src/renderer/src/components/CollaboratorFormDialog.tsx`

```tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'

interface CollaboratorFormDialogProps {
  collaborator?: Collaborator
  isSaving: boolean
  onClose: () => void
  onSave: (input: CreateCollaboratorInput | UpdateCollaboratorInput) => Promise<void>
}

export function CollaboratorFormDialog({
  collaborator,
  isSaving,
  onClose,
  onSave
}: CollaboratorFormDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(collaborator?.name ?? '')
  const [email, setEmail] = useState(collaborator?.email ?? '')
  const [role, setRole] = useState(collaborator?.role ?? '')
  const [hourlyRate, setHourlyRate] = useState(collaborator?.default_hourly_rate.toString() ?? '0')
  const [isActive, setIsActive] = useState(collaborator?.is_active ?? true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) dialog.showModal()

    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    const parsedHourlyRate = Number(hourlyRate)
    if (!Number.isFinite(parsedHourlyRate) || parsedHourlyRate < 0) {
      setError('Informe um valor por hora igual ou maior que zero.')
      return
    }

    try {
      const input = {
        name: name.trim(),
        email: email.trim(),
        role: role.trim(),
        default_hourly_rate: parsedHourlyRate,
        is_active: isActive
      }

      await onSave(collaborator ? { ...input, id: collaborator.id } : input)
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o colaborador. Tente novamente.'
      )
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog collaborator-dialog"
      aria-labelledby="collaborator-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) onClose()
      }}
    >
      <form className="project-form collaborator-form" onSubmit={handleSubmit}>
        <header className="dialog-header">
          <div>
            <h2 id="collaborator-dialog-title">
              {collaborator ? 'Editar Colaborador' : 'Novo Colaborador'}
            </h2>
            <p>
              {collaborator
                ? 'Atualize os dados do colaborador.'
                : 'Preencha os dados para adicionar um colaborador.'}
            </p>
          </div>
          <button
            className="dialog-close-button"
            type="button"
            onClick={onClose}
            disabled={isSaving}
          >
            Fechar
          </button>
        </header>

        <div className="form-fields">
          <div className="form-field">
            <label htmlFor="collaborator-name">Nome</label>
            <input
              id="collaborator-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-email">E-mail</label>
            <input
              id="collaborator-email"
              name="email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-role">Função</label>
            <input
              id="collaborator-role"
              name="role"
              type="text"
              value={role}
              onChange={(event) => setRole(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-hourly-rate">Valor/Hora</label>
            <input
              id="collaborator-hourly-rate"
              name="default_hourly_rate"
              type="number"
              min="0"
              step="0.01"
              value={hourlyRate}
              onChange={(event) => setHourlyRate(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="collaborator-status">Status</label>
            <select
              id="collaborator-status"
              name="is_active"
              value={isActive ? 'active' : 'inactive'}
              onChange={(event) => setIsActive(event.target.value === 'active')}
              disabled={isSaving}
            >
              <option value="active">Ativo</option>
              <option value="inactive">Inativo</option>
            </select>
          </div>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={isSaving}>
            Cancelar
          </button>
          <button className="primary-button" type="submit" disabled={isSaving}>
            {isSaving ? 'Salvando...' : 'Salvar'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
```

### `src/renderer/src/components/CollaboratorsPage.tsx`

```tsx
import { useState } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'
import { useCollaborators } from '../hooks/useCollaborators'
import { CollaboratorFormDialog } from './CollaboratorFormDialog'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

export function CollaboratorsPage(): React.JSX.Element {
  const { collaborators, isLoading, isSaving, error, createCollaborator, updateCollaborator } =
    useCollaborators()
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [collaboratorToEdit, setCollaboratorToEdit] = useState<Collaborator | null>(null)

  function closeForm(): void {
    setIsFormOpen(false)
    setCollaboratorToEdit(null)
  }

  function saveCollaborator(
    input: CreateCollaboratorInput | UpdateCollaboratorInput
  ): Promise<void> {
    return 'id' in input ? updateCollaborator(input) : createCollaborator(input)
  }

  return (
    <>
      <section className="projects-panel" aria-labelledby="collaborators-heading">
        <div className="panel-heading collaborators-panel-heading">
          <div>
            <h2 id="collaborators-heading">Todos os colaboradores</h2>
            <p>Gerencie as pessoas que participam dos projetos.</p>
          </div>
          <button
            className="primary-button"
            type="button"
            onClick={() => {
              setCollaboratorToEdit(null)
              setIsFormOpen(true)
            }}
          >
            Novo Colaborador
          </button>
        </div>

        {isLoading ? (
          <p className="notice" role="status">
            Carregando colaboradores...
          </p>
        ) : error ? (
          <p className="notice error-notice" role="alert">
            Não foi possível carregar os colaboradores: {error}
          </p>
        ) : collaborators.length === 0 ? (
          <p className="notice empty-notice">Nenhum colaborador cadastrado</p>
        ) : (
          <div className="table-wrapper">
            <table className="collaborators-table">
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">Função</th>
                  <th scope="col">Valor/Hora</th>
                  <th scope="col">Status</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {collaborators.map((collaborator) => (
                  <tr key={collaborator.id}>
                    <th scope="row">
                      <span>{collaborator.name}</span>
                      <span className="collaborator-email">{collaborator.email}</span>
                    </th>
                    <td>{collaborator.role}</td>
                    <td>{currencyFormatter.format(collaborator.default_hourly_rate)}</td>
                    <td>
                      <span
                        className={`status-value ${collaborator.is_active ? 'is-active' : 'is-inactive'}`}
                      >
                        {collaborator.is_active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => {
                          setCollaboratorToEdit(collaborator)
                          setIsFormOpen(true)
                        }}
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isFormOpen && (
        <CollaboratorFormDialog
          collaborator={collaboratorToEdit ?? undefined}
          isSaving={isSaving}
          onClose={closeForm}
          onSave={saveCollaborator}
        />
      )}
    </>
  )
}
```

### `src/renderer/src/components/ProjectFormDialog.tsx`

```tsx
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type {
  CreateProjectInput,
  Project,
  ProjectStatus,
  UpdateProjectInput
} from '../../../shared/project'

interface ProjectFormDialogProps {
  isSaving: boolean
  project?: Project
  onClose: () => void
  onSave: (input: CreateProjectInput | UpdateProjectInput) => Promise<void>
}

const projectStatuses: ProjectStatus[] = ['Ativo', 'Pausado', 'Concluído']

function isProjectStatus(value: string): value is ProjectStatus {
  return projectStatuses.some((projectStatus) => projectStatus === value)
}

function getInitialStatus(status: string | undefined): ProjectStatus | '' {
  switch (status) {
    case undefined:
      return 'Ativo'
    case 'Ativo':
    case 'active':
      return 'Ativo'
    case 'Pausado':
    case 'paused':
      return 'Pausado'
    case 'Concluído':
    case 'completed':
      return 'Concluído'
    default:
      return ''
  }
}

export function ProjectFormDialog({
  isSaving,
  project,
  onClose,
  onSave
}: ProjectFormDialogProps): React.JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(project?.name ?? '')
  const [description, setDescription] = useState(project?.description ?? '')
  const [status, setStatus] = useState<ProjectStatus | ''>(getInitialStatus(project?.status))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (!dialog.open) dialog.showModal()

    return () => {
      if (dialog.open) dialog.close()
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    if (!name.trim()) {
      setError('Informe o nome do projeto.')
      return
    }

    if (!isProjectStatus(status)) {
      setError('Selecione um status válido para o projeto.')
      return
    }

    try {
      const input = { name: name.trim(), description: description.trim(), status }
      await onSave(project ? { ...input, id: project.id } : input)
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o projeto. Tente novamente.'
      )
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="project-dialog"
      aria-labelledby="project-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!isSaving) onClose()
      }}
    >
      <form className="project-form" onSubmit={handleSubmit}>
        <header className="dialog-header">
          <div>
            <h2 id="project-dialog-title">{project ? 'Editar Projeto' : 'Novo Projeto'}</h2>
            <p>
              {project
                ? 'Atualize os dados do projeto.'
                : 'Preencha os dados para adicionar um projeto à lista.'}
            </p>
          </div>
          <button
            className="dialog-close-button"
            type="button"
            onClick={onClose}
            disabled={isSaving}
          >
            Fechar
          </button>
        </header>

        <div className="form-fields">
          <div className="form-field">
            <label htmlFor="project-name">Nome</label>
            <input
              id="project-name"
              name="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="off"
              required
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="project-description">Descrição</label>
            <textarea
              id="project-description"
              name="description"
              rows={4}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              disabled={isSaving}
            />
          </div>

          <div className="form-field">
            <label htmlFor="project-status">Status</label>
            <select
              id="project-status"
              name="status"
              required
              value={status}
              onChange={(event) => {
                if (isProjectStatus(event.target.value)) setStatus(event.target.value)
              }}
              disabled={isSaving}
            >
              {status === '' && (
                <option value="" disabled>
                  Selecione um status
                </option>
              )}
              {projectStatuses.map((projectStatus) => (
                <option key={projectStatus} value={projectStatus}>
                  {projectStatus}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <footer className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose} disabled={isSaving}>
            Cancelar
          </button>
          <button className="primary-button project-save-button" type="submit" disabled={isSaving}>
            {isSaving ? 'Salvando...' : 'Salvar'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
```

### `src/renderer/src/components/ProjectWorkspace.tsx`

```tsx
import { useState } from 'react'
import type { Project } from '../../../shared/project'
import { useProjectWorkspace } from '../hooks/useProjectWorkspace'
import { DailyLogTab } from './project-workspace/DailyLogTab'
import { MeetingReportsTab } from './project-workspace/MeetingReportsTab'
import { ProjectExpensesTab } from './project-workspace/ProjectExpensesTab'
import { PartQuotationsTab } from './project-workspace/PartQuotationsTab'
import { ProjectTeamTab } from './project-workspace/ProjectTeamTab'
import type { ProjectExpenseInput } from '../../../shared/project-workspace'

type WorkspaceTab = 'team' | 'meetings' | 'daily-log' | 'expenses' | 'quotations'

interface ProjectWorkspaceProps {
  project: Project
  onBack: () => void
}

const tabs: { id: WorkspaceTab; label: string }[] = [
  { id: 'team', label: 'Equipe' },
  { id: 'meetings', label: 'Reuniões' },
  { id: 'daily-log', label: 'Diário' },
  { id: 'expenses', label: 'Despesas' },
  { id: 'quotations', label: 'Cotações de Peças' }
]

export function ProjectWorkspace({ project, onBack }: ProjectWorkspaceProps): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('team')
  const [expenseDraft, setExpenseDraft] = useState<ProjectExpenseInput | null>(null)
  const workspace = useProjectWorkspace(project.id)

  function openExpenseDraft(draft: ProjectExpenseInput): void {
    setExpenseDraft(draft)
    setActiveTab('expenses')
  }

  return (
    <section className="workspace">
      <header className="workspace-heading">
        <div>
          <button className="workspace-back-button" type="button" onClick={onBack}>
            Voltar aos projetos
          </button>
          <h2>{project.name}</h2>
          {project.description && <p>{project.description}</p>}
        </div>
        <span className="status-value">{project.status}</span>
      </header>

      <nav className="workspace-tabs" aria-label={`Seções do projeto ${project.name}`}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {workspace.isLoading ? (
        <section className="projects-panel" aria-live="polite">
          <p className="notice" role="status">
            Carregando dados do projeto...
          </p>
        </section>
      ) : workspace.error ? (
        <section className="projects-panel">
          <p className="notice error-notice" role="alert">
            Não foi possível carregar os dados deste projeto: {workspace.error}
          </p>
        </section>
      ) : (
        <>
          {activeTab === 'team' && (
            <ProjectTeamTab
              projectId={project.id}
              team={workspace.team}
              availableCollaborators={workspace.availableCollaborators}
              activities={workspace.activities}
              tasks={workspace.tasks}
              isSaving={workspace.isSaving}
              onAssign={workspace.assignCollaborator}
              onCreateCollaborator={workspace.createCollaborator}
              onCreateActivity={workspace.createActivity}
              onUpdateActivity={workspace.updateActivity}
              onCreateTask={workspace.createTask}
              onUpdateTask={workspace.updateTask}
              onRemove={workspace.removeCollaborator}
            />
          )}
          {activeTab === 'meetings' && (
            <MeetingReportsTab
              reports={workspace.meetings}
              projectId={project.id}
              isSaving={workspace.isSaving}
              onSave={(input) =>
                'id' in input ? workspace.updateMeeting(input) : workspace.createMeeting(input)
              }
            />
          )}
          {activeTab === 'daily-log' && (
            <DailyLogTab
              projectId={project.id}
              team={workspace.team}
              activities={workspace.activities}
              documents={workspace.documents}
              isSaving={workspace.isSaving}
              isUploading={workspace.isUploading}
              onSave={(input) =>
                'id' in input ? workspace.updateActivity(input) : workspace.createActivity(input)
              }
              onUploadDocument={workspace.uploadDocument}
              onOpenDocument={workspace.openDocument}
            />
          )}
          {activeTab === 'expenses' && (
            <ProjectExpensesTab
              expenses={workspace.expenses}
              projectId={project.id}
              isSaving={workspace.isSaving}
              initialExpenseDraft={expenseDraft}
              onExpenseDraftDismiss={() => setExpenseDraft(null)}
              onSave={(input) =>
                'id' in input ? workspace.updateExpense(input) : workspace.createExpense(input)
              }
            />
          )}
          {activeTab === 'quotations' && (
            <PartQuotationsTab projectId={project.id} onQuotationSaved={openExpenseDraft} />
          )}
        </>
      )}
    </section>
  )
}
```

### `src/renderer/src/components/project-workspace/CollaboratorProjectArea.tsx`

```tsx
import { useMemo, useState } from 'react'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityInput,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput
} from '../../../../shared/project-workspace'
import type { ProjectCollaborator } from '../../../../shared/project-workspace'

interface CollaboratorProjectAreaProps {
  projectId: number
  collaborator: ProjectCollaborator
  activities: DailyActivity[]
  tasks: CollaboratorTask[]
  isSaving: boolean
  onSaveActivity: (input: DailyActivityInput | UpdateDailyActivityInput) => Promise<void>
  onSaveTask: (input: CollaboratorTaskInput | UpdateCollaboratorTaskInput) => Promise<void>
  onBack: () => void
}

type TaskStatus = CollaboratorTask['status']

const taskStatusLabels: Record<TaskStatus, string> = {
  pending: 'Pendente',
  in_progress: 'Em andamento',
  completed: 'Concluída'
}

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function CollaboratorProjectArea({
  projectId,
  collaborator,
  activities,
  tasks,
  isSaving,
  onSaveActivity,
  onSaveTask,
  onBack
}: CollaboratorProjectAreaProps): React.JSX.Element {
  const [activityDate, setActivityDate] = useState(getToday)
  const [activityDescription, setActivityDescription] = useState('')
  const [editingActivity, setEditingActivity] = useState<DailyActivity | null>(null)
  const [activityError, setActivityError] = useState<string | null>(null)
  const [isTaskFormOpen, setIsTaskFormOpen] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDescription, setTaskDescription] = useState('')
  const [taskDueDate, setTaskDueDate] = useState(getToday)
  const [taskStatus, setTaskStatus] = useState<TaskStatus>('pending')
  const [editingTask, setEditingTask] = useState<CollaboratorTask | null>(null)
  const [taskError, setTaskError] = useState<string | null>(null)

  const collaboratorActivities = useMemo(
    () =>
      activities
        .filter((activity) => activity.collaborator_id === collaborator.id)
        .sort(
          (first, second) =>
            second.activity_date.localeCompare(first.activity_date) || second.id - first.id
        ),
    [activities, collaborator.id]
  )

  const collaboratorTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.collaborator_id === collaborator.id)
        .sort(
          (first, second) => first.due_date.localeCompare(second.due_date) || first.id - second.id
        ),
    [collaborator.id, tasks]
  )

  function resetActivityForm(): void {
    setActivityDate(getToday())
    setActivityDescription('')
    setEditingActivity(null)
    setActivityError(null)
  }

  function openActivityForEdit(activity: DailyActivity): void {
    setActivityDate(activity.activity_date)
    setActivityDescription(activity.description)
    setEditingActivity(activity)
    setActivityError(null)
  }

  async function handleActivitySubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setActivityError(null)

    try {
      const input = {
        project_id: projectId,
        collaborator_id: collaborator.id,
        activity_date: activityDate,
        description: activityDescription.trim()
      }
      await onSaveActivity(editingActivity ? { ...input, id: editingActivity.id } : input)
      resetActivityForm()
    } catch (cause) {
      setActivityError(
        cause instanceof Error ? cause.message : 'Não foi possível registrar a atividade.'
      )
    }
  }

  function resetTaskForm(): void {
    setIsTaskFormOpen(false)
    setTaskTitle('')
    setTaskDescription('')
    setTaskDueDate(getToday())
    setTaskStatus('pending')
    setEditingTask(null)
    setTaskError(null)
  }

  function openNewTaskForm(): void {
    setEditingTask(null)
    setTaskTitle('')
    setTaskDescription('')
    setTaskDueDate(getToday())
    setTaskStatus('pending')
    setTaskError(null)
    setIsTaskFormOpen(true)
  }

  function openTaskForEdit(task: CollaboratorTask): void {
    setEditingTask(task)
    setTaskTitle(task.title)
    setTaskDescription(task.description)
    setTaskDueDate(task.due_date)
    setTaskStatus(task.status)
    setTaskError(null)
    setIsTaskFormOpen(true)
  }

  async function handleTaskSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setTaskError(null)

    try {
      const input = {
        project_id: projectId,
        collaborator_id: collaborator.id,
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        due_date: taskDueDate,
        status: taskStatus
      }
      await onSaveTask(editingTask ? { ...input, id: editingTask.id } : input)
      resetTaskForm()
    } catch (cause) {
      setTaskError(cause instanceof Error ? cause.message : 'Não foi possível salvar a tarefa.')
    }
  }

  return (
    <div className="collaborator-area">
      <header className="collaborator-area-heading">
        <div>
          <button className="workspace-back-button" type="button" onClick={onBack}>
            Voltar para a equipe
          </button>
          <h3>Área de {collaborator.name}</h3>
          <p>{collaborator.role}</p>
        </div>
      </header>

      <section className="projects-panel" aria-labelledby="collaborator-activity-heading">
        <div className="panel-heading">
          <h4 id="collaborator-activity-heading">O que já fez</h4>
        </div>

        <form className="workspace-form" onSubmit={handleActivitySubmit}>
          <h5>{editingActivity ? 'Editar atividade' : 'Registrar atividade realizada'}</h5>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="collaborator-activity-date">Data</label>
              <input
                id="collaborator-activity-date"
                type="date"
                value={activityDate}
                onChange={(event) => setActivityDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="collaborator-activity-description">O que foi feito</label>
              <textarea
                id="collaborator-activity-description"
                rows={3}
                value={activityDescription}
                onChange={(event) => setActivityDescription(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          </div>
          {activityError && (
            <p className="form-error" role="alert">
              {activityError}
            </p>
          )}
          <div className="workspace-form-actions">
            {editingActivity && (
              <button
                className="secondary-button"
                type="button"
                onClick={resetActivityForm}
                disabled={isSaving}
              >
                Cancelar edição
              </button>
            )}
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving
                ? 'Salvando...'
                : editingActivity
                  ? 'Salvar atividade'
                  : 'Registrar atividade'}
            </button>
          </div>
        </form>

        {collaboratorActivities.length === 0 ? (
          <p className="notice empty-notice">Nenhuma atividade registrada para este colaborador.</p>
        ) : (
          <ul className="collaborator-activity-list">
            {collaboratorActivities.map((activity) => (
              <li key={activity.id}>
                <div>
                  <time dateTime={activity.activity_date}>
                    {formatDate(activity.activity_date)}
                  </time>
                  <p>{activity.description}</p>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => openActivityForEdit(activity)}
                  disabled={isSaving}
                >
                  Editar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="projects-panel" aria-labelledby="collaborator-tasks-heading">
        <div className="panel-heading workspace-panel-heading">
          <div>
            <h4 id="collaborator-tasks-heading">O que deve fazer</h4>
            <p>Atribuições futuras com prazo e acompanhamento de status.</p>
          </div>
          {!isTaskFormOpen && (
            <button className="primary-button" type="button" onClick={openNewTaskForm}>
              Nova tarefa
            </button>
          )}
        </div>

        {isTaskFormOpen && (
          <form className="workspace-form" onSubmit={handleTaskSubmit}>
            <h5>{editingTask ? 'Editar tarefa' : 'Adicionar tarefa'}</h5>
            <div className="workspace-form-grid workspace-form-grid-three">
              <div className="form-field">
                <label htmlFor="collaborator-task-title">Tarefa</label>
                <input
                  id="collaborator-task-title"
                  type="text"
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  required
                  disabled={isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="collaborator-task-due-date">Prazo</label>
                <input
                  id="collaborator-task-due-date"
                  type="date"
                  value={taskDueDate}
                  onChange={(event) => setTaskDueDate(event.target.value)}
                  required
                  disabled={isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="collaborator-task-status">Status</label>
                <select
                  id="collaborator-task-status"
                  value={taskStatus}
                  onChange={(event) => {
                    const value = event.target.value
                    if (value === 'pending' || value === 'in_progress' || value === 'completed') {
                      setTaskStatus(value)
                    }
                  }}
                  disabled={isSaving}
                >
                  <option value="pending">Pendente</option>
                  <option value="in_progress">Em andamento</option>
                  <option value="completed">Concluída</option>
                </select>
              </div>
            </div>
            <div className="form-field">
              <label htmlFor="collaborator-task-description">Detalhes</label>
              <textarea
                id="collaborator-task-description"
                rows={3}
                value={taskDescription}
                onChange={(event) => setTaskDescription(event.target.value)}
                disabled={isSaving}
              />
            </div>
            {taskError && (
              <p className="form-error" role="alert">
                {taskError}
              </p>
            )}
            <div className="workspace-form-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={resetTaskForm}
                disabled={isSaving}
              >
                Cancelar
              </button>
              <button className="primary-button" type="submit" disabled={isSaving}>
                {isSaving ? 'Salvando...' : editingTask ? 'Salvar alterações' : 'Salvar tarefa'}
              </button>
            </div>
          </form>
        )}

        {collaboratorTasks.length === 0 ? (
          <p className="notice empty-notice">Nenhuma tarefa atribuída a este colaborador.</p>
        ) : (
          <ul className="collaborator-task-list">
            {collaboratorTasks.map((task) => (
              <li key={task.id}>
                <div className="collaborator-task-content">
                  <div className="collaborator-task-summary">
                    <strong>{task.title}</strong>
                    <span className={`task-status is-${task.status}`}>
                      {taskStatusLabels[task.status]}
                    </span>
                  </div>
                  {task.description && <p>{task.description}</p>}
                  <time dateTime={task.due_date}>Prazo: {formatDate(task.due_date)}</time>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => openTaskForEdit(task)}
                  disabled={isSaving}
                >
                  Editar
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

### `src/renderer/src/components/project-workspace/DailyLogTab.tsx`

```tsx
import { useMemo, useState } from 'react'
import type {
  ProjectCollaborator,
  DailyActivity,
  DailyActivityInput,
  ProjectDocument,
  UpdateDailyActivityInput,
  UploadProjectDocumentInput
} from '../../../../shared/project-workspace'

interface DailyLogTabProps {
  projectId: number
  team: ProjectCollaborator[]
  activities: DailyActivity[]
  documents: ProjectDocument[]
  isSaving: boolean
  isUploading: boolean
  onSave: (input: DailyActivityInput | UpdateDailyActivityInput) => Promise<void>
  onUploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  onOpenDocument: (documentId: number) => Promise<void>
}

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

function formatFileSize(fileSize: number): string {
  if (fileSize < 1024) return `${fileSize} bytes`
  return `${(fileSize / 1024).toFixed(1)} KB`
}

export function DailyLogTab({
  projectId,
  team,
  activities,
  documents,
  isSaving,
  isUploading,
  onSave,
  onUploadDocument,
  onOpenDocument
}: DailyLogTabProps): React.JSX.Element {
  const [editingActivity, setEditingActivity] = useState<DailyActivity | null>(null)
  const [activityDate, setActivityDate] = useState(getToday)
  const [activityDescription, setActivityDescription] = useState('')
  const [activityCollaboratorId, setActivityCollaboratorId] = useState<number | null>(null)
  const [filterCollaboratorId, setFilterCollaboratorId] = useState('')
  const [documentCollaboratorId, setDocumentCollaboratorId] = useState('')
  const [documentActivityId, setDocumentActivityId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [documentError, setDocumentError] = useState<string | null>(null)

  const filteredActivities = useMemo(
    () =>
      activities.filter(
        (activity) =>
          filterCollaboratorId === '' || activity.collaborator_id === Number(filterCollaboratorId)
      ),
    [activities, filterCollaboratorId]
  )

  function resetForm(): void {
    setEditingActivity(null)
    setActivityDate(getToday())
    setActivityDescription('')
    setActivityCollaboratorId(null)
    setError(null)
  }

  function openEditForm(activity: DailyActivity): void {
    setEditingActivity(activity)
    setActivityDate(activity.activity_date)
    setActivityDescription(activity.description)
    setActivityCollaboratorId(activity.collaborator_id)
    setError(null)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    try {
      const input = {
        project_id: projectId,
        collaborator_id: activityCollaboratorId,
        activity_date: activityDate,
        description: activityDescription.trim()
      }
      await onSave(editingActivity ? { ...input, id: editingActivity.id } : input)
      resetForm()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o registro diário. Tente novamente.'
      )
    }
  }

  async function handleUpload(): Promise<void> {
    setDocumentError(null)
    try {
      const input: UploadProjectDocumentInput = {
        project_id: projectId,
        collaborator_id: documentCollaboratorId === '' ? null : Number(documentCollaboratorId),
        daily_activity_id: documentActivityId === '' ? null : Number(documentActivityId)
      }
      await onUploadDocument(input)
    } catch (cause) {
      setDocumentError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível enviar o documento. Tente novamente.'
      )
    }
  }

  async function handleOpenDocument(documentId: number): Promise<void> {
    setDocumentError(null)
    try {
      await onOpenDocument(documentId)
    } catch (cause) {
      setDocumentError(
        cause instanceof Error ? cause.message : 'Não foi possível abrir o documento selecionado.'
      )
    }
  }

  return (
    <div className="daily-log-sections">
      <section className="projects-panel" aria-labelledby="daily-log-heading">
        <div className="panel-heading workspace-panel-heading">
          <div>
            <h3 id="daily-log-heading">Diário do projeto</h3>
            <p>Consulte o que foi feito em cada data e por cada colaborador.</p>
          </div>
        </div>

        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>{editingActivity ? 'Editar registro' : 'Registrar atividade'}</h4>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="activity-date">Data</label>
              <input
                id="activity-date"
                type="date"
                value={activityDate}
                onChange={(event) => setActivityDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="activity-collaborator">Colaborador</label>
              <select
                id="activity-collaborator"
                value={activityCollaboratorId ?? ''}
                onChange={(event) =>
                  setActivityCollaboratorId(
                    event.target.value === '' ? null : Number(event.target.value)
                  )
                }
                disabled={isSaving}
              >
                <option value="">Atividade geral do projeto</option>
                {team.map((collaborator) => (
                  <option key={collaborator.id} value={collaborator.id}>
                    {collaborator.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="activity-description">O que foi feito</label>
            <textarea
              id="activity-description"
              rows={4}
              value={activityDescription}
              onChange={(event) => setActivityDescription(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="workspace-form-actions">
            {editingActivity && (
              <button
                className="secondary-button"
                type="button"
                disabled={isSaving}
                onClick={resetForm}
              >
                Cancelar edição
              </button>
            )}
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving
                ? 'Salvando...'
                : editingActivity
                  ? 'Salvar alterações'
                  : 'Registrar atividade'}
            </button>
          </div>
        </form>

        <div className="daily-filter">
          <label htmlFor="activity-filter">Filtrar por colaborador</label>
          <select
            id="activity-filter"
            value={filterCollaboratorId}
            onChange={(event) => setFilterCollaboratorId(event.target.value)}
          >
            <option value="">Toda a equipe</option>
            {team.map((collaborator) => (
              <option key={collaborator.id} value={collaborator.id}>
                {collaborator.name}
              </option>
            ))}
          </select>
        </div>

        {filteredActivities.length === 0 ? (
          <p className="notice empty-notice">Nenhuma atividade registrada neste filtro.</p>
        ) : (
          <div className="table-wrapper">
            <table className="workspace-table daily-activities-table">
              <thead>
                <tr>
                  <th scope="col">Data</th>
                  <th scope="col">Colaborador</th>
                  <th scope="col">O que foi feito</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredActivities.map((activity) => (
                  <tr key={activity.id}>
                    <td>
                      <time dateTime={activity.activity_date}>
                        {formatDate(activity.activity_date)}
                      </time>
                    </td>
                    <td>{activity.collaborator_name ?? 'Projeto'}</td>
                    <td className="activity-description">{activity.description}</td>
                    <td>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => openEditForm(activity)}
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="projects-panel" aria-labelledby="documents-heading">
        <div className="panel-heading">
          <h3 id="documents-heading">Documentos do projeto</h3>
          <p>Os arquivos são copiados para a pasta local de dados do aplicativo.</p>
        </div>
        <div className="document-upload-controls">
          <div className="form-field">
            <label htmlFor="document-collaborator">Vincular ao colaborador</label>
            <select
              id="document-collaborator"
              value={documentCollaboratorId}
              onChange={(event) => setDocumentCollaboratorId(event.target.value)}
              disabled={isUploading}
            >
              <option value="">Sem colaborador específico</option>
              {team.map((collaborator) => (
                <option key={collaborator.id} value={collaborator.id}>
                  {collaborator.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="document-activity">Vincular à atividade</label>
            <select
              id="document-activity"
              value={documentActivityId}
              onChange={(event) => setDocumentActivityId(event.target.value)}
              disabled={isUploading}
            >
              <option value="">Sem atividade específica</option>
              {activities.map((activity) => (
                <option key={activity.id} value={activity.id}>
                  {formatDate(activity.activity_date)} — {activity.description.slice(0, 60)}
                </option>
              ))}
            </select>
          </div>
          <button
            className="primary-button"
            type="button"
            disabled={isUploading}
            onClick={handleUpload}
          >
            {isUploading ? 'Enviando...' : 'Selecionar e enviar documento'}
          </button>
        </div>
        {documentError && (
          <p className="notice error-notice" role="alert">
            {documentError}
          </p>
        )}
        {documents.length === 0 ? (
          <p className="notice empty-notice">Nenhum documento enviado para este projeto.</p>
        ) : (
          <ul className="document-list">
            {documents.map((document) => (
              <li key={document.id}>
                <div>
                  <strong>{document.original_name}</strong>
                  <span>
                    {document.collaborator_name
                      ? `De ${document.collaborator_name}`
                      : 'Documento do projeto'}{' '}
                    · {formatFileSize(document.file_size)}
                  </span>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => handleOpenDocument(document.id)}
                >
                  Abrir
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

### `src/renderer/src/components/project-workspace/MeetingReportsTab.tsx`

```tsx
import { useState } from 'react'
import type {
  MeetingReport,
  MeetingReportInput,
  UpdateMeetingReportInput
} from '../../../../shared/project-workspace'

interface MeetingReportsTabProps {
  reports: MeetingReport[]
  projectId: number
  isSaving: boolean
  onSave: (input: MeetingReportInput | UpdateMeetingReportInput) => Promise<void>
}

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function MeetingReportsTab({
  reports,
  projectId,
  isSaving,
  onSave
}: MeetingReportsTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(false)
  const [editingReport, setEditingReport] = useState<MeetingReport | null>(null)
  const [meetingDate, setMeetingDate] = useState(getToday)
  const [title, setTitle] = useState('')
  const [report, setReport] = useState('')
  const [error, setError] = useState<string | null>(null)

  function openCreateForm(): void {
    setEditingReport(null)
    setMeetingDate(getToday())
    setTitle('')
    setReport('')
    setError(null)
    setIsFormOpen(true)
  }

  function openEditForm(item: MeetingReport): void {
    setEditingReport(item)
    setMeetingDate(item.meeting_date)
    setTitle(item.title)
    setReport(item.report)
    setError(null)
    setIsFormOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)

    try {
      const input = {
        project_id: projectId,
        meeting_date: meetingDate,
        title: title.trim(),
        report: report.trim()
      }
      await onSave(editingReport ? { ...input, id: editingReport.id } : input)
      setIsFormOpen(false)
      setEditingReport(null)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar o relatório. Tente novamente.'
      )
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="meetings-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="meetings-heading">Relatórios de reuniões</h3>
          <p>Registre a data e os principais pontos de cada reunião.</p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova reunião
          </button>
        )}
      </div>

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>{editingReport ? 'Editar relatório' : 'Novo relatório de reunião'}</h4>
          <div className="workspace-form-grid">
            <div className="form-field">
              <label htmlFor="meeting-date">Data da reunião</label>
              <input
                id="meeting-date"
                type="date"
                value={meetingDate}
                onChange={(event) => setMeetingDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="meeting-title">Assunto</label>
              <input
                id="meeting-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          </div>
          <div className="form-field">
            <label htmlFor="meeting-report">Relatório</label>
            <textarea
              id="meeting-report"
              rows={5}
              value={report}
              onChange={(event) => setReport(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="workspace-form-actions">
            <button
              className="secondary-button"
              type="button"
              disabled={isSaving}
              onClick={() => setIsFormOpen(false)}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar relatório'}
            </button>
          </div>
        </form>
      )}

      {reports.length === 0 ? (
        <p className="notice empty-notice">Nenhum relatório de reunião cadastrado.</p>
      ) : (
        <div className="meeting-report-list">
          {reports.map((item) => (
            <article className="meeting-report" key={item.id}>
              <div className="meeting-report-heading">
                <div>
                  <time className="meeting-date" dateTime={item.meeting_date}>
                    {formatDate(item.meeting_date)}
                  </time>
                  <h4>{item.title}</h4>
                </div>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => openEditForm(item)}
                >
                  Editar
                </button>
              </div>
              <p>{item.report}</p>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
```

### `src/renderer/src/components/project-workspace/PartQuotationsTab.tsx`

```tsx
import { useEffect, useState } from 'react'
import type {
  ProductSearchResult,
  Quotation,
  ShippingOption,
  ShippingRequest
} from '../../../../shared/quotation'
import type { ProjectExpenseInput } from '../../../../shared/project-workspace'

interface PartQuotationsTabProps {
  projectId: number
  onQuotationSaved: (draft: ProjectExpenseInput) => void
}

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

const initialPackage = {
  origin_cep: '',
  delivery_cep: '',
  package_width_cm: '10',
  package_height_cm: '10',
  package_length_cm: '10',
  package_weight_kg: '0.5'
}

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

export function PartQuotationsTab({
  projectId,
  onQuotationSaved
}: PartQuotationsTabProps): React.JSX.Element {
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [isLoadingQuotations, setIsLoadingQuotations] = useState(true)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyLoadAttempt, setHistoryLoadAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [products, setProducts] = useState<ProductSearchResult[]>([])
  const [selectedProduct, setSelectedProduct] = useState<ProductSearchResult | null>(null)
  const [shippingOptions, setShippingOptions] = useState<ShippingOption[]>([])
  const [selectedShippingId, setSelectedShippingId] = useState<number | null>(null)
  const [hasCalculatedShipping, setHasCalculatedShipping] = useState(false)
  const [packageDetails, setPackageDetails] = useState(initialPackage)
  const [isSearching, setIsSearching] = useState(false)
  const [isCalculatingShipping, setIsCalculatingShipping] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeletingId, setIsDeletingId] = useState<number | null>(null)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [shippingError, setShippingError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    window.api.quotations
      .list(projectId)
      .then((items) => {
        if (isMounted) setQuotations(items)
      })
      .catch((cause: unknown) => {
        if (isMounted) {
          setHistoryError(
            cause instanceof Error
              ? cause.message
              : 'Não foi possível carregar as cotações deste projeto.'
          )
        }
      })
      .finally(() => {
        if (isMounted) setIsLoadingQuotations(false)
      })

    return () => {
      isMounted = false
    }
  }, [projectId, historyLoadAttempt])

  function retryLoadingQuotations(): void {
    setHistoryError(null)
    setIsLoadingQuotations(true)
    setHistoryLoadAttempt((attempt) => attempt + 1)
  }

  function updatePackageDetail(field: keyof typeof initialPackage, value: string): void {
    setPackageDetails((current) => ({ ...current, [field]: value }))
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setShippingError(null)
  }

  async function handleSearch(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setSearchError(null)
    setShippingError(null)
    setSaveError(null)
    setHasSearched(true)
    setSelectedProduct(null)
    setProducts([])
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)
    setIsSearching(true)

    try {
      setProducts(await window.api.quotations.searchProducts(query.trim()))
    } catch (cause) {
      setSearchError(
        cause instanceof Error ? cause.message : 'Não foi possível buscar os produtos.'
      )
      setProducts([])
    } finally {
      setIsSearching(false)
    }
  }

  async function handleCalculateShipping(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!selectedProduct) return

    setShippingError(null)
    setSaveError(null)
    setIsCalculatingShipping(true)
    setShippingOptions([])
    setSelectedShippingId(null)
    setHasCalculatedShipping(false)

    const request: ShippingRequest = {
      origin_cep: packageDetails.origin_cep,
      delivery_cep: packageDetails.delivery_cep,
      product_price: selectedProduct.price,
      package_width_cm: Number(packageDetails.package_width_cm),
      package_height_cm: Number(packageDetails.package_height_cm),
      package_length_cm: Number(packageDetails.package_length_cm),
      package_weight_kg: Number(packageDetails.package_weight_kg)
    }

    try {
      const options = await window.api.quotations.calculateShipping(request)
      setShippingOptions(options)
      setHasCalculatedShipping(true)
      if (options.length > 0) setSelectedShippingId(options[0].service_id)
    } catch (cause) {
      setShippingError(
        cause instanceof Error ? cause.message : 'Não foi possível calcular o frete.'
      )
    } finally {
      setIsCalculatingShipping(false)
    }
  }

  async function handleSaveQuotation(): Promise<void> {
    if (!selectedProduct || selectedShippingId === null) return
    const shippingOption = shippingOptions.find(
      (option) => option.service_id === selectedShippingId
    )
    if (!shippingOption) return

    setSaveError(null)
    setIsSaving(true)

    let expenseDraft: ProjectExpenseInput | null = null

    try {
      const quotation = await window.api.quotations.create({
        project_id: projectId,
        product_name: selectedProduct.title,
        platform: selectedProduct.store,
        product_price: selectedProduct.price,
        shipping_cost: shippingOption.price,
        delivery_cep: packageDetails.delivery_cep,
        url: selectedProduct.link
      })
      setQuotations((current) => [quotation, ...current])
      expenseDraft = {
        project_id: projectId,
        expense_date: getToday(),
        expense_type: 'supply',
        description: selectedProduct.title,
        justification: `Cotação de ${selectedProduct.store}. Frete estimado via ${shippingOption.carrier} (${shippingOption.service_name}) para o CEP ${packageDetails.delivery_cep}. Produto: ${currencyFormatter.format(quotation.product_price)}; frete: ${currencyFormatter.format(quotation.shipping_cost)}. Link: ${quotation.url}`,
        amount: quotation.total_cost,
        third_party_name: null
      }
      setSelectedProduct(null)
      setShippingOptions([])
      setSelectedShippingId(null)
      setHasCalculatedShipping(false)
      setProducts([])
      setQuery('')
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Não foi possível salvar a cotação.')
    } finally {
      setIsSaving(false)
    }

    if (expenseDraft) onQuotationSaved(expenseDraft)
  }

  async function handleDeleteQuotation(quotation: Quotation): Promise<void> {
    if (!window.confirm(`Excluir a cotação de "${quotation.product_name}"?`)) return

    setHistoryError(null)
    setIsDeletingId(quotation.id)
    try {
      await window.api.quotations.delete({ id: quotation.id, project_id: projectId })
      setQuotations((current) => current.filter((item) => item.id !== quotation.id))
    } catch (cause) {
      setHistoryError(
        cause instanceof Error ? cause.message : 'Não foi possível excluir a cotação.'
      )
    } finally {
      setIsDeletingId(null)
    }
  }

  const selectedShipping = shippingOptions.find(
    (option) => option.service_id === selectedShippingId
  )
  const estimatedTotal =
    selectedProduct && selectedShipping
      ? Math.round((selectedProduct.price + selectedShipping.price + Number.EPSILON) * 100) / 100
      : null

  return (
    <div className="quotation-sections">
      <section className="projects-panel" aria-labelledby="quotation-search-heading">
        <div className="panel-heading">
          <h3 id="quotation-search-heading">Buscar peças e comparar preços</h3>
          <p>
            Compare ofertas de diferentes lojas. O frete é estimado pelo Melhor Envio usando os CEPs
            e as dimensões informadas, independentemente do e-commerce.
          </p>
        </div>

        <form className="quotation-search-form" onSubmit={handleSearch}>
          <div className="form-field">
            <label htmlFor="quotation-product-search">Produto</label>
            <input
              id="quotation-product-search"
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setHasSearched(false)
                setProducts([])
                setSelectedProduct(null)
                setShippingOptions([])
                setSelectedShippingId(null)
                setHasCalculatedShipping(false)
                setSearchError(null)
                setShippingError(null)
              }}
              placeholder="Ex.: Arduino Uno"
              minLength={2}
              maxLength={150}
              required
              disabled={isSearching || isCalculatingShipping || isSaving}
            />
          </div>
          <button
            className="primary-button"
            type="submit"
            disabled={isSearching || isCalculatingShipping || isSaving}
          >
            {isSearching ? 'Buscando...' : 'Buscar preços'}
          </button>
        </form>

        {searchError && (
          <p className="notice error-notice" role="alert">
            {searchError}
          </p>
        )}

        {products.length > 0 && (
          <ol className="quotation-product-list" aria-label="Produtos ordenados por preço">
            {products.map((product) => (
              <li
                className={
                  selectedProduct?.link === product.link ? 'quotation-product is-selected' : ''
                }
                key={`${product.link}-${product.price}`}
              >
                <div className="quotation-product-info">
                  <a href={product.link} target="_blank" rel="noreferrer">
                    {product.title}
                  </a>
                  <span>{product.store}</span>
                </div>
                <strong>{currencyFormatter.format(product.price)}</strong>
                <button
                  className="secondary-button"
                  type="button"
                  disabled={isCalculatingShipping || isSaving}
                  onClick={() => {
                    setSelectedProduct(product)
                    setShippingOptions([])
                    setSelectedShippingId(null)
                    setHasCalculatedShipping(false)
                    setShippingError(null)
                    setSaveError(null)
                  }}
                  aria-pressed={selectedProduct?.link === product.link}
                >
                  {selectedProduct?.link === product.link ? 'Selecionado' : 'Selecionar'}
                </button>
              </li>
            ))}
          </ol>
        )}

        {hasSearched && !isSearching && !searchError && products.length === 0 && (
          <p className="notice empty-notice">Nenhum produto encontrado para esta busca.</p>
        )}
      </section>

      {selectedProduct && (
        <section className="projects-panel" aria-labelledby="quotation-shipping-heading">
          <div className="panel-heading">
            <h3 id="quotation-shipping-heading">Calcular frete</h3>
            <p>
              Produto selecionado: <strong>{selectedProduct.title}</strong> —{' '}
              {currencyFormatter.format(selectedProduct.price)}
            </p>
            <p className="quotation-shipping-disclaimer">
              Estimativa logística; o frete final do checkout pode variar conforme a loja e o
              endereço de origem do vendedor.
            </p>
          </div>

          <form className="quotation-shipping-form" onSubmit={handleCalculateShipping}>
            <div className="quotation-shipping-fields">
              <div className="form-field">
                <label htmlFor="quotation-origin-cep">CEP de origem</label>
                <input
                  id="quotation-origin-cep"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}-?\d{3}"
                  title="Informe um CEP com 8 dígitos."
                  value={packageDetails.origin_cep}
                  onChange={(event) => updatePackageDetail('origin_cep', event.target.value)}
                  placeholder="00000-000"
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-delivery-cep">CEP de entrega</label>
                <input
                  id="quotation-delivery-cep"
                  type="text"
                  inputMode="numeric"
                  pattern="\d{5}-?\d{3}"
                  title="Informe um CEP com 8 dígitos."
                  value={packageDetails.delivery_cep}
                  onChange={(event) => updatePackageDetail('delivery_cep', event.target.value)}
                  placeholder="00000-000"
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-weight">Peso (kg)</label>
                <input
                  id="quotation-package-weight"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={packageDetails.package_weight_kg}
                  onChange={(event) => updatePackageDetail('package_weight_kg', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-width">Largura (cm)</label>
                <input
                  id="quotation-package-width"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_width_cm}
                  onChange={(event) => updatePackageDetail('package_width_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-height">Altura (cm)</label>
                <input
                  id="quotation-package-height"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_height_cm}
                  onChange={(event) => updatePackageDetail('package_height_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
              <div className="form-field">
                <label htmlFor="quotation-package-length">Comprimento (cm)</label>
                <input
                  id="quotation-package-length"
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={packageDetails.package_length_cm}
                  onChange={(event) => updatePackageDetail('package_length_cm', event.target.value)}
                  required
                  disabled={isCalculatingShipping || isSaving}
                />
              </div>
            </div>
            <div className="quotation-shipping-actions">
              <button
                className="primary-button"
                type="submit"
                disabled={isCalculatingShipping || isSaving}
              >
                {isCalculatingShipping ? 'Calculando frete...' : 'Calcular opções de frete'}
              </button>
            </div>
          </form>

          {shippingError && (
            <p className="notice error-notice" role="alert">
              {shippingError}
            </p>
          )}

          {shippingOptions.length > 0 && (
            <fieldset className="quotation-shipping-options">
              <legend>Escolha uma opção de entrega</legend>
              {shippingOptions.map((option) => (
                <label className="quotation-shipping-option" key={option.service_id}>
                  <input
                    type="radio"
                    name="quotation-shipping-option"
                    value={option.service_id}
                    checked={selectedShippingId === option.service_id}
                    onChange={() => setSelectedShippingId(option.service_id)}
                  />
                  <span>
                    <strong>
                      {option.carrier} · {option.service_name}
                    </strong>
                    {option.delivery_days !== null && (
                      <span>
                        Prazo estimado: {option.delivery_days}{' '}
                        {option.delivery_days === 1 ? 'dia útil' : 'dias úteis'}
                      </span>
                    )}
                  </span>
                  <strong>{currencyFormatter.format(option.price)}</strong>
                </label>
              ))}
            </fieldset>
          )}

          {shippingOptions.length === 0 && !isCalculatingShipping && !shippingError && (
            <p className="notice">
              {hasCalculatedShipping
                ? 'Nenhuma opção de frete foi encontrada para os dados informados.'
                : 'Preencha os dados da embalagem para consultar o frete.'}
            </p>
          )}

          {selectedProduct && selectedShipping && estimatedTotal !== null && (
            <div className="quotation-total">
              <span>
                Total estimado: {currencyFormatter.format(selectedProduct.price)} +{' '}
                {currencyFormatter.format(selectedShipping.price)}
              </span>
              <strong>{currencyFormatter.format(estimatedTotal)}</strong>
              <button
                className="primary-button"
                type="button"
                onClick={() => void handleSaveQuotation()}
                disabled={isSaving}
              >
                {isSaving ? 'Salvando cotação...' : 'Salvar cotação e revisar em Despesas'}
              </button>
            </div>
          )}

          {saveError && (
            <p className="notice error-notice" role="alert">
              {saveError}
            </p>
          )}
        </section>
      )}

      <section className="projects-panel" aria-labelledby="saved-quotations-heading">
        <div className="panel-heading">
          <h3 id="saved-quotations-heading">Cotações salvas no projeto</h3>
        </div>
        {isLoadingQuotations ? (
          <p className="notice" role="status">
            Carregando cotações...
          </p>
        ) : historyError ? (
          <div className="quotation-history-error">
            <p className="notice error-notice" role="alert">
              {historyError}
            </p>
            <button className="secondary-button" type="button" onClick={retryLoadingQuotations}>
              Tentar novamente
            </button>
          </div>
        ) : quotations.length === 0 ? (
          <p className="notice empty-notice">Nenhuma cotação salva neste projeto.</p>
        ) : (
          <div className="table-wrapper">
            <table className="workspace-table quotations-table">
              <thead>
                <tr>
                  <th scope="col">Cotação</th>
                  <th scope="col">Loja</th>
                  <th scope="col">Preço do produto</th>
                  <th scope="col">Frete</th>
                  <th scope="col">Total</th>
                  <th scope="col">CEP</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {quotations.map((quotation) => (
                  <tr key={quotation.id}>
                    <th scope="row">
                      <a href={quotation.url} target="_blank" rel="noreferrer">
                        {quotation.product_name}
                      </a>
                    </th>
                    <td>{quotation.platform}</td>
                    <td>{currencyFormatter.format(quotation.product_price)}</td>
                    <td>{currencyFormatter.format(quotation.shipping_cost)}</td>
                    <td>
                      <strong>{currencyFormatter.format(quotation.total_cost)}</strong>
                    </td>
                    <td>{quotation.delivery_cep}</td>
                    <td>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void handleDeleteQuotation(quotation)}
                        disabled={isDeletingId !== null}
                      >
                        {isDeletingId === quotation.id ? 'Excluindo...' : 'Excluir'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
```

### `src/renderer/src/components/project-workspace/ProjectExpensesTab.tsx`

```tsx
import { useState } from 'react'
import type {
  ProjectExpense,
  ProjectExpenseInput,
  UpdateProjectExpenseInput
} from '../../../../shared/project-workspace'

interface ProjectExpensesTabProps {
  expenses: ProjectExpense[]
  projectId: number
  isSaving: boolean
  initialExpenseDraft: ProjectExpenseInput | null
  onExpenseDraftDismiss: () => void
  onSave: (input: ProjectExpenseInput | UpdateProjectExpenseInput) => Promise<void>
}

type ExpenseType = ProjectExpenseInput['expense_type']

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

function getToday(): string {
  const today = new Date()
  const month = String(today.getMonth() + 1).padStart(2, '0')
  const day = String(today.getDate()).padStart(2, '0')
  return `${today.getFullYear()}-${month}-${day}`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

export function ProjectExpensesTab({
  expenses,
  projectId,
  isSaving,
  initialExpenseDraft,
  onExpenseDraftDismiss,
  onSave
}: ProjectExpensesTabProps): React.JSX.Element {
  const [isFormOpen, setIsFormOpen] = useState(initialExpenseDraft !== null)
  const [isQuotationDraft, setIsQuotationDraft] = useState(initialExpenseDraft !== null)
  const [editingExpense, setEditingExpense] = useState<ProjectExpense | null>(null)
  const [expenseDate, setExpenseDate] = useState(initialExpenseDraft?.expense_date ?? getToday())
  const [expenseType, setExpenseType] = useState<ExpenseType>(
    initialExpenseDraft?.expense_type ?? 'supply'
  )
  const [description, setDescription] = useState(initialExpenseDraft?.description ?? '')
  const [justification, setJustification] = useState(initialExpenseDraft?.justification ?? '')
  const [amount, setAmount] = useState(
    initialExpenseDraft ? initialExpenseDraft.amount.toFixed(2) : ''
  )
  const [thirdPartyName, setThirdPartyName] = useState('')
  const [error, setError] = useState<string | null>(null)

  function resetForm(): void {
    setIsFormOpen(false)
    setEditingExpense(null)
    setExpenseDate(getToday())
    setExpenseType('supply')
    setDescription('')
    setJustification('')
    setAmount('')
    setThirdPartyName('')
    setError(null)
    setIsQuotationDraft(false)
    onExpenseDraftDismiss()
  }

  function openCreateForm(): void {
    resetForm()
    setIsFormOpen(true)
  }

  function openEditForm(expense: ProjectExpense): void {
    setEditingExpense(expense)
    setIsQuotationDraft(false)
    onExpenseDraftDismiss()
    setExpenseDate(expense.expense_date)
    setExpenseType(expense.expense_type)
    setDescription(expense.description)
    setJustification(expense.justification)
    setAmount(expense.amount.toString())
    setThirdPartyName(expense.third_party_name ?? '')
    setError(null)
    setIsFormOpen(true)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    setError(null)
    const parsedAmount = Number(amount)

    if (!Number.isFinite(parsedAmount) || parsedAmount < 0) {
      setError('Informe um valor igual ou maior que zero.')
      return
    }

    try {
      const input = {
        project_id: projectId,
        expense_date: expenseDate,
        expense_type: expenseType,
        description: description.trim(),
        justification: justification.trim(),
        amount: parsedAmount,
        third_party_name: expenseType === 'third_party' ? thirdPartyName.trim() || null : null
      }
      await onSave(editingExpense ? { ...input, id: editingExpense.id } : input)
      resetForm()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Não foi possível salvar a despesa. Tente novamente.'
      )
    }
  }

  return (
    <section className="projects-panel" aria-labelledby="expenses-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="expenses-heading">Gastos do projeto</h3>
          <p>Registre insumos e serviços de trabalhadores terceiros.</p>
        </div>
        {!isFormOpen && (
          <button className="primary-button" type="button" onClick={openCreateForm}>
            Nova despesa
          </button>
        )}
      </div>

      {isFormOpen && (
        <form className="workspace-form" onSubmit={handleSubmit}>
          <h4>
            {editingExpense
              ? 'Editar despesa'
              : isQuotationDraft
                ? 'Revisar cotação para despesas'
                : 'Registrar despesa'}
          </h4>
          {isQuotationDraft && (
            <p className="quotation-draft-notice" role="status">
              Cotação pré-preenchida. Revise os dados; ela só será registrada em Despesas quando
              você salvar este formulário.
            </p>
          )}
          <div className="workspace-form-grid workspace-form-grid-three">
            <div className="form-field">
              <label htmlFor="expense-date">Data</label>
              <input
                id="expense-date"
                type="date"
                value={expenseDate}
                onChange={(event) => setExpenseDate(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
            <div className="form-field">
              <label htmlFor="expense-type">Tipo de gasto</label>
              <select
                id="expense-type"
                value={expenseType}
                onChange={(event) =>
                  setExpenseType(event.target.value === 'third_party' ? 'third_party' : 'supply')
                }
                disabled={isSaving}
              >
                <option value="supply">Insumo</option>
                <option value="third_party">Trabalhador terceiro</option>
              </select>
            </div>
            <div className="form-field">
              <label htmlFor="expense-amount">Valor (R$)</label>
              <input
                id="expense-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          </div>
          {expenseType === 'third_party' && (
            <div className="form-field">
              <label htmlFor="expense-third-party">Nome do terceiro</label>
              <input
                id="expense-third-party"
                type="text"
                value={thirdPartyName}
                onChange={(event) => setThirdPartyName(event.target.value)}
                required
                disabled={isSaving}
              />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="expense-description">Descrição</label>
            <input
              id="expense-description"
              type="text"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          <div className="form-field">
            <label htmlFor="expense-justification">Função ou justificativa no projeto</label>
            <textarea
              id="expense-justification"
              rows={3}
              value={justification}
              onChange={(event) => setJustification(event.target.value)}
              required
              disabled={isSaving}
            />
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="workspace-form-actions">
            <button
              className="secondary-button"
              type="button"
              onClick={resetForm}
              disabled={isSaving}
            >
              Cancelar
            </button>
            <button className="primary-button" type="submit" disabled={isSaving}>
              {isSaving ? 'Salvando...' : 'Salvar despesa'}
            </button>
          </div>
        </form>
      )}

      {expenses.length === 0 ? (
        <p className="notice empty-notice">Nenhuma despesa registrada para este projeto.</p>
      ) : (
        <div className="table-wrapper">
          <table className="workspace-table expenses-table">
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">Tipo</th>
                <th scope="col">Descrição</th>
                <th scope="col">Função ou justificativa</th>
                <th scope="col">Valor</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => (
                <tr key={expense.id}>
                  <td>
                    <time dateTime={expense.expense_date}>{formatDate(expense.expense_date)}</time>
                  </td>
                  <td>
                    {expense.expense_type === 'supply' ? 'Insumo' : 'Terceiro'}
                    {expense.third_party_name && (
                      <span className="collaborator-email">{expense.third_party_name}</span>
                    )}
                  </td>
                  <td>{expense.description}</td>
                  <td>{expense.justification}</td>
                  <td>{currencyFormatter.format(expense.amount)}</td>
                  <td>
                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => openEditForm(expense)}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
```

### `src/renderer/src/components/project-workspace/ProjectTeamTab.tsx`

```tsx
import { useState } from 'react'
import { CollaboratorFormDialog } from '../CollaboratorFormDialog'
import { CollaboratorProjectArea } from './CollaboratorProjectArea'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../../shared/collaborator'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityInput,
  ProjectCollaborator,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput
} from '../../../../shared/project-workspace'

interface ProjectTeamTabProps {
  projectId: number
  team: ProjectCollaborator[]
  availableCollaborators: Collaborator[]
  activities: DailyActivity[]
  tasks: CollaboratorTask[]
  isSaving: boolean
  onAssign: (collaboratorId: number) => Promise<void>
  onCreateCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  onCreateActivity: (input: DailyActivityInput) => Promise<void>
  onUpdateActivity: (input: UpdateDailyActivityInput) => Promise<void>
  onCreateTask: (input: CollaboratorTaskInput) => Promise<void>
  onUpdateTask: (input: UpdateCollaboratorTaskInput) => Promise<void>
  onRemove: (collaboratorId: number) => Promise<void>
}

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

export function ProjectTeamTab({
  projectId,
  team,
  availableCollaborators,
  activities,
  tasks,
  isSaving,
  onAssign,
  onCreateCollaborator,
  onCreateActivity,
  onUpdateActivity,
  onCreateTask,
  onUpdateTask,
  onRemove
}: ProjectTeamTabProps): React.JSX.Element {
  const [selectedCollaboratorId, setSelectedCollaboratorId] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false)
  const [selectedCollaborator, setSelectedCollaborator] = useState<ProjectCollaborator | null>(null)

  async function handleAssign(): Promise<void> {
    if (selectedCollaboratorId === null) return
    setError(null)
    try {
      await onAssign(selectedCollaboratorId)
      setSelectedCollaboratorId(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível adicionar à equipe.')
    }
  }

  async function handleRemove(collaboratorId: number): Promise<void> {
    setError(null)
    try {
      await onRemove(collaboratorId)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível remover da equipe.')
    }
  }

  function handleCreateCollaborator(
    input: CreateCollaboratorInput | UpdateCollaboratorInput
  ): Promise<void> {
    if ('id' in input) {
      return Promise.reject(new Error('Não é possível editar o cadastro neste formulário.'))
    }
    return onCreateCollaborator(input)
  }

  if (selectedCollaborator) {
    return (
      <CollaboratorProjectArea
        projectId={projectId}
        collaborator={selectedCollaborator}
        activities={activities}
        tasks={tasks}
        isSaving={isSaving}
        onSaveActivity={(input) =>
          'id' in input ? onUpdateActivity(input) : onCreateActivity(input)
        }
        onSaveTask={(input) => ('id' in input ? onUpdateTask(input) : onCreateTask(input))}
        onBack={() => setSelectedCollaborator(null)}
      />
    )
  }

  return (
    <section className="projects-panel" aria-labelledby="team-heading">
      <div className="panel-heading workspace-panel-heading">
        <div>
          <h3 id="team-heading">Equipe do projeto</h3>
          <p>Cadastre colaboradores neste projeto ou associe alguém já cadastrado.</p>
        </div>
        <div className="team-controls">
          <button
            className="primary-button"
            type="button"
            onClick={() => setIsCreateDialogOpen(true)}
          >
            Novo colaborador
          </button>
          {availableCollaborators.length > 0 ? (
            <div className="inline-assignment">
              <label className="visually-hidden" htmlFor="team-collaborator">
                Colaborador para adicionar
              </label>
              <select
                id="team-collaborator"
                value={selectedCollaboratorId ?? ''}
                onChange={(event) =>
                  setSelectedCollaboratorId(
                    event.target.value === '' ? null : Number(event.target.value)
                  )
                }
                disabled={isSaving}
              >
                <option value="">Selecione um colaborador</option>
                {availableCollaborators.map((collaborator) => (
                  <option key={collaborator.id} value={collaborator.id}>
                    {collaborator.name} — {collaborator.role}
                  </option>
                ))}
              </select>
              <button
                className="secondary-button"
                type="button"
                disabled={isSaving || selectedCollaboratorId === null}
                onClick={handleAssign}
              >
                {isSaving ? 'Adicionando...' : 'Adicionar'}
              </button>
            </div>
          ) : team.length > 0 ? (
            <p className="helper-text">
              Todos os colaboradores ativos já estão associados a este projeto.
            </p>
          ) : null}
        </div>
      </div>

      {error && (
        <p className="notice error-notice" role="alert">
          {error}
        </p>
      )}

      {team.length === 0 ? (
        <p className="notice empty-notice">Nenhum colaborador associado a este projeto.</p>
      ) : (
        <div className="table-wrapper">
          <table className="workspace-table">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Função</th>
                <th scope="col">Valor/Hora padrão</th>
                <th scope="col">Status</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {team.map((collaborator) => (
                <tr key={collaborator.id}>
                  <th scope="row">
                    <span>{collaborator.name}</span>
                    <span className="collaborator-email">{collaborator.email}</span>
                  </th>
                  <td>{collaborator.role}</td>
                  <td>{currencyFormatter.format(collaborator.default_hourly_rate)}</td>
                  <td>
                    <span
                      className={`status-value ${collaborator.is_active ? 'is-active' : 'is-inactive'}`}
                    >
                      {collaborator.is_active ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => setSelectedCollaborator(collaborator)}
                      >
                        Abrir área
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleRemove(collaborator.id)}
                      >
                        Remover
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isCreateDialogOpen && (
        <CollaboratorFormDialog
          isSaving={isSaving}
          onClose={() => setIsCreateDialogOpen(false)}
          onSave={handleCreateCollaborator}
        />
      )}
    </section>
  )
}
```

### `src/renderer/src/components/Versions.tsx`

```tsx
import { useState } from 'react'

function Versions(): React.JSX.Element {
  const [versions] = useState(window.electron.process.versions)

  return (
    <ul className="versions">
      <li className="electron-version">Electron v{versions.electron}</li>
      <li className="chrome-version">Chromium v{versions.chrome}</li>
      <li className="node-version">Node v{versions.node}</li>
    </ul>
  )
}

export default Versions
```

### `src/renderer/src/env.d.ts`

```ts
/// <reference types="vite/client" />
```

### `src/renderer/src/hooks/useCollaborators.ts`

```ts
import { useEffect, useState } from 'react'
import type {
  Collaborator,
  CreateCollaboratorInput,
  UpdateCollaboratorInput
} from '../../../shared/collaborator'

interface UseCollaboratorsResult {
  collaborators: Collaborator[]
  isLoading: boolean
  isSaving: boolean
  error: string | null
  createCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  updateCollaborator: (input: UpdateCollaboratorInput) => Promise<void>
}

function sortCollaborators(collaborators: Collaborator[]): Collaborator[] {
  return [...collaborators].sort(
    (first, second) =>
      first.name.localeCompare(second.name, 'pt-BR', { sensitivity: 'base' }) ||
      first.id - second.id
  )
}

export function useCollaborators(): UseCollaboratorsResult {
  const [collaborators, setCollaborators] = useState<Collaborator[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isActive = true

    window.api.collaborators
      .list()
      .then((loadedCollaborators) => {
        if (isActive) setCollaborators(sortCollaborators(loadedCollaborators))
      })
      .catch((cause: unknown) => {
        if (!isActive) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'Ocorreu um erro inesperado ao consultar os colaboradores.'
        )
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [])

  async function createCollaborator(input: CreateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    setError(null)

    try {
      const createdCollaborator = await window.api.collaborators.create(input)
      setCollaborators((current) =>
        sortCollaborators([
          ...current.filter((collaborator) => collaborator.id !== createdCollaborator.id),
          createdCollaborator
        ])
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function updateCollaborator(input: UpdateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    setError(null)

    try {
      const updatedCollaborator = await window.api.collaborators.update(input)
      setCollaborators((current) =>
        sortCollaborators(
          current.map((collaborator) =>
            collaborator.id === updatedCollaborator.id ? updatedCollaborator : collaborator
          )
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  return {
    collaborators,
    isLoading,
    isSaving,
    error,
    createCollaborator,
    updateCollaborator
  }
}
```

### `src/renderer/src/hooks/useProjects.ts`

```ts
import { useEffect, useState } from 'react'
import type { CreateProjectInput, Project, UpdateProjectInput } from '../../../shared/project'

interface UseProjectsResult {
  projects: Project[]
  isLoading: boolean
  isSaving: boolean
  error: string | null
  createProject: (input: CreateProjectInput) => Promise<void>
  updateProject: (input: UpdateProjectInput) => Promise<void>
}

export function useProjects(): UseProjectsResult {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isActive = true

    window.api.projects
      .list()
      .then((loadedProjects) => {
        if (isActive) setProjects(loadedProjects)
      })
      .catch((cause: unknown) => {
        if (!isActive) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'Ocorreu um erro inesperado ao consultar o banco de dados.'
        )
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [])

  async function createProject(input: CreateProjectInput): Promise<void> {
    setIsSaving(true)
    setError(null)

    try {
      const createdProject = await window.api.projects.create(input)
      setProjects((currentProjects) =>
        [
          ...currentProjects.filter((project) => project.id !== createdProject.id),
          createdProject
        ].sort(
          (first, second) =>
            second.created_at.localeCompare(first.created_at) || second.id - first.id
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function updateProject(input: UpdateProjectInput): Promise<void> {
    setIsSaving(true)
    setError(null)

    try {
      const updatedProject = await window.api.projects.update(input)
      setProjects((currentProjects) =>
        currentProjects
          .map((project) => (project.id === updatedProject.id ? updatedProject : project))
          .sort(
            (first, second) =>
              second.created_at.localeCompare(first.created_at) || second.id - first.id
          )
      )
    } finally {
      setIsSaving(false)
    }
  }

  return { projects, isLoading, isSaving, error, createProject, updateProject }
}
```

### `src/renderer/src/hooks/useProjectWorkspace.ts`

```ts
import { useEffect, useMemo, useState } from 'react'
import type { Collaborator, CreateCollaboratorInput } from '../../../shared/collaborator'
import type {
  CollaboratorTask,
  CollaboratorTaskInput,
  DailyActivity,
  DailyActivityInput,
  MeetingReport,
  MeetingReportInput,
  ProjectCollaborator,
  ProjectDocument,
  ProjectExpense,
  ProjectExpenseInput,
  UpdateCollaboratorTaskInput,
  UpdateDailyActivityInput,
  UpdateMeetingReportInput,
  UpdateProjectExpenseInput,
  UploadProjectDocumentInput
} from '../../../shared/project-workspace'

interface UseProjectWorkspaceResult {
  team: ProjectCollaborator[]
  availableCollaborators: Collaborator[]
  meetings: MeetingReport[]
  activities: DailyActivity[]
  documents: ProjectDocument[]
  expenses: ProjectExpense[]
  tasks: CollaboratorTask[]
  isLoading: boolean
  isSaving: boolean
  isUploading: boolean
  error: string | null
  assignCollaborator: (collaboratorId: number) => Promise<void>
  createCollaborator: (input: CreateCollaboratorInput) => Promise<void>
  removeCollaborator: (collaboratorId: number) => Promise<void>
  createMeeting: (input: MeetingReportInput) => Promise<void>
  updateMeeting: (input: UpdateMeetingReportInput) => Promise<void>
  createActivity: (input: DailyActivityInput) => Promise<void>
  updateActivity: (input: UpdateDailyActivityInput) => Promise<void>
  uploadDocument: (input: UploadProjectDocumentInput) => Promise<void>
  openDocument: (documentId: number) => Promise<void>
  createExpense: (input: ProjectExpenseInput) => Promise<void>
  updateExpense: (input: UpdateProjectExpenseInput) => Promise<void>
  createTask: (input: CollaboratorTaskInput) => Promise<void>
  updateTask: (input: UpdateCollaboratorTaskInput) => Promise<void>
}

function sortByDateDescending<
  T extends {
    id: number
    activity_date?: string
    meeting_date?: string
    expense_date?: string
    uploaded_at?: string
  }
>(items: T[], dateKey: 'activity_date' | 'meeting_date' | 'expense_date' | 'uploaded_at'): T[] {
  return [...items].sort((first, second) => {
    const firstDate = first[dateKey] ?? ''
    const secondDate = second[dateKey] ?? ''
    return secondDate.localeCompare(firstDate) || second.id - first.id
  })
}

function sortTasksByDueDate(tasks: CollaboratorTask[]): CollaboratorTask[] {
  return [...tasks].sort(
    (first, second) => first.due_date.localeCompare(second.due_date) || first.id - second.id
  )
}

export function useProjectWorkspace(projectId: number): UseProjectWorkspaceResult {
  const [team, setTeam] = useState<ProjectCollaborator[]>([])
  const [allCollaborators, setAllCollaborators] = useState<Collaborator[]>([])
  const [meetings, setMeetings] = useState<MeetingReport[]>([])
  const [activities, setActivities] = useState<DailyActivity[]>([])
  const [documents, setDocuments] = useState<ProjectDocument[]>([])
  const [expenses, setExpenses] = useState<ProjectExpense[]>([])
  const [tasks, setTasks] = useState<CollaboratorTask[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isActive = true

    Promise.all([
      window.api.collaborators.list(),
      window.api.projectWorkspace.team.list(projectId),
      window.api.projectWorkspace.meetings.list(projectId),
      window.api.projectWorkspace.activities.list(projectId),
      window.api.projectWorkspace.documents.list(projectId),
      window.api.projectWorkspace.expenses.list(projectId),
      window.api.projectWorkspace.tasks.list(projectId)
    ])
      .then(
        ([
          collaborators,
          loadedTeam,
          loadedMeetings,
          loadedActivities,
          loadedDocuments,
          loadedExpenses,
          loadedTasks
        ]) => {
          if (!isActive) return
          setAllCollaborators(collaborators)
          setTeam(loadedTeam)
          setMeetings(sortByDateDescending(loadedMeetings, 'meeting_date'))
          setActivities(sortByDateDescending(loadedActivities, 'activity_date'))
          setDocuments(sortByDateDescending(loadedDocuments, 'uploaded_at'))
          setExpenses(sortByDateDescending(loadedExpenses, 'expense_date'))
          setTasks(sortTasksByDueDate(loadedTasks))
        }
      )
      .catch((cause: unknown) => {
        if (!isActive) return
        setError(
          cause instanceof Error
            ? cause.message
            : 'Ocorreu um erro inesperado ao carregar os dados deste projeto.'
        )
      })
      .finally(() => {
        if (isActive) setIsLoading(false)
      })

    return () => {
      isActive = false
    }
  }, [projectId])

  const availableCollaborators = useMemo(() => {
    const assignedIds = new Set(team.map((collaborator) => collaborator.id))
    return allCollaborators.filter(
      (collaborator) => collaborator.is_active && !assignedIds.has(collaborator.id)
    )
  }, [allCollaborators, team])

  async function assignCollaborator(collaboratorId: number): Promise<void> {
    setIsSaving(true)
    try {
      const updatedTeam = await window.api.projectWorkspace.team.assign({
        project_id: projectId,
        collaborator_id: collaboratorId
      })
      setTeam(updatedTeam)
    } finally {
      setIsSaving(false)
    }
  }

  async function removeCollaborator(collaboratorId: number): Promise<void> {
    setIsSaving(true)
    try {
      await window.api.projectWorkspace.team.remove({
        project_id: projectId,
        collaborator_id: collaboratorId
      })
      setTeam((current) => current.filter((collaborator) => collaborator.id !== collaboratorId))
    } finally {
      setIsSaving(false)
    }
  }

  async function createCollaborator(input: CreateCollaboratorInput): Promise<void> {
    setIsSaving(true)
    try {
      const updatedTeam = await window.api.projectWorkspace.team.create({
        ...input,
        project_id: projectId
      })
      setTeam(updatedTeam)
    } finally {
      setIsSaving(false)
    }
  }

  async function createMeeting(input: MeetingReportInput): Promise<void> {
    setIsSaving(true)
    try {
      const meeting = await window.api.projectWorkspace.meetings.create(input)
      setMeetings((current) => sortByDateDescending([...current, meeting], 'meeting_date'))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateMeeting(input: UpdateMeetingReportInput): Promise<void> {
    setIsSaving(true)
    try {
      const meeting = await window.api.projectWorkspace.meetings.update(input)
      setMeetings((current) =>
        sortByDateDescending(
          current.map((item) => (item.id === meeting.id ? meeting : item)),
          'meeting_date'
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function createActivity(input: DailyActivityInput): Promise<void> {
    setIsSaving(true)
    try {
      const activity = await window.api.projectWorkspace.activities.create(input)
      setActivities((current) => sortByDateDescending([...current, activity], 'activity_date'))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateActivity(input: UpdateDailyActivityInput): Promise<void> {
    setIsSaving(true)
    try {
      const activity = await window.api.projectWorkspace.activities.update(input)
      setActivities((current) =>
        sortByDateDescending(
          current.map((item) => (item.id === activity.id ? activity : item)),
          'activity_date'
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function uploadDocument(input: UploadProjectDocumentInput): Promise<void> {
    setIsUploading(true)
    try {
      const document = await window.api.projectWorkspace.documents.upload(input)
      if (document) {
        setDocuments((current) => sortByDateDescending([...current, document], 'uploaded_at'))
      }
    } finally {
      setIsUploading(false)
    }
  }

  async function openDocument(documentId: number): Promise<void> {
    await window.api.projectWorkspace.documents.open(documentId)
  }

  async function createExpense(input: ProjectExpenseInput): Promise<void> {
    setIsSaving(true)
    try {
      const expense = await window.api.projectWorkspace.expenses.create(input)
      setExpenses((current) => sortByDateDescending([...current, expense], 'expense_date'))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateExpense(input: UpdateProjectExpenseInput): Promise<void> {
    setIsSaving(true)
    try {
      const expense = await window.api.projectWorkspace.expenses.update(input)
      setExpenses((current) =>
        sortByDateDescending(
          current.map((item) => (item.id === expense.id ? expense : item)),
          'expense_date'
        )
      )
    } finally {
      setIsSaving(false)
    }
  }

  async function createTask(input: CollaboratorTaskInput): Promise<void> {
    setIsSaving(true)
    try {
      const task = await window.api.projectWorkspace.tasks.create(input)
      setTasks((current) => sortTasksByDueDate([...current, task]))
    } finally {
      setIsSaving(false)
    }
  }

  async function updateTask(input: UpdateCollaboratorTaskInput): Promise<void> {
    setIsSaving(true)
    try {
      const task = await window.api.projectWorkspace.tasks.update(input)
      setTasks((current) =>
        sortTasksByDueDate(current.map((item) => (item.id === task.id ? task : item)))
      )
    } finally {
      setIsSaving(false)
    }
  }

  return {
    team,
    availableCollaborators,
    meetings,
    activities,
    documents,
    expenses,
    tasks,
    isLoading,
    isSaving,
    isUploading,
    error,
    assignCollaborator,
    createCollaborator,
    removeCollaborator,
    createMeeting,
    updateMeeting,
    createActivity,
    updateActivity,
    uploadDocument,
    openDocument,
    createExpense,
    updateExpense,
    createTask,
    updateTask
  }
}
```

### `src/renderer/src/main.tsx`

```tsx
import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
```

### `src/shared/collaborator.ts`

```ts
export interface Collaborator {
  id: number
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: boolean
}

export interface CreateCollaboratorInput {
  name: string
  email: string
  role: string
  default_hourly_rate: number
  is_active: boolean
}

export interface UpdateCollaboratorInput extends CreateCollaboratorInput {
  id: number
}
```

### `src/shared/project.ts`

```ts
import type { Collaborator, CreateCollaboratorInput, UpdateCollaboratorInput } from './collaborator'
import type { ProjectWorkspaceApi } from './project-workspace'
import type { QuotationsApi } from './quotation'

export interface Project {
  id: number
  name: string
  description: string
  status: string
  created_at: string
  updated_at: string
}

export type ProjectStatus = 'Ativo' | 'Pausado' | 'Concluído'

export interface CreateProjectInput {
  name: string
  description: string
  status: ProjectStatus
}

export interface UpdateProjectInput extends CreateProjectInput {
  id: number
}

export interface AppApi {
  projects: {
    list: () => Promise<Project[]>
    create: (input: CreateProjectInput) => Promise<Project>
    update: (input: UpdateProjectInput) => Promise<Project>
  }
  collaborators: {
    list: () => Promise<Collaborator[]>
    create: (input: CreateCollaboratorInput) => Promise<Collaborator>
    update: (input: UpdateCollaboratorInput) => Promise<Collaborator>
  }
  projectWorkspace: ProjectWorkspaceApi
  quotations: QuotationsApi
}
```

### `src/shared/project-workspace.ts`

```ts
import type { Collaborator, CreateCollaboratorInput } from './collaborator'

export interface ProjectCollaborator extends Collaborator {
  assigned_at: string
}

export interface ProjectCollaboratorInput {
  project_id: number
  collaborator_id: number
}

export interface CreateProjectCollaboratorInput extends CreateCollaboratorInput {
  project_id: number
}

export interface MeetingReport {
  id: number
  project_id: number
  meeting_date: string
  title: string
  report: string
  created_at: string
  updated_at: string
}

export interface MeetingReportInput {
  project_id: number
  meeting_date: string
  title: string
  report: string
}

export interface UpdateMeetingReportInput extends MeetingReportInput {
  id: number
}

export interface DailyActivity {
  id: number
  project_id: number
  collaborator_id: number | null
  collaborator_name: string | null
  activity_date: string
  description: string
  created_at: string
  updated_at: string
}

export interface DailyActivityInput {
  project_id: number
  collaborator_id: number | null
  activity_date: string
  description: string
}

export interface UpdateDailyActivityInput extends DailyActivityInput {
  id: number
}

export interface ProjectDocument {
  id: number
  project_id: number
  collaborator_id: number | null
  collaborator_name: string | null
  daily_activity_id: number | null
  original_name: string
  mime_type: string
  file_size: number
  uploaded_at: string
}

export interface UploadProjectDocumentInput {
  project_id: number
  collaborator_id: number | null
  daily_activity_id: number | null
}

export interface ProjectExpense {
  id: number
  project_id: number
  expense_date: string
  expense_type: 'supply' | 'third_party'
  description: string
  justification: string
  amount: number
  third_party_name: string | null
  created_at: string
  updated_at: string
}

export interface ProjectExpenseInput {
  project_id: number
  expense_date: string
  expense_type: 'supply' | 'third_party'
  description: string
  justification: string
  amount: number
  third_party_name: string | null
}

export interface UpdateProjectExpenseInput extends ProjectExpenseInput {
  id: number
}

export type CollaboratorTaskStatus = 'pending' | 'in_progress' | 'completed'

export interface CollaboratorTask {
  id: number
  project_id: number
  collaborator_id: number
  title: string
  description: string
  due_date: string
  status: CollaboratorTaskStatus
  created_at: string
  updated_at: string
}

export interface CollaboratorTaskInput {
  project_id: number
  collaborator_id: number
  title: string
  description: string
  due_date: string
  status: CollaboratorTaskStatus
}

export interface UpdateCollaboratorTaskInput extends CollaboratorTaskInput {
  id: number
}

export interface ProjectWorkspaceApi {
  team: {
    list: (projectId: number) => Promise<ProjectCollaborator[]>
    assign: (input: ProjectCollaboratorInput) => Promise<ProjectCollaborator[]>
    create: (input: CreateProjectCollaboratorInput) => Promise<ProjectCollaborator[]>
    remove: (input: ProjectCollaboratorInput) => Promise<void>
  }
  meetings: {
    list: (projectId: number) => Promise<MeetingReport[]>
    create: (input: MeetingReportInput) => Promise<MeetingReport>
    update: (input: UpdateMeetingReportInput) => Promise<MeetingReport>
  }
  activities: {
    list: (projectId: number) => Promise<DailyActivity[]>
    create: (input: DailyActivityInput) => Promise<DailyActivity>
    update: (input: UpdateDailyActivityInput) => Promise<DailyActivity>
  }
  documents: {
    list: (projectId: number) => Promise<ProjectDocument[]>
    upload: (input: UploadProjectDocumentInput) => Promise<ProjectDocument | null>
    open: (documentId: number) => Promise<void>
  }
  expenses: {
    list: (projectId: number) => Promise<ProjectExpense[]>
    create: (input: ProjectExpenseInput) => Promise<ProjectExpense>
    update: (input: UpdateProjectExpenseInput) => Promise<ProjectExpense>
  }
  tasks: {
    list: (projectId: number) => Promise<CollaboratorTask[]>
    create: (input: CollaboratorTaskInput) => Promise<CollaboratorTask>
    update: (input: UpdateCollaboratorTaskInput) => Promise<CollaboratorTask>
  }
}
```

### `src/shared/quotation.ts`

```ts
export interface ProductSearchResult {
  title: string
  price: number
  link: string
  store: string
  thumbnail: string | null
}

export interface ShippingRequest {
  origin_cep: string
  delivery_cep: string
  product_price: number
  package_width_cm: number
  package_height_cm: number
  package_length_cm: number
  package_weight_kg: number
}

export interface ShippingOption {
  service_id: number
  service_name: string
  carrier: string
  price: number
  delivery_days: number | null
}

export interface Quotation {
  id: number
  project_id: number
  product_name: string
  platform: string
  product_price: number
  shipping_cost: number
  total_cost: number
  delivery_cep: string
  url: string
  status: string
  created_at: string
}

export interface CreateQuotationInput {
  project_id: number
  product_name: string
  platform: string
  product_price: number
  shipping_cost: number
  delivery_cep: string
  url: string
}

export interface DeleteQuotationInput {
  id: number
  project_id: number
}

export interface QuotationsApi {
  list: (projectId: number) => Promise<Quotation[]>
  create: (input: CreateQuotationInput) => Promise<Quotation>
  delete: (input: DeleteQuotationInput) => Promise<void>
  searchProducts: (query: string) => Promise<ProductSearchResult[]>
  calculateShipping: (input: ShippingRequest) => Promise<ShippingOption[]>
}
```

### `tsconfig.json`

```json
{
  "files": [],
  "references": [{ "path": "./tsconfig.node.json" }, { "path": "./tsconfig.web.json" }]
}
```

### `tsconfig.node.json`

```json
{
  "extends": "@electron-toolkit/tsconfig/tsconfig.node.json",
  "include": ["electron.vite.config.*", "src/main/**/*", "src/preload/**/*"],
  "compilerOptions": {
    "composite": true,
    "types": ["electron-vite/node"]
  }
}
```

### `tsconfig.web.json`

```json
{
  "extends": "@electron-toolkit/tsconfig/tsconfig.web.json",
  "include": [
    "src/renderer/src/env.d.ts",
    "src/renderer/src/**/*",
    "src/renderer/src/**/*.tsx",
    "src/preload/*.d.ts"
  ],
  "compilerOptions": {
    "composite": true,
    "jsx": "react-jsx",
    "baseUrl": ".",
    "paths": {
      "@renderer/*": ["src/renderer/src/*"]
    }
  }
}
```

## Apêndice B — Exclusões e o que não foi lido

**Lido integralmente (rastreamento `git ls-files` + verificação no disco):** todo o código-fonte de
`src/main`, `src/preload`, `src/renderer`, `src/shared`; migrações SQL `001..005`; `package.json`;
`electron.vite.config.ts`; `tsconfig*.json`; `eslint.config.mjs`; `electron-builder.yml`; `.gitignore`;
`.prettier*`; `.editorconfig`; `opencode.json`; `.vscode/*`; `build/entitlements.mac.plist`;
`README.md`; `COMANDOS.md`; `AGENTS.md`; `DELEGAR_IAS.md`; `.env.example`; `abrir-codex.ps1`;
`src/renderer/index.html`; `base.css`/`main.css`; `env.d.ts`; `index.d.ts`; assets de texto.
Apêndice A reproduz os arquivos verbatim (63 arquivos).

**NÃO incluído (por segurança/tamanho/natureza):**

- **`.env`** (segredos reais; só verificado presença/nomes das chaves, **valores não lidos**).
- **`.codex_pessoal/**`** (dados da ferramenta de IA; **tracked por engano no git**; **não lido**;
  ver §9.4). `.agents/**`, `~/.opencode/**` (skills/harness) também não fazem parte do app.
- **`opencode.json`** (config da IA; placeholder `SUA_CHAVE_AQUI`; excluído do apêndice).
- **`package-lock.json`** (lockfile gerado; não lido linha a linha).
- **`node_modules/**`** (dependências instaladas; não lido).
- **`out/**`** (build gerado por `electron-vite build`; não lido; `.gitignore` exclui).
- **`.git/**`** (metadados; usado `git ls-files`, `git status`, `git diff`, `git branch`).
- **`.eslintcache`**, **`tsconfig.tsbuildinfo`**, `*.log`, `.DS_Store`.
- **Binários:** `resources/icon.png`, `build/icon.png|ico|icns`, ícones; `wavy-lines.svg`/
  `electron.svg` incluídos (texto). **`resources/` e `build/` (imagens) excluídos.**
- **CSS verbatim:** `main.css`/`base.css` incluídos no Apêndice A; resumido em §3–§5.
- **`package-lock.json`**, `*.lock`, `*.bat` em `.codex_pessoal`, `auth.*`.
- **Arquivos gerados/pessoais:** `DELEGAR_IAS.md` incluído (é doc); `abrir-codex.ps1` incluído;
  `COMANDOS.md` incluído. **Windows CRLF** preservado onde presente; conteúdo UTF-8.

**Fim do relatório.** Pronto para envio à IA externa (DeepSeek) com o objetivo de orientar
**próximos passos**, com foco na **função de cálculo de frete** (`calculateShippingRates` /
`quotations:shipping` / `window.api.quotations.calculateShipping`).
