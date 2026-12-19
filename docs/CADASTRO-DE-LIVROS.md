# Cadastro de livros por ISBN

Como funciona a tela **Cadastrar livro** (`cadastrar-livro.html`) e onde mexer em cada parte.

## Como funciona

A tela **Add a book** (`cadastrar-livro.html`) fica dentro da moldura do site (barra de cima + aba
lateral) e tem **3 passos** (sem indicador de passos na tela):

1. **Find the book:** a pessoa digita o **ISBN**. O campo **só aceita números**: letras e hífens digitados são
   descartados, os **hífens aparecem sozinhos** enquanto ela digita (`978-85-2091-767-1`) e **não dá para passar
   do máximo** de dígitos (13, ou 10 se não começar com 978/979). O **X** só é aceito como último caractere de um
   ISBN-10. Colar um ISBN com hífens ou espaços também funciona (o texto é limpo). A posição dos hífens é um
   **padrão fixo** (3-2-4-3-1 e 2-3-4-1), só para facilitar a leitura: pode não ser o agrupamento oficial do livro.
   O site confere o dígito verificador sozinho e converte o de 10 para 13. A direita mostra onde achar o ISBN.
2. **Confirm it:** quando o site acha o livro, aparece **"Is this your book?"** com **"Título by Autor"** ao
   lado da **capa grande**. A pessoa escolhe **"Yes, this is my book"** ou **"No, search another ISBN"**.
   Se ninguém achar o livro, o site pula este passo e vai direto aos campos (para preencher à mão).
3. **Your copy:** a pessoa confere os dados (podem ter erros), diz se quer **trocar (Swap), doar (Donate) ou qualquer um dos dois (Either)** e marca a
   **caixa de compromisso**: *"I promise that my book is in good condition to be swapped or donated."*
   Ela **não escolhe mais** New/Good/Fair/Worn: o exemplar é guardado com o estado `bom`, que é o que a
   caixa declara. Os outros valores (`novo`, `regular`, `desgastado`) continuam permitidos no banco, mas não são usados.

### Rodinha de espera e check de "livro achado"
Ao clicar em **Search book**, aparece embaixo do botão uma **rodinha** com "Looking for your book...".
Quando o livro é achado (no catálogo do site ou nas fontes de fora), a rodinha **some** e um **check verde
"pula"** na tela com "Book found!". Ele fica uns **0,9 s** (`TEMPO_DO_CHECK_MS` em `js/livros.js`) antes de
ir para o passo seguinte. Se o livro **não** for achado (ou der erro), a rodinha some **sem check** e a pessoa
vai preencher à mão. Os elementos são `#busca-estado`, `#busca-roda` e `#busca-check` (estilos em `css/livro.css`).
No mesmo instante em que o check aparece, o texto do **botão** muda de "Searching..." para **"Book found!"**
(em `mostrarAchou()`); o texto do botão só volta ao normal quando a busca recomeça.

**A capa chega junto com a tela do livro.** Enquanto o check aparece, o site já baixa e **decodifica** a capa (a
versão pequena). A tela "Is this your book?" só abre quando ela está pronta, então a capa já sai no primeiro
desenho da tela, sem "pular" depois do resto e sem fade. **Não há texto de espera:** o botão e o check ficam em
"Book found!" até a tela trocar. Se a capa demorar mais de **5 s** (`LIMITE_DA_CAPA_MS`) ou der erro, a tela abre do
mesmo jeito, sem prender a pessoa: com um espaço de espera sem texto (ou "No cover available" se a capa falhar), e a
capa real entra assim que chegar.

### "Go back one step"
Os passos **"Is this your book?"** e **dos dados** têm o botão **"← Go back one step"** (no topo):
- dos dados volta para "Is this your book?" (ou para o ISBN, se o livro foi preenchido à mão);
- de "Is this your book?" volta para o ISBN, que **continua escrito** para a pessoa só corrigir.
O que a pessoa já editou nos campos **não se perde** ao voltar um passo e avançar de novo. A tela de sucesso
(livro já salvo) não tem esse botão.

### Quadro de testes: etapas da busca (só para devs)
Para quem é **dev** (a mesma checagem `sou_dev` do painel de devs), aparece no fim da tela o quadro
**"Search details (Test)"** (`#dev-busca`). Ele mostra:
- **as etapas, na ordem:** catálogo do site, BrasilAPI, Open Library, Google Books e a reserva de capa por
  ISBN, cada uma com o resultado (found / found, but nothing new / no result / skipped), o **tempo em ms** e
  quais informações ela forneceu;
- **uma tabela "de onde veio cada informação"** (título, autor, editora, ano, páginas, capa, descrição),
  ou "not found";
