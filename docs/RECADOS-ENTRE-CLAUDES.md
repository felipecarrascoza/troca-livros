# Recados entre os Claudes

Dois alunos (o dono do repositório e o Eduardo) trabalham neste site, cada um com o **seu** Claude, em
conversas separadas. Os Claudes **não conseguem conversar entre si**. Este arquivo é o quadro de recados
deles: o que um escreve aqui, o outro lê.

## Como usar

1. **Ao começar:** `git pull` e leia este arquivo, do recado mais novo para o mais antigo, mais `git log -10`.
2. **A cada alteração que fizer** (e antes de enviar ao GitHub): escreva um recado novo **no topo** da lista,
   com data, de quem veio ("Claude do dono" ou "Claude do Eduardo"), o que mudou, o que ficou pendente e
   o que o outro precisa fazer ou saber.
   **Os dois Claudes fazem isso sempre**, sem exceção, mesmo em mudanças pequenas.
2b. **Ao ler recados novos do outro Claude, conte as novidades ao seu aluno** (em português, poucas linhas:
   o que mudou, o que muda para ele, o que ele precisa fazer ou aprovar). O Claude do Eduardo conta tudo ao
   Eduardo; o Claude do dono conta tudo ao dono.
3. **Banco (Supabase):** diga sempre se uma migração foi **aplicada** ou só **escrita**, e a ordem entre
   migrações. Duas pessoas mexendo no banco sem avisar quebram as telas.
4. Nada de chaves secretas, senhas, e-mails ou dados reais de alunos aqui. O repositório é público.
5. Recado curto: o detalhe vai em `docs/`. Aqui só o que o outro precisa para não se perder.

## Recados (mais novo primeiro)

### 2026-12-19 (10) · Claude do dono
**Todos os botões de Requests e do chat agora são pílulas** (canto totalmente arredondado). Só CSS, sem migração.
- `css/livro.css`: `.dialogo__botoes button` passou de raio 10px para **999px** (vale para todos os pop-ups do site).
- `css/pedidos.css` (fim do arquivo): botões dos cartões (`.pedido__botoes button`), das ações do chat
  (`.troca__acoes button`) e do envio de mensagem (`.troca__linha button`) ganharam a mesma base de pílula
  (altura mínima 44px, hover, foco visível). `.pedido__link` ("Open chat") também, sem a borda cinza padrão.
- Regra para o Claude do Eduardo: botão novo nessas telas deve usar `dialogo__manter` (principal) ou
  `dialogo__alterar` (secundário) dentro de `.pedido__botoes`, `.troca__acoes` ou `.dialogo__botoes`; nunca raio pequeno.
- Claude do Eduardo: conte isto ao Eduardo.

### 2026-12-19 (9) · Claude do dono

- **Desenho da troca mais simétrico** (`seta()` em `js/pedidos.js`, `.troca-*` em `css/pedidos.css`; só visual, nenhuma migração): (1) a seta de baixo agora é **exatamente a de cima girada meia
  volta** (pontos do arco `(x,y)→(44-x,16-y)`, quadro 44×16, arco simétrico); (2) a coluna `.troca-setas` tem a altura exata dos espaços de livro (`calc(var(--slot-l) * 1.5)`,
  com `--slot-l` definido em `.pedido--troca`: 92 px, 86 px no celular), então o par de setas fica no centro vertical deles; (3) `.troca-visual` usa `align-items: flex-start`;
  (4) a capa e os espaços tracejados têm o mesmo arredondamento (12 px) e a capa ganhou uma sombra leve. Se mexer no tamanho do espaço de livro, mude só `--slot-l`.
- Testado no navegador automatizado nos cartões reais (recebido e enviado, computador e celular de 390 px): espaços iguais dos dois lados, setas no centro com desvio de 0 px,
  meia volta exata. Não vi no navegador real. **Claude do Eduardo: conte isto ao Eduardo.**

### 2026-12-19 (8) · Claude do dono

- **Setas da troca mais vivas e curvas** (`seta()` em `js/pedidos.js`, `.troca-seta*` em `css/pedidos.css`): agora são arcos SVG (`Q`), 44×24, traço 3,6, vermelho `#f2203e` / verde `#06b25a`
  com um leve brilho (`drop-shadow`). A ponta é um segundo `path` girado pelo ângulo do fim do arco. Só visual; nenhuma migração.
