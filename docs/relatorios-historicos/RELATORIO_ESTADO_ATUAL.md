# Relatório de Estado do Projeto — Gestor de Projetos Desktop

**Destino:** DeepSeek — orientação dos próximos passos  
**Gerado em:** 2025 · Branch: `master` · Versão: `1.0.0`  
**Método:** leitura integral de todos os arquivos-fonte, migrações SQL, IPC, preload, renderer, hooks, utils, shared types e histórico git.  
**Idioma:** português (BR). Identificadores de código permanecem em inglês.

---

## 1. Stack e Infraestrutura

| Camada    | Tecnologia                                                      |
| --------- | --------------------------------------------------------------- |
| Runtime   | Electron ^44 + electron-vite ^6                                 |
| UI        | React 19 + TypeScript strict                                    |
| Banco     | SQLite via better-sqlite3 ^13                                   |
| HTTP      | axios ^1                                                        |
| PDF       | pdfkit                                                          |
| Gráficos  | Recharts                                                        |
| CSS       | CSS puro (sem Tailwind/shadcn — AGENTS.md diverge da realidade) |
| Fonte     | Inter (Google Fonts)                                            |
| Qualidade | ESLint + Prettier + Vitest (testes parciais)                    |
| Build     | electron-builder (win NSIS / mac dmg / linux AppImage)          |

**Regras do projeto (AGENTS.md):**

- Código/variáveis/comentários: inglês
- UI e mensagens ao usuário: português do Brasil
- Tabelas/colunas do banco: inglês, snake_case
- Comunicação com banco: **somente via IPC** (renderer nunca acessa SQLite)
- Nunca usar `any`; preferir `unknown` + validação

**Estado de saúde:** `npm run typecheck` ✅ | `npm run lint` ✅ | testes parciais via Vitest

---

## 2. Arquitetura

```
Renderer (React, contextIsolated, CSP 'self')
  └─ window.api.*  (preload contextBridge, type-guards em runtime)
       └─ ipcRenderer.invoke(canal, payload)
Main (Electron)
  └─ ipcMain.handle(canal, ...)  (valida unknown, SQL parametrizado)
       ├─ better-sqlite3 (síncrono) → userData/gestor.db
       ├─ Melhor Envio API v2 (axios) → frete
       ├─ Mercado Livre API (axios) → frete nativo ML
       ├─ SerpApi (axios) → Google Shopping
       ├─ pdfkit → PDF salvo em Documents/
       └─ shell.openPath / dialog.showOpenDialog
Shared (src/shared/*.ts): tipos puros entre main e renderer
```

---

## 3. Banco de Dados — Migrações

| Migração                     | Conteúdo                                                                                                      |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `001_init.sql`               | Tabela `projects`                                                                                             |
| `002_collaborators.sql`      | Tabela `collaborators`                                                                                        |
| `003_project_workspace.sql`  | `project_collaborators`, `meeting_reports`, `daily_activities`, `project_documents`, `project_expenses`       |
| `004_collaborator_tasks.sql` | `collaborator_tasks`                                                                                          |
| `005_quotations.sql`         | `quotations`                                                                                                  |
| `007_activity_hours.sql`     | `ALTER` em `daily_activities`: colunas `hours_worked`, `hourly_rate_snapshot`, `total_payment`                |
| `008_project_events.sql`     | `project_events` (agenda: reunião, prazo, entrega)                                                            |
| `009_global_search.sql`      | FTS5 virtual tables para busca global + tabela `gerenciador1` (etapa burocrática) + triggers de sincronização |
| `010_expense_documents.sql`  | `ALTER` em `project_documents`: coluna `expense_id` (FK → `project_expenses`)                                 |

**Nota sobre migração 006:** ausente — foi pulada (provavelmente deixada de lado durante desenvolvimento).

**Tabelas principais e colunas relevantes:**

