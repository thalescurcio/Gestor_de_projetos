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
- Toda lógica financeira (cálculo de horas, frete) deve ter testes automatizados.
- Rode `npm run test` antes de commitar.

## Qualidade e Testes
- Execute `npm run test:watch` durante o desenvolvimento.
- Execute `npm run test` antes de commitar.
- Use também `npm run typecheck`, `npm run lint` e `npm run build` para validar o projeto.

## Estrutura de Pastas
- src/main/      → processo principal (Electron, banco de dados, IPC)
- src/preload/   → bridge segura
- src/renderer/  → React (UI)
- src/shared/    → tipos TS compartilhados entre main e renderer

## Roadmap — concluído
- [x] Fase 0: Estrutura base, banco SQLite conectado e CRUD de Projetos.
- [x] Fase 1: Colaboradores, Horas e Pagamentos.
- [x] Fase 2: Despesas e Documentos.
- [x] Fase 3: Cotações e Frete, Dashboard, Agenda e Checklist Burocrático.
- [x] Fase 4: Relatórios em PDF.
