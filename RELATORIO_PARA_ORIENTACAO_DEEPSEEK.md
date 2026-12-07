# Relatório de Estado do Projeto — Gestor de Projetos (Desktop)

**Data:** 07/12/2026 (versão atualizada — substitui a anterior deste mesmo arquivo)
**Destinatário:** DeepSeek (orientação para a próxima etapa)
**Repositório:** https://github.com/thalescurcio/Gestor_de_projetos — branch `master` **sincronizada com `origin/master`**, working tree limpa, HEAD `6598808`.

> **Instrução ao DeepSeek:** este relatório descreve um aplicativo desktop em desenvolvimento ativo, agora em estágio de consolidação. Ao final há as limitações restantes e um menu de próximos passos priorizável. Avalie as opções (risco/benefício), recomende uma ordem de execução e faça perguntas onde houver ambiguidade. Contexto: desenvolvedor solo, Windows, app de uso pessoal/local — mas a pergunta sobre distribuir está em aberto (ver §11).

---

## 1. Resumo executivo

Aplicativo **desktop local (single-user, sem servidor e sem login)** para gestão de projetos: cadastro de projetos e colaboradores, controle de horas e pagamentos, despesas com comprovantes (**com leitura automática de boletos/notas**), cotações de peças com cálculo de frete, agenda, diário de atividades com **importação por OCR**, checklist burocrático, documentos importantes por projeto, busca global, **backup/restore completos em ZIP** e relatórios em PDF.

Projeto jovem (iniciado em 02/12/2026), arquitetura Electron estrita (renderer nunca acessa o banco; tudo via IPC validado nas duas pontas), **107 testes passando (14 arquivos)**, typecheck e lint limpos, build de produção funcional e **CI no GitHub Actions** (typecheck + testes + build a cada push/PR).

Em 07/12/2026 foram concluídos, em sequência: o recurso de anexos com leitura de documentos em Despesas e a aba Documentos; a correção da busca global e a restauração da aba Burocrático (trabalho de outra IA, o Antigravity, continuado e commitado nesta sessão); backup completo em ZIP **com restore**; exclusão de projeto pela UI com limpeza física dos anexos; `sandbox: true` no Electron (com correção do bundle do preload que causava janela em branco); normalização de formatação; e CI. O `master` foi enviado ao GitHub.

## 2. Stack técnica

| Camada           | Tecnologia                                                                            | Versão (package.json) |
| ---------------- | ------------------------------------------------------------------------------------- | --------------------- |
| Shell desktop    | Electron                                                                              | ^44.7.2               |
| Build/dev        | electron-vite, Vite                                                                   | ^6.0.0 / ^8.3.4       |
| UI               | React + TypeScript (strict)                                                           | 19.3 / 5.9.3          |
| Estilo           | CSS puro — `main.css` único                                                           | —                     |
| Banco            | SQLite via better-sqlite3                                                             | ^13.2.0               |
| PDF (leitura)    | pdfjs-dist (legacy build)                                                             | ^6.5.438              |
| OCR              | tesseract.js + `@tesseract.js-data/por` (assets copiados para `public/ocr/` no build) | ^7.0.0 / ^1.0.0       |
| PDF (relatórios) | pdfkit                                                                                | ^0.21.0               |
| Planilhas        | read-excel-file (browser)                                                             | ^9.3.24               |
| Backup ZIP       | archiver (criação) / yauzl (extração no restore) + `@types/archiver`, `@types/yauzl`  | ^8.0.0 / ^3.x         |
| Gráficos         | recharts                                                                              | ^3.11.3               |
| HTTP             | axios                                                                                 | ^1.22.0               |
| Testes/CI        | vitest ^5.1.2; GitHub Actions (`.github/workflows/ci.yml`, ubuntu + Node 22)          | —                     |
| Empacotamento    | electron-builder                                                                      | ^26.15.3              |

Regras em `AGENTS.md`: código/comentários em inglês; UI/mensagens em pt-BR; tabelas em inglês snake_case; **toda comunicação com o banco passa por IPC**; sem `any` no TS; lógica financeira com testes; `npm run test` antes de commitar. Formatação Prettier aplicada ao repo inteiro (lint hoje roda **sem avisos**).

## 3. Arquitetura

