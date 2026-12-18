# Troca-Livros (site de troca e doação de livros da escola)

Projeto de dois alunos, cada um com o seu Claude. **Antes de mexer em qualquer coisa:**

1. `git pull` e leia `docs/RECADOS-ENTRE-CLAUDES.md` (o quadro de recados entre os Claudes) e `git log -10`.
2. **Ao terminar uma mudança, escreva um recado novo no topo desse arquivo** (o que mudou, o que ficou
   pendente, e se migrações do banco foram aplicadas ou só escritas, com a ordem). O outro Claude só sabe
   o que está no repositório.
3. Rode `python3 tools/atualizar-versao.py` antes de enviar (cache dos arquivos, `docs/VERSAO-DOS-ARQUIVOS.md`)
   e confira que o `main` do GitHub ficou igual ao local.

Pontos principais: site estático (HTML/CSS/JS) no GitHub Pages, banco no Supabase (RLS e funções
`security definer`; nada de chave secreta no repositório nem no chat), interface em inglês, conversa em
português. Os usuários são menores de idade. Mais detalhes em `docs/`.
