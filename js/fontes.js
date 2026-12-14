/* ==========================================================
   Página fontes.html: lista de onde vieram os dados de um livro.

   Recebe pela barra de endereço só: isbn (13 números), title (texto), s (ids das fontes) e, para cada
   fonte, os campos que ela deu. Tudo é conferido: o ISBN precisa ser válido e só os ids de js/fontes-dos-livros.js
   viram links. O texto entra na tela como TEXTO, nunca como HTML.
   ========================================================== */
(function () {
  "use strict";

  var F = window.FONTES_DOS_LIVROS;
  var p = new URLSearchParams(window.location.search);
  var isbn = (p.get("isbn") || "").replace(/[^0-9]/g, "");
  var ids = (p.get("s") || "").split(",").filter(function (id) { return Object.prototype.hasOwnProperty.call(F.FONTES, id); });

  var painel = document.getElementById("fontes-painel");
  var vazio = document.getElementById("fontes-vazio");

  // sem ISBN válido ou sem fontes conhecidas: não há o que mostrar
  var vistos = {};
  ids = ids.filter(function (id) { if (vistos[id]) return false; vistos[id] = true; return true; });
  if (!F.isbn13Valido(isbn) || !ids.length) {
    vazio.hidden = false;
    return;
  }

  document.getElementById("fontes-titulo").textContent = (p.get("title") || "This book").slice(0, 200);
  document.getElementById("fontes-isbn").textContent = isbn;

  var lista = document.getElementById("fontes-lista");
  ids.forEach(function (id) {
    var fonte = F.FONTES[id];
    var campos = (p.get(id) || "").split(",").filter(function (c) { return Object.prototype.hasOwnProperty.call(F.CAMPOS, c); });

    var li = document.createElement("li");
    li.className = "fontes-item";

    var nome = document.createElement("h2");
    nome.className = "fontes-item__nome";
    nome.textContent = fonte.nome;
    li.appendChild(nome);

    var nota = document.createElement("p");
    nota.className = "fontes-item__nota";
    nota.textContent = fonte.nota;
    li.appendChild(nota);

    var deu = document.createElement("p");
    deu.className = "fontes-item__deu";
    deu.textContent = campos.length
      ? "Gave us: " + campos.map(function (c) { return F.CAMPOS[c]; }).join(", ") + "."
      : "Helped find this book.";
    li.appendChild(deu);

    var a = document.createElement("a");
    a.className = "fontes-item__link";
    a.href = fonte.url(isbn);
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Open on " + fonte.nome + (fonte.paginaParaPessoas === false ? " (raw data)" : "") + " \u2197";
    li.appendChild(a);

    lista.appendChild(li);
  });
  painel.hidden = false;
})();
