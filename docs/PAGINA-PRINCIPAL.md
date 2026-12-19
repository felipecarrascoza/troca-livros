# Página principal e moldura do site (quem está logado)

Depois de entrar, a pessoa vê uma **moldura** com 3 partes. Ela vale para `home.html` e
`cadastrar-livro.html` (e para as próximas páginas de quem está logado).

```
┌──────────────────────────────────────────────────────┐
│ [LOGO]                              [Options] [Log out] │  ← 1. barra de cima (52 px)
├─┬────────────────────────────────────────────────────┤
│>│                                                      │
│ │          2. área principal (onde as coisas           │
│ │             acontecem)                               │
│ │                                                      │
└─┴────────────────────────────────────────────────────┘
 ↑ 3. aba lateral: só um pedacinho verde aparece; ao passar o mouse ela desliza para a direita
```

## Como cada parte funciona
- **Barra de cima:** logo (hoje é um espaço "LOGO"), botão **Options** (menu) e **Log out**.
  Em **Options** aparece o item **Dev panel** só para devs, e "Take the tour" (ainda "Soon").
- **Requests** (aba lateral): uma página com 3 sub-abas, **New**, **Ongoing** (com o chat dentro de cada troca) e **Past requests**. Detalhes em `docs/TROCAS.md`.
- **Aba lateral:** com **mouse**, ela só desliza para a direita **enquanto o cursor está em cima**, e volta
  **na hora** quando o cursor sai (sem espera). Clicar no pedacinho **não prende** a aba aberta. No **celular**
  (sem mouse), toca-se no pedacinho; o resto da tela escurece e tocar fora fecha. Com **teclado**, o Tab chega nela cedo (logo depois dos botões de cima) e ela abre; **Esc** fecha.
- **Área principal:** o conteúdo de cada página.

## Entrar e sair
- Sem login, `home.html` e `cadastrar-livro.html` mandam para `login.html`.
  Perfil incompleto manda para `informacoes.html`.
- **Login já aberto:** se a pessoa abre `login.html` e já existe uma conta logada, o site **não manda mais para a
  página principal sozinho**. Ele mostra o login com o **e-mail preenchido**, a **senha como bolinhas** (de
  enfeite: a senha de verdade nunca fica no navegador) e as duas caixas com **fundo amarelo claro**, mais o aviso
  "We found your account". O botão vira **"Continue as Nome"** (entra com a sessão que já existe, sem pedir a
  senha) e **"Use another account"** limpa os campos para entrar com outra conta digitando a senha. Esse
  segundo botão **não encerra** a sessão antiga: ela só é trocada quando a pessoa entra com a outra conta.
  O código está em `iniciarLogin()` (`js/auth.js`); os estilos, em `css/auth.css` (`.is-reconhecida`).
- **Login** leva para `home.html`. **Fim do cadastro:** o "check" animado e o botão **Let's go** levam a `home.html`.
- **Log out** volta para `index.html`.

## Onde mexer
| O quê | Onde |
|---|---|
| Itens da aba lateral (adicionar, tirar o "Soon") | lista `ITENS` em `js/shell.js` |
| Barra de cima, Options, abrir/fechar da aba | `js/shell.js` |
| Cores, tamanhos, o pedacinho (`--pedaco-trilho`, hoje 32 px), largura (`--largura-trilho`) | `css/shell.css` |
| Conteúdo da página principal | `home.html` (saudação em `js/home.js`) |
| Animações e transições | `css/motion.css` |

Para criar **uma nova página** dentro da moldura: use `<body class="app-page" data-page="nome">`, um
`<main class="app-main">`, os arquivos `css/shell.css` e `css/motion.css` e os scripts `supabase`,
`supabase-config.js` e `shell.js` (nessa ordem). Depois ponha a página na lista `ITENS`.

## Busca, filtros, histórico e ofertas (`home.html`, `js/busca.js`, `css/busca.css`)

A busca de livros **fica dentro da home**; não existe mais a aba "Search books" na barra lateral.