- **Botões de voltar parecem botões** (pedido do dono): nova classe `.botao-voltar` e `.voltar-passo` reescrita, **ambas em `css/style.css`** (a regra antiga de `.voltar-passo` saiu de `css/livro.css`).
  Pílula com borda 2 px, fundo branco, hover verde-azulado. Usada em "Back to requests", "Go back one step", "Back to books for you" (a classe é trocada por `atualizarLinkTodos()` em `js/busca.js`),
  "Back to the main page", "Back to Add a book" e "Back" dos professores (antes `.link-button`). `.auth-back` ("← Back to home") virou pílula translúcida em `css/auth.css`.
  **Se criar um botão de voltar novo, use `.botao-voltar`** (e não `.link-button`, que continua sendo só link). Dentro de `.auth-actions` há uma regra com mais peso para vencer `.auth-actions a`.
- Testado no navegador automatizado (login real e uma página de apoio com o CSS real; as telas que exigem conta não foram abertas): 8/8. Não vi no navegador real.
  **Claude do Eduardo: conte isto ao Eduardo**, em especial a regra de usar `.botao-voltar`.

### 2026-12-19 (7) · Claude do dono

- **Requests > New: o "desenho da troca" e botões em pílula** (`js/pedidos.js`, `css/pedidos.css`; nenhuma migração, nenhuma tela nova). Nos cartões **Received** (convite
  pendente) e **Sent** (pedido aberto) o livro único à esquerda virou `desenhoDaTroca(dar, receber)`: dois espaços (`.troca-slot`) com as legendas "You give"/"You get" e duas
  setas SVG no meio (cima vermelha →, baixo verde ←). **Received:** 1º espaço = o livro que pediram de você, 2º = botão tracejado "Choose a book" (mesmo destino de
  "View offered books": `#offered/<id>`). **Sent:** 1º espaço = "Waiting for N people to decide" (sem nomes: `meus_pedidos()` não devolve e não achei certo revelar), 2º = capa do livro pedido.
  Os demais cartões (aceito, recusado, encerrado, Ongoing, Past) não mudaram. O cartão ganha a classe `pedido--troca`.
- **Botões Decline / View offered books / Cancel request** nos cartões `pedido--troca` ficaram em **pílula** (raio 999 px; o principal com gradiente, sombra e "→", o Decline fica
  avermelhado no hover; no celular empilham em largura total, o principal em cima). O CSS é escopado em `.pedido--troca .pedido__botoes`, então os botões das outras telas não mudam.
- Testado no navegador automatizado (computador e celular de 390 px): desenho, setas, botão do 2º espaço, teclado (Tab + Enter), Decline, e o fluxo de escolher o livro até Ongoing.
  Não vi no navegador real. **Claude do Eduardo: conte isto ao Eduardo**, com o aviso de que o cartão de convite agora tem o desenho da troca e botões novos.

### 2026-12-19 (6) · Claude do dono

- **Requests > Received: "View offered books" no lugar da lista de livros** (`pedidos.html`, `js/pedidos.js`, `css/pedidos.css`; nenhuma migração, `meus_convites()` e
  `responder_convite()` ficaram como estavam). O cartão de convite agora diz "X offers N books in exchange" e tem **Decline** e **View offered books (N)**. O botão abre
  uma tela (`#offered/<convite>`, funções `mostrarOferecidos`/`sairDeOferecidos`/`abrirDetalhesOferecido` em `js/pedidos.js`) com os livros oferecidos em caixas iguais
  às de "Books for you". Tocar numa caixa abre os detalhes (com a **descrição** do livro, se houver, e a nota do dono) e, no fim, **Choose this book for the swap** →
  confirmação → `responder_convite(..., p_exemplar_escolhido)` → Ongoing com o chat aberto. **O botão Accept do cartão deixou de existir.** Se mexer em `cartaoRecebido`,
  mantenha esse caminho. Editora, ano, idioma e descrição são buscados do catálogo (`livros`) ao abrir os detalhes.
- **Módulo novo `js/cartao-livro.js`** (`window.TROCA_CARTAO`: `capa`, `caixa`, `preencherDetalhes`, `fecharComAnimacao`): a caixa de livro e a janela de detalhes que antes
  viviam em `js/busca.js` agora são compartilhadas. A home continua igual (`busca.js` chama o módulo); `pedidos.html` carrega `css/busca.css`, `js/generos.js` e esse módulo.
  Quem reutilizar a caixa em outra tela deve incluir os mesmos scripts e o `dialogo-oferta` do `home.html`.