```sql
projects(id, name, description, status, created_at, updated_at)
collaborators(id, name, email, role, default_hourly_rate, is_active)
project_collaborators(project_id, collaborator_id, assigned_at)
meeting_reports(id, project_id, meeting_date, title, report, ...)
daily_activities(id, project_id, collaborator_id, activity_date, description,
                 hours_worked, hourly_rate_snapshot, total_payment, ...)
project_documents(id, project_id, collaborator_id, daily_activity_id, expense_id,
                  original_name, storage_path UNIQUE, mime_type, file_size, uploaded_at)
project_expenses(id, project_id, expense_date, expense_type CHECK('supply','third_party'),
                 description, justification, amount, third_party_name, ...)
collaborator_tasks(id, project_id, collaborator_id, title, description, due_date,
                   status CHECK('pending','in_progress','completed'), ...)
quotations(id, project_id, product_name, platform, product_price, shipping_cost,
           total_cost, delivery_cep, url, status DEFAULT 'quoted', created_at)
project_events(id, project_id, title, description, event_date, event_time,
               event_type CHECK('reuniao','prazo','entrega'), created_at)
gerenciador1(id, project_id, title)   -- etapas burocráticas (nome de tabela ruim)
schema_migrations(name, applied_at)
-- FTS5: project_search_fts, project_documents_search_fts,
--        project_expenses_search_fts, gerenciador1_search_fts
```

---

## 4. Canais IPC — Superfície Completa

### App-level

| Canal                 | Função                                                            |
| --------------------- | ----------------------------------------------------------------- |
| `app:backup-database` | Copia gestor.db para Documents/ com timestamp                     |
| `app:global-search`   | Busca FTS5 em projetos, documentos, despesas, etapas burocráticas |

### Projetos

| Canal             | Função                  |
| ----------------- | ----------------------- |
| `projects:list`   | Lista todos os projetos |
| `projects:create` | Cria projeto            |
| `projects:update` | Atualiza projeto        |

### Colaboradores

| Canal                  | Função               |
| ---------------------- | -------------------- |
| `collaborators:list`   | Lista todos          |
| `collaborators:create` | Cria colaborador     |
| `collaborators:update` | Atualiza colaborador |

### Workspace do Projeto

| Canal                                             | Função                                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `project-collaborators:list/assign/create/remove` | Equipe do projeto                                                                                                               |
| `meeting-reports:list/create/update`              | Reuniões                                                                                                                        |
| `daily-activities:list/create/update/import`      | Diário (com importação CSV)                                                                                                     |
| `project-documents:list`                          | Lista documentos do projeto                                                                                                     |
| `project-documents:list-by-expense`               | Lista documentos de uma despesa específica                                                                                      |
| `project-documents:upload`                        | Upload via dialog nativo (aceita: PDF, DOC, DOCX, XLS, XLSX, ODT, ODS, PNG, JPG, JPEG, WEBP, GIF, TXT, CSV, ZIP — limite 50 MB) |
| `project-documents:delete`                        | Remove registro + arquivo físico                                                                                                |
| `project-documents:open`                          | Abre arquivo com shell.openPath (proteção path traversal)                                                                       |
| `project-expenses:list/create/update`             | Despesas (sem delete)                                                                                                           |
| `collaborator-tasks:list/create/update`           | Tarefas por colaborador                                                                                                         |
| `events:list/create/delete`                       | Agenda (reunião, prazo, entrega)                                                                                                |

### Cotações

| Canal                              | Função                                                        |
| ---------------------------------- | ------------------------------------------------------------- |
| `quotations:list/create/delete`    | CRUD cotações                                                 |
| `quotations:search`                | Google Shopping via SerpApi                                   |
| `quotations:shipping`              | Calcula frete via Melhor Envio API v2                         |
| `quotations:shipping-mercadolivre` | Frete nativo do Mercado Livre (scraping da página do anúncio) |

### Relatórios

| Canal              | Função                                    |
| ------------------ | ----------------------------------------- |
| `reports:generate` | Gera PDF com pdfkit → salvo em Documents/ |

---

## 5. Funcionalidades Implementadas (por aba)

### Aba Resumo (`ProjectDashboardTab`)

- Cards: Investimento total, Gastos totais, Custo de mão de obra, Horas trabalhadas
- Gráfico de pizza: composição de custos (Recharts)
- Gráfico de barras: despesas por mês (Recharts)
- Botão "Gerar Relatório PDF" → pdfkit → salvo em Documents/

