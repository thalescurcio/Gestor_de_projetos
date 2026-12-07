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
git commit -m "feat: relatório projeto e testes"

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

# Executar testes automatizados:
npm run test

# Gerar o instalador final do Windows:
npm run build
```