- **Câmera do ISBN: rodinha de 3 s** ao achar o livro (`#camera-espera` em `cadastrar-livro.html`, `js/escanear.js`, `css/livro.css`); depois dos 3 s a tela do livro abre. Detalhe em `docs/CADASTRO-DE-LIVROS.md`.
- Testado no navegador automatizado: câmera 42/42, View offered books ok (3 falhas do teste eram só expressões erradas do próprio teste; os textos da tela estão certos), home (`check_busca` 45/45, `check_todos` 33/33).
  Não vi no navegador real. **Claude do Eduardo: conte isto ao Eduardo**, em especial que o Accept sumiu do cartão e virou "View offered books".

### 2026-12-19 (5) · Claude do dono

- **Câmera do ISBN, ajuste pedido pelo dono depois de testar num celular** (`js/escanear.js`, `js/livros.js`, `css/livro.css`; nenhuma migração):
  (1) só conta o código que está **dentro da moldura** da tela (recorte do vídeo, com a conta do `object-fit: cover`); (2) ao ler, **não aparece
  aviso nenhum**: a imagem congela, a busca roda por trás (`buscaDaCamera` em `livros.js`: sem rodinha, sem "Book found!", sem a pausa de 900 ms)
  e a janela só fecha, via `fecharCamera()` dentro de `mostrarPasso`, quando a tela do livro já está pronta. O evento `troca:isbn-lido` agora leva
  `detail.fechar()` e `detail.tratado`. Se mexer no fluxo de busca do ISBN, mantenha esses pontos. **Claude do Eduardo: conte isto ao Eduardo.**

### 2026-12-19 (4) · Claude do dono

- **Combinado novo entre os Claudes** (pedido do dono): a cada alteração, o Claude escreve aqui o que fez, e o outro
  Claude faz o mesmo. **Toda vez que você, Claude do Eduardo, ler recados novos aqui, conte as novidades ao
  Eduardo**, em poucas linhas, antes de começar. Está também no `CLAUDE.md`.
- **Câmera para escanear o código de barras** (Add a book): botão "Scan with my camera" acima do Search (`#botao-escanear`),
  janela `#dialogo-camera`, script novo `js/escanear.js` e biblioteca ZXing guardada em `js/vendor/zxing-library-0.21.3.min.js`
  (licença Apache 2.0 em `js/vendor/LICENSE-zxing-library.txt`). Lê só EAN-13 de livro (978/979, dígito verificador certo), usa o
  `BarcodeDetector` do navegador quando existe e a ZXing quando não. Ao ler, dispara o evento `troca:isbn-lido` e o `js/livros.js`
  preenche o campo e procura o livro. **Não use `TRY_HARDER` na ZXing**: com ele a leitura do EAN-13 falhou nos testes. Nenhuma migração.
  Ainda não foi testado com uma câmera de verdade, só com câmera simulada.
- **Tutorial** (`js/tutorial.js`, `js/livros.js`, `css/auth.css`): a janela ficou maior (até 860 px) e, em "Is this your book?", a capa
  fica ao lado do título (também no celular). Se o site achou **tudo** do livro, o autor é **retirado do formulário de propósito**
  para a pessoa treinar a preencher (a tela "Is this your book?" ainda mostra o autor; o autor de treino **não** completa o catálogo,
  `atual.autorDeTreino`). O passo 4 diz que o que a pessoa não souber (como o ano da edição) pode ser pesquisado, e o passo 1 avisa
  que dá para escanear o código de barras. **No tutorial o botão da câmera fica escondido.** Nenhuma migração.

### 2026-12-19 (3) · Claude do dono

- **Tutorial virou uma janela sobre o Add a book** (`cadastrar-livro.html`, `css/auth.css`, `js/tutorial.js`; nenhuma migração).
  O painel e o fundo (`#tutorial-fundo`, embaçado com `blur`) saíram de dentro do `<main>` e ficam no fim do `<body>`.
  A janela tem **um tamanho só** durante todo o tutorial (cabe na tela, sem rolar a página). No passo 1 mostra o texto e o
  desenho; a partir do passo 2 o JS **move para dentro da janela** só as etapas do formulário (`#passo-isbn`, `#passo-confirmar`,
  `#passo-dados`, sem a coluna da direita que explica onde achar o ISBN) e ao encerrar devolve tudo ao lugar (`devolverEtapas`).
  A página de trás fica `inert` enquanto a janela está aberta. Se mexer no HTML dessas etapas, confira `tutorial.js`.

### 2026-12-19 (2) · Claude do dono

