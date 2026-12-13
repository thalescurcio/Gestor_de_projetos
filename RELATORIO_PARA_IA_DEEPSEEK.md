# Relatório de Estado do Projeto — Gestor de Projetos (Desktop)

**Data:** 13/12/2026
**Destinatários:** Gemini (Google) e DeepSeek — para orientação dos próximos passos
**Repositório:** https://github.com/thalescurcio/Gestor_de_projetos — branch `master` sincronizada com `origin/master`, HEAD `c76f200`.

> **Instrução às IAs:** este é um aplicativo desktop em desenvolvimento ativo e saudável. Ao final há limitações restantes e um menu de próximos passos priorizável. Avaliem as opções (risco/benefício), recomende uma ordem de execução e façam perguntas onde houver ambiguidade. Contexto: desenvolvedor solo, Windows, app de uso pessoal/local — a pergunta sobre distribuição futura está em aberto (ver §10).

---

## 1. Resumo executivo

Aplicativo **desktop local (single-user, sem servidor e sem login)** para gestão de projetos: cadastro de projetos e colaboradores, controle de horas e pagamentos, despesas com comprovantes (**com leitura automática de boletos/notas via OCR e parsers**), diário de atividades com **importação por CSV/XLSX/PDF**, cotações de peças com cálculo de frete (SerpApi, Mercado Livre, Melhor Envio), agenda, checklist burocrático, documentos por projeto, **busca global FTS5 expandida**, **backup/restore completos em ZIP** e relatórios em PDF.

Projeto jovem (iniciado em 02/12/2026), arquitetura Electron estrita (renderer nunca acessa o banco; tudo via IPC validado nas duas pontas), **201 testes passando em 31 arquivos**, typecheck e lint limpos, build de produção funcional e **CI no GitHub Actions** (typecheck + testes + build a cada push/PR).

Desde o relatório anterior (07/12, HEAD `6598808`), foram entregues em 5 commits (10–13/12): filtros de datas; CRUD completo com modais de confirmação, melhorias de layout e acessibilidade; **configuração de chaves de API pela própria UI** (modal com validação ao vivo das credenciais); **busca global expandida** para todas as entidades (reuniões, atividades, colaboradores, tarefas, eventos, cotações, documentos de referência); **índices de performance**; **CHECKs de integridade** no banco; **hardening de backup** (arquivos órfãos, segurança do preload); e ampliação massiva da cobertura de testes (107 → 201).

## 2. Stack técnica

| Camada           | Tecnologia                                                                            | Versão (package.json) |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------- |
| Shell desktop    | Electron                                                                              | ^44.7.2               |
| Build/dev        | electron-vite, Vite                                                                   | ^6.0.0 / ^8.3.4       |
| UI               | React + TypeScript (strict)                                                           | 19.3 / 5.9.3          |
| Estilo           | CSS puro — `main.css` único                                                           | —                     |
| Banco            | SQLite via better-sqlite3 (WAL)                                                       | ^13.2.0               |
| Busca            | FTS5 (SQLite) com triggers e `remove_diacritics`                                      | —                     |
| PDF (leitura)    | pdfjs-dist (legacy build)                                                             | ^6.5.438              |
| OCR              | tesseract.js + `@tesseract.js-data/por` (assets em `public/ocr/` no build)            | ^7.0.0 / ^1.0.0       |
| PDF (relatórios) | pdfkit                                                                                | ^0.21.0               |
| Planilhas        | read-excel-file (browser)                                                             | ^9.3.24               |
| Backup ZIP       | archiver (criação) / yauzl (extração) + `@types/archiver`, `@types/yauzl`              | ^8.0.0 / ^3.x         |
| Gráficos         | recharts                                                                              | ^3.11.3               |
| HTTP             | axios                                                                                 | ^1.22.0               |
| Testes/CI        | vitest ^5.1.2; GitHub Actions (`.github/workflows/ci.yml`, ubuntu + Node 22)          | —                     |
| Empacotamento    | electron-builder                                                                      | ^26.15.3              |

Regras em `AGENTS.md`: código/comentários em inglês; UI/mensagens em pt-BR; tabelas em inglês snake_case; **toda comunicação com o banco passa por IPC**; sem `any` no TS; lógica financeira com testes; `npm run test` antes de commitar. Comandos: `dev`, `test`, `test:watch`, `typecheck` (node+web), `lint`, `build`, `build:win|mac|linux`.

