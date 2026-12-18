/* ==========================================================
   Avisos para quem cadastrou um livro: quando um desenvolvedor altera um livro,
   quem o cadastrou recebe um aviso (tabela avisos, criada pela função de banco
   dev_editar_livro). Aqui o site só LÊ os avisos ainda não lidos e deixa a
   pessoa dispensar ("Got it"). Tudo é mostrado como texto simples.

   Usado na tela inicial e em My books. Precisa de js/shell.js carregado antes.
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO) return;

  var NOMES_DOS_CAMPOS = {
    title: "title", author: "author", publisher: "publisher", year: "year", pages: "pages",
    cover: "cover", genre: "genre", language: "language", description: "description"
  };

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  // ["title"] -> "title" · ["title","pages"] -> "title and pages" · 3+ -> "a, b and c"
  function juntar(nomes) {
    if (nomes.length <= 1) return nomes.join("");
    return nomes.slice(0, -1).join(", ") + " and " + nomes[nomes.length - 1];
  }

  var TIPOS_DE_TROCA = ["pedido-de-troca", "troca-aceita", "troca-concluida", "troca-cancelada", "troca-confirmar",
                        "doacao-pedida", "doacao-confirmar", "doacao-concluida", "doacao-cancelada"];

  function textoDoAviso(a) {
    var titulo = a.titulo_livro ? "\u201c" + a.titulo_livro + "\u201d" : "a book";
    if (a.tipo === "pedido-de-troca") return "Someone wants " + titulo + " and offered you a swap.";
    if (a.tipo === "troca-aceita") return "Your request for " + titulo + " was accepted.";
    if (a.tipo === "troca-concluida") return "Your swap for " + titulo + " was marked as done.";
    if (a.tipo === "troca-confirmar") return "The other person says the swap for " + titulo + " is done. Please confirm.";
    if (a.tipo === "troca-cancelada") return "The swap for " + titulo + " was cancelled.";
    if (a.tipo === "doacao-pedida") return "Someone asked for " + titulo + " as a donation. Open the chat to arrange the handover.";
    if (a.tipo === "doacao-confirmar") return "The other person says the donation of " + titulo + " is done. Please confirm.";
    if (a.tipo === "doacao-concluida") return "Your donation of " + titulo + " was marked as done.";
    if (a.tipo === "doacao-cancelada") return "The donation of " + titulo + " was cancelled.";
    var nomes = (a.campos || []).map(function (k) { return NOMES_DOS_CAMPOS[k]; }).filter(Boolean);
    var quais = nomes.length ? " (" + juntar(nomes) + ")" : "";
    var livro = a.titulo_livro ? "\u201c" + a.titulo_livro + "\u201d" : "one of your books";
    return "A developer updated the details of " + livro + quais + ".";
  }

  window.TROCA_PRONTO.then(async function (conta) {
    if (!conta) return;
    var c = window.TROCA_CLIENTE;
    var principal = document.getElementById("conteudo");
    if (!c || !principal) return;

    var r;
    try {
      r = await c.from("avisos")
        .select("id, tipo, isbn13, titulo_livro, campos, criado_em, referencia_id")
        .in("tipo", ["livro-alterado-por-dev"].concat(TIPOS_DE_TROCA))
        .is("lido_em", null)
        .order("criado_em", { ascending: false })
        .limit(10);
    } catch (e) {
      return;
    }
    if (!r || r.error || !r.data || !r.data.length) return;

    var caixa = el("section", "avisos");
    caixa.setAttribute("aria-label", "Notices");

    function conferirVazio() {
      if (!caixa.querySelector(".aviso") && caixa.parentNode) caixa.parentNode.removeChild(caixa);
    }

    r.data.forEach(function (a) {
      var linha = el("div", "aviso");
      linha.setAttribute("role", "status");
      linha.appendChild(el("p", "aviso__texto", textoDoAviso(a)));
      if (TIPOS_DE_TROCA.indexOf(a.tipo) !== -1) {
        // cada aviso abre a sub-aba certa da página Requests (#new, #ongoing/<troca>, #past)
        var idOk = /^[0-9a-f-]{36}$/i.test(a.referencia_id || "");
        var paraChat = (a.tipo === "troca-confirmar" || a.tipo === "troca-aceita" || a.tipo === "doacao-pedida" || a.tipo === "doacao-confirmar") && idOk;
        var destino = a.tipo === "pedido-de-troca" ? "pedidos.html#new"
          : paraChat ? "pedidos.html#ongoing/" + encodeURIComponent(a.referencia_id)
          : (a.tipo === "troca-concluida" || a.tipo === "doacao-concluida") ? "pedidos.html#past"
          : "pedidos.html#ongoing";
        var ver = el("a", "aviso__link", paraChat ? "Open chat" : "See requests");
        ver.href = destino;
        linha.appendChild(ver);
      }
      var botao = el("button", "aviso__ok", "Got it");
      botao.type = "button";
      var erro = el("p", "aviso__erro");
      erro.setAttribute("role", "alert");
      botao.addEventListener("click", async function () {
        botao.disabled = true;
        erro.textContent = "";
        try {
          var u = await c.from("avisos")
            .update({ lido_em: new Date().toISOString() })
            .eq("id", a.id)
            .select("id");
          if (u.error || !u.data || !u.data.length) throw new Error("nao dispensou");
          if (linha.parentNode) linha.parentNode.removeChild(linha);
          conferirVazio();
        } catch (e2) {
          botao.disabled = false;
          erro.textContent = "Couldn't dismiss this notice. Try again.";
        }
      });
      linha.appendChild(botao);
      linha.appendChild(erro);
      caixa.appendChild(linha);
    });

    principal.insertBefore(caixa, principal.firstChild);
  });
})();
