# Cadastro de livros por ISBN

Como funciona a tela **Cadastrar livro** (`cadastrar-livro.html`) e onde mexer em cada parte.

## Como funciona

A tela **Add a book** (`cadastrar-livro.html`) fica dentro da moldura do site (barra de cima + aba
lateral) e tem **3 passos** (sem indicador de passos na tela):

1. **Find the book:** a pessoa digita o **ISBN** (10 ou 13 números, com ou sem hífens). O site confere o
   dígito verificador sozinho e converte o de 10 para 13. A direita mostra onde achar o ISBN.
2. **Confirm it:** quando o site acha o livro, aparece **"Is this your book?"** com **"Título by Autor"** ao
   lado da **capa grande**. A pessoa escolhe **"Yes, this is my book"** ou **"No, search another ISBN"**.
   Se ninguém achar o livro, o site pula este passo e vai direto aos campos (para preencher à mão).
3. **Your copy:** a pessoa confere os dados (podem ter erros), diz se quer **trocar (Swap), doar (Donate) ou qualquer um dos dois (Either)** e marca a
   **caixa de compromisso**: *"I promise that my book is in good condition to be swapped or donated."*
   Ela **não escolhe mais** New/Good/Fair/Worn: o exemplar é guardado com o estado `bom`, que é o que a
   caixa declara. Os outros valores (`novo`, `regular`, `desgastado`) continuam permitidos no banco, mas não são usados.

### Onde o site procura o livro
1. No **catálogo do próprio site** (tabela `livros`).
2. Na função de servidor **`consultar-isbn`**, que pergunta **uma fonte de cada vez**, nesta ordem:
   **BrasilAPI, Open Library, Google Books**. Depois de cada fonte ela confere se **tudo está preenchido**
   (título, autor, editora, ano, páginas e capa). Se estiver, **para**; se faltar algo, pergunta à próxima fonte
   e usa dela só o que falta. Cada fonte tem até 4 segundos. Um livro sem autor nunca fica "completo", então
   nesse caso as 3 fontes são consultadas. A resposta também diz quais fontes foram consultadas e o que faltou.
3. Se ninguém achar, a pessoa preenche à mão.

### Livro sem autor
Alguns livros não têm ou não mostram autor. A caixa **"This book has no author, or none is shown"** grava
`sem_autor = true` (e o autor fica vazio). Para um livro **novo** no catálogo, a pessoa precisa escrever o autor
**ou** marcar essa caixa.

### Completar um livro que já está no catálogo
Se o livro já está no catálogo mas **faltam** autor, editora, ano ou páginas, esses campos ficam **liberados**
para a pessoa preencher. Isso passa pela função do banco `completar_livro()`, que **só preenche campos vazios**:
nunca troca um valor que já existe (o título e a capa também não mudam). Quem não está logado, ou não terminou o
cadastro, é recusado, e as regras de tamanho (ano de 1400 a 2100, páginas de 1 a 20000...) continuam valendo.

Salvar grava duas coisas: o **livro** no catálogo (se ainda não existia, ou os dados que faltavam) e o
**exemplar** da pessoa.

## Onde está cada coisa

| O quê | Onde |
|---|---|
| Tela | `cadastrar-livro.html`, `css/livro.css` e `js/livros.js` |
| Banco (tabelas `livros` e `exemplares`, regras de acesso) | `supabase/migrations/20261113000000_cria_livros_e_exemplares.sql` |
| Banco ("sem autor" e `completar_livro()`) | `supabase/migrations/20261213000100_livros_sem_autor_e_completar.sql` |
| Função que consulta as fontes | `supabase/functions/consultar-isbn/index.ts` (publicada no Supabase) |

## Regras de segurança (resumo)

- Só quem **está logado e já terminou o cadastro (tem nome)** cadastra livros e exemplares.
- Todo mundo que está logado **vê** o catálogo e os exemplares (a busca vai precisar disso).
- Cada pessoa só **altera ou apaga o próprio exemplar**. O dono de um exemplar não pode ser trocado.
- **Ninguém altera ou apaga um livro do catálogo pelo site.** Para corrigir um dado errado, use o
  painel do Supabase (**Table Editor → livros**).
- O ISBN é conferido de novo **no banco** (dígito verificador), e as capas só podem ser endereços `https://`.
- A função `consultar-isbn` **só responde para quem está logado**. Atenção: o "portão" `verify_jwt` do
  Supabase sozinho **não** barra a chave pública do site; por isso a própria função pergunta ao
  servidor de login se existe uma pessoa de verdade (`usuarioLogado`). **Não tire essa conferência.**

## Se for publicar a função de novo

No painel do Supabase (**Edge Functions → consultar-isbn**) ou pelo plugin do Supabase no Claude,
publique o conteúdo de `supabase/functions/consultar-isbn/index.ts` com **"Verify JWT" ligado**.

## Google Books (opcional)

Sem chave, o Google Books ainda tenta, mas pode recusar por excesso de consultas. A BrasilAPI e a
Open Library não precisam de chave. Se um dia houver uma chave do Google (criada no Google Cloud
por um adulto responsável), guarde-a como **segredo** do Supabase com o nome `GOOGLE_BOOKS_API_KEY`
(**Edge Functions → Secrets**). **Nunca** coloque a chave no código nem no GitHub.

## Limites que vocês precisam saber

- Os dados vêm de **bases feitas por muita gente** e podem ter erros (já apareceram registros
  estranhos, como anos errados). Por isso a pessoa sempre confere antes de salvar.
- Livros **didáticos de sistemas de ensino e apostilas** muitas vezes não têm ISBN ou não estão nas bases.
  O preenchimento à mão continua existindo para esses casos.
- Qualquer pessoa logada pode cadastrar um livro novo no catálogo, e ninguém revisa. Se isso virar
  problema, o próximo passo é uma etapa de moderação.
- **Ainda não há foto do exemplar** (falta o armazenamento de imagens) **nem busca de livros**.
- A Open Library pede que os sites se identifiquem; a função usa `TrocaLivros/1.0 (projeto escolar)`.
  Se o uso crescer, vale colocar um contato de verdade (de um responsável, nunca um e-mail pessoal de aluno).


## Descrição do livro ("About this book")

- A função `consultar-isbn` (versão 5) também procura uma **descrição curta**. Ela tira HTML, decodifica símbolos, ignora textos com menos de 20 caracteres e corta em 2000.
- Fontes: BrasilAPI (`synopsis`) e Google Books (`description`). A Open Library, na consulta que usamos, quase nunca traz descrição.
- A descrição aparece na tela "Is this your book?", com 4 linhas e o botão "Read more" / "Show less".
- **Não é obrigatória:** se nenhuma fonte tiver, a caixa fica escondida e o livro é salvo igual.
- Livro novo: a descrição vai junto com o livro. Livro que já estava no catálogo **sem descrição**: a tela abre na hora e procura em segundo plano ("Looking for a description..."). Ao salvar, a função `completar_livro` **só preenche se estiver vazio** e nunca troca uma descrição que já existe.
- Limite de 2000 caracteres, conferido também no banco.
- Sem a chave do Google Books, o Google costuma recusar por excesso de consultas. Por isso muitos livros ficam sem descrição.
