/* ==========================================================
   Tela "My books" (meus-livros.html): lista os exemplares da pessoa e deixa
   editar (oferta, observação, disponível) ou remover cada um.

   - Consulta a tabela exemplares filtrando pelo dono (a política atual deixa
     quem está logado VER todos os exemplares, para a busca de livros que virá
     depois, então o filtro aqui é de propósito).
   - Editar e remover também filtram pelo dono, e o banco só deixa o dono
     mexer no próprio exemplar (RLS). Um "update"/"delete" que não achar a
     linha NÃO dá erro no Supabase, por isso pedimos a linha de volta
     (.select) e tratamos "0 linhas" como falha.
   - Só o exemplar é alterado ou removido. O livro do catálogo (título, autor,
     capa) é compartilhado e não muda aqui.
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
  var itens = [];          // os exemplares na tela, do mais novo para o mais antigo
  // Botão ocupado: a rodinha pequena vem antes do texto ("Saving…").
  function botaoComRoda(botao, texto) {
    botao.textContent = "";
    var r = document.createElement("span");
    r.className = "roda-botao";
    r.setAttribute("aria-hidden", "true");
    botao.appendChild(r);
    botao.appendChild(document.createTextNode(texto));
  }

  var ocupado = false;     // true enquanto um pedido ao banco está em andamento

  function semMovimento() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  // Fecha um <dialog> com a animação de saída (a mesma do pop-up da tela "Add a book")
  function fecharDialogo(dlg, valor) {
    if (!dlg.open || dlg.classList.contains("is-saindo")) return;
    if (semMovimento()) { dlg.close(valor); return; }
    var feito = false;
    function fim() {
      if (feito) return;
      feito = true;
      dlg.removeEventListener("animationend", aoAcabar);
      dlg.classList.remove("is-saindo");
      if (dlg.open) dlg.close(valor);
    }
    function aoAcabar(e) { if (e.target === dlg) fim(); }
    dlg.addEventListener("animationend", aoAcabar);
    dlg.classList.add("is-saindo");
    window.setTimeout(fim, 400); // garantia: fecha mesmo se o navegador não avisar
  }

  // Esc e clique no fundo fecham com animação (e não enquanto grava)
  function prepararDialogo(dlg) {
    dlg.addEventListener("cancel", function (e) {
      e.preventDefault();
      if (!ocupado) fecharDialogo(dlg, "");
    });
    dlg.addEventListener("click", function (e) {
      if (e.target === dlg && !ocupado) fecharDialogo(dlg, "");
    });
  }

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
    li.dataset.id = item.id;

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
    var generos = livro.generos || [];
    generos.forEach(function (g) {
      var nomeDoGenero = window.TROCA_GENEROS.nome(g);
      if (nomeDoGenero) etiquetas.appendChild(el("span", "meu-livro__genero", nomeDoGenero));
    });
    if (!generos.length) etiquetas.appendChild(el("span", "meu-livro__sem-genero", "No genre yet"));
    if (livro.idioma && window.TROCA_IDIOMAS.nome(livro.idioma)) {
      etiquetas.appendChild(el("span", "meu-livro__idioma", window.TROCA_IDIOMAS.nome(livro.idioma)));
    }
    corpo.appendChild(etiquetas);
    if (item.observacao) corpo.appendChild(el("p", "meu-livro__obs", item.observacao));
    li.appendChild(corpo);

    var acoes = el("div", "meu-livro__acoes");
    var nome = livro.titulo || "this book";
    var editar = el("button", "meu-livro__botao", "Edit");
    editar.type = "button";
    editar.setAttribute("aria-label", "Edit " + nome);
    editar.addEventListener("click", function () { abrirEdicao(item.id, editar); });
    var remover = el("button", "meu-livro__botao meu-livro__botao--remover", "Remove");
    remover.type = "button";
    remover.setAttribute("aria-label", "Remove " + nome);
    remover.addEventListener("click", function () { abrirRemocao(item.id, remover); });
    acoes.appendChild(editar);
    acoes.appendChild(remover);
    li.appendChild(acoes);
    return li;
  }

  function atualizarCabecalho() {
    titulo.textContent = itens.length ? "My books (" + itens.length + ")" : "My books";
    lead.textContent = itens.length === 1
      ? "The book you have added to Book Swap."
      : "The books you have added to Book Swap.";
  }

  function mostrarLista() {
    lista.textContent = "";
    itens.forEach(function (item) { lista.appendChild(montarCartao(item)); });
    atualizarCabecalho();
    mostrarSo("lista");
  }

  function acharItem(id) {
    for (var i = 0; i < itens.length; i++) if (itens[i].id === id) return i;
    return -1;
  }

  function cartaoDe(id) {
    return lista.querySelector('li[data-id="' + id + '"]');
  }

  /* ---------- Editar ---------- */
  var dialogoEditar = porId("dialogo-editar");
  var formEditar = porId("form-editar");
  var editarLivro = porId("editar-livro");
  var editarObs = porId("editar-obs");
  var editarDisp = porId("editar-disponivel");
  var editarContagem = porId("editar-contagem");
  var editarErro = porId("editar-erro");
  var editarSalvar = porId("editar-salvar");
  var editarCancelar = porId("editar-cancelar");
  var editando = null;     // { id, foco }

  // gênero e idioma: só aparecem se o livro ainda não tem (quem tem o exemplar pode completar)
  var grupoGeneros = porId("editar-grupo-generos");
  var listaGeneros = porId("editar-generos");
  var grupoIdioma = porId("editar-grupo-idioma");
  var campoIdioma = porId("editar-idioma");
  window.TROCA_GENEROS.lista.forEach(function (g) {
    var rotulo = el("label", "chip-genero");
    var caixa = document.createElement("input");
    caixa.type = "checkbox";
    caixa.value = g.id;
    rotulo.appendChild(caixa);
    rotulo.appendChild(el("span", "", g.nome));
    listaGeneros.appendChild(rotulo);
  });
  window.TROCA_IDIOMAS.lista.forEach(function (i) {
    var opcao = el("option", "", i.nome);
    opcao.value = i.id;
    campoIdioma.appendChild(opcao);
  });
  function generosMarcados() {
    return Array.prototype.map.call(listaGeneros.querySelectorAll("input:checked"), function (i) { return i.value; });
  }
  function atualizarLimiteDeGeneros() {
    var cheio = generosMarcados().length >= 2;
    listaGeneros.querySelectorAll("input").forEach(function (i) { i.disabled = cheio && !i.checked; });
  }
  listaGeneros.addEventListener("change", atualizarLimiteDeGeneros);

  prepararDialogo(dialogoEditar);

  function contarObs() {
    editarContagem.textContent = editarObs.value.length + " / 200";
  }
  editarObs.addEventListener("input", contarObs);

  function ofertaEscolhida() {
    var marcado = formEditar.querySelector('input[name="oferta"]:checked');
    return marcado ? marcado.value : "";
  }

  function abrirEdicao(id, foco) {
    var i = acharItem(id);
    if (i < 0 || ocupado || dialogoEditar.open) return;
    var item = itens[i];
    editando = { id: id, foco: foco };
    editarLivro.textContent = (item.livros && item.livros.titulo) || "";
    var radio = formEditar.querySelector('input[name="oferta"][value="' + item.oferta + '"]');
    if (radio) radio.checked = true;
    editarDisp.checked = item.disponivel !== false;
    editarObs.value = item.observacao || "";
    contarObs();
    var livroDoItem = item.livros || {};
    var semGenero = !(livroDoItem.generos && livroDoItem.generos.length);
    var semIdioma = !livroDoItem.idioma;
    listaGeneros.querySelectorAll("input").forEach(function (i) { i.checked = false; i.disabled = false; });
    campoIdioma.value = "";
    grupoGeneros.hidden = !semGenero;
    grupoIdioma.hidden = !semIdioma;
    editarErro.textContent = "";
    editarSalvar.disabled = false;
    editarCancelar.disabled = false;
    dialogoEditar.showModal();
    editarObs.blur();
    var primeiro = formEditar.querySelector('input[name="oferta"]:checked') ||
                   formEditar.querySelector('input[name="oferta"]');
    if (primeiro) primeiro.focus();
  }

  dialogoEditar.addEventListener("close", function () {
    var foco = editando && editando.foco;
    editando = null;
    // o cartão pode ter sido refeito: procura o botão "Edit" novo
    if (foco && !document.body.contains(foco)) {
      var volta = window.__meusLivrosFocoDepois;
      foco = volta && document.body.contains(volta) ? volta : null;
    }
    window.__meusLivrosFocoDepois = null;
    if (foco) foco.focus();
  });

  editarCancelar.addEventListener("click", function () {
    if (!ocupado) fecharDialogo(dialogoEditar, "");
  });

  formEditar.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (ocupado || !editando) return;
    var id = editando.id;
    var i = acharItem(id);
    if (i < 0) { fecharDialogo(dialogoEditar, ""); return; }
    var oferta = ofertaEscolhida();
    if (!oferta) { editarErro.textContent = "Choose what you want to do with the book."; return; }
    var obs = editarObs.value.trim();
    if (obs.length > 200) { editarErro.textContent = "The note can have at most 200 characters."; return; }
    var disponivel = editarDisp.checked;
    var antes = itens[i];
    var generosNovos = grupoGeneros.hidden ? [] : generosMarcados();
    var idiomaNovo = grupoIdioma.hidden ? "" : campoIdioma.value;
    var mudouClassificacao = generosNovos.length > 0 || Boolean(idiomaNovo);
    var mudouExemplar = !(oferta === antes.oferta && obs === (antes.observacao || "") && disponivel === (antes.disponivel !== false));
    // nada mudou: só fecha
    if (!mudouExemplar && !mudouClassificacao) {
      fecharDialogo(dialogoEditar, "");
      return;
    }
    ocupado = true;
    editarSalvar.disabled = true;
    editarCancelar.disabled = true;
    botaoComRoda(editarSalvar, "Saving…");
    editarErro.textContent = "";
    try {
      var c = window.TROCA_CLIENTE;
      // 1) gênero/idioma do livro (a função só preenche o que está vazio e só para quem tem o exemplar)
      if (mudouClassificacao) {
        var cl = await c.rpc("completar_classificacao", {
          p_isbn13: antes.livros.isbn13,
          p_generos: generosNovos.length ? generosNovos : null,
          p_idioma: idiomaNovo || null
        });
        if (cl.error || !cl.data) throw cl.error || new Error("sem resposta");
        itens.forEach(function (outro) {
          if (outro.livros && outro.livros.isbn13 === antes.livros.isbn13) {
            outro.livros.generos = cl.data.generos || [];
            outro.livros.idioma = cl.data.idioma || null;
          }
        });
      }
      // 2) oferta, observação e disponibilidade do exemplar
      var novo = { oferta: antes.oferta, observacao: antes.observacao, disponivel: antes.disponivel };
      if (mudouExemplar) {
        var r = await c.from("exemplares")
          .update({ oferta: oferta, observacao: obs || null, disponivel: disponivel })
          .eq("id", id)
          .eq("dono_id", dono.id)
          .select("id, oferta, observacao, disponivel");
        if (r.error) throw r.error;
        if (!r.data || !r.data.length) throw new Error("nenhuma linha alterada");
        novo = r.data[0];
      }
      var j = acharItem(id);
      if (j >= 0) {
        itens[j].oferta = novo.oferta;
        itens[j].observacao = novo.observacao;
        itens[j].disponivel = novo.disponivel;
        var velho = cartaoDe(id);
        var cartao = montarCartao(itens[j]);
        cartao.classList.add("is-salvo");
        if (velho) velho.replaceWith(cartao); else lista.appendChild(cartao);
        window.__meusLivrosFocoDepois = cartao.querySelector(".meu-livro__botao");
        window.setTimeout(function () { cartao.classList.remove("is-salvo"); }, 1400);
      }
      ocupado = false;
      editarSalvar.textContent = "Save changes";
      fecharDialogo(dialogoEditar, "salvo");
    } catch (erroSalvar) {
      ocupado = false;
      editarSalvar.disabled = false;
      editarCancelar.disabled = false;
      editarSalvar.textContent = "Save changes";
      editarErro.textContent = "We couldn't save your changes. Check your internet and try again.";
    }
  });

  /* ---------- Remover ---------- */
  var dialogoRemover = porId("dialogo-remover");
  var formRemover = porId("form-remover");
  var removerTexto = porId("remover-texto");
  var removerErro = porId("remover-erro");
  var removerManter = porId("remover-manter");
  var removerConfirmar = porId("remover-confirmar");
  var removendo = null;    // { id, foco }

  prepararDialogo(dialogoRemover);

  function abrirRemocao(id, foco) {
    var i = acharItem(id);
    if (i < 0 || ocupado || dialogoRemover.open) return;
    var nome = (itens[i].livros && itens[i].livros.titulo) || "This book";
    removendo = { id: id, foco: foco };
    removerTexto.textContent = "\u201c" + nome + "\u201d will be removed from your books and nobody will be able to ask for it. You can add it again later.";
    removerErro.textContent = "";
    removerManter.disabled = false;
    removerConfirmar.disabled = false;
    dialogoRemover.showModal();
    removerManter.focus();
  }

  dialogoRemover.addEventListener("close", function () {
    var foco = removendo && removendo.foco;
    removendo = null;
    if (foco && document.body.contains(foco)) foco.focus();
  });

  removerManter.addEventListener("click", function () {
    if (!ocupado) fecharDialogo(dialogoRemover, "");
  });

  // tira o cartão da tela (com uma saída suave) e atualiza título e contagem
  function tirarCartao(id, depois) {
    var cartao = cartaoDe(id);
    var i = acharItem(id);
    if (i >= 0) itens.splice(i, 1);
    function terminar() {
      if (cartao && cartao.parentNode) cartao.remove();
      atualizarCabecalho();
      if (!itens.length) mostrarSo("vazio");
      if (depois) depois();
    }
    if (!cartao || semMovimento()) { terminar(); return; }
    var feito = false;
    function fim() {
      if (feito) return;
      feito = true;
      terminar();
    }
    cartao.addEventListener("animationend", function (e) { if (e.target === cartao) fim(); });
    cartao.classList.add("is-removendo");
    window.setTimeout(fim, 500);
  }

  formRemover.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (ocupado || !removendo) return;
    var id = removendo.id;
    ocupado = true;
    removerConfirmar.disabled = true;
    removerManter.disabled = true;
    botaoComRoda(removerConfirmar, "Removing…");
    removerErro.textContent = "";
    try {
      var c = window.TROCA_CLIENTE;
      var r = await c.from("exemplares")
        .delete()
        .eq("id", id)
        .eq("dono_id", dono.id)
        .select("id");
      if (r.error) throw r.error;
      if (!r.data || !r.data.length) throw new Error("nenhuma linha removida");
      ocupado = false;
      removerConfirmar.textContent = "Remove";
      // o foco vai para o "Edit" do próximo cartão (ou para o título, se não sobrar nenhum)
      var cartao = cartaoDe(id);
      var proximo = cartao && (cartao.nextElementSibling || cartao.previousElementSibling);
      removendo.foco = proximo ? proximo.querySelector(".meu-livro__botao") : null;
      if (!removendo.foco) { titulo.tabIndex = -1; removendo.foco = titulo; }
      fecharDialogo(dialogoRemover, "removido");
      tirarCartao(id);
    } catch (erroRemover) {
      ocupado = false;
      removerConfirmar.disabled = false;
      removerManter.disabled = false;
      removerConfirmar.textContent = "Remove";
      removerErro.textContent = "We couldn't remove the book. Check your internet and try again.";
    }
  });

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
        .select("id, oferta, observacao, disponivel, criado_em, livros(isbn13, titulo, autores, capa_url, generos, idioma)")
        .eq("dono_id", dono.id)
        .order("criado_em", { ascending: false });
      if (r.error) throw r.error;
      itens = r.data || [];
      if (!itens.length) {
        titulo.textContent = "My books";
        mostrarSo("vazio");
        return;
      }
      mostrarLista();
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