## 3. Arquitetura

```
src/
  main/       → Electron: janela (contextIsolation + sandbox: true), SQLite, IPC, serviços, arquivos
    index.ts          → BrowserWindow + registro de handlers; preload via contextBridge
    db/database.ts    → gestor.db em userData (WAL), migrations transacionais 001..018
    db/migrations/    → SQL numerados (sem 006 — lacuna histórica)
    ipc/              → projects, collaborators, backup (+restore), reports, quotations,
                        project-documents, global-search, settings; ipc/workspace/ (team,
                        activities, meetings, expenses, events, tasks, references, bureaucracy)
    services/         → serpapi, melhor-envio, mercadolivre, pdf-generator, http-retry
    utils/            → validation, financial, shipping-validation, global-search (com testes)
  preload/    → bridge segura: valida TODA resposta do IPC com type guards; expõe getPathForFile
                (webUtils); bundle embutido (externalizeDeps:false) — obrigatório com sandbox
  renderer/   → React: App (home) + ProjectWorkspace (9 abas) + hooks + utils OCR/importação/CSV
  shared/     → tipos compartilhados (project, collaborator, project-workspace, quotation,
                global-search, project-report, settings)
```

Fluxo: **Renderer → `window.api` tipado → preload (valida) → IPC → handler main (valida com `unknown`/guards) → SQLite/arquivos**. Erros chegam em pt-BR (`getErrorMessage` limpa o prefixo do Electron).

**Sandbox do Electron (incidente já resolvido):** com `sandbox: true`, o preload só pode requerer módulos embutidos no bundle (`preload.build.externalizeDeps: false`). Lição registrada: qualquer nova dependência do preload precisa ser embutida.

**Armazenamento local (`app.getPath('userData')`):**

- `gestor.db` (+WAL) — banco único;
- `project-documents/<projectId>/<uuid>.<ext>` — comprovantes de despesas/atividades (50 MB/arq.);
- `project-references/<projectId>/<uuid>.<ext>` — arquivos da aba Documentos;
- `.env` — **agora também editável pela UI** (ver §5.1);
- `gestor-before-restore-<timestamp>.db` — cópia de segurança a cada restore.

## 4. Modelo de dados (SQLite, migrations 001–018)

| Tabela                  | Origem            | Conteúdo                                                                             |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------ |
| `projects`              | 001 (+012 status) | nome, descrição, status (active/paused/completed)                                    |
| `collaborators`         | 002               | colaborador + valor/hora padrão                                                      |
| `project_collaborators` | 003               | vínculo projeto↔colaborador                                                          |
| `meeting_reports`       | 003               | reuniões                                                                             |
| `daily_activities`      | 003+007+018       | data, descrição, horas, `hourly_rate_snapshot`, `total_payment`; CHECKs ≥ 0          |
| `project_documents`     | 003+010           | arquivos com `expense_id` (SET NULL ao excluir despesa), storage_path, mime, tamanho |
| `project_expenses`      | 003               | tipo supply/third_party, descrição, justificativa, valor, terceiro                   |
| `collaborator_tasks`    | 004               | tarefas (pending/in_progress/completed)                                              |
| `quotations`            | 005 (+016 CHECK)  | produto, plataforma, preços, frete, CEP, URL, total, status                          |
| `project_events`        | 008               | agenda (reuniao/prazo/entrega)                                                       |
| `bureaucratic_steps`    | 011               | checklist burocrático (título, descrição, status, prazo)                             |
| `project_references`    | 013 (+018 CHECK)  | aba Documentos: kind document/link, título, URL, arquivo                             |
| `*_search_fts` (FTS5)   | 009–018           | busca textual expandida: projetos, documentos, despesas, burocrático, **reuniões, atividades, colaboradores, tarefas, eventos, cotações e referências** |

Migration 015 adiciona índices de performance; 016 adiciona CHECK de status em `quotations`; 017 expande a busca FTS para todas as entidades; 018 adiciona CHECKs de integridade (valores ≥ 0 e consistência de `kind`) reconstruindo tabelas com FKs desligadas e recriando triggers. Há teste automatizado que aplica **todas as migrations em sequência** e valida a busca real contra o esquema migrado.

## 5. Funcionalidades por tela

### 5.1 Tela inicial