```
src/
  main/       → Electron: janela (contextIsolation + sandbox: true), SQLite, IPC, serviços, arquivos
    index.ts          → BrowserWindow + registro de handlers; preload via contextBridge
    db/database.ts    → gestor.db em userData (WAL), migrations transacionais 001..014
    db/migrations/    → SQL numerados (sem 006 — lacuna histórica)
    ipc/              → projects, collaborators, backup (+restore), reports, quotations,
                        project-documents, global-search; ipc/workspace/ (team, activities,
                        meetings, expenses, events, tasks, references, bureaucracy)
    services/         → serpapi, melhor-envio, mercadolivre, pdf-generator
    utils/            → validation, financial, shipping-validation, global-search (com testes)
  preload/    → bridge segura: valida TODA resposta do IPC com type guards antes de expor;
                expõe getPathForFile (webUtils); build com externalizeDeps:false (ver abaixo)
  renderer/   → React: App (home) + ProjectWorkspace (9 abas) + hooks + utils OCR/importação
  shared/     → tipos compartilhados (project, collaborator, project-workspace, quotation,
                global-search, project-report)
```

Fluxo: **Renderer → `window.api` tipado → preload (valida) → IPC → handler main (valida com `unknown`/guards) → SQLite/arquivos**. Erros chegam em pt-BR (`getErrorMessage` limpa o prefixo do Electron).

**Sandbox do Electron (incidente resolvido):** com `sandbox: true`, o preload só pode requerer módulos **embutidos** no bundle. Um `require("@electron-toolkit/preload")` externo fazia o preload falhar, `window.api` nunca era exposto e a janela abria em branco. Correção: `preload.build.externalizeDeps: false` em `electron.vite.config.ts` — o bundle final só faz `require("electron")`. Lição registrada: qualquer nova dependência do preload precisa ser embutida.

**Armazenamento local (`app.getPath('userData')`):**

- `gestor.db` (+WAL) — banco único;
- `project-documents/<projectId>/<uuid>.<ext>` — comprovantes de despesas/atividades (50 MB/arq.);
- `project-references/<projectId>/<uuid>.<ext>` — arquivos da aba Documentos;
- `gestor-before-restore-<timestamp>.db` — cópia de segurança criada a cada restore;
- `.env` (somente empacotado; em dev, na raiz do projeto).

## 4. Modelo de dados (SQLite, migrations 001–014)

| Tabela                  | Origem            | Conteúdo                                                                             |
| ----------------------- | ----------------- | ------------------------------------------------------------------------------------ |
| `projects`              | 001 (+012 status) | nome, descrição, status (active/paused/completed)                                    |
| `collaborators`         | 002               | colaborador + valor/hora padrão                                                      |
| `project_collaborators` | 003               | vínculo projeto↔colaborador                                                          |
| `meeting_reports`       | 003               | reuniões                                                                             |
| `daily_activities`      | 003+007           | data, descrição, horas, `hourly_rate_snapshot`, `total_payment`                      |
| `project_documents`     | 003+010           | arquivos com `expense_id` (SET NULL ao excluir despesa), storage_path, mime, tamanho |
| `project_expenses`      | 003               | tipo supply/third_party, descrição, justificativa, valor, terceiro                   |
| `collaborator_tasks`    | 004               | tarefas (pending/in_progress/completed)                                              |
| `quotations`            | 005               | produto, plataforma, preços, frete, CEP, URL, total, status                          |
| `project_events`        | 008               | agenda (reuniao/prazo/entrega)                                                       |
| `bureaucratic_steps`    | 011               | checklist burocrático (título, descrição, status, prazo)                             |
| `project_references`    | 013               | aba Documentos: kind document/link, título, URL, arquivo                             |
| `*_search_fts` (FTS5)   | 009+011+014       | busca textual (projetos, documentos, despesas, burocrático) com triggers             |

Migration 014 restaura os triggers de FTS de projetos (perdidos quando a 012 recriou a tabela `projects`). FKs com CASCADE de projetos para filhos; excluir despesa apenas desvincula o documento (`SET NULL`) — o arquivo permanece.

## 5. Funcionalidades por tela

### 5.1 Tela inicial

- Lista de projetos com **Abrir / Editar (modal) / Excluir Projeto** — exclusão abre **modal de confirmação** (`DeleteProjectDialog`) avisando item a item o que será apagado (despesas/comprovantes, diário/pagamentos, reuniões, agenda, equipe/tarefas, cotações, documentos/anexos) e que é irreversível; ao confirmar, o handler apaga o registro **e** as pastas `project-documents/<id>` e `project-references/<id>`.
- **Fazer Backup**: gera **ZIP completo** (`gestor.db` consistente via `database.backup()` + pastas de anexos) via archiver.
- **Restaurar backup**: extrai o ZIP (yauzl) aceitando só `gestor.db` e as pastas de anexos (proteção contra path traversal), valida `integrity_check` e presença de tabelas, guarda cópia de segurança, troca banco+pastas com **rollback** em caso de falha e **reinicia o app** já com os dados restaurados.
- **Busca global (FTS5)**: projetos, documentos, despesas e etapas burocráticas (navega para a aba correspondente).

