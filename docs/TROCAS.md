# Esquema de troca

## Como funciona

1. Uma pessoa (o **solicitante**) pede um livro. **Todos** os livros dela que estão disponíveis para troca são oferecidos automaticamente (`pedir_troca`), sem escolher.
2. Todos os donos disponíveis desse livro (com oferta "troca" ou "ambos") recebem um **convite** e um aviso. Um convite por dono.
3. Cada dono vê o solicitante (só o **primeiro nome**) e os livros que ele oferece (`meus_convites`). Pode **recusar** ou **aceitar escolhendo um dos livros** (`responder_convite`).
4. O **primeiro a aceitar** fecha o pedido: os outros convites viram "encerrado", nasce a **troca** e os dois exemplares ficam indisponíveis.
5. Os dois combinam por **chat de texto** (`enviar_mensagem`, `mensagens_da_troca`). A troca só é **concluída** quando os **dois** confirmam (`concluir_troca`, uma vez por pessoa; `desfazer_confirmacao` tira a sua). Qualquer um pode **cancelar** (`cancelar_troca`, que devolve os dois exemplares às ofertas), mesmo depois da primeira confirmação.

## Estado

- **Fase 1 (feita):** só o banco. A migração é `supabase/migrations/20261219000000_esquema_de_troca.sql`. Ainda **não há tela**: o botão "Request a swap" continua como "coming soon".
- Fases seguintes: pedir/responder (telas), chat, denúncia no chat.

## Tabelas

`pedidos_troca`, `ofertas_pedido`, `convites_troca`, `trocas`, `mensagens`. Todas têm RLS ligada e **nenhuma policy, de propósito**: o site não lê nem grava nelas direto. Tudo passa pelas funções (security definer), que conferem quem está chamando. O Supabase mostra isso como aviso INFO ("RLS enabled, no policy"); é esperado.

## Funções (só quem fez login chama; `anon` é recusado)

| Função | O que faz |
|---|---|
| `donos_do_livro(isbn)` | quantas pessoas (além de mim) têm o livro para troca |
| `pedir_troca(isbn)` | cria o pedido e os convites e **monta sozinha a lista de livros oferecidos**: todos os exemplares do solicitante que estão disponíveis e com oferta "Swap" ou "Either" (doação pura, indisponíveis e o próprio livro pedido ficam de fora; sem limite de quantidade). Sem nenhum: erro `sem-livros-para-oferecer`. Se já existe um pedido aberto, devolve o mesmo |
| `responder_convite(convite, aceitar, exemplar_escolhido)` | recusa, ou aceita e abre a troca |
| `cancelar_pedido(pedido)` | o solicitante cancela; convites pendentes se encerram |
| `enviar_mensagem(troca, texto)` / `mensagens_da_troca(troca)` | chat (500 caracteres, 30 por minuto) |
| `concluir_troca(troca)` | registra a **minha** confirmação. Com só uma, a troca segue em andamento e a outra pessoa recebe o aviso `troca-confirmar`. Com as duas, vira `concluida` |
| `desfazer_confirmacao(troca)` | tira a minha confirmação (só enquanto a troca está em andamento) e apaga o aviso pendente da outra pessoa |
| `cancelar_troca(troca)` | fecha a troca como cancelada (e apaga avisos de confirmação pendentes) |
| `meus_convites()` / `meus_pedidos()` / `minhas_trocas()` | leituras para as telas |

Erros voltam como texto curto no `message` (`sem-donos`, `oferta-invalida`, `limite-de-pedidos`, `pedido-encerrado`, `convite-ja-respondido`, `oferta-indisponivel`, `troca-encerrada`, `texto-invalido`, `muitas-mensagens`...). A tela traduz cada um.

## Regras

- No máximo **5 pedidos abertos** por pessoa, e **um pedido aberto por livro**.
- Só entram exemplares **disponíveis** com oferta **troca** ou **ambos** (doação pura não entra).
- Se um exemplar deixa de estar disponível, os convites pendentes dele se encerram (gatilho).
- Duas pessoas aceitando ao mesmo tempo: o banco trava o pedido primeiro, então só uma vence e a outra recebe `pedido-encerrado`.
- O texto do chat é guardado como texto simples; a tela deve mostrá-lo com `textContent`.
- Avisos novos (`pedido-de-troca`, `troca-aceita`, `troca-confirmar`, `troca-concluida`, `troca-cancelada`) ficam na tabela `avisos`. A home ainda só mostra os avisos de livro alterado por dev; os novos serão mostrados na fase 2.