- Lista de projetos com **Abrir / Editar (modal) / Excluir Projeto** — exclusão com modal de confirmação detalhado e limpeza física das pastas de anexos.
- **Fazer Backup**: ZIP completo (`gestor.db` consistente via `database.backup()` + pastas de anexos).
- **Restaurar backup**: extração segura (yauzl, proteção contra path traversal), `integrity_check`, cópia de segurança, troca com **rollback** e reinício do app. Commits de 12/12 adicionaram **hardening**: tratamento de arquivos órfãos e reforço de segurança do preload.
- **Busca global (FTS5)**: agora cobre **todas** as entidades do workspace, navegando para a aba correspondente.
- **Configurações de API (novo):** modal `ApiSettingsDialog` permite configurar/validar as chaves **pela UI** — cada serviço tem verificação ao vivo (SerpApi `/account.json`, Melhor Envio `/me`, Mercado Livre `/users/me`), mostrando configurado/válido/ambiente. As chaves são persistidas no `.env` (raiz em dev, `userData` empacotado) via IPC `settings:*` com escrita atômica (tmp + rename) e atualização de `process.env`.

### 5.2 Workspace do projeto — 9 abas

1. **Resumo:** indicadores do projeto e geração de **relatório em PDF** (pdfkit).
2. **Equipe:** CRUD de colaboradores (valor/hora), atribuição ao projeto, tarefas por colaborador e área do colaborador (atividades/horas).
3. **Reuniões:** relatórios de reunião (CRUD).
4. **Agenda:** eventos reunião/prazo/entrega (CRUD) — filtros de datas melhorados recentemente.
5. **Diário:** atividades diárias com pagamento calculado (snapshot de valor/hora); **importação** de CSV/XLSX/PDF (texto ou OCR) com detecção do colaborador; filtro por período e exportação CSV; documentos por atividade/colaborador.
6. **Despesas:** CRUD (insumo/terceiro); comprovantes por despesa; **leitura automática no formulário** — extrai texto de PDF (texto/OCR), imagem (OCR), XML NF-e, TXT/CSV/XLSX e preenche valor/data/beneficiário (parser pt-BR) antes de salvar; integração cotação→despesa com frete obrigatório prévio.
7. **Documentos:** arquivos/links importantes do projeto (título, múltiplos arquivos, links, busca, abrir/remover).
8. **Burocrático:** checklist de etapas (título, descrição, status, prazo), resumo por status, filtro, troca rápida de status, CRUD completo; integrado à busca global.
9. **Cotações de Peças:** busca SerpApi; Mercado Livre (preço público + Mercado Envios OAuth); outras lojas via Melhor Envio (CEP/dimensões, sandbox por padrão); cotação salva vira rascunho de despesa.

## 6. Integrações externas

`SERPAPI_KEY` (produtos), `MELHOR_ENVIO_TOKEN` + `MELHOR_ENVIO_ENV` (frete; sandbox padrão), `MERCADOLIVRE_ACCESS_TOKEN` (OAuth de vendedor — **expira**, renovação manual). Agora configuráveis pela UI de Settings com validação ao vivo. `.env` não versionar/compartilhar chaves.

## 7. Histórico — o que foi realizado até aqui

- **02/12/2026:** scaffold Electron+React+TS; Fase 0 (SQLite + CRUD de projetos); workspace e cotações iniciais.
- **03–04/12:** testes e relatório PDF; SerpApi corrigida; dashboard, agenda, checklist burocrático; Vitest e testes financeiros/frete; documentação base.
- **06/12:** importação de atividades (CSV/PDF/OCR) e comprovantes de despesas; consolidação.
- **07/12:** anexos com leitura automática em Despesas + aba Documentos; aba Burocrático restaurada; correção da busca global (migration 014); backup/restore em ZIP; exclusão de projeto com confirmação; `sandbox: true`; CI no GitHub Actions; normalização Prettier; fix do preload.
- **10–11/12:** filtros de datas e correção de bugs; **CRUD completo com confirmações, layout e acessibilidade** (`df4fde7`).
- **12/12:** **hardening de backup** (arquivos órfãos), reforço de segurança do preload (`aa26500`, `abc2ad5`).
- **13/12:** **testes restantes + integridade de migrações + polimento** (`c76f200`) — 201 testes; migrations 015–018 (índices, CHECKs, busca expandida); Settings de API na UI.

