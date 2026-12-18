/* ==========================================================
   Chat de uma troca, DENTRO do cartão da troca na sub-aba Ongoing da página Requests (pedidos.html).
   Um chat aberto por vez: o painel #chat (que está no pedidos.html) é movido para dentro do
   cartão aberto. Expõe window.TROCA_CHAT = { abrir(id, onde, aoMudar), fechar(), denunciar(troca, aoFeito), idAberto() }.
   Só os dois lados da troca leem e escrevem.
   Tudo passa por funções do banco (minhas_trocas, mensagens_da_troca, enviar_mensagem,
   concluir_troca, cancelar_troca). Textos de pessoas entram como texto simples
   (textContent), nunca como HTML. As mensagens novas chegam por consulta a cada poucos
   segundos enquanto a aba está aberta (sem conexão em tempo real, de propósito simples).
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO) return;

  var ERROS = {
    "troca-nao-encontrada": "This swap isn't available.",
    "troca-encerrada": "This swap is already closed.",
    "texto-invalido": "Write a message between 1 and 500 characters.",
    "muitas-mensagens": "You are sending messages too fast. Wait a moment and try again.",
    "muitas-denuncias": "You have sent several reports today. The team will look at them.",
    "motivo-invalido": "Pick what happened.",
    "sem-login": "Please log in again."
  };
  var ESTADOS = { combinando: "In progress", concluida: "Done", cancelada: "Cancelled" };
  var INTERVALO = 4000;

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
  function semMovimento() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var id = "";
  var painel = porId("chat");          // o painel inteiro do chat (fica guardado em #chat-guarda quando fechado)
  var guarda = porId("chat-guarda");
  var carregando = porId("chat-carregando");
  var caixaErro = porId("chat-erro");
  var tela = porId("tela");
  var aoMudarTroca = null;            // avisa a página quando a troca termina (para mover o cartão para Past requests)
  var soDenuncia = null;              // denúncia feita pela sub-aba Past requests (sem chat aberto)

  function mostrarErro(texto, comTentar) {
    carregando.hidden = true;
    tela.hidden = true;
    porId("chat-erro-texto").textContent = texto;
    porId("chat-tentar").hidden = !comTentar;
    caixaErro.hidden = false;
  }

  var troca = null;
  var vistos = {};
  var ultimoEm = null;
  var temporizador = null;
  var ciclo = 0;
  var buscando = false;

  /* ---------- cabeçalho e estado ---------- */
  // "Not yet": esconde a pergunta nesta aba do navegador (volta se a outra pessoa confirmar de novo)
  function dispensouPergunta(valor) {
    var chave = "troca-nao-" + id;
    try {
      if (valor === undefined) return window.sessionStorage.getItem(chave) === "1";
      if (valor) window.sessionStorage.setItem(chave, "1"); else window.sessionStorage.removeItem(chave);
    } catch (e) { /* sem sessionStorage: a pergunta só volta ao recarregar */ }
    return false;
  }

  // palavras da tela conforme o tipo: troca (swap) ou doação (donation)
  function ehDoacao() { return !!troca && troca.tipo === "doacao"; }
  function palavra() { return ehDoacao() ? "donation" : "swap"; }

  function mostrarTroca() {
    var doacao = ehDoacao();
    var P = palavra();
    // palavras do chat conforme o tipo (o cabeçalho com o nome fica no cartão de Requests > Ongoing)
    porId("botao-concluir").textContent = doacao ? "Donation done" : "Swap done";
    porId("botao-cancelar").textContent = doacao ? "Cancel donation" : "Cancel swap";
    porId("sem-mensagens").textContent = doacao
      ? "No messages yet. Say hi and agree on when and where to hand over the book."
      : "No messages yet. Say hi and agree on when and where to swap the books.";
    porId("aviso-privacidade").textContent = "Be kind and keep it about the " + P + ". Don't share personal details, like your address or phone number. If someone reports this chat, the site team can read it.";
    var estado = porId("estado");
    estado.textContent = ESTADOS[troca.status] || troca.status;
    estado.className = "troca__estado troca__estado--" + troca.status;
    var aberta = troca.status === "combinando";
    var euConfirmei = !!troca.eu_confirmei;
    var outraConfirmou = !!troca.outra_confirmou;
    var outra = troca.outra_pessoa || "the other person";
    porId("botao-concluir").hidden = euConfirmei;
    porId("botao-desfazer").hidden = !euConfirmei;
    var espera = porId("espera");
    espera.hidden = !(aberta && euConfirmei);
    espera.textContent = "You said the " + P + " is done. Waiting for " + outra + " to confirm.";
    if (!outraConfirmou) dispensouPergunta(false);
    var pergunta = porId("pergunta");
    pergunta.hidden = !(aberta && outraConfirmou && !euConfirmei && !dispensouPergunta());
    porId("pergunta-texto").textContent = outra + " says the " + P + " is done. " + (doacao ? "Did you hand over the book?" : "Did you swap the books?");
    var denunciar = porId("botao-denunciar");
    denunciar.textContent = troca.denunciei ? "Reported" : "Report this chat";
    denunciar.disabled = !!troca.denunciei;
    porId("acoes").hidden = !aberta;
    porId("form-mensagem").hidden = !aberta;
    porId("aviso-privacidade").hidden = !aberta;
    var fechada = porId("fechada");
    fechada.hidden = aberta;
    if (!aberta) {
      fechada.textContent = troca.status === "concluida"
        ? "This " + P + " is done. The chat is closed."
        : "This " + P + " was cancelled. The chat is closed.";
    }
  }

  async function lerTroca() {
    var r = await window.TROCA_CLIENTE.rpc("minhas_trocas");
    if (r.error) throw r.error;
    var achou = (r.data || []).filter(function (t) { return t.id === id; })[0];
    if (!achou) { var e = new Error("troca-nao-encontrada"); throw e; }
    return achou;
  }

  /* ---------- mensagens ---------- */
  var caixa = porId("mensagens");

  function hora(iso) {
    try {
      var d = new Date(iso);
      var h = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      if (d.toDateString() === new Date().toDateString()) return h;
      return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + ", " + h;
    } catch (e) { return ""; }
  }

  function perto() { return caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 80; }

  function acrescentar(lista, forcar) {
    var novas = lista.filter(function (m) { return !vistos[m.id]; });
    if (!novas.length) return;
    var descer = forcar || perto();
    porId("sem-mensagens").hidden = true;
    novas.forEach(function (m) {
      vistos[m.id] = true;
      var linha = el("div", "mensagem " + (m.minha ? "mensagem--minha" : "mensagem--outra"));
      linha.appendChild(el("p", "mensagem__texto", m.texto));
      linha.appendChild(el("p", "mensagem__meta", (m.minha ? "You" : (m.autor || "Them")) + " \u00b7 " + hora(m.criado_em)));
      caixa.appendChild(linha);
      if (!ultimoEm || String(m.criado_em) > String(ultimoEm)) ultimoEm = m.criado_em;
    });
    if (descer) caixa.scrollTop = caixa.scrollHeight;
  }

  async function buscarMensagens(forcarDescer) {
    if (buscando) return;
    buscando = true;
    try {
      var args = { p_troca: id };
      if (ultimoEm) args.p_depois = ultimoEm;
      var r = await window.TROCA_CLIENTE.rpc("mensagens_da_troca", args);
      if (r.error) throw r.error;
      acrescentar(r.data || [], !!forcarDescer);
    } finally {
      buscando = false;
    }
  }

  /* ---------- atualização periódica ---------- */
  function parar() { if (temporizador) { window.clearInterval(temporizador); temporizador = null; } }
  function iniciar() {
    parar();
    if (!id || !troca || troca.status !== "combinando" || document.hidden) return;
    temporizador = window.setInterval(async function () {
      ciclo++;
      try {
        await buscarMensagens(false);
        if (ciclo % 3 === 0) await atualizarEstado();
      } catch (e) { /* tenta de novo no próximo ciclo */ }
    }, INTERVALO);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { parar(); return; }
    if (id && troca && !soDenuncia) { buscarMensagens(false).catch(function () {}); atualizarEstado().catch(function () {}); }
    iniciar();
  });

  async function atualizarEstado() {
    var nova = await lerTroca();
    var mudou = nova.status !== troca.status || !!nova.eu_confirmei !== !!troca.eu_confirmei || !!nova.outra_confirmou !== !!troca.outra_confirmou;
    troca = nova;
    if (mudou) {
      mostrarTroca();
      if (troca.status !== "combinando") {
        parar();
        await buscarMensagens(false).catch(function () {});
        avisarFim();
      }
    }
  }

  // depois de confirmar, desfazer ou cancelar: relê a troca e ajusta a tela
  async function recarregarTroca() {
    troca = await lerTroca();
    mostrarTroca();
    if (troca.status !== "combinando") {
      parar();
      await buscarMensagens(false).catch(function () {});
      avisarFim();
    } else {
      iniciar();
    }
  }

  // a troca terminou: mostra a mensagem por 2,5 s e avisa a página (o cartão vai para Past requests)
  function avisarFim() {
    var cb = aoMudarTroca;
    if (cb) window.setTimeout(function () { cb(); }, 2500);
  }

  /* ---------- enviar ---------- */
  var texto = porId("texto");
  var botaoEnviar = porId("botao-enviar");
  var erroEnvio = porId("erro-envio");
  var enviando = false;

  function atualizarForm() {
    porId("contador").textContent = texto.value.length + " / 500";
    botaoEnviar.disabled = enviando || !texto.value.trim();
  }
  texto.addEventListener("input", atualizarForm);
  texto.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (!botaoEnviar.disabled) porId("form-mensagem").requestSubmit();
    }
  });

  porId("form-mensagem").addEventListener("submit", async function (e) {
    e.preventDefault();
    var valor = texto.value.trim();
    if (enviando || !valor) return;
    enviando = true;
    atualizarForm();
    erroEnvio.textContent = "";
    try {
      var r = await window.TROCA_CLIENTE.rpc("enviar_mensagem", { p_troca: id, p_texto: valor });
      if (r.error) throw r.error;
      texto.value = "";
      enviando = false;
      atualizarForm();
      await buscarMensagens(true);
      texto.focus();
    } catch (err) {
      enviando = false;
      erroEnvio.textContent = textoDoErro(err);
      atualizarForm();
      if (String(err && err.message).indexOf("troca-encerrada") !== -1) atualizarEstado().catch(function () {});
    }
  });

  /* ---------- concluir e cancelar ---------- */
  var dialogo = porId("dialogo-confirmar");
  var acaoAtual = null;
  var focoAntes = null;
  var executando = false;
  var ACOES = {
    concluir: {
      titulo: "Mark this swap as done?",
      texto: "Do this after you and the other person swapped the books. The swap closes when both of you confirm.",
      botao: "Yes, it's done",
      rpc: "concluir_troca"
    },
    cancelar: {
      titulo: "Cancel this swap?",
      texto: "Both books become available again for other people, and the chat will close.",
      botao: "Cancel swap",
      rpc: "cancelar_troca"
    }
  };

  function fecharDialogo() {
    if (!dialogo.open || dialogo.classList.contains("is-saindo")) return;
    if (semMovimento()) { dialogo.close(); return; }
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
  dialogo.addEventListener("cancel", function (e) { e.preventDefault(); if (!executando) fecharDialogo(); });
  dialogo.addEventListener("click", function (e) { if (e.target === dialogo && !executando) fecharDialogo(); });
  porId("confirmar-voltar").addEventListener("click", function () { if (!executando) fecharDialogo(); });
  dialogo.addEventListener("close", function () {
    if (focoAntes && document.body.contains(focoAntes) && !focoAntes.closest("[hidden]")) focoAntes.focus();
    else texto.focus();
    focoAntes = null;
  });

  function abrirConfirmar(chave, origem) {
    if (dialogo.open || !troca || troca.status !== "combinando") return;
    acaoAtual = Object.assign({}, ACOES[chave]);
    var doacao = ehDoacao(), P = palavra();
    if (chave === "concluir") {
      acaoAtual.titulo = "Mark this " + P + " as done?";
      acaoAtual.texto = doacao
        ? "Do this after the book was handed over. The donation closes when both of you confirm."
        : "Do this after you and the other person swapped the books. The swap closes when both of you confirm.";
      if (troca.outra_confirmou) {
        acaoAtual.titulo = "Confirm the " + P + " is done?";
        acaoAtual.texto = (troca.outra_pessoa || "The other person") + (doacao ? " says the book was handed over. " : " says you already swapped the books. ") + "When you confirm, the " + P + " is done and the chat closes.";
      }
    } else if (chave === "cancelar") {
      acaoAtual.titulo = "Cancel this " + P + "?";
      acaoAtual.texto = doacao
        ? "The book becomes available again for other people, and the chat will close."
        : "Both books become available again for other people, and the chat will close.";
      acaoAtual.botao = "Cancel " + P;
    }
    focoAntes = origem;
    porId("confirmar-titulo").textContent = acaoAtual.titulo;
    porId("confirmar-texto").textContent = acaoAtual.texto;
    porId("confirmar-ok").textContent = acaoAtual.botao;
    porId("confirmar-erro").textContent = "";
    dialogo.showModal();
  }
  porId("botao-concluir").addEventListener("click", function (e) { abrirConfirmar("concluir", e.currentTarget); });
  porId("pergunta-sim").addEventListener("click", function (e) { abrirConfirmar("concluir", e.currentTarget); });
  porId("pergunta-nao").addEventListener("click", function () {
    dispensouPergunta(true);
    porId("pergunta").hidden = true;
    texto.focus();
  });
  porId("botao-desfazer").addEventListener("click", async function (e) {
    var botao = e.currentTarget;
    botao.disabled = true;
    porId("erro-acao").textContent = "";
    try {
      var r = await window.TROCA_CLIENTE.rpc("desfazer_confirmacao", { p_troca: id });
      if (r.error) throw r.error;
      await recarregarTroca();
      porId("botao-concluir").focus();
    } catch (err) {
      porId("erro-acao").textContent = textoDoErro(err);
      if (String(err && err.message).indexOf("troca-encerrada") !== -1) atualizarEstado().catch(function () {});
    } finally {
      botao.disabled = false;
    }
  });
  porId("botao-cancelar").addEventListener("click", function (e) { abrirConfirmar("cancelar", e.currentTarget); });

  porId("form-confirmar").addEventListener("submit", async function (e) {
    e.preventDefault();
    if (executando || !acaoAtual) return;
    executando = true;
    var ok = porId("confirmar-ok");
    ok.disabled = true;
    porId("confirmar-erro").textContent = "";
    try {
      var r = await window.TROCA_CLIENTE.rpc(acaoAtual.rpc, { p_troca: id });
      if (r.error) throw r.error;
      executando = false;
      ok.disabled = false;
      focoAntes = null;
      fecharDialogo();
      await recarregarTroca();
    } catch (err) {
      executando = false;
      ok.disabled = false;
      porId("confirmar-erro").textContent = textoDoErro(err);
      if (String(err && err.message).indexOf("troca-encerrada") !== -1) {
        atualizarEstado().catch(function () {});
      }
    }
  });

  /* ---------- denunciar a conversa ---------- */
  var dialogoDen = porId("dialogo-denunciar");
  var formDen = porId("form-denunciar");
  var detalheDen = porId("denunciar-detalhe");
  var botaoDen = porId("denunciar-enviar");
  var enviandoDen = false;

  function fecharDen() {
    if (!dialogoDen.open || dialogoDen.classList.contains("is-saindo")) return;
    if (semMovimento()) { dialogoDen.close(); return; }
    var feito = false;
    function fim() {
      if (feito) return;
      feito = true;
      dialogoDen.removeEventListener("animationend", aoAcabar);
      dialogoDen.classList.remove("is-saindo");
      if (dialogoDen.open) dialogoDen.close();
    }
    function aoAcabar(e) { if (e.target === dialogoDen) fim(); }
    dialogoDen.addEventListener("animationend", aoAcabar);
    dialogoDen.classList.add("is-saindo");
    window.setTimeout(fim, 400);
  }
  dialogoDen.addEventListener("cancel", function (e) { e.preventDefault(); if (!enviandoDen) fecharDen(); });
  dialogoDen.addEventListener("click", function (e) { if (e.target === dialogoDen && !enviandoDen) fecharDen(); });
  porId("denunciar-voltar").addEventListener("click", function () { if (!enviandoDen) fecharDen(); });
  var focoAntesDen = null;
  dialogoDen.addEventListener("close", function () {
    if (soDenuncia) { soDenuncia = null; id = ""; troca = null; }  // fechou sem enviar
    if (focoAntesDen && document.body.contains(focoAntesDen) && !focoAntesDen.disabled) { focoAntesDen.focus(); focoAntesDen = null; return; }
    focoAntesDen = null;
    var b = porId("botao-denunciar");
    if (!painel.hidden && !b.disabled) b.focus(); else if (!painel.hidden) texto.focus();
  });

  function atualizarDen() {
    porId("denunciar-contador").textContent = detalheDen.value.length + " / 300";
    botaoDen.disabled = enviandoDen || !formDen.querySelector("input[name=motivo]:checked");
  }
  formDen.addEventListener("change", atualizarDen);
  detalheDen.addEventListener("input", atualizarDen);

  function abrirDen() {
    formDen.reset();
    porId("denunciar-erro").textContent = "";
    atualizarDen();
    dialogoDen.showModal();
  }
  porId("botao-denunciar").addEventListener("click", function () {
    if (dialogoDen.open || !troca || troca.denunciei) return;
    abrirDen();
  });

  formDen.addEventListener("submit", async function (e) {
    e.preventDefault();
    var escolhido = formDen.querySelector("input[name=motivo]:checked");
    if (enviandoDen || !escolhido) return;
    enviandoDen = true;
    atualizarDen();
    porId("denunciar-erro").textContent = "";
    try {
      var r = await window.TROCA_CLIENTE.rpc("denunciar_troca", {
        p_troca: id,
        p_motivo: escolhido.value,
        p_detalhe: detalheDen.value.trim() || null
      });
      if (r.error) throw r.error;
      enviandoDen = false;
      troca.denunciei = true;
      if (soDenuncia) {
        var feito = soDenuncia;
        soDenuncia = null;
        id = "";
        troca = null;
        fecharDen();
        feito();
      } else {
        mostrarTroca();
        porId("denuncia-ok").hidden = false;
        fecharDen();
      }
    } catch (err) {
      enviandoDen = false;
      porId("denunciar-erro").textContent = textoDoErro(err);
      atualizarDen();
    }
  });

  /* ---------- abrir e fechar (usado pela página Requests) ---------- */
  var geracao = 0;   // descarta respostas que chegam depois de trocar de chat

  async function carregar() {
    var minha = ++geracao;
    carregando.hidden = false;
    caixaErro.hidden = true;
    tela.hidden = true;
    try {
      var conta = await window.TROCA_PRONTO;
      if (!conta || minha !== geracao) return;
      var t = await lerTroca();
      if (minha !== geracao) return;
      troca = t;
      mostrarTroca();
      await buscarMensagens(true);
      if (minha !== geracao) return;
      carregando.hidden = true;
      tela.hidden = false;
      caixa.scrollTop = caixa.scrollHeight;
      atualizarForm();
      iniciar();
    } catch (e) {
      if (minha !== geracao) return;
      var nao = String(e && e.message).indexOf("troca-nao-encontrada") !== -1;
      mostrarErro(nao ? "This swap isn't available. It may not exist, or it isn't yours." : "We couldn't load the chat. Check your connection and try again.", !nao);
    }
  }
  porId("chat-tentar").addEventListener("click", carregar);

  function limpar() {
    parar();
    geracao++;
    troca = null;
    vistos = {};
    ultimoEm = null;
    ciclo = 0;
    Array.prototype.slice.call(caixa.querySelectorAll(".mensagem")).forEach(function (m) { caixa.removeChild(m); });
    porId("sem-mensagens").hidden = false;
    texto.value = "";
    erroEnvio.textContent = "";
    porId("erro-acao").textContent = "";
    porId("denuncia-ok").hidden = true;
    atualizarForm();
  }

  function fechar() {
    limpar();
    id = "";
    aoMudarTroca = null;
    painel.hidden = true;
    guarda.appendChild(painel);
  }

  function abrir(novoId, onde, aoMudar) {
    if (!UUID.test(novoId || "")) return false;
    if (dialogoDen.open || dialogo.open) return false;
    limpar();
    soDenuncia = null;
    id = novoId;
    aoMudarTroca = aoMudar || null;
    onde.appendChild(painel);
    painel.hidden = false;
    carregar();
    return true;
  }

  // denúncia a partir da sub-aba Past requests: fecha o chat aberto (se houver) e abre só a janela
  function denunciar(t, aoFeito, origem) {
    if (!t || !UUID.test(t.id || "") || t.denunciei || dialogoDen.open || dialogo.open) return;
    fechar();
    id = t.id;
    troca = t;
    soDenuncia = aoFeito || function () {};
    focoAntesDen = origem || null;
    abrirDen();
  }

  window.TROCA_CHAT = {
    abrir: abrir,
    fechar: fechar,
    denunciar: denunciar,
    idAberto: function () { return soDenuncia ? "" : id; }
  };
})();
