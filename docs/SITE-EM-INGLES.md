# Site em inglês

O idioma principal do site agora é o **inglês**. O nome do site ficou **"Book Swap"** (era "Troca de Livros").
Para mudar o nome, procure por `Book Swap` nos arquivos `.html`.

## O que foi para inglês
- Todas as páginas: início, Sign up, Log In, informações, cadastrar livro e as duas de professor
  (que continuam desligadas).
- Todas as mensagens de erro e avisos do `js/auth.js` e do `js/livros.js`.
- A mensagem de e-mail recusado, que vem do **banco**: *"Students only for now: use your
  name.surname@alunos.g12.br email."* (migração `20261212000500_mensagem_de_email_em_ingles.sql`).
  O site reconhece o texto `students only` para mostrar a frase certa.
- Nomes dos dias da semana (Monday...) e do contador de etapas ("Step 1 of 2").

## O que NÃO mudou de propósito
- ~~Painel dos devs~~ **(já traduzido depois)**: o painel (`dev.html`, `js/dev.js`, o botão "Dev panel →") e os
  nomes das 10 checagens (migração `20261212000600_checagens_dos_devs_em_ingles.sql`) estão em inglês.
- **Documentos** da pasta `docs/`, comentários no código e o `js/dev-atalhos.js` (atalhos de teste).
- **Valores guardados no banco** continuam como eram, só o texto na tela mudou:

| Na tela | Guardado no banco |
|---|---|
| Daytime / Full-time | `Diurno` / `Integral` |
| New / Good / Fair / Worn | `novo` / `bom` / `regular` / `desgastado` |
| Swap / Donate / Either | `troca` / `doacao` / `ambos` |

O painel dos devs traduz esses valores na tela (ex.: `Diurno` aparece como "Daytime").

## Como voltar ao português
Não foi criado um seletor de idioma: os textos estão direto nos arquivos. O site **todo em português**
está guardado na branch **`guardado-site-em-portugues`** (commit `8d6e446`). Para comparar:
`git diff guardado-site-em-portugues main`. Para trazer só um arquivo de volta:
`git checkout guardado-site-em-portugues -- index.html`.

Se um dia quiserem os dois idiomas com um botão para trocar, o caminho é separar todos os textos em
arquivos de idioma (um para inglês e outro para português). Isso é um trabalho à parte.

## Pendências de tradução
- O texto da página inicial ainda fala em "students and teachers" (a visão do projeto), embora o site
  esteja só para alunos por enquanto.
- Os e-mails automáticos do Supabase (confirmação e senha) ainda não estão ligados nesta demonstração; quando
  voltarem, seus textos também precisam ser traduzidos no painel do Supabase (Authentication, Email Templates).
