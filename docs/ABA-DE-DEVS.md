# Aba de devs (Fase 1)

A página **`dev.html`** (o painel está em **inglês**, o resto deste documento em português) é o painel dos desenvolvedores: mostra **números e resultados de
checagens**, para testar e acompanhar o site. **Exceção:** a tela de contas (`dev-contas.html`, abaixo) mostra o **primeiro nome e a grade** de cada aluno, só para devs.

Ela **não tem link** em nenhuma outra página (é só abrir `.../dev.html`). Isso não é segurança:
quem protege é o banco.

## O que ela mostra
O painel tem **4 abas no topo** (Servidor, Checagens, Contas, Livros). A aba aberta fica no endereço
(por exemplo `dev.html#contas`), então atualizar a página ou mandar o link mantém a aba. As checagens
rodam sozinhas quando o painel abre, e uma **bolinha vermelha com "!"** aparece na aba Checagens se
alguma falhar. Dá para trocar de aba com as setas do teclado.

### Tela das contas (`dev-contas.html`)
Na aba **Accounts**, o quadrado "student accounts" tem um botão **View accounts** ao lado do número. Ele abre uma
**planilha** com uma linha por conta de aluno (devs ficam de fora, como nas contagens):

| Coluna | O que é |
|---|---|
| First name | só o primeiro nome (sem sobrenome); "—" se a pessoa não terminou o cadastro |
| Grade | o ano escolar do perfil (Sixth grade ... Graduated) |
| Books | quantos exemplares a pessoa cadastrou |
| Swaps / Donations | **Swaps:** trocas concluídas de que a pessoa participou. **Donations:** doações concluídas que ela **fez** como doadora (quem recebeu não conta) |

- **Filter** (botão no topo): escolher uma **grade** (ou "All grades") e a ordem: **A–Z** (padrão, sem ligar para
  maiúsculas), **doações crescente** ou **decrescente** (empate desempata A–Z). **Reset** volta ao padrão. Tudo é feito
  no navegador, com os dados que já chegaram; mudar filtro ou ordem não faz nada piscar.
- **Número de livros:** a planilha mostra só o número. Com o **mouse parado em cima por 1 segundo**, sobe uma
  telinha acima do número com o total e o botão **View books**; ela some ao tirar o mouse (com 0,25 s de folga para
  ir até ela). **No celular e no teclado** não existe "mouse em cima": tocar ou apertar Enter no número abre a telinha
  na hora (e o foco vai para "View books"); Esc fecha. Quem tem 0 livros mostra só o "0", sem telinha.
- **View books** abre uma janela com os livros que **aquela pessoa** cadastrou: título, autor, oferta (Swap, Donate,
  Either), se está disponível e a data, do mais novo para o mais antigo. Se a pessoa cadastrar mais um livro com a
  janela aberta, a lista se atualiza sozinha.
- **A planilha também se atualiza a cada 30 s**, do mesmo jeito do painel (só troca o que mudou, no mesmo lugar, com
  pisca suave; a telinha e a janela abertas continuam abertas).
- **No banco:** `dev_contas()` (a lista) e `dev_livros_da_conta(uuid)` (os livros de uma pessoa), em
  `supabase/migrations/20261216000000_dev_contas.sql`. As duas recusam (erro 42501) quem não é dev e **não devolvem
  e-mail nem sobrenome**. Cada linha leva um **código interno da conta** (não aparece na tela), só para pedir os livros dela.
- **Trocas e doações** já são contadas por `dev_contas()` (migração `20261223000000_doacoes.sql`). A aba **Swaps and donations** do painel mostra em andamento, concluídas e canceladas de cada tipo.

### Atualização automática dos números
Não há mais botão "Refresh numbers". Com o painel aberto, **a cada 30 segundos** o site pergunta ao banco os
números de novo (`dev_resumo()`), e a tela é tratada assim:
- **Nada mudou:** a tela **não é tocada**. Só a linha pequena "Last check: hora" no fim avança.
- **Algo mudou:** só o número que mudou é trocado, **no mesmo lugar** (sem apagar e redesenhar, sem voltar para
  "Loading..."), e a linha ou o quadrado **pisca de leve** em verde-claro por ~1,6 s. Grupos novos entram, os que sumiram saem.
