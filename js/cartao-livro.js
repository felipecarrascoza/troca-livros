/* ==========================================================
   Troca-Livros: pedaços de tela que mostram um livro e são usados em mais de uma página:
   - a caixa de livro (capa, nome, páginas, autor, gênero), igual à de "Books for you";
   - o preenchimento da janela de detalhes (#dialogo-oferta);
   - o fechamento com animação dos pop-ups.
   Usado por js/busca.js (home) e js/pedidos.js (Requests, "View offered books").
   Tudo que vem do banco entra com textContent (nunca como HTML).
   Precisa de js/generos.js carregado antes.
   ========================================================== */
(function () {
  "use strict";

  var NOMES_DA_OFERTA = { troca: "Swap", doacao: "Donate", ambos: "Either" };
  var NOMES_DO_ESTADO = { novo: "New", bom: "Good", regular: "Fair", desgastado: "Worn" };

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function porId(id) { return document.getElementById(id); }

  // A capa (imagem ou capa de reserva com o título). item: { titulo, autores, capa_url }
  function capa(item) {
    var caixa = el("div", "capa-grande oferta__capa");
    var reserva = el("div", "capa-vazia");
    reserva.appendChild(el("span", "capa-vazia__titulo", item.titulo || ""));
    if (item.autores) reserva.appendChild(el("span", "capa-vazia__autor", item.autores));
    if (typeof item.capa_url === "string" && item.capa_url.indexOf("https://") === 0) {
      var img = document.createElement("img");
      img.alt = "";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.hidden = true;
      img.addEventListener("load", function () { img.hidden = false; reserva.hidden = true; });
      img.addEventListener("error", function () { img.hidden = true; });
      img.src = item.capa_url;
      caixa.appendChild(img);
    }
    caixa.appendChild(reserva);
    return caixa;
  }

  // A caixa de um livro numa grade. aoAbrir(item, botao) roda ao clicar.
  function caixa(item, aoAbrir) {
    var li = el("li", "oferta");
    var botao = el("button", "oferta__botao");
    botao.type = "button";
    botao.setAttribute("aria-label", "See details of " + (item.titulo || "this book"));
    botao.appendChild(capa(item));
    botao.appendChild(el("h3", "oferta__titulo", item.titulo || "Untitled"));
    if (item.autores) botao.appendChild(el("p", "oferta__autor", item.autores));
    if (item.paginas) botao.appendChild(el("p", "oferta__paginas", item.paginas + " pages"));
    var etiquetas = el("p", "oferta__etiquetas");
    (item.generos || []).slice(0, 2).forEach(function (g) {
      var nome = window.TROCA_GENEROS.nome(g);
      if (nome) etiquetas.appendChild(el("span", "oferta__genero", nome));
    });
    if (item.oferta) etiquetas.appendChild(el("span", "oferta__tipo", NOMES_DA_OFERTA[item.oferta] || item.oferta));
    botao.appendChild(etiquetas);
    botao.addEventListener("click", function () { aoAbrir(item, botao); });
    li.appendChild(botao);
    return li;
  }

  function linhaDeDado(lista, nome, valor) {
    if (!valor) return;
    lista.appendChild(el("dt", "", nome));
    lista.appendChild(el("dd", "", valor));
  }

  // Preenche a janela de detalhes (#dialogo-oferta). Chame uma vez com o item e, se buscar mais dados, de novo com extras
  // ({ editora, ano, idioma, descricao }). opcoes.condicao: mostra o estado do exemplar ("Condition").
  function preencherDetalhes(item, extras, opcoes) {
    var segundaVez = !!extras;   // com extras: só atualiza as linhas (a capa e o título já estão)
    extras = extras || {};
    opcoes = opcoes || {};
    if (!segundaVez) {
      var capaEl = porId("detalhe-capa");
      capaEl.textContent = "";
      var nova = capa(item);
      while (nova.firstChild) capaEl.appendChild(nova.firstChild);
      porId("detalhe-titulo").textContent = item.titulo || "Untitled";
      porId("detalhe-autor").textContent = item.autores ? "by " + item.autores : "";
    }
    var dados = porId("detalhe-dados");
    dados.textContent = "";
    linhaDeDado(dados, "Pages", item.paginas ? String(item.paginas) : "");
    linhaDeDado(dados, "Genre", (item.generos || []).map(function (g) { return window.TROCA_GENEROS.nome(g); }).filter(Boolean).join(", "));
    var idioma = item.idioma || extras.idioma;
    linhaDeDado(dados, "Language", idioma ? window.TROCA_IDIOMAS.nome(idioma) : "");
    linhaDeDado(dados, "Publisher", extras.editora || "");
    linhaDeDado(dados, "Year", extras.ano ? String(extras.ano) : "");
    linhaDeDado(dados, "Offer", NOMES_DA_OFERTA[item.oferta] || "");
    if (opcoes.condicao) linhaDeDado(dados, "Condition", NOMES_DO_ESTADO[item.estado] || item.estado || "");
    var descricao = porId("detalhe-descricao");
    if (descricao) {
      descricao.textContent = extras.descricao || "";
      descricao.hidden = !extras.descricao;
    }
  }

  // Fecha um <dialog> com a animação de saída (a mesma de js/busca.js)
  function fecharComAnimacao(dialogo) {
    if (!dialogo.open || dialogo.classList.contains("is-saindo")) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { dialogo.close(); return; }
    var feito = false;
    function fim() {
      if (feito) return;
      feito = true;
      dialogo.removeEventListener("animationend", aoAcabar);
      dialogo.classList.remove("is-saindo");
      if (dialogo.open) dialogo.close();
    }
    function aoAcabar(e) { if (e.target === dialogo) fim(); }
    dialogo.addEventListener("animationend", aoAcabar);
    dialogo.classList.add("is-saindo");
    window.setTimeout(fim, 400);
  }

  window.TROCA_CARTAO = {
    capa: capa,
    caixa: caixa,
    preencherDetalhes: preencherDetalhes,
    fecharComAnimacao: fecharComAnimacao,
    nomeDaOferta: function (o) { return NOMES_DA_OFERTA[o] || ""; }
  };
})();
