# Versão dos arquivos (cache do navegador)

**O problema:** o navegador guarda cópias de `js/*.js` e `css/*.css`. Depois de uma atualização do site, quem já tinha
visitado pode continuar vendo o arquivo **antigo** por um tempo (já aconteceu: a aba lateral continuou mostrando
"My books" como "Soon" depois de a página existir).

**A solução:** cada script e estilo local tem um número de versão no endereço, por exemplo `js/shell.js?v=202612161400`.
Quando o número muda, o navegador entende que é um arquivo novo e baixa de novo.

## Antes de enviar uma atualização ao GitHub
```
python3 tools/atualizar-versao.py
```
Ele troca o número em todas as páginas `.html` da raiz (usa a data e a hora de agora). Também aceita um nome:
`python3 tools/atualizar-versao.py minha-versao`. Pode rodar quantas vezes quiser.

- Não mexe em `js/vendor` (a versão já está no nome do arquivo) nem em endereços de fora (fontes, capas).
- **Páginas novas:** escreva os `<script src="js/...">` e `<link href="css/...">` normalmente e rode o comando; ele acrescenta o `?v=`.

## Limite
O próprio arquivo `.html` também pode ficar guardado alguns minutos (o GitHub Pages costuma guardar por cerca de 10).
Enquanto a página antiga estiver guardada, ela ainda aponta para os arquivos de versão antiga. Depois disso, tudo se
atualiza sozinho, sem precisar de Ctrl + F5. Se quiser ver na hora, use Ctrl + F5 uma vez.
