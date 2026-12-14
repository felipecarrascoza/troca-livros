/* ==========================================================
   Fontes de onde vêm os dados dos livros e o endereço da página de cada uma.
   Usado por js/livros.js (o link "See sources") e por js/fontes.js (a página fontes.html).

   Os endereços são montados AQUI, a partir de um ISBN-13 validado. Nada que vem de fora (texto de
   outra pessoa, endereço digitado) vira endereço de link: assim não dá para usar a página de fontes
   para mandar alguém para um site falso.

   Para ACRESCENTAR uma fonte: ponha uma linha em FONTES (e use o mesmo id na função consultar-isbn).
   ========================================================== */
(function () {
  "use strict";

  var FONTES = {
    "brasilapi": {
      nome: "BrasilAPI",
      nota: "Brazilian book data. Its own page is only a raw technical record (not a regular web page).",
      // sem página "de verdade" para pessoas: o endereço dela mostra só o registro técnico (JSON).
      // Por isso, mesmo sendo a única fonte, o "See sources" abre a nossa página de fontes, e não ela.
      paginaParaPessoas: false,
      url: function (isbn) { return "https://brasilapi.com.br/api/isbn/v1/" + isbn; }
    },
    "open-library": {
      nome: "Open Library",
      nota: "Free, community-made library catalog (also the covers).",
      url: function (isbn) { return "https://openlibrary.org/isbn/" + isbn; }
    },
    "google-books": {
      nome: "Google Books",
      nota: "Google's book search.",
      url: function (isbn) { return "https://books.google.com/books?vid=ISBN" + isbn; }
    }
  };

  var CAMPOS = {
    titulo: "title", autores: "author", editora: "publisher", ano: "year",
    paginas: "pages", capa: "cover", descricao: "description"
  };

  function isbn13Valido(s) {
    if (!/^97[89]\d{10}$/.test(s)) return false;
    var soma = 0;
    for (var i = 0; i < 12; i++) soma += Number(s.charAt(i)) * (i % 2 === 0 ? 1 : 3);
    return (10 - (soma % 10)) % 10 === Number(s.charAt(12));
  }

  // "open-library-capa-isbn" (a reserva da capa) é o mesmo site que "open-library"
  function idDaFonte(id) {
    return id === "open-library-capa-isbn" ? "open-library" : id;
  }

  // Lista as fontes (sem repetir) que ajudaram, na ordem em que aparecem, com os campos de cada uma.
  //   fontes: ["brasilapi", ...]   origem: { titulo: "brasilapi", capa: "open-library-capa-isbn", ... }
  // Devolve [{ id: "brasilapi", campos: ["titulo", "autores"] }, ...]
  function listarFontes(fontes, origem) {
    var lista = [];
    function pegar(id) {
      id = idDaFonte(id);
      if (!FONTES[id]) return null;
      for (var i = 0; i < lista.length; i++) if (lista[i].id === id) return lista[i];
      var nova = { id: id, campos: [] };
      lista.push(nova);
      return nova;
    }
    (fontes || []).forEach(function (id) { pegar(id); });
    Object.keys(origem || {}).forEach(function (campo) {
      if (!CAMPOS[campo]) return;
      var f = pegar(origem[campo]);
      if (f && f.campos.indexOf(campo) < 0) f.campos.push(campo);
    });
    return lista;
  }

  // Endereço do link "See sources": 1 fonte COM página para pessoas -> a página da própria fonte;
  // 2 ou mais fontes, ou uma fonte sem página para pessoas (BrasilAPI) -> fontes.html
  function enderecoDasFontes(isbn13, lista, titulo) {
    if (!isbn13Valido(isbn13) || !lista.length) return null;
    if (lista.length === 1 && FONTES[lista[0].id].paginaParaPessoas !== false) {
      return { href: FONTES[lista[0].id].url(isbn13), direto: true };
    }
    var p = new URLSearchParams();
    p.set("isbn", isbn13);
    if (titulo) p.set("title", String(titulo).slice(0, 200));
    p.set("s", lista.map(function (f) { return f.id; }).join(","));
    lista.forEach(function (f) { if (f.campos.length) p.set(f.id, f.campos.join(",")); });
    return { href: "fontes.html?" + p.toString(), direto: false };
  }

  window.FONTES_DOS_LIVROS = {
    FONTES: FONTES,
    CAMPOS: CAMPOS,
    isbn13Valido: isbn13Valido,
    listarFontes: listarFontes,
    enderecoDasFontes: enderecoDasFontes
  };
})();
