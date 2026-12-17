/* ==========================================================
   Tela "Chats" (chats.html): as trocas da pessoa, em andamento primeiro e as terminadas embaixo.
   Os pedidos que ainda esperam resposta ficam na tela Requests (pedidos.html).
   Lê só pela função do banco minhas_trocas(). Todo texto de pessoas entra como textContent.
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO || !window.TROCA_UI) return;
  var U = window.TROCA_UI, el = U.el, porId = U.porId;

  var ROTULO_TROCA = { combinando: "In progress", concluida: "Done", cancelada: "Cancelled" };

  function cartaoTroca(t) {
    var doacao = t.tipo === "doacao";
    var P = doacao ? "donation" : "swap";
    var li = el("li", "pedido");
    // doação: a capa é a do livro doado (quem pediu recebe; quem doa dá)
    li.appendChild(U.capa(doacao ? (t.livro_que_eu_recebo || t.livro_que_eu_dou) : t.livro_que_eu_recebo));
    var corpo = el("div", "pedido__corpo");
    corpo.appendChild(el("h3", "pedido__titulo", (doacao ? "Donation with " : "Swap with ") + (t.outra_pessoa || "someone")));
    corpo.appendChild(el("p", "pedido__data", U.data(t.criado_em)));
    var extra = "";
    if (t.status === "combinando") {
      var nome = t.outra_pessoa || "the other person";
      if (t.eu_confirmei && !t.outra_confirmou) extra = " \u00b7 waiting for " + nome + " to confirm";
      else if (t.outra_confirmou && !t.eu_confirmei) extra = " \u00b7 " + nome + " says it's done, waiting for you";
    }
    corpo.appendChild(el("p", "pedido__estado pedido__estado--" + (t.status === "combinando" ? "aceito" : "encerrado"), (ROTULO_TROCA[t.status] || t.status) + extra));
    var dou = "\u201c" + ((t.livro_que_eu_dou && t.livro_que_eu_dou.titulo) || "a book") + "\u201d";
    var recebo = "\u201c" + ((t.livro_que_eu_recebo && t.livro_que_eu_recebo.titulo) || "a book") + "\u201d";
    corpo.appendChild(el("p", "pedido__dica", doacao
      ? (t.eu_pedi ? "You get " + recebo + " (donation)" : "You give " + dou + " (donation)")
      : "You give " + dou + " \u00b7 You get " + recebo));
    var botoes = el("div", "pedido__botoes");
    botoes.appendChild(U.linkDoChat(t.id, t.status === "combinando" ? "Open chat" : "See chat"));
    corpo.appendChild(botoes);
    li.appendChild(corpo);
    return li;
  }

  var carregando = porId("carregando");
  var blocos = porId("blocos");
  var caixaErro = porId("erro");
  var emCurso = false;

  async function carregar() {
    if (emCurso) return;
    emCurso = true;
    caixaErro.hidden = true;
    carregando.hidden = false;
    blocos.hidden = true;
    try {
      var conta = await window.TROCA_PRONTO;
      if (!conta) return;
      var r = await window.TROCA_CLIENTE.rpc("minhas_trocas");
      if (r.error) throw r.error;
      var todas = U.ordenar(r.data || [], ["combinando", "concluida", "cancelada"]);
      var andamento = todas.filter(function (x) { return x.status === "combinando"; });
      var terminadas = todas.filter(function (x) { return x.status !== "combinando"; });

      var lA = porId("lista-andamento"), lT = porId("lista-terminadas");
      lA.textContent = "";
      lT.textContent = "";
      andamento.forEach(function (x) { lA.appendChild(cartaoTroca(x)); });
      terminadas.forEach(function (x) { lT.appendChild(cartaoTroca(x)); });
      porId("conta-andamento").textContent = andamento.length ? "(" + andamento.length + ")" : "";
      porId("vazio-andamento").hidden = andamento.length > 0;
      porId("bloco-terminadas").hidden = terminadas.length === 0;
      carregando.hidden = true;
      blocos.hidden = false;
    } catch (e) {
      carregando.hidden = true;
      porId("erro-texto").textContent = "We couldn't load your chats. Check your connection and try again.";
      caixaErro.hidden = false;
    } finally {
      emCurso = false;
    }
  }

  porId("tentar-de-novo").addEventListener("click", carregar);
  carregar();
})();