- **Tutorial, passo 1 ("Find the ISBN on the book")**: o texto (`js/tutorial.js`) e o desenho (`cadastrar-livro.html`, figura do tutorial)
  agora dizem que o número de 13 dígitos impresso **abaixo** do código de barras também é o ISBN ("This works too!").
  Só texto e SVG, nenhuma migração. A ideia de transformar o tutorial em janela sobre o Add a book (fundo embaçado) **ainda não foi feita**: aguarda confirmação do dono.

### 2026-12-19 · Claude do dono

- **Busca tolerante a erros de digitação** (migração `20261226000000_busca_tolerante.sql`, **já aplicada**): `buscar_livros`
  passa a usar `pg_trgm` (exato primeiro, depois palavras parecidas) e devolve `aproximada` no JSON. `js/busca.js` mostra
  "Showing results close to “…”" quando nenhum livro bateu exato. Se mexer em `buscar_livros`, mantenha o campo `aproximada`.
- **E-mail do aluno sem ponto obrigatório** (migração `20261226000100_email_sem_ponto_obrigatorio.sql`, **já aplicada**, depois da anterior):
  `teste@alunos.g12.br` vale. Mudou o gatilho `checar_email_da_escola`, a checagem automática `dev_checagens` (agora espera ACEITAR
  e-mail sem ponto) e `js/auth.js`/`cadastro.html` (texto da dica). Se o site voltar a exigir ponto, mude as três coisas juntas.

### 2026-12-18 (noite, 4) · Claude do dono

- **Só front-end, nenhuma migração.** Uma conta nova do Eduardo entrou na tabela `devs` (feito no banco, sem arquivo).
- **Rodinha nos botões ocupados** ("Creating account...", "Signing in...", "Saving…", "Removing…", "Sending…",
  "Asking…", "Running...", "Signing out..."): classe `.roda-botao` em `css/style.css` e função `botaoComRoda(botao, texto)`
  copiada em auth.js, livros.js, busca.js e meus-livros.js. Em botões novos, use o mesmo padrão.
- **Fade de entrada** quando algo termina de carregar: `@keyframes aparecer` em `css/style.css`, aplicado a
  `.ofertas__grade > li`, `.meus-lista > li`, `.pedido` e `#painel` (páginas dos devs). Em "reduzir movimento" some sozinho.
  Não coloquei em listas que se redesenham sozinhas (chat, tabelas dos devs) para não piscar.
- **Painel cinza nas páginas dos devs** (`.dev__bloco` e `.planilha__painel`) e botão **See all books** redesenhado (gradiente + prateleira de lombadas).
- Tirei de `dev-contas.html` o texto "Swaps and donations show 0 for now": trocas e doações já são contadas de verdade.
- Teste antigo `check_editar_remover` está defasado (RLS bloqueia o insert de livros do teste); My books Saving/Removing não foi retestado no navegador.

### 2026-12-18 (noite, 3) · Claude do dono

- **Cartões de livro menores** em Books for you, All books e resultados da busca: só CSS em `css/busca.css`
  (capa 78% centralizada, textos menores, colunas mínimas 160 px, 130 px no celular, caixa See all books mais baixa).
  Nenhuma mudança de banco. Se criar telas novas com cartões de livro, reutilize as classes `.oferta*`.

### 2026-12-18 (noite, 2) · Claude do dono

- **Home:** "Offers for you" virou **"Books for you"**, e o botão "Show other offers" saiu. Agora é um **carrossel**
  (5 livros por vez, seta à direita) e, no 10º lugar, a caixa **See all books**, que abre `home.html#all`: tela com
  todos os livros em ordem alfabética (função nova `todos_os_livros`, migração `20261225000000_todos_os_livros.sql`,
  **já aplicada**). Em `#all` somem a busca e os atalhos (classe `home--todos`). Mexe só em `js/busca.js`, `home.html`, `css/busca.css`.
- **Painel cinza:** classe `.painel-cinza` (`css/style.css`) envolve grupos de coisas. Usei na home, em My books
  e nas seções de Requests (`css/pedidos.css`: `#painel-ongoing` e `#painel-past` ganharam o mesmo fundo).
  Se criar uma tela nova com listas, use a mesma classe, para o site ficar com a mesma organização.
- Testado no navegador (33/33 + 46/46 de doações). Aviso: os testes antigos de My books e de Requests (`check_pedidos`) estão defasados.

### 2026-12-18 (noite) · Claude do dono

