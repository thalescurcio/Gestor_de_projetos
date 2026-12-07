# Relatório de Estado do Projeto — Gestor de Projetos (Desktop)

**Data:** 07/12/2026
**Destinatário:** DeepSeek (revisão/orientação de próximos passos)
**Repositório:** https://github.com/thalescurcio/Gestor_de_projetos (branch `master`, sincronizado com `origin/master`, working tree limpa no HEAD `c80359f`)

> **Instrução ao DeepSeek:** este relatório descreve um aplicativo desktop em desenvolvimento ativo. Ao final dele há uma seção de limitações/dívidas técnicas conhecidas e um menu de possíveis próximos passos. Avalie as opções, priorize o que faz mais sentido (ordenado por risco/benefício) e faça perguntas onde houver ambiguidade. Considere que o usuário é desenvolvedor solo, no Windows, e que o app ainda é de uso pessoal/local.
>
> **Atualização (07/12/2026, posterior à geração deste texto):** foram implementados e commitados: 9.1 (correção da busca global + migration 014), 9.2 (aba "Burocrático" restaurada com CRUD completo), 9.3 (backup completo em ZIP **e fluxo de restore** com validação, cópia de segurança e reinicialização), 9.4 (exclusão de projeto pela UI com limpeza das pastas de anexos), 9.5 parcialmente (`sandbox: true` no Electron), 9.9 (formatação Prettier normalizada — lint sem avisos) e 9.10 parcialmente (CI no GitHub Actions com typecheck/test/build). A suíte passou de 95 para **107 testes**. A seção 9 foi mantida como histórico; usar esta nota como estado atual.

---

## 1. Resumo executivo

Aplicativo **desktop local (single-user, sem servidor e sem login)** para gestão de projetos de engenharia/produção: cadastro de projetos e colaboradores, controle de horas e pagamentos, despesas com comprovantes (incluindo **leitura automática de boletos e notas**), cotações de peças com cálculo de frete, agenda, diário de atividades com **importação por OCR**, documentos importantes por projeto, busca global e **relatórios em PDF**.

É um projeto jovem (iniciado em 02/12/2026, ~21 commits em 6 dias), com arquitetura Electron estrita (renderer nunca acessa o banco; tudo via IPC com validação), suíte de testes unitários/de integração passando (**95 testes em 12 arquivos**), build de produção funcional. O trabalho mais recente (07/12) entregou: (a) leitura automática de documentos na criação de despesas e (b) nova aba **Documentos** do projeto.

Nenhum deploy/sincronização em nuvem. Dados ficam na máquina do usuário (SQLite + arquivos em `userData`). Integrações externas opcionais via chaves em `.env`: SerpApi (busca de produtos), Melhor Envio (frete) e Mercado Livre (preço/frete de anúncios).

## 2. Stack técnica

| Camada                      | Tecnologia                                                                                                          | Versão (package.json) |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Shell desktop               | Electron                                                                                                            | ^44.7.2               |
| Build/dev                   | electron-vite, Vite                                                                                                 | ^6.0.0 / ^8.3.4       |
| UI                          | React + TypeScript (strict)                                                                                         | 19.3 / 5.9.3          |
| Estilo                      | CSS puro (sem Tailwind/shadcn) — `main.css` único                                                                   | —                     |
| Banco                       | SQLite via better-sqlite3                                                                                           | ^13.2.0               |
| PDF (leitura)               | pdfjs-dist (legacy build)                                                                                           | ^6.5.438              |
| OCR                         | tesseract.js + `@tesseract.js-data/por` (assets copiados para `public/ocr/` no build via `electron.vite.config.ts`) | ^7.0.0 / ^1.0.0       |
| PDF (geração de relatórios) | pdfkit                                                                                                              | ^0.21.0               |
| Planilhas                   | read-excel-file (browser)                                                                                           | ^9.3.24               |
| Gráficos                    | recharts                                                                                                            | ^3.11.3               |
| HTTP                        | axios                                                                                                               | ^1.22.0               |
| Testes                      | vitest (+ coverage v8)                                                                                              | ^5.1.2                |
| Empacotamento               | electron-builder                                                                                                    | ^26.15.3              |
| Validação no preload        | manual, com type guards (`unknown` → tipo), sem `any` (regra do projeto)                                            | —                     |