### Aba Equipe (`ProjectTeamTab` + `CollaboratorProjectArea`)

- Adicionar/remover colaboradores ao projeto
- Criar novo colaborador diretamente do projeto
- Por colaborador: registros diários (com horas trabalhadas + taxa snapshot), tarefas
- Importação de atividades via CSV (até 500 linhas, skip de duplicatas)

### Aba Reuniões (`MeetingReportsTab`)

- CRUD de relatórios de reuniões (data, título, texto livre)

### Aba Agenda (`ProjectAgendaTab`)

- Calendário mensal interativo
- Eventos por tipo: reunião, prazo, entrega
- Dots coloridos nos dias com eventos
- CRUD de eventos (título, descrição, data, hora, tipo)

### Aba Diário (`DailyLogTab`)

- Registros diários de atividades (data, colaborador opcional, descrição, horas)
- Filtro por colaborador
- Upload de documentos vinculados a atividades (mesmos tipos do expense_documents)

### Aba Despesas (`ProjectExpensesTab`)

- CRUD de despesas (insumo / trabalhador terceiro)
- Integração com cotação: produto selecionado em Cotações preenche rascunho de despesa
- Cálculo de frete (Melhor Envio ou Mercado Livre nativo) embutido no fluxo
- **Novo (010):** cada despesa expande seção inline de comprovantes/documentos
  - Upload de PDF, Word, Excel, ODT, imagens, TXT, CSV, ZIP (máx 50 MB)
  - Abrir / Remover documentos por despesa

### Aba Cotações de Peças (`PartQuotationsTab`)

- Busca de produtos via Google Shopping (SerpApi)
- Detecção automática de Mercado Livre vs. outros e-commerces
- Cálculo de frete: Melhor Envio (CEP + dimensões) ou Mercado Envios (URL do anúncio)
- Salvar cotação no banco (produto + frete + CEP destino)
- Histórico de cotações salvas com exclusão
- "Usar em despesas" → navega para Despesas com rascunho pré-preenchido

---

## 6. Serviços Externos

### Melhor Envio (sandbox/production)

- Endpoint: `POST /api/v2/me/shipment/calculate`
- Auth: Bearer token via `MELHOR_ENVIO_TOKEN` (.env)
- Env: `MELHOR_ENVIO_ENV=sandbox|production`
- **Problema conhecido:** token atual retorna 401 em ambos os ambientes (token expirado ou de ambiente errado)
- Validação de CEP, dimensões, peso; timeout 20 s; sem retry; sem cache

### Mercado Livre

- Lê preço atual e opções de Mercado Envios diretamente da URL do anúncio
- Detectado automaticamente quando store contém "mercado livre/mercadolivre"

### SerpApi (Google Shopping)

- `SERPAPI_KEY` em .env
- Busca por nome de produto, retorna até 30 resultados ordenados por preço
- Extrai: título, preço, loja, link, thumbnail

---

## 7. Busca Global

- Componente `GlobalSearch` na página principal
- FTS5 sobre: nomes de projetos, nomes de documentos, descrições de despesas, títulos de etapas burocráticas
- Remove diacríticos, suporte a prefixos
- Resultado agrupa: Projetos, Documentos, Despesas, Etapas burocráticas
- Clique em resultado navega ao projeto correspondente

---

## 8. Relatório PDF

- Gerado com pdfkit, salvo em `Documents/Relatorio_<nome>_<timestamp>.pdf`
- Contém: resumo financeiro (3 cards coloridos), tabela de despesas, tabela de atividades
- Paginação automática com footer "Página X de Y"
- Inclui apenas os dados passados pelo renderer (não relê o banco)

---

## 9. Tipos Compartilhados (src/shared/)