- **Tempos do servidor** (aba Servidor) mudam um pouco a cada medida, então trocam **em silêncio**, sem piscar;
  só um problema de verdade (login fora do ar, biblioteca sem carregar) pisca.
- **Falha de rede:** o painel continua com os números antigos e a linha de baixo diz "Couldn't update just now. Still showing
  the numbers from ..." e tenta de novo em 30 s. Não aparece erro grande.
- **Aba do navegador escondida:** não consulta (não gasta chamadas); ao voltar, atualiza na hora se já passou 30 s.
- **Perdeu o acesso de dev:** mostra "Restricted access" e para de consultar.
- **Quem usa "reduzir movimento"** no aparelho não vê o pisca (os números trocam igual).
- **As checagens automáticas (aba Checagens) não rodam a cada 30 s:** rodam ao abrir o painel e pelo botão "Run checks again".
- O intervalo (`INTERVALO_MS`) e a lógica ficam no início de `js/dev.js`; o pisca (`.dev__mudou`) em `css/dev.css`.

- **Servidor:** se o login responde e quanto o banco demora. Links para os logs e alertas do Supabase.
- **Checagens automáticas (9):** o servidor testa as próprias regras (RLS ligada, ninguém sem login
  acessa tabela, e-mail de aluno aceito (com ou sem ponto, ex.: `teste@alunos.g12.br`), e-mail de professor/gmail recusados,
  Noturno recusado, lista de devs fechada...). Os testes de cadastro são **feitos e desfeitos**.
- **Contas:** quantas, quantas terminaram o perfil, cadastros por dia (14 dias), por ano, programa e período.
- **Livros:** livros, exemplares, de onde vieram os dados (BrasilAPI, Open Library, Google Books,
  manual) e exemplares por tipo de oferta.

## Ir e voltar entre o site normal e o painel
Os devs usam **contas de aluno normais** (`nome.sobrenome@alunos.g12.br` ou `nome@alunos.g12.br`), para também trocar livros.
- **Site normal → painel:** quem é dev vê um botão **"Painel dos devs →"** no canto inferior esquerdo
  (páginas: início, login, informações e cadastrar livro). Quem **não** é dev não vê nada.
  Código: `js/atalho-painel-devs.js`. Ele pergunta ao servidor "eu sou dev?" (`sou_dev()`) e só
  mostra o botão se a resposta for sim. Sem login guardado no navegador, não faz nenhuma chamada.
- **Painel → site normal:** o botão **"← Ir para o site normal"** no topo do painel.
- Esconder o botão **não é segurança**: quem decide é o banco (`dev_resumo()` e `dev_checagens()`
  recusam quem não é dev).
- As **contas de dev não entram nas contagens de alunos** do painel (ficam de fora de "contas",
  cadastros por dia, ano, programa e período). Os livros dos devs contam normalmente.

## Regras de privacidade (não mudar sem conversar)
1. **Poucos dados pessoais:** nada de e-mail, sobrenome, senha, token, IP ou horário de ninguém. **Única exceção:** a tela de contas mostra o **primeiro nome, a grade e os títulos dos livros** de cada aluno, só para devs (combinar com a escola).
2. **Os grupos mostram o número exato de contas** (ano, programa e período), mesmo quando são poucas. Antes, grupos
   com menos de 5 alunos apareciam como "few", sem o número, para ninguém ser identificado. Isso foi desligado a pedido
   dos devs (migração `20261217000000_dev_resumo_numeros_exatos.sql`): o painel só abre para devs, e a tela de contas já
   mostra primeiro nome e grade de cada aluno. Para voltar a esconder, é só trazer de volta o `case when n < 5 then null else n end`
   e o campo `'poucos'` em `dev_resumo()` (ver a migração `20261212000400_...`) e o texto "few" em `js/dev.js`.
3. **Quem pode ver é decidido no servidor.** As funções `dev_resumo()`, `dev_checagens()`, `dev_contas()` e `dev_livros_da_conta()`
   recusam (erro 42501) quem não está na tabela `devs`. Quem não fez login nem chega a chamá-las.
4. A tabela `devs` **não é legível nem alterável pela API**. Só o painel do Supabase (SQL).
5. Sem rastreadores de terceiros (Google Analytics etc.).