## Privacidade

Só o primeiro nome aparece para a outra pessoa. Nunca e-mail, sobrenome, ano ou programa. A leitura do chat por devs (só conversas denunciadas) ainda não existe; é a fase 4.

## Testado

Com contas simuladas no banco: pedido, convites, recusa, aceite, oferta inválida, doação pura fora da troca, convite de outra pessoa, chat entre os dois, estranho barrado no chat, cancelamento devolvendo os exemplares, nova troca e conclusão, e `anon` sem acesso a nenhuma função.


## Telas da fase 2 (pedir e responder)

- **Pedir:** na home, ao abrir os detalhes de um livro, o botão **Request a swap** abre uma janela que **mostra** (sem caixas de marcar) todos os seus livros disponíveis para troca (oferta "Swap" ou "Either"): "These 12 books will be offered in exchange". É só clicar em **Send request** (`pedir_troca`). Se você não tem nenhum livro assim, a janela diz para cadastrar um antes. A lista é a do **momento do pedido**: livros cadastrados depois não entram nesse pedido, e um livro que ficar indisponível some da lista de quem recebe. Pedir o mesmo livro de novo reaproveita o pedido aberto. Erros conhecidos (sem donos, limite de 5 pedidos abertos, oferta inválida) viram mensagens em inglês.
- **Aba Requests** (`pedidos.html`, `js/pedidos.js`, `css/pedidos.css`), na aba lateral:
  - **Received:** convites para você (`meus_convites`). O cartão mostra, à esquerda, **o desenho da troca**: dois espaços de livro lado a lado (**You give** = o seu livro que foi pedido; **You get** = um botão tracejado "Choose a book" que abre a mesma tela de **View offered books**) e, entre eles, duas **setas curvas e vivas** (a de cima, **vermelha**, desce para a direita = o que você dá; a de baixo, **verde**, volta para a esquerda = o que você recebe; são SVG desenhados em `seta()` de `js/pedidos.js`; a de baixo é **exatamente a de cima girada meia volta** em torno do centro do quadro 44×16, e a coluna das setas tem a altura exata dos livros, então o par fica no centro deles, com o mesmo espaço dos dois lados). À direita ficam o primeiro nome de quem pediu, "offers N books in exchange" e os botões em pílula **Decline** e **View offered books (N)** (no celular ficam empilhados, o principal em cima). O botão abre uma tela (`#offered/<id>` em `pedidos.html`) com os livros oferecidos em caixas **iguais às de "Books for you"** (módulo compartilhado `js/cartao-livro.js`, usado também pela home). Tocar numa caixa abre os detalhes completos: páginas, gênero, idioma, editora, ano, estado do livro, a nota do dono e a **descrição** (se houver; editora, ano, idioma e descrição vêm do catálogo `livros`, buscados ao abrir). Embaixo de tudo, **Choose this book for the swap** abre uma confirmação ("You will give … and get … from Ana. The other requests for your book will be closed.") e, ao confirmar, chama `responder_convite` com o exemplar escolhido e a página vai para Ongoing com o chat aberto. Não há mais lista de livros com Accept no cartão. **Todos os botões de Requests e do chat são pílulas** (raio 999px: cartões, "Open chat", Swap done/Undo/Cancel swap, Send e os pop-ups), definidos no fim de `css/pedidos.css` e em `.dialogo__botoes button` de `css/livro.css`. Só aparecem os livros que ainda estão disponíveis na hora (`oferecidos` de `meus_convites`).
  - **Sent:** seus pedidos (`meus_pedidos`), com quantas pessoas receberam, quantas ainda não responderam e quantas recusaram. **Cancel request** encerra todos os convites pendentes. Quando alguém aceita, o pedido aparece como **Accepted**. No cartão de um pedido ainda aberto o desenho da troca aparece ao contrário: **You give** mostra "Waiting for N people to decide" (ninguém é nomeado, porque o site não revela a quem o pedido foi) e **You get** mostra a capa do livro que você pediu, com as mesmas setas.
- **Avisos na home e em My books:** pedido recebido, pedido aceito, troca concluída e troca cancelada aparecem com o link **See requests**.
- **Testado** no navegador, com 4 contas de teste no banco real (34 de 34): pedir, repetir o pedido, receber, recusar, aceitar, convite encerrado para quem ficou de fora, avisos, texto com HTML mostrado como texto e celular de 390 px.


