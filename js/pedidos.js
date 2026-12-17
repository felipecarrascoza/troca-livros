/* ==========================================================
   Tela "Requests" (pedidos.html): só os pedidos que esperam uma ação
   (recebidos pendentes e enviados abertos). Os já respondidos, aceitos, recusados ou
   encerrados ficam na seção fechada "Past requests". As trocas aceitas ficam em Chats (chats.html).
   Peças comuns (capa, data...) vêm de js/trocas-comum.js. Tudo passa por funções do banco (meus_convites, meus_pedidos, responder_convite,
   cancelar_pedido). O site não lê as tabelas de troca direto. Todo texto de pessoas
   entra como texto simples (textContent), nunca como HTML.
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO || !window.TROCA_UI) return;
  var U = window.TROCA_UI, el = U.el, porId = U.porId, data = U.data, capa = U.capa;

  var ERROS = {
    "pedido-encerrado": "Someone else already got this swap, or the request was cancelled.",
    "convite-ja-respondido": "You already answered this request.",
    "oferta-indisponivel": "That book is no longer available. Pick another one.",
    "convite-nao-encontrado": "This request is no longer available.",
    "pedido-nao-encontrado": "This request is no longer available.",
    "sem-login": "Please log in again."
  };

  function textoDoErro(e) {
    var m = (e && e.message) ? String(e.message) : "";
    var k = Object.keys(ERROS).filter(function (x) { return m.indexOf(x) !== -1; })[0];
    return k ? ERROS[k] : "Something went wrong. Check your connection and try again.";
  }

  var recebidos = porId("lista-recebidos");
  var enviados = porId("lista-enviados");
  var antigos = porId("lista-antigos");

  function linkParaChats() {
    var a = el("a", "pedido__link", "Go to Chats");
    a.href = "chats.html";
    return a;
  }

  /* ---------- recebidos ---------- */
  var ROTULO_CONVITE = {
    aceito: "You accepted this swap. See it in Chats.",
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
      if (c.status === "aceito") {
        var bt = el("div", "pedido__botoes");
        bt.appendChild(linkParaChats());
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
      corpo.appendChild(el("p", "pedido__estado pedido__estado--aceito", "Accepted! See it in Chats."));
      var bt2 = el("div", "pedido__botoes");
      bt2.appendChild(linkParaChats());
      corpo.appendChild(bt2);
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

  async function carregar(silencioso) {
    if (emCurso) return;
    emCurso = true;
    caixaErro.hidden = true;
    if (!silencioso) { carregando.hidden = false; blocos.hidden = true; }
    try {
      var conta = await window.TROCA_PRONTO;
      if (!conta) return;
      var c = window.TROCA_CLIENTE;
      var res = await Promise.all([c.rpc("meus_convites"), c.rpc("meus_pedidos")]);
      if (res[0].error) throw res[0].error;
      if (res[1].error) throw res[1].error;
      var convites = U.ordenar(res[0].data || [], ["pendente", "aceito", "recusado", "encerrado"]);
      var pedidos = U.ordenar(res[1].data || [], ["aberto", "atendido", "cancelado"]);

      // na vista principal, só o que espera ação; o resto vai para "Past requests"
      var pendentes = convites.filter(function (x) { return x.status === "pendente"; });
      var abertos = pedidos.filter(function (x) { return x.status === "aberto"; });
      var passados = convites.filter(function (x) { return x.status !== "pendente"; }).map(function (x) { return { tipo: "recebido", item: x }; })
        .concat(pedidos.filter(function (x) { return x.status !== "aberto"; }).map(function (x) { return { tipo: "enviado", item: x }; }))
        .sort(function (a, b) { return String(b.item.criado_em).localeCompare(String(a.item.criado_em)); });

      recebidos.textContent = "";
      enviados.textContent = "";
      antigos.textContent = "";
      pendentes.forEach(function (x) { recebidos.appendChild(cartaoRecebido(x)); });
      abertos.forEach(function (x) { enviados.appendChild(cartaoEnviado(x)); });
      passados.forEach(function (x) { antigos.appendChild(x.tipo === "recebido" ? cartaoRecebido(x.item) : cartaoEnviado(x.item)); });
      porId("conta-recebidos").textContent = pendentes.length ? "(" + pendentes.length + " waiting)" : "";
      porId("conta-enviados").textContent = abertos.length ? "(" + abertos.length + " open)" : "";
      porId("conta-antigos").textContent = passados.length ? "(" + passados.length + ")" : "";
      porId("vazio-recebidos").hidden = pendentes.length > 0;
      porId("vazio-enviados").hidden = abertos.length > 0;
      porId("bloco-antigos").hidden = passados.length === 0;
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
