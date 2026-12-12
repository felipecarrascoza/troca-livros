# Como trazer de volta os professores e o período Noturno

Por enquanto o site é **só para alunos** (Middle School e High School) e **sem o período
Noturno**, para testar tudo com um grupo pequeno. Nada foi apagado: o código de professor
continua no repositório, só desligado.

> **Status:** o site já está com professor e Noturno desligados, mas a migração do banco
> **ainda não foi aplicada** (existem 1 conta de professor e 1 aluno do Noturno no banco).
> Enquanto isso, o servidor ainda aceita os dois.

## Onde está guardado o "antes"

A branch **`guardado-professores-e-noturno`** tem o site exatamente como era antes
(commit `9388984`), com professor e Noturno funcionando.

Para ver: no GitHub, abra o seletor de branches (onde está escrito `main`) e escolha
`guardado-professores-e-noturno`. Para comparar com o que mudou:
`git diff guardado-professores-e-noturno main`.

## O que foi desligado (e onde)

| Onde | O que mudou | Como voltar |
|---|---|---|
| `js/auth.js` | `PROFESSORES_ATIVOS = false`: o site recusa e-mail `@santanna.g12.br` | Trocar para `true` |
| `cadastro.html` | Dica do e-mail fala só de alunos (o texto antigo está num comentário `PROFESSORES-DESLIGADOS`) | Trocar de volta pelo texto do comentário |
| `informacoes.html` | Opção **Noturno** em comentário (`NOTURNO-DESLIGADO`) e grade de 2 colunas | Descomentar a linha e tirar o `choices--2` |
| Banco (Supabase) | Migração `20261212000000_so_alunos_sem_noturno.sql`: o servidor só aceita `@alunos.g12.br` e o período Noturno não é aceito | Rodar o SQL "COMO ERA ANTES" que está no fim do arquivo da migração, como **uma nova migração** |
| `professor-dias.html`, `professor-horarios.html`, tabela `horarios_professor` | **Não mudaram.** Continuam lá, só sem caminho até elas | — |

## Passo a passo para religar os professores

1. **Banco primeiro.** Crie uma nova migração com o SQL de "COMO ERA ANTES" (volta a aceitar
   `@santanna.g12.br`) e aplique.
2. **Site.** Em `js/auth.js`, troque `PROFESSORES_ATIVOS = false` por `true`. Restaure o texto
   da dica em `cadastro.html`.
3. **Teste:** crie uma conta de professor, preencha nome, dias e horários, saia e entre de novo.
4. **Antes de abrir para professores**, combine com a escola quais dados de horário podem
   ser guardados e **quem pode ver** (hoje só o próprio professor vê).

## Passo a passo para religar o Noturno

1. Banco: nova migração trocando a regra do período para `('Diurno', 'Integral', 'Noturno')`.
2. `informacoes.html`: descomente a linha do Noturno e tire o `choices--2`.
3. Teste: cadastro de um aluno do Noturno.
