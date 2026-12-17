/* ==========================================================
   Tela "Requests" (pedidos.html): pedidos de troca recebidos e enviados.
   Tudo passa por funções do banco (meus_convites, meus_pedidos, responder_convite,
   cancelar_pedido). O site não lê as tabelas de troca direto. Todo texto de pessoas
   entra como texto simples (textContent), nunca como HTML.
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO) return;

  var ERROS = {
    "pedido-encerrado": "Someone else already got this swap, or the request was cancelled.",
    "convite-ja-respondido": "You already answered this request.",
    "oferta-indisponivel": "That book is no longer available. Pick another one.",
    "convite-nao-encontrado": "This request is no longer available.",
    "pedido-nao-encontrado": "This request is no longer available.",
    "sem-login": "Please log in again."
  };

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function porId(id) { return document.getElementById(id); }

  function textoDoErro(e) {
    var m = (e && e.message) ? String(e.message) : "";
    var k = Object.keys(ERROS).filter(function (x) { return m.indexOf(x) !== -1; })[0];
    return k ? ERROS[k] : "Something went wrong. Check your connection and try again.";
  }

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

  var trocas = porId("lista-trocas");
  var recebidos = porId("lista-recebidos");
  var enviados = porId("lista-enviados");

  /* ---------- trocas em andamento ou encerradas ---------- */
  var ROTULO_TROCA = { combinando: "In progress", concluida: "Done", cancelada: "Cancelled" };

  function linkDoChat(trocaId, texto) {
    var a = el("a", "pedido__link", texto);
    a.href = "troca.html?id=" + encodeURIComponent(trocaId);
    return a;
  }

  function cartaoTroca(t) {
    var li = el("li", "pedido");
    li.appendChild(capa(t.livro_que_eu_recebo));
    var corpo = el("div", "pedido__corpo");
    corpo.appendChild(el("h3", "pedido__titulo", "Swap with " + (t.outra_pessoa || "someone")));
    corpo.appendChild(el("p", "pedido__data", data(t.criado_em)));
    var extra = "";
    if (t.status === "combinando") {
      var nome = t.outra_pessoa || "the other person";
      if (t.eu_confirmei && !t.outra_confirmou) extra = " \u00b7 waiting for " + nome + " to confirm";
      else if (t.outra_confirmou && !t.eu_confirmei) extra = " \u00b7 " + nome + " says it's done, waiting for you";
    }
    corpo.appendChild(el("p", "pedido__estado pedido__estado--" + (t.status === "combinando" ? "aceito" : "encerrado"), (ROTULO_TROCA[t.status] || t.status) + extra));
    corpo.appendChild(el("p", "pedido__dica",
      "You give \u201c" + ((t.livro_que_eu_dou && t.livro_que_eu_dou.titulo) || "a book") + "\u201d \u00b7 You get \u201c" + ((t.livro_que_eu_recebo && t.livro_que_eu_recebo.titulo) || "a book") + "\u201d"));
    var botoes = el("div", "pedido__botoes");
    botoes.appendChild(linkDoChat(t.id, t.status === "combinando" ? "Open chat" : "See chat"));
    corpo.appendChild(botoes);
    li.appendChild(corpo);
    return li;
  }

  /* ---------- recebidos ---------- */
  var ROTULO_CONVITE = {
    aceito: "You accepted this swap.",
    recusado: "You declined this request.",
    encerrado: "Closed: someone else got this swap, or the request was cancelled."
  };

  function cartaoRecebido(c) {
    var li = el("li", "pedido");
    li.appendChild(capa(c.livro));
    var corpo = el("div", "pedido__corpo");
    var nome = c.solicitante || "Someone";
    corpo.appendChild(el("h3", "pedido__titulo", nome + " wants \u201c" + ((c.livro && c.livro.titulo) || "a book") + "\u201d"));
    corpo.appendChild(el("p", "pedido__data", data(c.criado_em)));

    var erro = el("p", "field__error");
    erro.setAttribute("role", "alert");

    if (c.status === "pendente") {
      var lista = c.oferecidos || [];
      if (!lista.length) {
        corpo.appendChild(el("p", "pedido__estado", "None of the books offered is available anymore."));
      } else {
        var conj = el("fieldset", "pedido__oferecidos");
        conj.appendChild(el("legend", "pedido__legenda", "Pick the book you would take in exchange:"));
        var nomeGrupo = "oferta-" + c.id;
        lista.forEach(function (o) {
          var rotulo = el("label", "pedido__opcao");
          var radio = document.createElement("input");
          radio.type = "radio";
          radio.name = nomeGrupo;
          radio.value = o.exemplar_id;
          var t = el("span", "pedido__texto");
          t.appendChild(el("strong", "", o.titulo || "Untitled"));
          var extra = [o.autores, o.paginas ? o.paginas + " pages" : "", o.estado ? "Condition: " + o.estado : ""].filter(Boolean).join(" \u00b7 ");
          if (extra) t.appendChild(el("small", "", extra));
          if (o.observacao) t.appendChild(el("small", "pedido__nota", "\u201c" + o.observacao + "\u201d"));
          rotulo.appendChild(radio);
          rotulo.appendChild(t);
          conj.appendChild(rotulo);
        });
        corpo.appendChild(conj);
      }
      var botoes = el("div", "pedido__botoes");
      var recusar = el("button", "dialogo__alterar", "Decline");
      recusar.type = "button";
      var aceitar = el("button", "dialogo__manter", "Accept");
      aceitar.type = "button";
      aceitar.disabled = true;
      botoes.appendChild(recusar);
      botoes.appendChild(aceitar);
      corpo.appendChild(botoes);
      corpo.appendChild(erro);

      corpo.addEventListener("change", function () {
        aceitar.disabled = !corpo.querySelector("input:checked");
      });

      async function responder(aceitarPedido) {
        var escolhido = corpo.querySelector("input:checked");
        if (aceitarPedido && !escolhido) return;
        recusar.disabled = true;
        aceitar.disabled = true;
        erro.textContent = "";
        try {
          var r = await window.TROCA_CLIENTE.rpc("responder_convite", {
            p_convite: c.id,
            p_aceitar: aceitarPedido,
            p_exemplar_escolhido: aceitarPedido ? escolhido.value : null
          });
          if (r.error) throw r.error;
          await carregar(true);
        } catch (e) {
          erro.textContent = textoDoErro(e);
          if (String(e && e.message).indexOf("pedido-encerrado") !== -1 || String(e && e.message).indexOf("convite-ja-respondido") !== -1) {
            window.setTimeout(function () { carregar(true); }, 1800);
          } else {
            recusar.disabled = false;
            aceitar.disabled = !corpo.querySelector("input:checked");
          }
        }
      }
      recusar.addEventListener("click", function () { responder(false); });
      aceitar.addEventListener("click", function () { responder(true); });
    } else {
      corpo.appendChild(el("p", "pedido__estado pedido__estado--" + c.status, ROTULO_CONVITE[c.status] || ""));
      if (c.status === "aceito" && c.troca_id) {
        var bt = el("div", "pedido__botoes");
        bt.appendChild(linkDoChat(c.troca_id, "Open chat with " + (c.solicitante || "this person")));
        corpo.appendChild(bt);
      }
    }
    li.appendChild(corpo);
    return li;
  }

  /* ---------- enviados ---------- */
  function cartaoEnviado(p) {
    var li = el("li", "pedido");
    li.appendChild(capa(p.livro));
    var corpo = el("div", "pedido__corpo");
    corpo.appendChild(el("h3", "pedido__titulo", "\u201c" + ((p.livro && p.livro.titulo) || "A book") + "\u201d"));
    corpo.appendChild(el("p", "pedido__data", "Requested on " + data(p.criado_em)));
    var erro = el("p", "field__error");
    erro.setAttribute("role", "alert");

    if (p.status === "aberto") {
      var resumo = p.convites === 1 ? "Sent to 1 person" : "Sent to " + p.convites + " people";
      var det = [];
      if (p.pendentes) det.push(p.pendentes + " waiting");
      if (p.recusados) det.push(p.recusados + " declined");
      corpo.appendChild(el("p", "pedido__estado", resumo + (det.length ? " \u00b7 " + det.join(", ") : "") + "."));
      var botoes = el("div", "pedido__botoes");
      var cancelar = el("button", "dialogo__alterar", "Cancel request");
      cancelar.type = "button";
      botoes.appendChild(cancelar);
      corpo.appendChild(botoes);
      corpo.appendChild(erro);
      cancelar.addEventListener("click", async function () {
        cancelar.disabled = true;
        erro.textContent = "";
        try {
          var r = await window.TROCA_CLIENTE.rpc("cancelar_pedido", { p_pedido: p.id });
          if (r.error) throw r.error;
          await carregar(true);
        } catch (e) {
          erro.textContent = textoDoErro(e);
          cancelar.disabled = false;
        }
      });
    } else if (p.status === "atendido") {
      corpo.appendChild(el("p", "pedido__estado pedido__estado--aceito", "Accepted! Someone agreed to swap."));
      if (p.troca_id) {
        var bt2 = el("div", "pedido__botoes");
        bt2.appendChild(linkDoChat(p.troca_id, "Open chat"));
        corpo.appendChild(bt2);
      }
    } else {
      corpo.appendChild(el("p", "pedido__estado pedido__estado--encerrado", "You cancelled this request."));
    }
    li.appendChild(corpo);
    return li;
  }

  /* ---------- carregar ---------- */
  var carregando = porId("carregando");
  var blocos = porId("blocos");
  var caixaErro = porId("erro");
  var emCurso = false;

  function ordenar(lista, ordemStatus) {
    return lista.slice().sort(function (a, b) {
      var d = ordemStatus.indexOf(a.status) - ordemStatus.indexOf(b.status);
      if (d) return d;
      return String(b.criado_em).localeCompare(String(a.criado_em));
    });
  }

  async function carregar(silencioso) {
    if (emCurso) return;
    emCurso = true;
    caixaErro.hidden = true;
    if (!silencioso) { carregando.hidden = false; blocos.hidden = true; }
    try {
      var conta = await window.TROCA_PRONTO;
      if (!conta) return;
      var c = window.TROCA_CLIENTE;
      var res = await Promise.all([c.rpc("meus_convites"), c.rpc("meus_pedidos"), c.rpc("minhas_trocas")]);
      if (res[0].error) throw res[0].error;
      if (res[1].error) throw res[1].error;
      if (res[2].error) throw res[2].error;
      var listaTrocas = ordenar(res[2].data || [], ["combinando", "concluida", "cancelada"]);
      var convites = ordenar(res[0].data || [], ["pendente", "aceito", "recusado", "encerrado"]);
      var pedidos = ordenar(res[1].data || [], ["aberto", "atendido", "cancelado"]);

      trocas.textContent = "";
      recebidos.textContent = "";
      enviados.textContent = "";
      listaTrocas.forEach(function (x) { trocas.appendChild(cartaoTroca(x)); });
      porId("bloco-trocas").hidden = listaTrocas.length === 0;
      var andamento = listaTrocas.filter(function (x) { return x.status === "combinando"; }).length;
      porId("conta-trocas").textContent = andamento ? "(" + andamento + " in progress)" : "";
      convites.forEach(function (x) { recebidos.appendChild(cartaoRecebido(x)); });
      pedidos.forEach(function (x) { enviados.appendChild(cartaoEnviado(x)); });
      var pend = convites.filter(function (x) { return x.status === "pendente"; }).length;
      porId("conta-recebidos").textContent = pend ? "(" + pend + " waiting)" : "";
      var abertos = pedidos.filter(function (x) { return x.status === "aberto"; }).length;
      porId("conta-enviados").textContent = abertos ? "(" + abertos + " open)" : "";
      porId("vazio-recebidos").hidden = convites.length > 0;
      porId("vazio-enviados").hidden = pedidos.length > 0;
      carregando.hidden = true;
      blocos.hidden = false;
    } catch (e) {
      carregando.hidden = true;
      if (!silencioso) blocos.hidden = true;
      porId("erro-texto").textContent = "We couldn't load your requests. Check your connection and try again.";
      caixaErro.hidden = false;
    } finally {
      emCurso = false;
    }
  }

  porId("tentar-de-novo").addEventListener("click", function () { carregar(false); });
  carregar(false);
})();