| Arquivo                | Tipos principais                                                                                                                                                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `project.ts`           | `Project`, `AppApi`                                                                                                                                                                                                            |
| `collaborator.ts`      | `Collaborator`, `CreateCollaboratorInput`, `UpdateCollaboratorInput`                                                                                                                                                           |
| `project-workspace.ts` | `ProjectCollaborator`, `MeetingReport`, `DailyActivity` (com horas/pagamento), `ProjectDocument` (com `expense_id`), `ProjectExpense`, `CollaboratorTask`, `ProjectEvent`, `DeleteProjectDocumentInput`, `ProjectWorkspaceApi` |
| `quotation.ts`         | `ShippingRequest`, `ShippingOption`, `Quotation`, `ProductSearchResult`, `MercadoLivreShippingRequest`, `MercadoLivreShippingQuote`, `QuotationsApi`                                                                           |
| `project-report.ts`    | `ProjectReportData`, `GenerateProjectReportInput`                                                                                                                                                                              |
| `global-search.ts`     | `GlobalSearchResults`, `GlobalSearchMatch`                                                                                                                                                                                     |

---

## 10. Lacunas e Problemas Conhecidos

### Críticos

1. **Token Melhor Envio expirado** — retorna 401 nos dois ambientes. Usuário precisa gerar novo token em sandbox.melhorenvio.com.br e atualizar `.env`.
2. **`gerenciador1`** — nome de tabela ruim para "etapas burocráticas". Funciona, mas é confuso para manutenção.
3. **Sem delete de despesas** — apenas create/update. Usuário não consegue remover uma despesa errada.
4. **Sem delete de projetos** — apenas create/update. Sem soft delete nem hard delete.
5. **Sem delete de colaboradores** — apenas create/update/is_active.

### Funcionais

6. **Sem edição de quotations** — só criação e exclusão. Status nunca muda de `'quoted'`.
7. **`status` de projetos inconsistente** — schema default `'active'`, UI usa `'Ativo'`/`'Pausado'`/`'Concluído'`. Sem CHECK constraint, sem migração normalizando dados antigos.
8. **Relatório PDF incompleto** — não inclui cotações, documentos, eventos da agenda, tarefas, equipe.
9. **Dashboard não atualiza em tempo real** — recalcula apenas no mount; não observa mudanças de outras abas na mesma sessão.
10. **FTS5 não indexa nomes de colaboradores nem reuniões** — busca global não encontra conteúdo de relatórios de reunião.
11. **Sem paginação nas tabelas** — com muitas despesas/atividades, a tabela cresce sem controle.
12. **`CollaboratorsPage.tsx` e `Versions.tsx`** — componentes não renderizados (código morto).
13. **Sem confirmação antes de excluir documentos** — o `window.confirm` está no componente, mas sem modal nativo da aplicação.

### Técnicos

14. **`expense_id` na coluna `project_documents`** — adicionado via ALTER (migração 010), mas documentos anteriores (vinculados a atividades) ficam com `expense_id = NULL`. A listagem geral (`:list`) retorna todos; `:list-by-expense` retorna apenas os vinculados. Sem separação visual entre "documentos de atividade" e "documentos de despesa" na aba Diário.
15. **Sem transação ligando `quotations` + `project_expenses`** — os dois registros são criados em chamadas IPC separadas; se a segunda falhar, a cotação fica salva sem despesa correspondente.
16. **`shipping_cost` não verificado** — main aceita qualquer valor `>= 0` vindo do renderer; não há prova de que o valor veio de `quotations:shipping`.
17. **Sem rate-limit / retry** nas chamadas a APIs externas.
18. **Sem testes de integração** — apenas testes unitários para funções financeiras, busca global, validação de frete e parsing de CSV.

---

## 11. Estrutura de Arquivos Completa

