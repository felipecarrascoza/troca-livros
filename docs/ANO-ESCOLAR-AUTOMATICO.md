# Nomes dos anos em inglês e mudança automática de ano

## Nomes dos anos (programa Internacional)
Na tela de informações o aluno escolhe, e o banco guarda:

| Guardado no banco | Aparece na tela | Antes (português) |
|---|---|---|
| `Sixth grade` | Sixth grade (Middle School) | 6º ano (Fundamental) |
| `Seventh grade` | Seventh grade (Middle School) | 7º ano (Fundamental) |
| `Eighth grade` | Eighth grade (Middle School) | 8º ano (Fundamental) |
| `Ninth grade` | Ninth grade (High School) | 9º ano (Fundamental) |
| `Tenth grade` | Tenth grade (High School) | 1º ano (Ensino Médio) |
| `Eleventh grade` | Eleventh grade (High School) | 2º ano (Ensino Médio) |
| `Twelfth grade` | Twelfth grade (High School) | 3º ano (Ensino Médio) |
| `Graduated` | (não é uma opção na tela) | (formado, definido pelo sistema) |

A correspondência segue o sistema americano (6th a 12th). Se a escola usar outra, é só ajustar a tabela
acima e a migração. Quem já tinha conta foi convertido pela tabela.

## Mudança automática de ano
Regra: **o ano letivo do Internacional começa em agosto**. Quem escreve "Tenth grade" em janeiro de
2027 continua no 10th até julho de 2027, e **vira "Eleventh grade" em 1º de agosto de 2027**.
Quem termina o "Twelfth grade" vira **"Graduated"** (formado). A conta continua existindo.

Como funciona (tudo no servidor, a data é a do servidor, não a do navegador):
- Cada perfil guarda o `ano_letivo` em que o ano foi informado (o ano em que o ano letivo começou:
  agosto/2026 a julho/2027 é o "2026"). O servidor anota isso sozinho quando o aluno escolhe o ano.
- A tabela `calendario_programas` diz o mês em que o ano letivo de cada programa começa.
  Hoje: `Internacional = 8`.
- Todo dia às **03h (Brasília)** o agendamento `promover-anos-escolares` chama `promover_anos()`.
  Quem ficou para trás sobe o número de anos que faltar (se ninguém rodou por meses, ele recupera).
  Rodar duas vezes no mesmo dia não muda nada.
- A aba de devs tem uma checagem "Promoção automática de ano escolar está agendada".

## Quando o programa Brasileiro voltar (ano letivo começa em fevereiro)
1. Nova migração: `insert into public.calendario_programas values ('Brasileiro', 2);`
2. Religar a pergunta do programa (veja `docs/RESTAURAR-PROGRAMA-BRASILEIRO.md`).
3. Os nomes dos anos do Brasileiro (6º ano... 3º do Ensino Médio) precisam entrar na regra de
   `perfis_ano_check` e na lista `anos` de `promover_anos()`. Hoje a lista é só do Internacional.

## Como testar sem esperar agosto
`promover_anos` aceita uma data de mentira: `select public.promover_anos('2027-08-01');`
(rode dentro de uma transação que você desfaz, para não mudar ninguém de verdade).

## Cuidados
- O ano **só muda sozinho para cima**. Quem repetiu de ano ou escolheu errado precisa que um dev
  corrija no banco (hoje não existe tela de editar perfil depois de pronto).
- Quando alguém vira "Graduated", ele aparece como grupo no painel dos devs.