## Telas da fase 3 (chat e conclusão)

- **Bloco Swaps** na página Requests: lista as suas trocas (em andamento primeiro), com o nome de quem está do outro lado, o que você dá e o que recebe, e o botão **Open chat** (ou **See chat**, se já terminou). Os cartões de convite aceito e de pedido aceito também levam ao chat.
- **Chat** (`troca.html?id=...`, `js/troca.js`, `css/troca.css`): só os dois lados da troca entram. Quem não é parte vê "This swap isn't available", e o banco recusa mensagem de estranho.
  - Mensagens só de texto (até 500 caracteres), mostradas como texto simples, nunca como HTML. Enter envia, Shift+Enter quebra a linha.
  - As mensagens novas chegam por consulta a cada 4 segundos enquanto a aba está visível. Não há conexão em tempo real, de propósito, para ficar simples. O estado (concluída ou cancelada pelo outro lado) é conferido a cada 12 segundos.
  - Um aviso lembra de não passar dados pessoais (endereço, telefone).
- **Swap done (os dois confirmam):** quem clica em **Swap done** (e confirma na janela) apenas registra a **sua** confirmação. A troca **continua em andamento** e o chat segue aberto. O chat mostra "You said the swap is done. Waiting for <nome> to confirm." e o botão vira **Undo**.
  - A outra pessoa vê no alto do chat "<nome> says the swap is done. Did you swap the books?", com **Yes, it's done** e **Not yet**, e recebe na home o aviso "…says the swap for “…” is done. Please confirm." com o link **Open chat**. **Not yet** só esconde a pergunta naquela aba (volta se a outra pessoa confirmar de novo).
  - Quando a segunda pessoa confirma, a troca vira **Done**, o chat fecha e **quem não deu a última confirmação** recebe o aviso de troca concluída. Os exemplares continuam indisponíveis.
  - **Undo** (`desfazer_confirmacao`) vale até a outra pessoa confirmar. Se a outra pessoa nunca responder, a troca fica em andamento (não fecha sozinha); dá para cancelar a qualquer hora.
  - Na página Requests, o cartão da troca mostra "waiting for <nome> to confirm" ou "<nome> says it's done, waiting for you".
- **Cancel swap:** qualquer um dos dois cancela, depois de uma confirmação. Os dois exemplares voltam a ficar disponíveis, o chat fecha e a outra pessoa recebe um aviso.
- Com a troca encerrada o histórico continua legível, mas não dá mais para escrever (o banco também recusa).
- **Testado** no navegador, com 3 contas de teste no banco real (45 de 45): chat entre os dois lados, mensagem chegando sozinha na outra tela, HTML mostrado como texto, estranho barrado, link inválido, concluir e cancelar (com "Go back" e Esc), livro voltando a ficar disponível, avisos e celular de 390 px.
- **Ainda falta (fase 4):** botão de denúncia, leitura pelos devs só de conversas denunciadas, e acabamentos.


## Fase 4: denúncia de conversa (só devs leem as denunciadas)

- **Denunciar:** no chat (`troca.html`), qualquer um dos dois lados pode usar **Report this chat**, mesmo com a troca encerrada. Escolhe o motivo (rude, pedir dados pessoais, spam, outro) e, se quiser, escreve até 300 caracteres. O botão passa a **Reported**. A outra pessoa **não é avisada**. Um aviso no chat diz que, se alguém denunciar, a equipe pode ler.
- **Limites no banco:** uma denúncia aberta por pessoa e por troca (repetir reaproveita a aberta) e no máximo 5 denúncias por pessoa por dia. Só quem faz parte da troca denuncia.
- **Devs:** na aba **Swaps** do painel (`dev.html#trocas`) aparecem os números das trocas e das denúncias, com uma bolinha de alerta se houver denúncia aberta, e o botão **View reports** (`dev-denuncias.html`).
  - A página lista as denúncias (abertas primeiro) com data, motivo, quem denunciou, com quem era a conversa (só primeiro nome) e quantas mensagens.
  - **View chat** abre a conversa daquela denúncia. Só dá para ler conversas denunciadas, e **cada leitura fica registrada** na tabela `denuncias_leituras` (qual dev, quando).
  - **Mark as resolved**, com uma nota opcional de até 300 caracteres, fecha a denúncia. Resolver uma já resolvida é recusado.