Regras de desenvolvimento documentadas em `AGENTS.md`: código/comentários em inglês; UI e mensagens em pt-BR; tabelas/colunas em inglês snake_case; **toda comunicação com o banco passa por IPC**; nunca usar `any`; lógica financeira (horas, frete) deve ter testes; rodar `npm run test` antes de commitar.

## 3. Arquitetura

```
src/
  main/       → processo principal Electron: janela, SQLite, IPC, serviços externos, arquivos
    index.ts            → cria BrowserWindow (contextIsolation ligado, sandbox: false), registra handlers
    db/database.ts      → abre gestor.db em userData, WAL, aplica migrations transacionais (schema_migrations)
    db/migrations/      → SQL numerados 001..013 (sem 006 — lacuna histórica inofensiva)
    db/assertions.ts    → assertProjectExists etc.
    ipc/                → handlers por domínio (projects, collaborators, backup, reports, quotations,
                          project-documents, global-search) + ipc/workspace/ (team, activities, meetings,
                          expenses, events, tasks, references)
    services/           → serpapi.ts, melhor-envio.ts, mercadolivre.ts, pdf-generator.ts
    utils/              → validation, financial, shipping-validation, global-search (com testes)
  preload/    → bridge segura (contextBridge): valida toda resposta do IPC antes de expor ao renderer;
                expõe getPathForFile (webUtils) para arquivos selecionados/arrastados no renderer
  renderer/   → React: App (lista de projetos) + ProjectWorkspace (8 abas) + hooks + utils de importação/OCR
  shared/     → tipos TS compartilhados main↔renderer (project, collaborator, project-workspace, quotation,
                global-search, project-report)
```

Fluxo de dados: **Renderer → (window.api tipado) → preload (valida) → ipcRenderer.invoke → handler no main (valida de novo com `asRecord`/guards, `unknown`) → SQLite/arquivos**. Erros chegam ao renderer como mensagens pt-BR; `getErrorMessage` remove o prefixo do Electron.

**Armazenamento local (app.getPath('userData')):**

- `gestor.db` (+ WAL) — único banco;
- `project-documents/<projectId>/<uuid>.<ext>` — comprovantes de despesas/atividades (50 MB/arquivo);
- `project-references/<projectId>/<uuid>.<ext>` — arquivos da aba Documentos;
- `.env` (somente na versão empacotada; em dev fica na raiz) — chaves de API.

## 4. Modelo de dados (SQLite, 13 migrations)

