# Como trazer de volta o programa Brasileiro

Por enquanto o site tem **só o programa Internacional**. A pergunta "Qual é o seu programa?" saiu
da tela de informações, e o site salva **Internacional** sozinho. Nada foi apagado: a coluna
`programa` continua no banco, pronta para novos programas.

## Onde está guardado o "antes"
A branch **`guardado-programa-brasileiro`** tem o site exatamente como era antes (commit `4c6e30a`),
com a pergunta e as duas opções. Para ver o que mudou:
`git diff guardado-programa-brasileiro main`.

## O que foi desligado (e onde)
| Onde | O que mudou | Como voltar |
|---|---|---|
| `informacoes.html` | A pergunta do programa está em comentário (`BRASILEIRO-DESLIGADO`) | Descomentar o bloco |
| `js/auth.js` | `PROGRAMA_UNICO = "Internacional"` faz o site salvar esse valor sozinho | Trocar por `null` |
| Banco (Supabase) | Migração `20261212000300_so_programa_internacional.sql`: o servidor só aceita `Internacional` | Nova migração com o SQL de "COMO ERA ANTES", no fim do arquivo |
| `js/dev-atalhos.js` | Atalho de teste preenche `Internacional` | Nada a fazer (só vale com `MODO_DEV`) |
| Painel dos devs | A lista "Por programa" continua e só mostra o Internacional | Nada a fazer |

## Passo a passo
1. **Banco primeiro:** nova migração aceitando `('Brasileiro', 'Internacional')`.
2. **Site:** em `js/auth.js`, `PROGRAMA_UNICO = null`. Em `informacoes.html`, descomente o bloco
   e troque `choices-2-colunas` por `choices choices--2` (o nome foi trocado de propósito dentro do
   comentário, para o estilo não ficar aplicado por engano).
3. **Quem já tem conta** ficou com `Internacional`. Se alguém for do Brasileiro, essa pessoa precisa
   ter o programa corrigido (hoje não existe tela para editar o perfil depois de pronto).
4. **Teste:** cadastro de um aluno do Brasileiro e conferência no painel dos devs.
