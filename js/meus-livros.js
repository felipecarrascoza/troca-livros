/* ==========================================================
   Tela "My books" (meus-livros.html): lista os exemplares da pessoa.

   - Só lê. Consulta a tabela exemplares filtrando pelo dono (o banco também
     só mostraria os dela de outras formas, mas aqui filtramos de propósito:
     a política atual deixa quem está logado VER todos os exemplares, para a
     busca de livros que virá depois).
   - Tudo que vem do banco é mostrado como texto simples (textContent),
     nunca como HTML.
   - A moldura (barra de cima, aba lateral) e o login vêm de js/shell.js.
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO) return;

  var NOMES_DA_OFERTA = { troca: "Swap", doacao: "Donate", ambos: "Either" };

  function porId(id) { return document.getElementById(id); }
  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  var carregando = porId("carregando");
  var erro = porId("erro");
  var vazio = porId("vazio");
  var lista = porId("lista");
  var botaoAdicionar = porId("botao-adicionar");
  var lead = porId("lead");
  var titulo = porId("titulo");
  var dono = null;

  function mostrarSo(qual) {
    carregando.hidden = qual !== "carregando";
    erro.hidden = qual !== "erro";
    vazio.hidden = qual !== "vazio";
    lista.hidden = qual !== "lista";
    botaoAdicionar.hidden = qual !== "lista";
  }

  // Capa de reserva (título e autor), como na tela "Add a book"
  function capaDeReserva(livro) {
    var caixa = el("div", "capa-vazia");
    caixa.appendChild(el("span", "capa-vazia__titulo", livro.titulo || ""));
    if (livro.autores) caixa.appendChild(el("span", "capa-vazia__autor", livro.autores));
    return caixa;
  }

  function montarCartao(item) {
    var livro = item.livros || {};
    var li = el("li", "meu-livro");

    var capa = el("div", "capa-grande meu-livro__capa");
    var reserva = capaDeReserva(livro);
    if (livro.capa_url) {
      var img = document.createElement("img");
      img.alt = "Cover of " + (livro.titulo || "the book");
      // sem loading="lazy": a imagem começa escondida (display:none) e o navegador
      // não baixa imagem preguiçosa que está escondida
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.hidden = true;
      img.addEventListener("load", function () {
        img.hidden = false;
        reserva.hidden = true;
      });
      // se a imagem falhar, fica a capa de reserva
      img.addEventListener("error", function () { img.hidden = true; });
      img.src = livro.capa_url;
      capa.appendChild(img);
    }
    capa.appendChild(reserva);
    li.appendChild(capa);

    var corpo = el("div", "meu-livro__corpo");
    corpo.appendChild(el("h2", "meu-livro__titulo", livro.titulo || "Untitled"));
    if (livro.autores) corpo.appendChild(el("p", "meu-livro__autor", livro.autores));
    var etiquetas = el("p", "meu-livro__etiquetas");
    etiquetas.appendChild(el("span", "meu-livro__oferta", NOMES_DA_OFERTA[item.oferta] || item.oferta));
    if (item.disponivel === false) etiquetas.appendChild(el("span", "meu-livro__indisponivel", "Not available"));
    corpo.appendChild(etiquetas);
    if (item.observacao) corpo.appendChild(el("p", "meu-livro__obs", item.observacao));
    li.appendChild(corpo);
    return li;
  }

  function mostrarLista(itens) {
    lista.textContent = "";
    itens.forEach(function (item) { lista.appendChild(montarCartao(item)); });
    titulo.textContent = "My books (" + itens.length + ")";
    lead.textContent = itens.length === 1
      ? "The book you have added to Book Swap."
      : "The books you have added to Book Swap.";
    mostrarSo("lista");
  }

  async function carregar() {
    var c = window.TROCA_CLIENTE;
    if (!c || !dono) {
      porId("erro-texto").textContent = "We couldn't load your books. Please try again.";
      mostrarSo("erro");
      return;
    }
    mostrarSo("carregando");
    try {
      var r = await c.from("exemplares")
        .select("id, oferta, observacao, disponivel, criado_em, livros(isbn13, titulo, autores, capa_url)")
        .eq("dono_id", dono.id)
        .order("criado_em", { ascending: false });
      if (r.error) throw r.error;
      var itens = r.data || [];
      if (!itens.length) {
        titulo.textContent = "My books";
        mostrarSo("vazio");
        return;
      }
      mostrarLista(itens);
    } catch (e) {
      porId("erro-texto").textContent = "We couldn't load your books. Check your internet and try again.";
      mostrarSo("erro");
    }
  }

  porId("tentar-de-novo").addEventListener("click", carregar);

  window.TROCA_PRONTO.then(function (conta) {
    if (!conta) return; // o shell já mandou a pessoa para o login
    dono = conta.usuario;
    carregar();
  });
})();