Roadmap formal (`AGENTS.md`): Fases 0–4 concluídas e superadas pelas entregas acima.

## 8. Qualidade e testes

- **201 testes passando** (`npm run test`), **31 arquivos**: financeiro, frete/validação de envio, todas as migrations em sequência, handlers IPC (projetos, atividades, despesas, referências, burocracia, backup/restore, configurações), busca global, importação CSV/PDF, dashboard, parser de boletos/notas, preload e utils do renderer.
- `typecheck` limpo (node + web); `lint` limpo; `build` de produção OK; **CI** roda typecheck+test+build em push/PR.
- **Sem testes E2E** e sem fixtures reais de PDF/OCR (parser testado sobre texto). Telas validadas manualmente.

## 9. Limitações e dívidas restantes

1. **Empacotamento não validado em máquina limpa** — `build:win/mac/linux` existem, mas falta instalar do zero e conferir ícone, OCR empacotado, `.env` em userData e restore pela UI com dados reais.
2. **Arquivos sensíveis/gerados versionados** — `.codex_pessoal/auth.json` (e arquivos auxiliares do Codex) e `coverage/` ainda são rastreados pelo git. Pendente: remover do índice, ignorar e rotacionar segredos se aplicável.
3. **Sem E2E** — fluxos críticos (projeto → despesa com anexo → backup → restore) só têm cobertura unitária/de integração.
4. **Cópias de segurança do restore acumulam** em `userData` sem rotação; rollback é best-effort em queda de energia.
5. **Componentes grandes** — `ProjectExpensesTab` ~1.490 linhas, `CollaboratorProjectArea` ~1.068, `DailyLogTab` ~663; preload monolítico (~845 linhas de validadores). Candidatos a modularização.
6. **Heurísticas de leitura** dependem de layout/qualidade do documento; formatos legados (doc/xls/odt) são só-anexo; sem validação de assinatura/schema de XML de NF-e.
7. **Integrações frágeis:** token do Mercado Livre expira (renovação manual); SerpApi/Melhor Envio dependem de chaves do usuário (agora configuráveis pela UI).
8. **Electron em versão de ponta** (^44) com faixas `^` — upgrades pedem revalidação (o incidente do sandbox/preload é exemplo).
9. **Escopo single-user/local:** sem autenticação, sincronização ou backup em nuvem — limitação assumida, vira decisão se houver distribuição.

## 10. Menu de próximos passos (para priorizar)

- **A. Validar a distribuição Windows:** `npm run build:win` em máquina limpa, instalar, conferir ícone, OCR empacotado, `.env`/Settings pela UI, backup e restore com dados reais de teste. *(próximo passo natural)*
- **B. Higiene do repositório:** remover `.codex_pessoal/` e `coverage/` do versionamento (+ `.gitignore`), rotacionar segredos se necessário.
- **C. Qualidade:** teste E2E mínimo dos fluxos críticos; fixtures de PDF/imagem para OCR; roteiro de teste manual do restore.
- **D. Produto incremental:** rotação das cópias de segurança do restore; refatorar componentes grandes e modularizar preload; relatórios PDF mais ricos; lembretes de prazos da Agenda/Burocrático no Resumo; exportação de dados.
- **E. Mudança de escopo (decisão):** sincronização/nuvem/multiusuário — só se houver intenção de distribuir além do uso pessoal.

## 11. Perguntas para orientar a decisão

1. O app continuará **pessoal** ou será **distribuído** (equipe/outros usuários)? Isso prioriza o item 10-A (instalador/Settings) vs. 10-D/E.
2. Plataforma-alvo: só **Windows**?
3. Já há **dados reais** em uso no `gestor.db` que não podem ser perdidos? (impacta validação do instalador/restore)
4. Backup em nuvem automático entra no horizonte, ou o ZIP manual basta?
5. Alguma funcionalidade do escopo atual está **pronta para uso real** ou falta algo no dia a dia (p.ex. leitura de DOCX, outro formato de nota, lembretes)?

---

_Relatório gerado em 13/12/2026 a partir do código e do histórico git (HEAD `c76f200`, sincronizado com `origin/master`, 201 testes passando). Substitui `RELATORIO_PARA_ORIENTACAO_DEEPSEEK.md` (07/12). Itens marcados como "verificar" são inferências de leitura de código._