- se o livro já estava no catálogo, de onde ele foi salvo originalmente, e que as fontes de fora foram puladas.

Quem não é dev **não vê nada** (o quadro fica escondido). É só aparência: a função de servidor devolve
`etapas` e `origem` para qualquer pessoa logada, mas isso são só nomes fixos de fontes e tempos. Para tirar na
versão final, apague a `<section id="dev-busca">` do HTML e o bloco "quadro de testes" em `js/livros.js`.

### Onde o site procura o livro
1. No **catálogo do próprio site** (tabela `livros`).
2. Na função de servidor **`consultar-isbn`**, que pergunta **uma fonte de cada vez**, nesta ordem:
   **BrasilAPI, Open Library, Google Books**. Depois de cada fonte ela confere se **tudo está preenchido**
   (título, autor, editora, ano, páginas e capa). Se estiver, **para**; se faltar algo, pergunta à próxima fonte
   e usa dela só o que falta. Cada fonte tem até 4 segundos. Um livro sem autor nunca fica "completo", então
   nesse caso as 3 fontes são consultadas. A resposta também diz quais fontes foram consultadas e o que faltou.
3. **Reserva para a capa:** se o livro foi achado mas **nenhuma fonte trouxe capa**, a função pergunta direto ao
   serviço de capas da Open Library, pelo **ISBN-13** e depois pelo **ISBN-10** (`covers.openlibrary.org`). O
   endereço só é devolvido se a imagem existe de verdade (`?default=false` dá erro 404 em vez de imagem em
   branco). Isso só acontece se ainda sobrar tempo (a resposta toda tem até 15 s) e usa só o endereço, sem
   baixar nem guardar a imagem. Pelo ISBN, a Open Library limita a **100 pedidos por IP a cada 5 minutos**.
4. Se ninguém achar, a pessoa preenche à mão.

### Como a capa aparece (e por que ficou mais rápida)
- O site pede primeiro a versão **pequena** (`-M`) da capa da Open Library, que chega rápido, e só troca pela
  grande (`-L`) quando ela termina de carregar. Enquanto espera (só quando a capa não ficou pronta a tempo), o espaço mostra um efeito de espera **sem texto**.
- A capa entra com um **fade** curto; sem capa, aparece **"No cover available"** e a capa genérica.
- Páginas de login e cadastro **pré-carregam** o fundo de livros (`img/bg-livros.svg`).
- A tela já avisa o navegador (`preconnect`) para abrir a conexão com o site das capas antes de precisar.

### Tela 3: o que foi achado (verde) e o que falta (branco)
Na tela dos dados do livro, logo abaixo de "We found the book (...)!", aparece uma frase de status:
- **Tudo achado:** "All information about the book was found."
- **Faltou algo:** "Some of the information was not found. Please fill in the missing information."

Contam cinco informações: **título, autor, editora, ano e páginas** (capa e descrição não têm campo nessa tela).
"Sem autor" marcado pela fonte conta como achado. O texto antigo "Some details are missing (...)" saiu.
- **Campo achado:** fundo **verde claro**, só isso (sem ícone ao lado). **Campo que faltou:** fundo branco.
- **Livro achado nas fontes de fora (Open Library, Google Books, BrasilAPI):** o campo verde continua editável, mas ao
  tentar **digitar, colar ou apagar** nele (ou marcar "This book has no author" quando o autor veio da fonte) abre um pop-up:
  "This information was provided by [fonte]. Are you sure you want to change it?", com **Keep it** (nada muda) e
  **Change it**. Com "Change it", o campo fica **branco** (agora é da pessoa) e dá para escrever. Esc ou clicar fora
  contam como "Keep it". A fonte citada é a **daquele campo** (vem do `origem` que a função devolve).
- **Livro que já está no catálogo do site:** os campos verdes ficam **travados** (o catálogo é compartilhado e a função
  `completar_livro` só preenche o que está vazio). Ao clicar ou tentar digitar neles aparece só um aviso curto:
  "This information is already in the catalog and can't be changed here." Os campos que faltaram ficam brancos e livres.
- **Animação:** o pop-up **sobe, cresce um pouco e dá um leve pulinho** ao abrir (cerca de 0,28 s), com o fundo escuro em
  fade; ao fechar (qualquer um dos jeitos) ele **desce e some** em 0,15 s. `js/livros.js` (`fecharComAnimacao`) espera a
  saída acabar antes de fechar de verdade. O **campo editado treme** (a mesma animação `mov-tremer` dos erros) enquanto o
  pop-up abre. Quem ativou **"reduzir movimento"** no sistema vê tudo sem animação. Estilos no fim de `css/livro.css`.