- **Barra de pesquisa** centralizada no topo. Procura por título, autor, editora ou ISBN (sem diferenciar maiúsculas nem acentos). **Aceita erros de digitação**: "Don Cliffton" acha "Don Clifton". Como funciona (função `buscar_livros`, extensão `pg_trgm`): os livros em que o texto aparece **exato** vêm primeiro; depois os **parecidos**, em que cada palavra com 4 letras ou mais tem uma palavra de semelhança ≥ 0,5 (todas as palavras precisam bater) e as palavras com até 3 letras continuam exatas. Quando nenhum livro bate exato, a linha de status diz "Showing results close to “…”". Limite conhecido: letras trocadas de lugar em palavras curtas ("sues" por "seus") não são percebidas; o limite 0,5 está em `limite_parecido` e pode ser afrouxado. Só aparecem exemplares **disponíveis** e que **não são seus**.
  - **Uma caixa só:** lupa (botão de pesquisar), campo de texto e, à direita, o **funil** dos filtros (com uma bolinha com o número de filtros ativos). Não há mais o botão "Search" escrito: pesquisa-se com **Enter**, com a **tecla "Search" do teclado do celular** (`enterkeyhint="search"`) ou tocando na **lupa**.
- **Filtros** (botão "Filters"): gênero (lista fixa de 15, em `js/generos.js`), número de páginas (mínimo e máximo, 1 a 20000), idioma e tipo de oferta (qualquer, troca, doação). Os filtros se aplicam na hora, e um número no botão mostra quantos grupos estão ativos.
- **Histórico:** ao clicar na barra, ele desliza para baixo com as **5 últimas buscas** visíveis, e dá para rolar para ver as mais antigas (o banco guarda até 30). Dá para apagar uma busca ou limpar tudo. Fica na tabela `buscas`, só visível para o dono.
- **Books for you** (quando não há busca; antes se chamava "Offers for you"): 24 livros, **metade com gêneros parecidos com os seus livros** e metade de **outros gêneros**, embaralhados e **sem etiquetas** de "sugerido" ou "descoberta". O algoritmo hoje usa só os gêneros dos seus próprios livros; será refinado depois.
- **Show all books** (a última caixa de "Books for you"; no lugar do antigo botão "Show other offers"): leva, na mesma página (`home.html#all`), à tela **All books (A–Z)** com **todos os livros disponíveis de outros alunos em ordem alfabética** (sem acento e sem diferenciar maiúsculas), 24 por vez com "Load more". Nessa tela somem a barra de busca e os atalhos, e aparece **← Back to books for you**. O botão Voltar do navegador também sai dela. Os cartões e os detalhes (pedir troca ou doação) funcionam igual.
- **Aparece suave:** o que chega depois do carregamento (livros da home, cartões de My books e Requests, painel dos devs) entra com um fade curto (0,4 s), os livros um pouco depois do outro. Botões ocupados mostram uma rodinha pequena antes do texto. Quem ativou "reduzir movimento" vê tudo na hora (a rodinha continua girando devagar).
- **See all books:** a última caixa do carrossel é um cartão verde com gradiente, uma prateleira de lombadas e uma setinha em círculo que anda no hover.
- **Tamanho dos cartões de livro** (Books for you, All books e resultados da busca): capa a ~78% da largura do cartão e centralizada, textos um pouco menores, colunas de no mínimo 160 px (130 px no celular). O carrossel continua com 5 por página.
- **Carrossel de "Books for you":** uma fileira de **5 livros por vez** (3 em telas médias, 2 no celular). Uma **seta à direita** faz a fileira deslizar para os próximos; no 10º lugar fica a caixa **See all books** (do tamanho de um livro), então a segunda página tem 4 livros + essa caixa. A seta da esquerda volta. Os lugares fora da página ficam inacessíveis ao teclado (`inert`).
- **Painel cinza** (`.painel-cinza` em `css/style.css`): fundo cinza claro com bordas arredondadas que envolve o grupo de livros, para dar para ver onde cada parte começa e termina. Também usado em **My books** (a lista) e em **Requests** (Received, Sent, Ongoing e Past). Para usar em outra tela, é só pôr a classe `painel-cinza`.
- **Botões de voltar** (`.botao-voltar` e `.voltar-passo` em `css/style.css`): pílula com borda de 2 px, fundo branco e texto verde-azulado; no hover o fundo fica verde-azulado e o texto branco. Valem para "Back to requests", "Go back one step", "Back to books for you", "Back to the main page", "Back to Add a book" e "Back" dos professores. "← Back to home" das telas de conta (`.auth-back`, `css/auth.css`) é uma pílula translúcida sobre o fundo escuro. Use `.botao-voltar` em qualquer novo botão de voltar (dentro de `.auth-actions` ele já fica sem margem). Links comuns ("Show all books") continuam `.link-button`.
- **Cartões:** capa, título, autor, páginas, até 2 gêneros e o tipo de oferta. Clicar abre os detalhes. O botão de pedir o livro ainda está desativado ("coming soon").
- **Banco:** funções `buscar_livros`, `ofertas_para_mim`, `todos_os_livros` (migração `20261225000000_todos_os_livros.sql`), `registrar_busca`, todas só para quem está logado.