### 5.2 Workspace do projeto — 9 abas

1. **Resumo:** indicadores do projeto e geração de **relatório em PDF** (pdfkit).
2. **Equipe:** CRUD de colaboradores (valor/hora), atribuição ao projeto, tarefas por colaborador e área do colaborador (atividades/horas).
3. **Reuniões:** relatórios de reunião (CRUD).
4. **Agenda:** eventos reunião/prazo/entrega (CRUD).
5. **Diário:** atividades diárias com pagamento calculado (snapshot de valor/hora); **importação** de CSV/XLSX/PDF (texto ou OCR) com detecção do colaborador; documentos por atividade/colaborador.
6. **Despesas:** CRUD (insumo/terceiro); comprovantes pós-save por despesa; **leitura automática no formulário** — campo de documento (picker/drag-and-drop) extrai texto de PDF (texto/OCR), imagem (OCR), XML NF-e, TXT/CSV/XLSX e preenche valor/data/beneficiário (parser pt-BR) antes de salvar, anexando via IPC por caminho (`webUtils.getPathForFile`); integração cotação→despesa com frete obrigatório prévio.
7. **Documentos:** aba exclusiva de arquivos/links importantes do projeto (título opcional, múltiplos arquivos por picker/drag-and-drop, formulário de link, busca, abrir/remover com exclusão do arquivo).
8. **Burocrático:** checklist de etapas (título, descrição, status pendente/em andamento/concluído, prazo opcional), resumo por status, filtro, troca rápida de status, CRUD completo. Nasce da tabela `bureaucratic_steps`; integrada à busca global.
9. **Cotações de Peças:** busca SerpApi; Mercado Livre (preço público + Mercado Envios com token OAuth); outras lojas via Melhor Envio (CEP/dimensões, sandbox por padrão); cotação salva vira rascunho de despesa.

## 6. Integrações externas (`.env`)

`SERPAPI_KEY` (produtos), `MELHOR_ENVIO_TOKEN` + `MELHOR_ENVIO_ENV` (frete; sandbox padrão), `MERCADOLIVRE_ACCESS_TOKEN` (OAuth de vendedor — **expira** e exige renovação manual). Em dev o `.env` fica na raiz; empacotado, em `userData`. Não versionar/compartilhar chaves (alerta já no README).

## 7. Histórico — o que foi realizado até aqui

- **02/12/2026:** scaffold Electron+React+TS; Fase 0 (SQLite + CRUD de projetos); workspace e cotações iniciais.
- **03–04/12:** testes e relatório PDF; SerpApi corrigida; dashboard, agenda, checklist burocrático; Vitest e testes financeiros/frete; documentação base (`AGENTS.md`, README).
- **06/12:** importação de atividades (CSV/PDF/OCR) e comprovantes de despesas; consolidação.
- **07/12 (manhã):** exclusões, limpeza da tela de burocracia; **anexos com leitura automática em Despesas + aba Documentos** (`c80359f`).
- **07/12 (tarde, trabalho conjunto Antigravity + esta sessão):**
  - `fa33d12` — aba **Burocrático** restaurada (UI+IPC+testes), **correção da busca global** (`gerenciador1`→`bureaucratic_steps`) + migration 014, **backup completo em ZIP**.
  - `0a481da` — este relatório (primeira versão).
  - `e456917` — **exclusão de projeto** pela UI com limpeza física das pastas + **restore de backup ZIP** com rollback e reinicialização.
  - `b7b2d89` — `sandbox: true` no Electron.
  - `5413ed1` — **CI** no GitHub Actions.
  - `f499382` — formatação Prettier normalizada (CRLF→LF; lint zerado).
  - `60034e4` — relatório atualizado.
  - `c7c7085` — **modal de confirmação** dedicado na exclusão de projeto (substitui `window.confirm`).
  - `6598808` — fix do bundle do preload para o sandbox (janela em branco).
- Estado: `master` == `origin/master` (push já realizado), working tree limpa.

Roadmap formal (`AGENTS.md`): Fases 0–4 concluídas (estrutura/SQLite/CRUD; colaboradores/horas/pagamentos; despesas/documentos; cotações/frete/dashboard/agenda/burocrático; relatórios PDF) — e, desde então, as entregas acima.

## 8. Qualidade e testes