## Avisos do Supabase que são de propósito
O verificador de segurança do Supabase mostra 3 avisos por causa da aba de devs. Todos são escolhas:
- **`devs` com RLS e sem políticas** (nível INFO): é o que impede a API de ler ou alterar a lista.
- **`dev_resumo()` e `dev_checagens()` chamáveis por quem fez login** (nível WARN): elas usam
  `SECURITY DEFINER` para somar dados de todos, e **a primeira coisa que fazem é recusar quem
  não é dev**. Foi testado: sem login e login comum levam erro, só dev recebe resposta.
- **Proteção contra senhas vazadas desligada**: é uma opção do painel do Supabase (Authentication),
  que pode exigir plano pago. Não tem relação com a aba de devs.

## Como adicionar ou tirar um dev
No Supabase, **SQL Editor** (ou peça para o Claude):
```sql
-- adicionar (a pessoa precisa já ter conta no site, e ser mesmo dona dela:
-- o e-mail não é confirmado na demonstração, então confirme com a pessoa antes)
insert into public.devs (user_id)
select id from auth.users where email = 'nome.sobrenome@alunos.g12.br';

-- tirar
delete from public.devs
where user_id = (select id from auth.users where email = 'nome.sobrenome@alunos.g12.br');
```

## Onde está cada coisa
| O quê | Onde |
|---|---|
| Página, estilo e código | `dev.html`, `css/dev.css`, `js/dev.js` |
| Tela de contas (planilha) | `dev-contas.html`, `css/dev-contas.css`, `js/dev-contas.js` |
| Banco (`dev_contas()`, `dev_livros_da_conta()`) | `supabase/migrations/20261216000000_dev_contas.sql` |
| Banco (tabela `devs`, funções, checagens) | `supabase/migrations/20261212000100_aba_de_devs_fase1.sql` |
| Banco (`sou_dev()`, contas de dev fora das contagens) | `supabase/migrations/20261212000200_dev_atalho_e_contagem.sql` |
| Botão no site normal | `js/atalho-painel-devs.js` e o bloco `.atalho-painel-devs` em `css/style.css` |

## Próximas fases (ainda NÃO feitas)
- **Fase 2:** registrar erros de JavaScript e eventos (`cadastro_ok`, `login_falhou`...) **sem
  identidade** (sem usuário, e-mail ou IP), apagados depois de 30 dias.
- **Fase 3:** aviso por e-mail quando os erros subirem.
- Ligar **verificação em duas etapas** nas contas de dev.
- Antes do lançamento: avisar a escola e os responsáveis sobre o monitoramento e escrever na página
  de privacidade o que é medido.

## Livros do catálogo (`dev-livros.html`)

Na aba **Books** do painel, o botão **View books** abre uma planilha com **todos** os livros do catálogo: título, autor, gêneros, idioma, páginas e quantos exemplares existem. Dá para filtrar por título, autor ou ISBN.

- **Edit** abre uma janela para mudar título, autor, editora, ano, páginas, idioma, até 2 gêneros, endereço da capa e descrição. O botão só envia o que está na janela; nada é gravado até clicar em **Save changes**.
- **Aviso ao dono:** se o livro foi cadastrado por outra pessoa e algo mudou, ela recebe um aviso ("A developer updated the details of ...") na home e em My books. Se o próprio dev for quem cadastrou o livro, ou nada mudou, não há aviso.
- **Quem manda é o banco:** `dev_livros()` e `dev_editar_livro()` recusam (erro 42501) quem não está na tabela `devs`. A página só mostra o que o banco devolve.
- **Privacidade:** devs veem e podem alterar os livros de todos. Vale combinar isso com a escola.


## Aba Swaps e denúncias (`dev.html#trocas`, `dev-denuncias.html`)

- A aba **Swaps** mostra: trocas em andamento, concluídas, canceladas, pedidos abertos e denúncias abertas (com o botão **View reports**). Os números vêm de `dev_resumo_trocas()` e atualizam junto com os outros, a cada 30 segundos. Uma bolinha de alerta aparece na aba quando há denúncia aberta.
- `dev-denuncias.html` lista as denúncias e deixa o dev ler a conversa denunciada e marcá-la como resolvida. Cada leitura fica registrada em `denuncias_leituras`. Detalhes em `docs/TROCAS.md` (fase 4).
