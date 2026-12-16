#!/usr/bin/env python3
"""Põe (ou troca) um número de versão nos scripts e estilos do site.

Para quê: o navegador guarda cópias de js/*.js e css/*.css. Depois de uma
atualização do site, quem já tinha visitado pode continuar vendo o arquivo
ANTIGO por um tempo (por exemplo, a aba lateral ainda com "Soon"). Com um
número de versão no endereço (js/shell.js?v=202612161430) o navegador entende
que é um arquivo novo e baixa de novo.

Como usar (na pasta do site, ANTES de enviar uma atualização ao GitHub):
    python3 tools/atualizar-versao.py            # usa a data e hora de agora
    python3 tools/atualizar-versao.py minha-versao

O que mexe: só as páginas .html da raiz, só os arquivos locais js/ e css/.
Não mexe em js/vendor (a versão já está no nome do arquivo) nem em endereços
de fora (fontes, capas). Pode rodar quantas vezes quiser: ele só troca o número.
"""
import datetime
import pathlib
import re
import sys

RAIZ = pathlib.Path(__file__).resolve().parent.parent
# src="js/arquivo.js" ou href="css/arquivo.css", com ou sem ?v=... já existente
PADRAO = re.compile(r'((?:src|href)="(?:js|css)/(?!vendor/)[^"?#]+\.(?:js|css))(?:\?v=[^"]*)?"')


def main():
    versao = sys.argv[1] if len(sys.argv) > 1 else datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%d%H%M")
    if not re.fullmatch(r"[A-Za-z0-9._-]+", versao):
        sys.exit("A versão só pode ter letras, números, ponto, hífen e sublinhado.")
    total = 0
    for pagina in sorted(RAIZ.glob("*.html")):
        texto = pagina.read_text(encoding="utf-8")
        novo, n = PADRAO.subn(lambda m: m.group(1) + "?v=" + versao + '"', texto)
        if novo != texto:
            pagina.write_text(novo, encoding="utf-8")
        total += n
        print(f"{pagina.name}: {n} referências")
    print(f"Pronto: versão {versao} em {total} referências.")


if __name__ == "__main__":
    main()