```
src/
├── main/
│   ├── index.ts                          Bootstrap Electron, registro de handlers
│   ├── db/
│   │   ├── database.ts                   initializeDatabase(), migrações
│   │   ├── assertions.ts                 assertProjectExists, assertCollaboratorAssigned
│   │   └── migrations/001..010.sql
│   ├── ipc/
│   │   ├── backup.ts                     app:backup-database
│   │   ├── collaborators.ts              collaborators:*
│   │   ├── global-search.ts              app:global-search (FTS5)
│   │   ├── project-documents.ts          project-documents:* (upload, delete, list-by-expense)
│   │   ├── project-workspace.ts          Registra todos os handlers de workspace
│   │   ├── projects.ts                   projects:*
│   │   ├── quotations.ts                 quotations:* + shipping
│   │   ├── reports.ts                    reports:generate
│   │   └── workspace/
│   │       ├── activities.ts             daily-activities:* (com importação CSV)
│   │       ├── events.ts                 events:*
│   │       ├── expenses.ts               project-expenses:*
│   │       ├── meetings.ts               meeting-reports:*
│   │       ├── tasks.ts                  collaborator-tasks:*
│   │       └── team.ts                   project-collaborators:*
│   ├── services/
│   │   ├── melhor-envio.ts               calculateShippingRates()
│   │   ├── mercadolivre.ts               getMercadoLivreShippingQuote()
│   │   ├── pdf-generator.ts              generateProjectReport() via pdfkit
│   │   └── serpapi.ts                    searchProducts()
│   └── utils/
│       ├── financial.ts                  calculateTotalPayment()
│       ├── global-search.ts              buildFtsQuery(), parseFtsResults()
│       ├── shipping-validation.ts        validateShippingRequest()
│       └── validation.ts                 asRecord, requireId, roundCurrency, etc.
├── preload/
│   ├── index.ts                          contextBridge + type-guards para todos os retornos IPC
│   └── index.d.ts                        Window.api: AppApi
├── renderer/src/
│   ├── App.tsx                           Lista de projetos, GlobalSearch, ProjectWorkspace
│   ├── components/
│   │   ├── CollaboratorFormDialog.tsx
│   │   ├── CollaboratorsPage.tsx         (não renderizado — código morto)
│   │   ├── GlobalSearch.tsx
│   │   ├── ProjectFormDialog.tsx
│   │   ├── ProjectWorkspace.tsx          Abas: Resumo/Equipe/Reuniões/Agenda/Diário/Despesas/Cotações
│   │   └── project-workspace/
│   │       ├── CollaboratorProjectArea.tsx
│   │       ├── DailyLogTab.tsx
│   │       ├── MeetingReportsTab.tsx
│   │       ├── PartQuotationsTab.tsx
│   │       ├── ProjectAgendaTab.tsx
│   │       ├── ProjectDashboardTab.tsx   Recharts (pizza + barras), botão PDF
│   │       ├── ProjectExpensesTab.tsx    Despesas + frete + documentos por despesa
│   │       └── ProjectTeamTab.tsx
│   ├── hooks/
│   │   ├── useCollaborators.ts
│   │   ├── useProjectDashboard.ts
│   │   ├── useProjects.ts
│   │   └── useProjectWorkspace.ts        Estado central do workspace (team, meetings, activities, documents, expenses, tasks, events)
│   └── utils/
│       ├── daily-activity-csv.ts         Parser de CSV para importação
│       ├── daily-activity-import.ts
│       ├── dashboard.ts                  getMonthlyExpenseTotals()
│       └── formatters.ts                 formatCurrencyBRL, formatDateBR, formatFileSize, etc.
└── shared/
    ├── collaborator.ts
    ├── global-search.ts
    ├── project.ts                        AppApi (tipo raiz da API)
    ├── project-report.ts
    ├── project-workspace.ts              ProjectWorkspaceApi (tipo raiz do workspace)
    └── quotation.ts                      QuotationsApi
```

---

## 12. Variáveis de Ambiente (.env)

```
SERPAPI_KEY=<chave da SerpApi para Google Shopping>
MELHOR_ENVIO_TOKEN=<Bearer token Melhor Envio>
MELHOR_ENVIO_ENV=sandbox   # ou production
```

Em build empacotado, `.env` fica em `app.getPath('userData')`.  
Arquivos `.env` são excluídos pelo electron-builder e ignorados pelo git.

---

## 13. Roadmap Original (AGENTS.md) vs. Realidade