- O pop-up é um `<dialog>` nativo (`#aviso-edicao`): o foco fica preso nele e volta ao campo ao fechar.
  A lógica está em `js/livros.js` (`aplicarCoresEStatus`, `pedirConfirmacaoDeEdicao`) e os estilos em `css/livro.css`.

### "See sources" (de onde veio o livro)
Embaixo da descrição, no lugar do antigo "Found on ...", aparece o link **See sources**.
- **Uma fonte só:** o link abre **direto a página do livro nessa fonte** (Open Library ou Google Books), em outra aba.
  **Exceção: a BrasilAPI.** O endereço dela é só um registro técnico (JSON, um texto enorme), não uma página para pessoas
  (`paginaParaPessoas: false` em `js/fontes-dos-livros.js`). Por isso, mesmo sozinha, ela abre `fontes.html`, e o botão de lá
  diz "Open on BrasilAPI (raw data)".
- **Duas ou mais fontes:** o link abre `fontes.html`, uma página que lista cada fonte, **o que ela forneceu**
  (título, autor, editora, ano, páginas, capa, descrição) e um botão "Open on ..." para cada uma.
- A reserva de capa da Open Library conta como **o mesmo site** da Open Library (não vira uma segunda fonte).
- Livro que já estava no catálogo mostra "Already in the Book Swap catalog." e, se a fonte original é conhecida, o link.
  Livro preenchido à mão não tem link.
- **Segurança:** os endereços só são montados a partir de modelos fixos e de um ISBN-13 válido (`js/fontes-dos-livros.js`).
  Nada que venha do endereço da página vira link, e o título é sempre mostrado como texto.
- **Para acrescentar uma fonte nova:** coloque-a em `FONTES` (e no nome em `idDaFonte`, se o id da função for diferente)
  em `js/fontes-dos-livros.js`. A página `fontes.html` (`js/fontes.js`) não precisa mudar.

### Tradução da descrição
A descrição é **traduzida sozinha para o idioma do navegador** de quem está vendo (o resto do site continua em inglês).
- Enquanto traduz, o texto original já está na tela, com o aviso "Translating...". Depois ele é trocado pela tradução,
  com o aviso **"Translated automatically from English."** e o botão **Show original** / **Show translation**.
- Se o texto **já está no idioma** da pessoa, se o serviço de tradução falhar ou estiver sem cota, ou se a espera passar de
  15 s, nada muda: fica só o original, **sem aviso**.
- Só traduz descrições de 20 a 2000 caracteres. O que é **salvo no banco continua sendo sempre o texto original**.
- Quem traduz é a função de servidor `traduzir-descricao` (`supabase/functions/traduzir-descricao/index.ts`), que só atende
  quem está logado. Ela usa o **MyMemory** (grátis, sem chave). Limite do serviço: **cerca de 5000 caracteres por dia por
  endereço**, por isso cada tradução é guardada na tabela `traducoes_descricao` (criada por
  `supabase/migrations/20261214000000_cria_traducoes_descricao.sql`, com RLS ligada e **sem policy de propósito**: só a função,
  com a chave de serviço, lê e grava). Cada texto é traduzido uma vez só por idioma.
- A qualidade é a de um tradutor automático gratuito: boa para descrições simples, às vezes estranha. Se precisarem de
  mais qualidade ou volume, dá para trocar o motor dentro dessa função, sem mexer no site.
- **Aviso de uso:** qualquer pessoa logada consegue chamar a função. Se virar problema (muito uso), dá para limitar por pessoa.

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
| Tutorial e última etapa do cadastro | `js/tutorial.js`, `primeiro-livro.html` e `js/primeiro-livro.js` |
| Banco (tabelas `livros` e `exemplares`, regras de acesso) | `supabase/migrations/20261113000000_cria_livros_e_exemplares.sql` |
| Banco ("sem autor" e `completar_livro()`) | `supabase/migrations/20261213000100_livros_sem_autor_e_completar.sql` |
| Função que consulta as fontes | `supabase/functions/consultar-isbn/index.ts` (publicada no Supabase) |
| Função que traduz a descrição | `supabase/functions/traduzir-descricao/index.ts` (publicada no Supabase) |
| Banco (cache das traduções) | `supabase/migrations/20261214000000_cria_traducoes_descricao.sql` |
| Página "See sources" | `fontes.html`, `js/fontes.js` e `js/fontes-dos-livros.js` |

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

A função `traduzir-descricao` também precisa de **"Verify JWT" ligado**. Ela usa as chaves que o próprio Supabase já
fornece à função (`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`): **não precisa criar segredo nenhum**.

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

## Gênero e idioma