## Avisos de alteração por um dev

Quando um dev edita um livro que outra pessoa cadastrou, essa pessoa vê, na home e em My books, o aviso "A developer updated the details of “TITLE” (...)" com o botão "Got it". Os avisos ficam na tabela `avisos` (`js/avisos.js`).

## Tour guiado (próximo passo, ainda NÃO feito)
Os cartões da página principal já têm marcas `data-tour="..."` para o tour destacar. (A antiga seção "How to add a book" saiu da página: o passo a passo fica na própria tela "Add a book".)
O item "Take the tour" do menu **Options** está desligado ("Soon") até o tour existir.

## Transições e movimento
Tudo em `css/motion.css`: entrada suave de cada página, troca de página com fade (nos navegadores que
têm "view transitions"; nos outros vale só a entrada suave), tela de sucesso que aparece no lugar do formulário,
"check" que dá um pulinho e tem o tique **desenhado**, botões que afundam ao clicar e campos com erro que
tremem de leve. Quem ligou **"reduzir movimento"** no aparelho **não vê nenhuma animação** (o check aparece
pronto).

## My books (`meus-livros.html`)
Lista os exemplares da pessoa logada, do mais novo para o mais antigo, com capa, título, autor, o tipo de
oferta (Swap, Donate ou Either), a observação e "Not available" se o exemplar estiver marcado como indisponível.
- **Link:** cartão "My books" da home e item "My books" da aba lateral.
- **Sem livros:** mensagem "You haven't added any books yet" e botão **Add a book**.
- **Erro de rede:** mensagem e botão **Try again**.
- **Capa:** a do catálogo; sem capa (ou se a imagem falhar) aparece a capa de reserva com título e autor.
- **Filtro:** a consulta filtra por `dono_id`. O banco deixa quem está logado *ver* todos os exemplares (para a busca
  que virá), então o filtro da tela é o que mostra só os da própria pessoa.
- **Segurança:** título, autor e observação vêm do banco e são mostrados como texto simples (`textContent`), nunca como HTML.
- **Edit (cada cartão):** abre uma janela com a **oferta** (Swap, Donate, Either), a caixa **Available** (desmarcada =
  "Not available" no cartão, e ninguém deveria poder pedir o livro) e a **observação** (até 200 caracteres, com contador;
  só espaços vira vazio). Se nada mudou, só fecha, sem chamar o banco. Título, autor e capa **não** são editados aqui:
  são do catálogo, compartilhado por todos.
- **Remove (cada cartão):** pergunta "Remove this book?" (o foco começa em **Keep it**). Só o **exemplar** da pessoa é
  apagado; o livro continua no catálogo. O cartão sai com uma animação curta, o título mostra o novo total e, se não
  sobrar nenhum, aparece a tela "You haven't added any books yet".
- **Salvar e remover filtram pelo dono** e pedem a linha de volta (`.select`): no Supabase, um `update`/`delete` que não
  acha a linha **não dá erro**, então "0 linhas" é tratado como falha e a janela mostra "We couldn't save/remove...".
  O banco (RLS) já só deixava o dono mexer no próprio exemplar; testamos que outra conta recebe 0 linhas.
- **Teclado e animação:** Esc e clique no fundo fecham (não enquanto grava); o foco fica preso na janela e volta ao botão
  de origem (ou ao próximo cartão, depois de remover). Quem ligou "reduzir movimento" não vê animação.
- **Arquivos:** `meus-livros.html`, `js/meus-livros.js`, `css/meus-livros.css` (reaproveita `css/livro.css`, inclusive o `.dialogo`).

## Limites
- "Search books" ainda é só um aviso "Soon": **a busca não existe**.
- Em "My books" dá para **editar a oferta, a observação e a disponibilidade** e **remover** um exemplar, mas ainda não dá para trocar o livro (título, autor, ISBN): para isso, remova e cadastre de novo.
- O logo é um espaço reservado.
- A transição entre páginas não existe no Firefox (usa só a entrada suave).