| Fase   | AGENTS.md                                      | Implementado                                                                                                                  |
| ------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Fase 0 | CRUD Projetos                                  | ✅ create/update (sem delete)                                                                                                 |
| Fase 1 | Colaboradores e Atividades                     | ✅ completo + horas/pagamento + importação CSV                                                                                |
| Fase 2 | Despesas e Documentos                          | ✅ despesas + documentos vinculados a despesas e atividades                                                                   |
| Fase 3 | Links de pesquisa, Etapas burocráticas, Agenda | ⚠️ Agenda ✅, Cotações ✅, Etapas burocráticas ⚠️ (implementado no banco/busca, sem UI dedicada além do campo `gerenciador1`) |
| Fase 4 | Relatórios em PDF                              | ✅ parcial (financeiro + atividades; falta cotações, equipe, agenda)                                                          |

---

## 14. Sugestões para os Próximos Passos (para o DeepSeek avaliar)

As sugestões estão ordenadas por impacto e viabilidade. O DeepSeek deve avaliar prioridade, dependências e abordagem de implementação para cada item.

### Alta Prioridade — Corretude e Usabilidade

**A) Delete de despesas**  
Adicionar `project-expenses:delete` (IPC + preload + hook + botão na tabela). Verificar cascade: documentos vinculados têm `ON DELETE SET NULL` em `expense_id` (correto — o documento não some, apenas perde o vínculo). Confirmar antes de excluir.

**B) Delete de projetos**  
Adicionar `projects:delete`. Cascades já existem no banco (todos os filhos têm `ON DELETE CASCADE`). Precisa de confirmação clara (modal) e navegação de volta à lista após exclusão.

**C) Atualização do token Melhor Envio**  
Orientar usuário a gerar novo token em sandbox.melhorenvio.com.br com escopo `shipping-calculate` e atualizar `.env`. O código está correto — é um problema operacional.

**D) UI dedicada para Etapas Burocráticas (Fase 3)**  
A tabela `gerenciador1` existe no banco com FTS5, mas não há aba ou componente para gerenciá-la. Criar aba "Burocrático" no workspace com CRUD de etapas (título, status, descrição). Renomear tabela para `bureaucratic_steps` em nova migração (011).

### Média Prioridade — Completar Funcionalidades

**E) Relatório PDF completo (Fase 4)**  
Incluir seções faltantes: cotações salvas, documentos do projeto, equipe + horas por colaborador, eventos da agenda, tarefas. Adicionar gráficos como imagens base64 (Recharts → canvas → PNG).

**F) Delete de colaboradores**  
Adicionar `is_active = false` como soft delete com confirmação. Já existe o campo; falta a ação na UI.

**G) Edição de quotations**  
Permitir alterar status da cotação (`quoted` → `ordered` → `received`). Adicionar coluna `status` com check constraint e migração.

**H) Normalizar `status` dos projetos**  
Migração 011 deve incluir `UPDATE projects SET status = 'Ativo' WHERE status = 'active'` etc., e adicionar `CHECK(status IN ('Ativo','Pausado','Concluído'))`. Ou padronizar para inglês de ponta a ponta.

**I) Paginação nas tabelas**  
Despesas, atividades e documentos crescem sem limite. Implementar paginação simples (offset/limit) ou scroll virtual.

### Baixa Prioridade — Qualidade e Polimento

**J) Cobertura de testes**  
Adicionar testes de integração para IPC handlers (expenses, documents, quotations). Os testes unitários existentes cobrem apenas financeiro, busca global, validação de frete e CSV.

**K) Busca global expandida**  
Incluir `meeting_reports.report` e `collaborators.name` no FTS5. Requer nova migração com virtual tables e triggers adicionais.

**L) Dashboard reativo**  
O hook `useProjectDashboard` recalcula no mount. Passar dados frescos do `useProjectWorkspace` já funciona, mas o botão "Gerar PDF" poderia refletir o estado mais recente sem recarregar a aba.

**M) Remover código morto**  
`CollaboratorsPage.tsx` e `Versions.tsx` não são renderizados. Remover ou integrar `CollaboratorsPage` como rota/modal acessível.

**N) Renomear tabela `gerenciador1`**  
Migração 011: `CREATE TABLE bureaucratic_steps AS SELECT * FROM gerenciador1`, `DROP TABLE gerenciador1`, atualizar IPC, preload, shared types. Necessário antes de qualquer expansão da funcionalidade.
