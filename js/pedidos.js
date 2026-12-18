/* ==========================================================
   Tela "Requests" (pedidos.html), com 3 sub-abas lado a lado:
     - New: convites recebidos que esperam resposta + pedidos enviados ainda abertos;
     - Ongoing: trocas em andamento, cada uma com o chat dentro do cartão (js/troca.js, um chat por vez);
     - Past requests: trocas concluídas, só os livros e a data.
   A sub-aba aberta fica no endereço: #new, #ongoing, #ongoing/<id da troca> (abre o chat) ou #past.
   Recusar um convite o apaga (migração 20261223000000). Tudo passa por funções do banco (meus_convites, meus_pedidos, responder_convite,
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

  var recebidos = porId("lista-recebidos");
  var enviados = porId("lista-enviados");
  var listaOngoing = porId("lista-ongoing");
  var listaPast = porId("lista-past");

  function ehDoacao(t) { return t && t.tipo === "doacao"; }

  function textoLivros(t) {
    if (ehDoacao(t)) {
      var d = "\u201c" + (((t.eu_pedi ? t.livro_que_eu_recebo : t.livro_que_eu_dou) && (t.eu_pedi ? t.livro_que_eu_recebo : t.livro_que_eu_dou).titulo) || "a book") + "\u201d";
      return (t.eu_pedi ? "You get " : "You give ") + d + " (donation)";
    }
    return "You give \u201c" + ((t.livro_que_eu_dou && t.livro_que_eu_dou.titulo) || "a book") + "\u201d \u00b7 You get \u201c" + ((t.livro_que_eu_recebo && t.livro_que_eu_recebo.titulo) || "a book") + "\u201d";
  }

  /* ---------- sub-abas ---------- */
  var ABAS = ["new", "ongoing", "past"];
  var abaAtual = "new";

  function lerEndereco() {
    var h = (window.location.hash || "").replace(/^#/, "");
    var partes = h.split("/");
    var aba = ABAS.indexOf(partes[0]) !== -1 ? partes[0] : "new";
    return { aba: aba, troca: aba === "ongoing" && partes[1] ? partes[1] : "" };
  }
  function gravarEndereco(aba, trocaId) {
    var novo = "#" + aba + (trocaId ? "/" + trocaId : "");
    if (window.location.hash !== novo) history.replaceState(null, "", novo);
  }

  function mostrarAba(aba, focar) {
    abaAtual = aba;
    ABAS.forEach(function (x) {
      var botao = porId("aba-" + x);
      var ativa = x === aba;
      botao.setAttribute("aria-selected", String(ativa));
      botao.tabIndex = ativa ? 0 : -1;
      porId("painel-" + x).hidden = !ativa;
    });
    if (aba !== "ongoing" && window.TROCA_CHAT && window.TROCA_CHAT.idAberto()) fecharChat();
    if (focar) porId("aba-" + aba).focus();
    gravarEndereco(aba, aba === "ongoing" && window.TROCA_CHAT ? window.TROCA_CHAT.idAberto() : "");
  }

  ABAS.forEach(function (x, i) {
    var botao = porId("aba-" + x);
    botao.addEventListener("click", function () { mostrarAba(x, false); });
    botao.addEventListener("keydown", function (e) {
      var alvo = null;
      if (e.key === "ArrowRight") alvo = ABAS[(i + 1) % ABAS.length];
      else if (e.key === "ArrowLeft") alvo = ABAS[(i + ABAS.length - 1) % ABAS.length];
      else if (e.key === "Home") alvo = ABAS[0];
      else if (e.key === "End") alvo = ABAS[ABAS.length - 1];
      if (alvo) { e.preventDefault(); mostrarAba(alvo, true); }
    });
  });
  window.addEventListener("hashchange", function () {
    var end = lerEndereco();
    mostrarAba(end.aba, false);
    if (end.troca) abrirChatDe(end.troca);
  });

  /* ---------- Ongoing: cartão com o chat dentro ---------- */
  var ROTULO_TROCA = { combinando: "In progress", concluida: "Done", cancelada: "Cancelled" };
  var botoesDoChat = {};   // id da troca -> botão "Open chat" do cartão

  function fecharChat() {
    var aberto = window.TROCA_CHAT.idAberto();
    window.TROCA_CHAT.fechar();
    if (aberto && botoesDoChat[aberto]) {
      botoesDoChat[aberto].textContent = "Open chat";
      botoesDoChat[aberto].setAttribute("aria-expanded", "false");
      var cartao = botoesDoChat[aberto].closest(".pedido");
      if (cartao) cartao.classList.remove("pedido--aberto");
    }
    if (abaAtual === "ongoing") gravarEndereco("ongoing", "");
  }

  function abrirChatDe(trocaId) {
    var botao = botoesDoChat[trocaId];
    if (!botao) return;
    if (window.TROCA_CHAT.idAberto() === trocaId) return;
    fecharChat();
    var cartao = botao.closest(".pedido");
    var lugar = cartao.querySelector(".pedido__chat");
    if (!window.TROCA_CHAT.abrir(trocaId, lugar, function () { carregar(true); })) return;
    cartao.classList.add("pedido--aberto");
    botao.textContent = "Hide chat";
    botao.setAttribute("aria-expanded", "true");
    gravarEndereco("ongoing", trocaId);
  }

  function cartaoOngoing(t) {
    var doacao = ehDoacao(t);
    var li = el("li", "pedido pedido--troca");
    // doação: a capa é a do livro doado (quem pediu recebe; quem doa dá)
    li.appendChild(capa(doacao ? (t.livro_que_eu_recebo || t.livro_que_eu_dou) : t.livro_que_eu_recebo));
    var corpo = el("div", "pedido__corpo");
    corpo.appendChild(el("h3", "pedido__titulo", (doacao ? "Donation with " : "Swap with ") + (t.outra_pessoa || "someone")));
    corpo.appendChild(el("p", "pedido__data", (doacao ? "Started on " : "Accepted on ") + data(t.criado_em)));
    var extra = "";
    var nome = t.outra_pessoa || "the other person";
    if (t.eu_confirmei && !t.outra_confirmou) extra = " \u00b7 waiting for " + nome + " to confirm";
    else if (t.outra_confirmou && !t.eu_confirmei) extra = " \u00b7 " + nome + " says it's done, waiting for you";
    corpo.appendChild(el("p", "pedido__estado pedido__estado--aceito", (ROTULO_TROCA[t.status] || t.status) + extra));
    corpo.appendChild(el("p", "pedido__dica", textoLivros(t)));
    var botoes = el("div", "pedido__botoes");
    var botao = el("button", "pedido__link", "Open chat");
    botao.type = "button";
    botao.setAttribute("aria-expanded", "false");
    botao.addEventListener("click", function () {
      if (window.TROCA_CHAT.idAberto() === t.id) fecharChat();
      else abrirChatDe(t.id);
    });
    botoesDoChat[t.id] = botao;
    botoes.appendChild(botao);
    corpo.appendChild(botoes);
    li.appendChild(corpo);
    li.appendChild(el("div", "pedido__chat"));
    return li;
  }

  /* ---------- Past requests: só os livros e a data ---------- */
  var SETE_DIAS = 7 * 24 * 60 * 60 * 1000;

  function cartaoPast(t) {
    var doacao = ehDoacao(t);
    var li = el("li", "pedido pedido--passado");
    li.appendChild(capa(doacao ? (t.livro_que_eu_recebo || t.livro_que_eu_dou) : t.livro_que_eu_recebo));
    var corpo = el("div", "pedido__corpo");
    var fim = t.concluida_em || t.encerrada_em || t.criado_em;
    if (doacao) {
      // doação: quem pediu "got", quem doou "gave"
      var livroDoado = (t.eu_pedi ? t.livro_que_eu_recebo : t.livro_que_eu_dou);
      var tituloDoado = "\u201c" + ((livroDoado && livroDoado.titulo) || "a book") + "\u201d";
      corpo.appendChild(el("h3", "pedido__titulo", (t.eu_pedi ? "You got " : "You gave ") + tituloDoado));
      corpo.appendChild(el("p", "pedido__dica", (t.eu_pedi ? "Donated by " : "Donated to ") + (t.outra_pessoa || "someone")));
      corpo.appendChild(el("p", "pedido__data", "Donated on " + data(fim)));
    } else {
      corpo.appendChild(el("h3", "pedido__titulo", "You got \u201c" + ((t.livro_que_eu_recebo && t.livro_que_eu_recebo.titulo) || "a book") + "\u201d"));
      corpo.appendChild(el("p", "pedido__dica", "You gave \u201c" + ((t.livro_que_eu_dou && t.livro_que_eu_dou.titulo) || "a book") + "\u201d \u00b7 Swapped with " + (t.outra_pessoa || "someone")));
      corpo.appendChild(el("p", "pedido__data", "Swapped on " + data(fim)));
    }
    // até 7 dias depois do fim ainda dá para denunciar a conversa (depois disso o chat é apagado)
    var dentroDoPrazo = fim && (Date.now() - new Date(fim).getTime()) < SETE_DIAS;
    if (t.denunciei) {
      corpo.appendChild(el("p", "pedido__estado pedido__estado--encerrado", "You reported this chat."));
    } else if (dentroDoPrazo) {
      var botoes = el("div", "pedido__botoes");
      var den = el("button", "troca__denunciar", "Report this chat");
      den.type = "button";
      den.addEventListener("click", function () {
        window.TROCA_CHAT.denunciar(t, function () { carregar(true); }, den);
      });
      botoes.appendChild(den);
      corpo.appendChild(botoes);
    }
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
          var trocaNova = aceitarPedido && r.data && r.data.troca_id;
          await carregar(true);
          // aceitou: vai direto para a troca nova, com o chat aberto
          if (trocaNova) { mostrarAba("ongoing", false); abrirChatDe(trocaNova); }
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
  var primeiraVez = true;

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
      var convites = (res[0].data || []).filter(function (x) { return x.status === "pendente"; });
      var pedidos = (res[1].data || []).filter(function (x) { return x.status === "aberto"; });
      var todas = res[2].data || [];
      var ongoing = todas.filter(function (x) { return x.status === "combinando"; });
      // canceladas não aparecem: nelas nenhum livro foi trocado
      var past = todas.filter(function (x) { return x.status === "concluida"; });
      function porData(campo) {
        return function (a, b) { return String(campo(b)).localeCompare(String(campo(a))); };
      }
      convites.sort(porData(function (x) { return x.criado_em; }));
      pedidos.sort(porData(function (x) { return x.criado_em; }));
      ongoing.sort(porData(function (x) { return x.criado_em; }));
      past.sort(porData(function (x) { return x.concluida_em || x.encerrada_em || x.criado_em; }));

      // o chat aberto é guardado antes de redesenhar e reaberto depois (se a troca ainda estiver em andamento)
      var chatAberto = window.TROCA_CHAT.idAberto();
      fecharChat();
      botoesDoChat = {};

      recebidos.textContent = "";
      enviados.textContent = "";
      listaOngoing.textContent = "";
      listaPast.textContent = "";
      convites.forEach(function (x) { recebidos.appendChild(cartaoRecebido(x)); });
      pedidos.forEach(function (x) { enviados.appendChild(cartaoEnviado(x)); });
      ongoing.forEach(function (x) { listaOngoing.appendChild(cartaoOngoing(x)); });
      past.forEach(function (x) { listaPast.appendChild(cartaoPast(x)); });

      porId("conta-recebidos").textContent = convites.length ? "(" + convites.length + " waiting)" : "";
      porId("conta-enviados").textContent = pedidos.length ? "(" + pedidos.length + " open)" : "";
      porId("vazio-recebidos").hidden = convites.length > 0;
      porId("vazio-enviados").hidden = pedidos.length > 0;
      porId("vazio-ongoing").hidden = ongoing.length > 0;
      porId("vazio-past").hidden = past.length > 0;
      porId("nota-past").hidden = past.length === 0;
      porId("conta-new").textContent = convites.length ? String(convites.length) : "";
      porId("conta-ongoing").textContent = ongoing.length ? String(ongoing.length) : "";
      porId("conta-new").hidden = !convites.length;
      porId("conta-ongoing").hidden = !ongoing.length;

      carregando.hidden = true;
      blocos.hidden = false;

      if (primeiraVez) {
        primeiraVez = false;
        var end = lerEndereco();
        mostrarAba(end.aba, false);
        if (end.troca) abrirChatDe(end.troca);
      } else if (chatAberto && botoesDoChat[chatAberto] && abaAtual === "ongoing") {
        abrirChatDe(chatAberto);
      }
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
