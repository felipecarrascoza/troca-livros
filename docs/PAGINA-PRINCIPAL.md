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
- **Arquivos:** `meus-livros.html`, `js/meus-livros.js`, `css/meus-livros.css` (reaproveita `css/livro.css`).

## Limites
- "Search books" ainda é só um aviso "Soon": **a busca não existe**.
- "My books" já existe (veja abaixo), mas só **mostra** os livros: ainda não dá para editar nem remover um exemplar por ela.
- O logo é um espaço reservado.
- A transição entre páginas não existe no Firefox (usa só a entrada suave).