| Tabela                  | Origem                        | Conteúdo principal                                                                                                                                      |
| ----------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects`              | 001 (+012 normaliza status)   | id, name, description, status (active/paused/completed)                                                                                                 |
| `collaborators`         | 002                           | dados de colaborador + `default_hourly_rate`                                                                                                            |
| `project_collaborators` | 003                           | vínculo projeto↔colaborador                                                                                                                             |
| `meeting_reports`       | 003                           | reuniões (data, título, relatório)                                                                                                                      |
| `daily_activities`      | 003 + 007                     | atividade diária: data, descrição, horas, `hourly_rate_snapshot`, `total_payment`                                                                       |
| `project_documents`     | 003 + 010                     | arquivos: project_id, collaborator_id/daily_activity_id/**expense_id** (FK com SET NULL ao excluir despesa), original_name, storage_path, mime, tamanho |
| `project_expenses`      | 003                           | despesa: data, tipo (`supply`/`third_party`), descrição, justificativa, valor, nome do terceiro                                                         |
| `collaborator_tasks`    | 004                           | tarefas do colaborador no projeto (pending/in_progress/completed)                                                                                       |
| `quotations`            | 005                           | cotações: produto, plataforma, preço, frete, CEP, URL, total, status                                                                                    |
| `project_events`        | 008                           | agenda: reuniao/prazo/entrega                                                                                                                           |
| `bureaucratic_steps`    | 011 (renomeia `gerenciador1`) | checklist burocrático legado — **sem UI atualmente** (ver §9)                                                                                           |
| `project_references`    | 013                           | aba Documentos: `kind` document/link, título, url, arquivo (storage_path, nome, mime, tamanho)                                                          |
| `*_search_fts` (FTS5)   | 009 (+011)                    | índices de busca textual de projects/documents/expenses/bureaucratic_steps, com triggers                                                                |

Migrations são aplicadas em transação, uma vez, registradas em `schema_migrations`. FKs ligadas (`ON DELETE CASCADE` de projetos para filhos; `SET NULL` para documentos de despesa excluída — o arquivo **não** é apagado ao excluir a despesa, só desvincula).

## 5. Funcionalidades por tela

### 5.1 Tela inicial (App)

- Lista de projetos (nome, descrição, status, datas) com **Abrir/Editar** (modal), **Novo Projeto** (modal).
- **Fazer Backup**: salva cópia do `gestor.db` via diálogo (better-sqlite3 `database.backup`). **Observação: o backup inclui somente o banco, NÃO as pastas de arquivos anexados** (ver §9).
- **Busca global** (FTS5, máx. 5 por grupo): projetos, documentos (`project_documents`), despesas e passos burocráticos; clique navega para a aba correspondente do projeto.

### 5.2 Workspace do projeto — 8 abas

1. **Resumo (dashboard):** totais/indicadores do projeto calculados de despesas, atividades/pagamentos e equipe (`dashboard.ts`, com testes); ponto de geração de **relatório em PDF** (pdfkit, via `reports:generate`).
2. **Equipe:** CRUD de colaboradores (modal próprio, com valor/hora padrão), atribuição ao projeto, tarefas por colaborador e **área do colaborador** (atividades/horas do colaborador naquele projeto, `CollaboratorProjectArea.tsx` — arquivo grande, ~670 linhas).
3. **Reuniões:** relatórios de reunião (criar/editar).
4. **Agenda:** eventos (reunião/prazo/entrega) com data/hora; criar/excluir.
5. **Diário:** atividades diárias (data, descrição, horas; pagamento calculado com snapshot do valor/hora). **Importação em massa** de CSV, XLSX e PDF (texto ou **OCR página a página** com tesseract por), com detecção de colaborador pelo nome no documento, página de preview/erro por linha. Documentos anexáveis por atividade/colaborador (diálogo nativo do main).
6. **Despesas:** despesas de insumo ou terceiro (data, tipo, descrição, justificativa/função no projeto, valor, nome do terceiro). Componente maior do app (~1.030 linhas) porque concentra três fluxos:
   - CRUD de despesas;
   - **Comprovantes pós-save:** expandir despesa → anexar/listar/abrir/remover arquivos (`project_documents` com `expense_id`);
   - **NOVO (07/12) — leitura automática no formulário:** campo "Documento (boleto ou nota)" com picker/drag-and-drop; ao selecionar, extrai texto (PDF texto/OCR, imagem OCR, XML NF-e, TXT/CSV, XLSX) e **preenche valor, data e beneficiário/emitente** (parser heurístico pt-BR: "Valor do Documento/Cobrado", "Valor Total", `<vNF>/<dEmi>/<xNome>`, vencimento/emissão, datas por extenso). Ao salvar, os arquivos em staging são anexados via novo IPC `project-documents:attach` (caminho do arquivo obtido com `webUtils.getPathForFile`); editor de texto/legados (.doc/.docx/.xls/.odt/.zip) são anexados sem leitura. Falha de anexo após salvar a despesa gera aviso com os nomes.
   - Integração com cotação: produto selecionado chega como rascunho (preço/link/loja), exige calcular e salvar a cotação/frete antes de salvar a despesa.
7. **Documentos (NOVO em 07/12):** aba exclusiva para arquivos/links importantes do projeto, **sem** vínculo com despesas/atividades. Título opcional (padrão: nome do arquivo), múltiplos arquivos por picker ou drag-and-drop (PDF/Word/Excel/PowerPoint/imagens/texto/XML/ZIP, 50 MB), formulário separado para **adicionar link** (título+URL http/https), busca textual na lista, Abrir (shell/openExternal) e Remover (apaga registro e arquivo). Backend: `project_references` + IPC `references:*` (list/add-link/upload-document por diálogo/attach-document/delete/open).
8. **Cotações de Peças:** busca de produtos via **SerpApi**, abertura da oferta; para Mercado Livre tenta endpoint público de preço e, com token OAuth de vendedor, opções de **Mercado Envios** por CEP; para outras lojas, cálculo via **Melhor Envio** (CEP origem/destino + dimensões/peso; ambiente `sandbox` por padrão, `production` via `MELHOR_ENVIO_ENV`). Salvar cotação grava em `quotations` e a promove a rascunho de despesa na aba Despesas.

## 6. Integrações externas e credenciais (`.env`)

| Variável                                 | Uso                                              | Observações                                                         |
| ---------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------- |
| `SERPAPI_KEY`                            | busca de produtos (Google Shopping) nas cotações | `services/serpapi.ts`                                               |
| `MELHOR_ENVIO_TOKEN`, `MELHOR_ENVIO_ENV` | cálculo de frete                                 | sandbox por padrão                                                  |
| `MERCADOLIVRE_ACCESS_TOKEN`              | preço/frete Mercado Envios                       | token OAuth **expira** e precisa ser renovado manualmente no `.env` |

O `.env` **não** deve ser versionado/compartilhado (alerta já presente no README). Em dev fica na raiz; empacotado, em `userData`.

## 7. Histórico — o que foi feito até aqui (git)

Commits mais relevantes (02–07/12/2026, autor único):

- **02/12:** scaffold Electron+React+TS; Fase 0 — SQLite conectado, listagem e CRUD de projetos; workspace do projeto e cotações iniciais.
- **03/12:** testes e relatório PDF do projeto; correção do parsing da SerpApi.
- **04/12:** dashboard (Resumo); agenda + relatório histórico; checklist burocrático e certificações (origem da tabela hoje órfã); configuração do Vitest e testes financeiros/frete; documentação (AGENTS/README).
- **06/12:** importação de atividades diárias (CSV/PDF/OCR) e comprovantes de despesas; consolidação/testes/documentação.
- **07/12:** exclusões (projeto/despesa/documentos), "tela de burocracia e limpeza de tabela" (ver §9), e o commit HEAD `c80359f` _"feat: introdução de recurso de anexos para gastos e documentações"_ — leitura automática de boletos/notas em Despesas + aba Documentos (backend de referências que já existia como WIP sem UI foi finalizado: 18 arquivos, +2.242/−169).

Roadmap formal em `AGENTS.md` declara **Fases 0–4 concluídas**: (0) estrutura+SQLite+CRUD projetos; (1) colaboradores/horas/pagamentos; (2) despesas e documentos; (3) cotações/frete, dashboard, agenda e checklist burocrático; (4) relatórios PDF.

Estado atual do repo: branch `master` **idêntica a `origin/master`**, working tree limpa, 143 arquivos versionados, `src/` com 89 arquivos (72 .ts/.tsx), **sem pendências de WIP não commitado** no momento deste relatório.

## 8. Qualidade e testes

- **95 testes passando** (`npm run test`), 12 arquivos: financeiro (horas/pagamento), frete/validação de envio, migrations (inclui 011), handlers IPC de projetos, atividades, despesas e referências (attach com cópia real de arquivo em FS temporário, rejeição de caminho relativo, escopo por projeto), busca global, importação CSV/PDF (parsing), dashboard e o novo parser de boletos/notas (`expense-document`).
- `npm run typecheck` limpo; `npm run build` (typecheck + electron-vite build) OK; `npm run lint` **sem erros**, mas com ~700 **warnings de formatação CRLF** (Prettier) acumulados em arquivos antigos — cosmético, mas gera ruído e diffs.
- **Não há testes E2E** nem testes automatizados de OCR ponta a ponta (só do parser de texto extraído). Não há CI configurada no repositório.
- Comandos úteis (`COMANDOS.md`/`package.json`): `npm run dev`, `npm run test` / `test:watch`, `npm run typecheck`, `npm run lint`, `npm run build[:win|:mac|:linux]`.

## 9. Limitações e dívidas técnicas conhecidas (priorizar)

1. **Bug latente na busca global (prioridade alta — verificar primeiro):** `src/main/utils/global-search.ts` ainda consulta `gerenciador1_search_fts`/`gerenciador1`, mas a migration 011 **dropou** essas tabelas e criou `bureaucratic_steps`/`bureaucratic_steps_search_fts`. Como a query é um `UNION ALL`, em qualquer banco migrado a busca global tende a **falhar inteira** ("no such table"). Os testes da migration 011 e de global-search passam porque montam esquemas isolados — não há teste da query real contra o esquema migrado. Correção provável: trocar para os nomes novos (ou remover o grupo).
2. **Checklist burocrático órfão:** existe tabela `bureaucratic_steps` (+FTS) e grupo na busca (mapeado para a aba Resumo), mas **nenhuma UI** de CRUD — os commits de 07/12 ("limpeza de tabela") parecem tê-la removido da tela. Decidir: restaurar aba/tela de burocracia ou remover tabela+busca.
3. **Backup incompleto:** "Fazer Backup" copia **só o `gestor.db`**; os arquivos em `project-documents/` e `project-references/` ficariam de fora (restaurar esse backup perderia os anexos). Não existe fluxo de **restore** no app.
4. **Excluir projeto sem UI/fluxo completo:** o handler `projects:delete` e testes existem no main, mas o preload **não expõe** o delete e a tela inicial não tem botão (só Abrir/Editar). Além disso, apagar o registro não apaga as pastas de arquivos do projeto em `userData` (ficariam órfãs).
5. **Segurança do Electron:** janela com `sandbox: false` (preload usa APIs Node/webUtils); endurecer para `sandbox: true` é desejável. O preload é um arquivo único grande (~700 linhas) com validadores manuais — funcional, mas candidato a modularização.
6. **Heurísticas de leitura de documentos:** o parser de boletos/notas e o OCR dependem de layout/qualidade da digitalização; formatos legados (doc/xls/odt) são só-anexo. Não há validação de certificados digitais (ex.: validar XML de NF-e contra schema/assinatura) nem integração com webhooks de emissores de boleto.
7. **Integrações frágeis por natureza:** token do Mercado Livre expira (renovação manual no `.env`); SerpApi/Melhor Envio dependem de chaves do usuário; scraping/endpoint público do ML pode mudar sem aviso.
8. **Componentes grandes:** `ProjectExpensesTab.tsx` (~1.030 linhas) e `CollaboratorProjectArea.tsx` (~670) concentram responsabilidades — candidatos a quebra em hooks/subcomponentes.
9. **Ruído de lint/formatação:** ~700 warnings CRLF do Prettier no repo; configurar `endOfLine` e rodar format uma vez geraria um commit barulhento (fazer isolado).
10. **Sem E2E/CI:** nada sobe em esteira; regressões de UI/IPC ponta a ponta só são pegas manualmente. Electron em versão de ponta (^44) com faixas `^` — builds futuros podem quebrar sem pin/lockfile consciente (lockfile existe).
11. **Empacotamento não validado neste relatório:** existem scripts `build:win/mac/linux` e `electron-builder.yml`, mas não foi feita aqui uma instalação limpa do app empacotado (incl. assets de OCR em `public/ocr/`, `.env` em userData, ícone) em outra máquina.
12. **Produto single-user/local:** sem autenticação, sincronização, multiusuário ou backup automático/nuvem — limitação de escopo assumida, relevante se a intenção for distribuir.

## 10. Menu de próximos passos (para o DeepSeek priorizar)

- **A. Correções de confiabilidade (recomendado como primeiro passo):** corrigir a busca global (§9.1) com teste contra esquema migrado completo; decidir o destino do checklist burocrático (§9.2); backup completo (incluir pastas de anexos em ZIP) + fluxo de **restore** (§9.3).
- **B. Fechar o ciclo de vida dos dados:** expor exclusão de projeto na UI com limpeza das pastas de arquivos e confirmação (§9.4); avisos de integridade (arquivos referenciados que sumiram do disco).
- **C. Endurecimento/testes:** `sandbox: true`, teste E2E mínimo (subir app, criar projeto, despesa com anexo, gerar PDF), CI simples rodando test+typecheck+build, commit isolado de formatação CRLF (§9.5, §9.9, §9.10).
- **D. Validar distribuição:** build Windows empacotado testado em máquina limpa, ícone/instalador, leitura do OCR no app empacotado, fluxo de `.env` para o usuário final (§9.11).
- **E. Evolução de produto (opcionais):** refatorar componentes grandes; busca global incluir também a nova tabela `project_references`; relatórios PDF abrangendo despesas/documentos; notificações de prazos da Agenda; sincronização/backup em nuvem (mudança de escopo).

## 11. Perguntas para orientar a decisão

1. O app continuará de **uso pessoal** ou será **distribuído** (mesmo que internamente, p.ex. para a equipe)? Isso muda prioridade de instalador, `.env` e backup em nuvem.
2. O **checklist burocrático** foi removido de propósito? Deve voltar como aba ou ser removido de vez (incluindo busca)?
3. Há **dados reais já em uso** no `gestor.db` local que não podem ser perdidos? (impacta qualquer mudança de migration/busca)
4. Plataforma-alvo principal: só **Windows**?
5. O backup precisa ser **simples** (um clique, arquivo único) ou tudo bem um ZIP com banco+anexos?

---

_Relatório gerado em 07/12/2026 a partir do código e do histórico git (HEAD `c80359f`). Itens marcados como "verificar" são inferências de leitura de código — recomenda-se confirmar no app antes de corrigir._