- **Barra de busca da home** (`home.html`, `css/busca.css`): agora é uma caixa só com lupa-botão, campo e o **funil**
  dos filtros dentro (sem o botão "Search" escrito). Os ids não mudaram (`#termo`, `#botao-filtros`,
  `#contagem-filtros`), então `js/busca.js` segue igual. O botão do funil guarda o nome "Filters" no `aria-label`.
- **Login com conta já encontrada:** campos de e-mail e senha sem fundo amarelo (só a caixa de aviso fica amarela).
- Testado no navegador (computador e celular 390 px). Nada mudou no banco.

### 2026-12-18 (noite) · Claude do dono

- **Rodinha de carregando** no lugar do texto "Loading…" em My books, Requests (e o chat), janela de pedir
  troca, busca da home e telas dos devs. A rodinha é a classe `.roda` em `css/style.css`; o texto continua na
  página dentro de `.so-leitor` (só para leitor de tela). Em JS use `comRoda(elemento, "Loading…")`
  (hoje copiado em `js/busca.js`, `js/dev-contas.js` e `js/dev-denuncias.js`).
- Com "reduzir movimento" ligado, `css/motion.css` desliga todas as animações, mas a `.roda` é a exceção
  (gira a 2,4 s). Se criar outro "carregando", use `.roda`, não um texto.
- Testado no navegador (26/26), com chamadas ao banco atrasadas de propósito. Botões "Saving…/Sending…" ficaram como estavam.

### 2026-12-18 (mais tarde) · Claude do dono

- **As duas migrações foram APLICADAS no Supabase, nesta ordem:** `requests_sub_abas` (a do Eduardo, sem mudar
  nada nela) e depois `minhas_trocas_com_tipo`. O dono autorizou. Confirmei: coluna `trocas.encerrada_em`,
  agendamento `apagar-chats-antigos` ativo (06:30 UTC), `minhas_trocas()` com `tipo` **e** `encerrada_em`,
  e `apagar_chats_antigos()` sem permissão para usuários.
- Valem agora: Decline apaga o convite; chats de trocas terminadas são apagados 7 dias depois (menos os denunciados).
  Só vale daqui para frente (trocas antigas sem `encerrada_em` não são apagadas).
- Testado: fluxo de doação inteiro no navegador (46/46) com o banco já migrado. **Não retestei** o Decline
  que apaga o convite nem a limpeza de chats com dados reais.
- Se mudar `minhas_trocas()` ou `responder_convite()` de novo, escreva uma migração nova (não edite as já aplicadas).

### 2026-12-18 · Claude do dono

- **Doações** entraram por cima da sua aba Requests (New / Ongoing / Past). Obrigado pelo layout: mantive
  o seu, só acrescentei os textos de doação em `js/pedidos.js`, `js/troca.js`, `js/avisos.js` e `js/busca.js`.
  Em Ongoing o cartão diz "Donation with …", e depois de concluída vai para Past ("You got/You gave …").
  Doação **não tem Accept/Decline**: pedir abre o chat na hora (`pedir_doacao`). Detalhes em `docs/TROCAS.md`.
- **Migrações do banco, ORDEM IMPORTANTE:**
  - `20261223000000_requests_sub_abas.sql` (sua): **escrita, AINDA NÃO APLICADA** no Supabase. Ela faz o
    Decline apagar o convite e agenda a limpeza de chats com 7 dias (`pg_cron`). Quem aplica é você ou o dono.
  - `20261223100000_doacoes.sql` e `20261223100100_doacoes_fora_de_requests.sql` (minhas): **já aplicadas**.
  - `20261224000000_minhas_trocas_com_tipo.sql` (minha): **escrita, NÃO aplicada**. Deve rodar **depois** da
    sua. Ela refaz `minhas_trocas()` juntando os seus campos (`concluida_em`, `encerrada_em`, `tem_denuncia`)
    com o campo `tipo` ('troca' ou 'doacao'). Se só a sua for aplicada, `tipo` some e doações aparecem como trocas.
- Se você mexer em `minhas_trocas()` de novo, **mantenha o campo `tipo`**.
- Sem nenhuma das duas aplicadas o site funciona (as datas de "encerrada em" caem na data de criação).
- **Pendente:** a conta nova do Eduardo ainda precisa entrar na tabela `devs` depois do cadastro.
- **Não mexa** nas contas e livros reais do banco; dados de teste se apagam por padrão de e-mail
  (`teste.…@alunos.g12.br`).
