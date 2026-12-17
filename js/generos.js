/* Troca-Livros: lista FIXA de gêneros e de idiomas, usada por Add a book, My books, busca e painel dos devs.
   Os códigos (id) são os mesmos que o banco aceita (tabela livros: colunas generos e idioma).
   Para acrescentar um gênero: ele também precisa entrar na regra (check) da coluna no banco. */
(function () {
  "use strict";

  var GENEROS = [
    ["fiction", "Fiction"],
    ["fantasy", "Fantasy"],
    ["science-fiction", "Science fiction"],
    ["mystery-thriller", "Mystery & thriller"],
    ["romance", "Romance"],
    ["horror", "Horror"],
    ["adventure", "Adventure"],
    ["young-adult", "Young adult"],
    ["classics", "Classics"],
    ["non-fiction", "Non-fiction"],
    ["biography", "Biography"],
    ["history", "History"],
    ["science", "Science"],
    ["textbook", "Textbook / study"],
    ["comics-manga", "Comics & manga"]
  ];

  var IDIOMAS = [
    ["pt", "Portuguese"],
    ["en", "English"],
    ["es", "Spanish"],
    ["fr", "French"],
    ["de", "German"],
    ["it", "Italian"],
    ["other", "Other"]
  ];

  function montar(pares) {
    var nomes = {};
    var lista = pares.map(function (p) {
      nomes[p[0]] = p[1];
      return { id: p[0], nome: p[1] };
    });
    return {
      lista: lista,
      nome: function (id) { return Object.prototype.hasOwnProperty.call(nomes, id) ? nomes[id] : ""; }
    };
  }

  window.TROCA_GENEROS = montar(GENEROS);
  window.TROCA_IDIOMAS = montar(IDIOMAS);
})();
