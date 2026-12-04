# Gestor de Projetos (Desktop App)

## Stack
- Electron + React + TypeScript (strict)
- SQLite via better-sqlite3
- CSS puro na interface
- electron-vite

## Regras de Desenvolvimento
- Código, variáveis e comentários: inglês.
- UI e mensagens ao usuário: português do Brasil.
- Nomes de tabelas/colunas do banco: inglês, snake_case.
- Toda comunicação com o banco de dados deve passar por IPC. O renderer NUNCA acessa o SQLite diretamente.
- Nunca use o tipo `any` no TypeScript. Prefira `unknown` + validação.

## Qualidade e Testes
- Execute `npm run test` durante o desenvolvimento para rodar os testes com Vitest.
- Execute `npm run test -- --run` para uma execução única antes de concluir uma alteração.
- Use também `npm run typecheck`, `npm run lint` e `npm run build` para validar o projeto.

## Estrutura de Pastas
- src/main/      → processo principal (Electron, banco de dados, IPC)
- src/preload/   → bridge segura
- src/renderer/  → React (UI)
- src/shared/    → tipos TS compartilhados entre main e renderer

## Fases do Projeto (Roadmap)
- Fase 0: Estrutura base, banco SQLite conectado e CRUD de Projetos.
- Fase 1: Colaboradores e Atividades (horas e pagamentos).
- Fase 2: Despesas mensais e Documentos.
- Fase 3: Links de pesquisa, Etapas burocráticas e Agenda.
- Fase 4: Relatórios em PDF.