- **107 testes passando** (`npm run test`), 14 arquivos: financeiro (horas/pagamento), frete/validação de envio, **todas as migrations aplicadas em sequência** (incl. busca real contra o esquema migrado), handlers IPC de projetos (cascata + limpeza de pastas), atividades, despesas, referências, burocracia (CRUD), backup ZIP (conteúdo do arquivo) e restore (troca de banco/pastas, rejeição de arquivo inválido sem fechar o banco, validação de entradas), busca global, importação CSV/PDF, dashboard e parser de boletos/notas.
- `typecheck` limpo; `lint` limpo (zero avisos após normalização); `build` de produção OK; **CI** roda typecheck+test+build em push/PR.
- Continua **sem testes E2E** e sem fixtures reais de PDF/OCR (testes cobrem o parser sobre texto). A tela foi validada manualmente via `npm run start` após o fix do sandbox.

## 9. Limitações e dívidas restantes

1. **Empacotamento não validado em máquina limpa** — `build:win/mac/linux` existem, mas falta testar instalação do zero (ícone, instalador, assets de OCR empacotados, `.env` em userData, restore pela UI real). É o próximo passo natural.
2. **Arquivos sensíveis/gerados versionados** — `.codex_pessoal/auth.json` está no repositório (aparentemente credenciais de uma ferramenta) e `coverage/` (artefato) também é rastreado. Recomendado: remover do índice, ignorar e rotacionar qualquer segredo real.
3. **Sem E2E** — fluxos críticos (criar projeto → despesa com anexo → backup → restore) só têm cobertura unitária/de integração de handlers.
4. **Cópias de segurança do restore acumulam** em `userData` (`gestor-before-restore-*.db`) sem rotação/limpeza; e, se a energia cair no meio do swap, o rollback é _best-effort_ (a cópia de segurança permanece para recuperação manual).
5. **Preload monolítico** (~750 linhas de validadores manuais em um arquivo) e **componentes grandes** (`ProjectExpensesTab` ~1.030 linhas, `CollaboratorProjectArea` ~670) — candidatos a modularização/refatoração.
6. **Heurísticas de leitura** dependem de layout/qualidade do documento; formatos legados (doc/xls/odt) são só-anexo; sem validação de assinatura/schema de XML de NF-e.
7. **Busca global não inclui** os itens da aba Documentos (`project_references`) — só projetos, `project_documents`, despesas e burocrático.
8. **Integrações frágeis por natureza:** token do Mercado Livre expira (renovação manual); SerpApi/Melhor Envio dependem de chaves do usuário.
9. **Electron em versão de ponta** (^44) com faixas `^` — lockfile existe, mas upgrades pedem revalidação (o incidente do sandbox/preload é exemplo).
10. **Escopo single-user/local:** sem autenticação, sincronização ou backup em nuvem automáticos — limitação assumida, vira decisão se houver distribuição.

## 10. Menu de próximos passos (para o DeepSeek priorizar)

- **A. Validar a distribuição Windows (sugerido como próximo passo):** `npm run build:win` em máquina limpa, instalar, conferir ícone, OCR empacotado, fluxo de `.env`, backup e restore pela UI com dados reais de teste.
- **B. Higiene do repositório:** remover `.codex_pessoal/auth.json` e `coverage/` do versionamento (+ `.gitignore`), rotacionar segredos se aplicável.
- **C. Qualidade:** teste E2E mínimo dos fluxos críticos; fixtures de PDF/imagem para o OCR; teste manual roteirizado do restore.
- **D. Produto incremental:** incluir `project_references` na busca global; rotação das cópias de segurança do restore; refatorar componentes grandes e modularizar o preload; relatórios PDF mais ricos; lembretes de prazos da Agenda/Burocrático no Resumo.
- **E. Mudança de escopo (decisão):** sincronização/nuvem/multiusuário — só se houver intenção de distribuir além do uso pessoal.

## 11. Perguntas para orientar a decisão

1. O app continuará **pessoal** ou será **distribuído** (equipe/outros usuários)? Isso prioriza o item 10-A (instalador/.env) vs. 10-D/E.
2. Plataforma-alvo: só **Windows**?
3. Já há **dados reais** em uso no `gestor.db` que não podem ser perdidos? (impacta validação do restore/instalador)
4. Backup em nuvem automático entra no horizonte, ou o ZIP manual basta?
5. Alguma funcionalidade do escopo atual está **pronta para uso real** ou algo ainda falta no dia a dia (p.ex. leitura de DOCX, outro formato de nota)?

---

_Relatório atualizado em 07/12/2026 a partir do código e do histórico git (HEAD `6598808`, sincronizado com `origin/master`). Itens marcados como "verificar" são inferências de leitura de código._