- **No banco** (`supabase/migrations/20261220000000_denuncias_troca.sql`): tabelas `denuncias_troca` e `denuncias_leituras` (RLS ligado, sem policy, sem privilégio para o site) e as funções `denunciar_troca`, `dev_resumo_trocas`, `dev_denuncias`, `dev_conversa_denunciada` e `dev_resolver_denuncia`. As de dev recusam quem não está em `devs` (erro 42501). `minhas_trocas()` agora também diz se **você** já denunciou.
- **Testado** no navegador, com 4 contas de teste no banco real (41 de 41): denunciar, Esc, contagens, reabrir depois de recarregar, estranho barrado, motivo e tamanho inválidos, aluno comum recusado nas 4 funções de dev e nas 2 tabelas, página dos devs, leitura da conversa (HTML como texto, quem é o denunciante), resolver e celular de 390 px.
- **Privacidade:** os devs só leem conversas denunciadas. Vale combinar com a escola quem pode ser dev e o que fazer com uma denúncia.
- **Ainda não existe:** bloquear uma pessoa, e avisar quem foi denunciado.


## Página Requests com 3 sub-abas (New · Ongoing · Past requests)

A aba **Requests** da aba lateral agora tem **3 sub-abas lado a lado**. Clicar numa sub-aba troca tudo o que está abaixo dela (sem recarregar a página). A sub-aba aberta fica no endereço: `pedidos.html#new`, `#ongoing`, `#ongoing/<id da troca>` (abre o chat daquela troca) e `#past`. Setas ←/→, Home e End trocam de sub-aba pelo teclado. O número ao lado de New e Ongoing é quantos itens há em cada uma.

- **New:** convites **recebidos que esperam resposta** (**View offered books** para escolher um livro, ou Decline) e, embaixo, os pedidos que **você enviou** e ainda estão abertos (Cancel request). Ao aceitar, a página vai sozinha para Ongoing com o chat da troca aberto.
- **Ongoing:** cada troca em andamento é um cartão (livros, "waiting for … to confirm"). **Open chat** abre o chat **dentro do cartão**; só um chat fica aberto por vez (cada chat aberto consulta o banco a cada 4 s). Dentro do chat continuam Swap done, Undo, Cancel swap e Report this chat. Quando a troca termina, depois de 2,5 s o cartão sai de Ongoing e (se foi concluída) aparece em Past requests.
- **Past requests:** trocas **concluídas**, só com os livros ("You got … / You gave …"), com quem e a data. Sem chat. **Trocas canceladas não aparecem** (nenhum livro foi trocado). Durante **7 dias** depois do fim ainda aparece **Report this chat**, porque o chat só é apagado depois disso.
- **Chat:** o código continua em `js/troca.js`, agora como `window.TROCA_CHAT` (abrir, fechar, denunciar). O painel do chat e as duas janelas (confirmar, denunciar) estão no `pedidos.html`. O `troca.html` virou só um redirecionamento para `pedidos.html#ongoing/<id>` (para links antigos).
- **Avisos** (`js/avisos.js`): pedido recebido → `#new`; troca aceita e pedido de confirmação → `#ongoing/<id>` (Open chat); troca concluída → `#past`; troca cancelada → `#ongoing`.

### Banco: migração `supabase/migrations/20261223000000_requests_sub_abas.sql`

**Atenção: escrita, mas AINDA NÃO APLICADA no Supabase.** Precisa ser rodada no SQL Editor (ou pelo conector do Supabase). Sem ela, o site funciona, mas Decline ainda marca "recusado" (a tela esconde do mesmo jeito) e nenhum chat é apagado.
1. **Decline apaga o convite** (e o aviso "pedido-de-troca" dele) em vez de marcar `recusado`. Um pedido vai para todos os donos: só o convite de quem recusou some. **Se não sobrar nenhum convite pendente, o pedido inteiro é apagado** (sem aviso para quem pediu; ele só some da lista Sent).
2. **Chat apagado 7 dias depois do fim da troca** (concluída ou cancelada), por `apagar_chats_antigos()`, agendada no `pg_cron` (`apagar-chats-antigos`, todo dia 06:30 UTC). **Trocas com denúncia nunca têm o chat apagado.** A função não pode ser chamada pelo site (só o agendamento).
3. Coluna nova `trocas.encerrada_em`, preenchida por um gatilho quando a troca sai de "combinando". `minhas_trocas()` devolve também `concluida_em`, `encerrada_em` e `tem_denuncia`.
4. **Só daqui para frente:** convites já recusados e trocas que terminaram **antes** da migração (sem `encerrada_em`) **não são apagados**. Apagar o que já existe exige um pedido explícito.

