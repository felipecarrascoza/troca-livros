/* ==========================================================
   Peças comuns das telas de troca: Requests (pedidos.html) e Chats (chats.html).
   Expõe window.TROCA_UI = { el, porId, data, capa, linkDoChat, ordenar }.
   Todo texto de pessoas entra como texto simples (textContent), nunca como HTML.
   ========================================================== */
(function () {
  "use strict";

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function porId(id) { return document.getElementById(id); }

  function data(iso) {
    try {
      return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    } catch (e) { return ""; }
  }

  function capa(livro) {
    var caixa = el("div", "capa-grande pedido__capa");
    var reserva = el("div", "capa-vazia");
    reserva.appendChild(el("span", "capa-vazia__titulo", (livro && livro.titulo) || ""));
    if (livro && livro.autores) reserva.appendChild(el("span", "capa-vazia__autor", livro.autores));
    if (livro && typeof livro.capa_url === "string" && livro.capa_url.indexOf("https://") === 0) {
      var img = document.createElement("img");
      img.alt = "";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.hidden = true;
      img.addEventListener("load", function () { img.hidden = false; reserva.hidden = true; });
      img.addEventListener("error", function () { img.hidden = true; });
      img.src = livro.capa_url;
      caixa.appendChild(img);
    }
    caixa.appendChild(reserva);
    return caixa;
  }

  function linkDoChat(trocaId, texto) {
    var a = el("a", "pedido__link", texto);
    a.href = "troca.html?id=" + encodeURIComponent(trocaId);
    return a;
  }

  // ordena pela posição do status na lista e, dentro do mesmo status, do mais novo para o mais antigo
  function ordenar(lista, ordemStatus) {
    return lista.slice().sort(function (a, b) {
      var d = ordemStatus.indexOf(a.status) - ordemStatus.indexOf(b.status);
      if (d) return d;
      return String(b.criado_em).localeCompare(String(a.criado_em));
    });
  }

  window.TROCA_UI = { el: el, porId: porId, data: data, capa: capa, linkDoChat: linkDoChat, ordenar: ordenar };
})();