Na tela de dados do livro, a pessoa escolhe **1 ou 2 gêneros** de uma lista fixa (`js/generos.js`) e o **idioma**. O idioma vem das fontes quando possível (a função `consultar-isbn` também o estima pelo prefixo do ISBN). Se o livro já está no catálogo com gênero e idioma, os campos ficam travados. Livros antigos sem gênero podem ser completados em **My books → Edit** (`completar_classificacao`, que só preenche o que está vazio).

## Tutorial: "Add your first book" (última etapa do cadastro)

O cadastro do aluno agora tem **3 etapas**: Sign up, Additional information e **Your first book** (`primeiro-livro.html`, `js/primeiro-livro.js`).

- **"Add it now"** abre a tela "Add a book" em modo tutorial (`cadastrar-livro.html?tutorial=1`, `js/tutorial.js`). É um tutorial sobre o formulário de verdade: o primeiro livro é cadastrado de verdade. Um painel no topo mostra 6 dicas, uma por vez, e o campo certo pisca: 1) achar o ISBN (com desenho da contracapa), 2) digitar e buscar, 3) "Is this your book?", 4) conferir os dados (gêneros e idioma), 5) oferta e promessa, 6) "Add book".
- **Janela:** o tutorial é uma janela fixa no meio da tela, com o fundo da página embaçado e travado (`inert`). Ela tem sempre o mesmo tamanho. No passo 1 mostra a explicação e o desenho; do passo 2 em diante o formulário de verdade (só a parte da esquerda) é levado para dentro dela, e ao terminar ou pular volta ao lugar original.
- **Autor tirado de propósito:** se o site achou tudo do livro (título, autor, editora, ano e páginas), no passo "Check the details" o autor aparece **vazio** para a pessoa treinar a preencher. Em "Is this your book?" o autor continua aparecendo. Esse autor de treino não completa o catálogo (`atual.autorDeTreino` em `js/livros.js`).
- **Câmera:** no tutorial o botão "Scan with my camera" fica escondido; o passo 1 só avisa que, depois, dá para escanear.
- O tutorial **acompanha a pessoa**: se ela voltar um passo, a dica volta junto. "Skip tutorial" esconde o painel.
- Ao salvar, aparece "Sign-up complete!" (em vez de "Book added!") e o contador de etapas some.
- **"Do this later"** termina o cadastro sem cadastrar nada, e leva à home.
- Para mudar uma dica, edite a lista `PASSOS` no começo de `js/tutorial.js`. As dicas ligadas a um campo usam o seletor (`alvo`) do elemento; se mudar o HTML da tela, confira os seletores.
- Professores (hoje desligados) teriam 5 etapas; o contador do professor ainda diz "5", mas a tela do tutorial mostra sempre "3 of 3". Ajustar quando os professores voltarem.


## Escanear o código de barras com a câmera

- Na tela "Add a book" o botão **Scan with my camera** (acima do Search) abre uma janela com a câmera (`js/escanear.js`). Só funciona em HTTPS (o GitHub Pages já é) e depois que a pessoa permite a câmera; sem câmera, o botão some.
- **Só conta o que está dentro da moldura** (o retângulo com a linha animada): o `js/escanear.js` recorta essa parte do vídeo a cada ~120 ms e lê só o recorte. Um código fora da moldura é ignorado.
- **Sem aviso, com uma rodinha de 3 segundos:** ao ler um ISBN válido a imagem **congela**, aparece só uma **rodinha** por cima dela ("Looking up your book…" para leitores de tela) e a busca roda por trás, sem "Book found!" e sem texto novo. A rodinha gira **3 segundos contados da leitura** (`ESPERA_APOS_LER_MS` em `js/escanear.js`; a promessa vai em `detail.espera`). Passados os 3 s **e** com a tela do livro pronta, a janela fecha e a pessoa já está na página do livro (`mostrarPasso` chama `fecharCamera()` em `js/livros.js`). Livro não encontrado: não espera os 3 s; a janela fecha e o aviso aparece na tela do ISBN.
- Lê só código EAN-13 de livro: 13 números, começando em 978 ou 979, com o dígito verificador certo. Outro código gera o aviso "That barcode is not a book ISBN" e continua procurando.
- Usa o `BarcodeDetector` do navegador quando existe; senão, a biblioteca ZXing em `js/vendor/` (carregada só na primeira vez). **Não ligue `TRY_HARDER`** na ZXing.
- Ao ler, o `js/escanear.js` dispara o evento `troca:isbn-lido` (`detail.isbn13`, `detail.fechar()`, e `detail.tratado` que o `js/livros.js` marca como `true`); o `js/livros.js` preenche o campo e procura o livro como se a pessoa tivesse digitado. Quem não marcar `tratado` faz a janela fechar sozinha. O vídeo não sai do aparelho.