### Testado
- **Telas:** com dados simulados (jsdom, sem login nem navegador de verdade): troca de sub-abas por clique e setas, endereço `#…`, link direto para um chat, chat abrindo dentro do cartão e fechando, enviar mensagem, concluir e o cartão indo para Past, denunciar pela Past, Decline sumindo da New, canceladas fora de Past, texto com HTML mostrado como texto.
- **Banco:** todas as migrações rodadas num Postgres 16 local (com `auth` e `cron` imitados), com 4 contas de teste: Decline apaga convite e aviso, último Decline apaga o pedido e as ofertas, aceitar/conversar/concluir, `encerrada_em` preenchido, limpeza não apaga antes de 7 dias, apaga depois, não apaga conversa denunciada, e o site não consegue chamar a limpeza.
- **Não testado:** no Supabase de verdade, no site publicado com contas reais, e a aparência no celular.

## Doações (sem aceitar nem recusar)

Regra do projeto: **quem tem um livro para doar não pode negar o pedido**. Por isso a doação não tem convite nem
Escolher um livro (Choose this book for the swap): a conversa abre na hora.

- **Pedir:** na home, nos detalhes de um exemplar com oferta **Donate**, aparece **Request this book**. Com **Either** aparecem os dois
  botões, **Request a swap** e **Request as a donation**. Uma janela explica que o dono não pode dizer não e que o exemplar fica reservado.
  Ao confirmar (`pedir_doacao(exemplar)`), a pessoa vai direto para o chat (**Requests → Ongoing**, `pedidos.html#ongoing/<id>`).
- **O que o banco faz:** trava o exemplar, marca `disponivel = false` (**reserva**), cria o pedido já como `atendido` com `tipo = 'doacao'`, o convite já
  como `aceito` e a troca sem exemplar do solicitante, e avisa o doador (`doacao-pedida`, com link **Open chat**).
- **Dois pedidos para o mesmo exemplar:** só o primeiro vence. O outro recebe `exemplar-indisponivel`.
- **Limites:** no máximo **3 doações em andamento** por pessoa (`limite-de-doacoes`). Pedir de novo o mesmo livro enquanto a doação está em andamento
  devolve a mesma conversa (`ja_existia`).
- **Não pode:** pedir o próprio exemplar, ou um exemplar que só está para troca.
- **Chat, confirmação dos dois, cancelar e denunciar:** iguais aos da troca, com textos próprios ("Donation done", "Cancel donation",
  "Did you hand over the book?"). **Cancelar** (qualquer um dos dois) devolve o exemplar às ofertas.
- **Avisos:** `doacao-pedida`, `doacao-confirmar`, `doacao-concluida`, `doacao-cancelada` (sem a palavra "swap").
- **Onde aparece:** em **Requests → Ongoing** (cartão "Donation with …", chat dentro do cartão) e, depois de concluída, em **Past requests** ("You got …" / "You gave …"). Não aparece em **New**, porque não há nada a responder (`meus_convites` e `meus_pedidos` listam só pedidos do tipo `troca`).
- **Banco:** migrações `20261223100000_doacoes.sql`, `20261223100100_doacoes_fora_de_requests.sql` e `20261224000000_minhas_trocas_com_tipo.sql` (esta última deve rodar DEPOIS da `20261223000000_requests_sub_abas.sql`, porque junta os campos dela com o `tipo`). `pedidos_troca` ganhou `tipo` (`troca` | `doacao`);
  `concluir_troca`, `desfazer_confirmacao`, `cancelar_troca` e `minhas_trocas` (que agora devolve `tipo`) conhecem os dois tipos.
- **Painel dos devs:** a aba "Swaps and donations" conta trocas e doações separadas. Na planilha de contas, **Swaps** = trocas concluídas de que a pessoa
  participou e **Donations** = doações concluídas que ela **fez** (como doadora). Quem recebeu não ganha ponto.
- **Depois de concluída:** nada muda de dono no banco (como na troca). Quem recebeu cadastra o livro em **Add a book** se quiser.
