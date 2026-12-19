/* ==========================================================
   Tela inicial: busca de livros + ofertas (home.html).

   - Sem texto e sem filtros: mostra "Books for you" (ofertas_para_mim): metade parecida com o
     que a pessoa já tem, metade de gêneros variados, tudo misturado e SEM etiquetas.
   - "Books for you" é uma fileira de 5 livros por vez (3 ou 2 em telas estreitas), com seta para os próximos
     (a fileira desliza). Os 9 livros + a caixa "See all books" no 10º lugar; ela leva a home.html#all.
   - Tela "All books" (home.html#all): tela com TODOS os livros disponíveis, em ordem alfabética
     (todos_os_livros). Na mesma página; o endereço #all liga e desliga esse modo (hashchange).
   - Com texto ou filtros: busca na tabela de todos os outros alunos (buscar_livros).
     Só entram exemplares disponíveis que NÃO são da própria pessoa.
   - Histórico: as últimas buscas ficam no banco (tabela buscas, só a própria pessoa vê).
     Ao clicar na barra ele desliza para baixo mostrando 5; dá para rolar para ver as mais antigas.
   - Tudo que vem do banco é mostrado com textContent (nunca como HTML).
   - A moldura (barra de cima, aba lateral) e o login vêm de js/shell.js.
   ========================================================== */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO) return;

  var POR_PAGINA = 24;
  var NOMES_DA_OFERTA = { troca: "Swap", doacao: "Donate", ambos: "Either" };

  function porId(id) { return document.getElementById(id); }
  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }
  function semMovimento() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  var campoTermo = porId("termo");
  var formBusca = porId("form-busca");
  var historicoCaixa = porId("historico");
  var historicoLista = porId("historico-lista");
  var botaoFiltros = porId("botao-filtros");
  var contagemFiltros = porId("contagem-filtros");
  var painelFiltros = porId("painel-filtros");
  var filtrosErro = porId("filtros-erro");
  var campoPagMin = porId("pag-min");
  var campoPagMax = porId("pag-max");
  var titulo = porId("ofertas-titulo");
  var status = porId("ofertas-status");
  var grade = porId("ofertas-grade");
  var botaoMais = porId("ver-mais");
  var linkTodos = porId("todos-os-livros");
  var secaoHome = porId("home-secao");
  var carrossel = porId("carrossel");
  var setaAnt = porId("seta-ant");
  var setaProx = porId("seta-prox");
  var LIVROS_NO_CARROSSEL = 9;   // 9 livros + a caixa "See all books" = 10 lugares
  var paginaCarrossel = 0;

  var estado = { termo: "", generos: [], pagMin: null, pagMax: null, idiomas: [], oferta: "" };
  var itens = [];          // o que está na grade
  var temMais = false;
  var buscaAproximada = false; // true quando os resultados são só parecidos com o texto digitado (erro de digitação)
  var pedido = 0;          // número do pedido em andamento (respostas velhas são ignoradas)
  var historico = [];      // [{ id, termo }], da mais nova para a mais antiga

  /* ---------- filtros ---------- */
  function montarChips(destino, lista, nome) {
    lista.forEach(function (g) {
      var rotulo = el("label", "chip");
      var caixa = document.createElement("input");
      caixa.type = "checkbox";
      caixa.name = nome;
      caixa.value = g.id;
      rotulo.appendChild(caixa);
      rotulo.appendChild(el("span", "", g.nome));
      destino.appendChild(rotulo);
    });
  }
  montarChips(porId("filtro-generos"), window.TROCA_GENEROS.lista, "filtro-genero");
  montarChips(porId("filtro-idiomas"), window.TROCA_IDIOMAS.lista, "filtro-idioma");

  function marcados(nome) {
    return Array.prototype.map.call(painelFiltros.querySelectorAll('input[name="' + nome + '"]:checked'), function (i) { return i.value; });
  }

  function temFiltro() {
    return estado.generos.length > 0 || estado.pagMin !== null || estado.pagMax !== null ||
           estado.idiomas.length > 0 || estado.oferta !== "";
  }

  function modoBusca() { return estado.termo !== "" || temFiltro(); }
  // "Show all books": lista de todos os livros, em ordem alfabética (endereço home.html#all)
  function modoTodos() { return window.location.hash === "#all"; }

  function atualizarContagem() {
    var n = (estado.generos.length ? 1 : 0) + (estado.pagMin !== null || estado.pagMax !== null ? 1 : 0) +
            (estado.idiomas.length ? 1 : 0) + (estado.oferta ? 1 : 0);
    contagemFiltros.textContent = String(n);
    contagemFiltros.hidden = n === 0;
    botaoFiltros.setAttribute("aria-label", n ? "Filters (" + n + " active)" : "Filters");
  }

  // lê os filtros da tela; devolve false (e mostra o erro) se algo estiver errado
  function lerFiltros() {
    filtrosErro.textContent = "";
    function numero(campo) {
      var t = campo.value.trim();
      if (t === "") return { ok: true, valor: null };
      if (!/^\d{1,5}$/.test(t)) return { ok: false };
      var n = parseInt(t, 10);
      return n >= 1 && n <= 20000 ? { ok: true, valor: n } : { ok: false };
    }
    var min = numero(campoPagMin);
    var max = numero(campoPagMax);
    if (!min.ok || !max.ok) {
      filtrosErro.textContent = "Pages must be numbers between 1 and 20000.";
      return false;
    }
    if (min.valor !== null && max.valor !== null && min.valor > max.valor) {
      filtrosErro.textContent = "The minimum can't be above the maximum.";
      return false;
    }
    var oferta = painelFiltros.querySelector('input[name="filtro-oferta"]:checked');
    estado.generos = marcados("filtro-genero");
    estado.idiomas = marcados("filtro-idioma");
    estado.pagMin = min.valor;
    estado.pagMax = max.valor;
    estado.oferta = oferta ? oferta.value : "";
    atualizarContagem();
    return true;
  }

  function termoDigitado() { return campoTermo.value.trim().replace(/\s+/g, " "); }

  var relogioDosFiltros = null;
  function filtrosMudaram(rapido) {
    window.clearTimeout(relogioDosFiltros);
    relogioDosFiltros = window.setTimeout(function () {
      estado.termo = termoDigitado(); // o que está escrito na barra vale junto com os filtros
      if (lerFiltros()) buscar(true);
    }, rapido ? 0 : 350);
  }
  painelFiltros.addEventListener("change", function () { filtrosMudaram(true); });
  [campoPagMin, campoPagMax].forEach(function (campo) {
    campo.addEventListener("input", function () { filtrosMudaram(false); });
  });

  porId("limpar-filtros").addEventListener("click", function () {
    painelFiltros.querySelectorAll('input[type="checkbox"]').forEach(function (i) { i.checked = false; });
    painelFiltros.querySelector('input[name="filtro-oferta"][value=""]').checked = true;
    campoPagMin.value = "";
    campoPagMax.value = "";
    estado.termo = termoDigitado();
    if (lerFiltros()) buscar(true);
  });

  botaoFiltros.addEventListener("click", function () {
    var abrir = painelFiltros.hidden;
    painelFiltros.hidden = !abrir;
    botaoFiltros.setAttribute("aria-expanded", abrir ? "true" : "false");
    if (abrir) fecharHistorico();
  });

  /* ---------- histórico ---------- */
  var historicoAberto = false;
  var devolvendoFoco = false; // true enquanto o código devolve o foco à barra (não deve reabrir o histórico)

  function desenharHistorico() {
    var digitado = campoTermo.value.trim().toLowerCase();
    var visiveis = historico.filter(function (h) { return !digitado || h.termo.toLowerCase().indexOf(digitado) !== -1; });
    historicoLista.textContent = "";
    visiveis.forEach(function (h, i) {
      var li = el("li", "historico__item");
      li.setAttribute("role", "presentation");
      var usar = el("button", "historico__usar", h.termo);
      usar.type = "button";
      usar.setAttribute("role", "option");
      usar.addEventListener("click", function () {
        campoTermo.value = h.termo;
        fecharHistorico();
        enviarBusca();
      });
      var apagar = el("button", "historico__apagar", "\u00d7");
      apagar.type = "button";
      apagar.setAttribute("aria-label", "Remove \u201c" + h.termo + "\u201d from the history");
      apagar.addEventListener("click", function () { apagarDoHistorico(h); });
      li.appendChild(usar);
      li.appendChild(apagar);
      historicoLista.appendChild(li);
    });
    return visiveis.length;
  }

  function abrirHistorico() {
    if (historicoAberto) return;
    if (!desenharHistorico()) return;
    historicoAberto = true;
    historicoCaixa.classList.add("is-aberto");
    campoTermo.setAttribute("aria-expanded", "true");
  }

  function fecharHistorico() {
    if (!historicoAberto) return;
    historicoAberto = false;
    historicoCaixa.classList.remove("is-aberto");
    campoTermo.setAttribute("aria-expanded", "false");
  }

  campoTermo.addEventListener("focus", function () { if (!devolvendoFoco) abrirHistorico(); });
  campoTermo.addEventListener("click", abrirHistorico);
  campoTermo.addEventListener("input", function () {
    if (historicoAberto) { if (!desenharHistorico()) fecharHistorico(); } else abrirHistorico();
  });
  campoTermo.addEventListener("keydown", function (e) {
    if (e.key === "Escape") { fecharHistorico(); return; }
    if (e.key === "ArrowDown") {
      if (!historicoAberto) abrirHistorico();
      var primeiro = historicoLista.querySelector(".historico__usar");
      if (primeiro) { e.preventDefault(); primeiro.focus(); }
    }
  });
  historicoCaixa.addEventListener("keydown", function (e) {
    var botoes = Array.prototype.slice.call(historicoLista.querySelectorAll(".historico__usar"));
    var i = botoes.indexOf(document.activeElement);
    if (e.key === "Escape") {
      fecharHistorico();
      devolvendoFoco = true;
      campoTermo.focus();
      devolvendoFoco = false;
    }
    else if (e.key === "ArrowDown" && i >= 0 && i < botoes.length - 1) { e.preventDefault(); botoes[i + 1].focus(); }
    else if (e.key === "ArrowUp" && i >= 0) { e.preventDefault(); (i === 0 ? campoTermo : botoes[i - 1]).focus(); }
  });
  // clicar fora fecha
  document.addEventListener("click", function (e) {
    if (historicoAberto && !porId("busca").contains(e.target)) fecharHistorico();
  });
  // sair da barra pelo teclado (Tab) para fora também fecha
  porId("busca").addEventListener("focusout", function (e) {
    if (historicoAberto && e.relatedTarget && !porId("busca").contains(e.relatedTarget)) fecharHistorico();
  });

  async function carregarHistorico() {
    var c = window.TROCA_CLIENTE;
    try {
      var r = await c.from("buscas").select("id, termo").order("criado_em", { ascending: false }).limit(30);
      if (!r.error && r.data) historico = r.data;
    } catch (e) { /* sem histórico: tudo bem */ }
  }

  function guardarNoHistorico(termo) {
    var c = window.TROCA_CLIENTE;
    historico = historico.filter(function (h) { return h.termo.toLowerCase() !== termo.toLowerCase(); });
    historico.unshift({ id: null, termo: termo });
    if (historico.length > 30) historico.length = 30;
    c.rpc("registrar_busca", { p_termo: termo }).then(function (r) {
      if (r.error) return;
      return carregarHistorico(); // pega os ids de verdade
    }).catch(function () {});
  }

  async function apagarDoHistorico(h) {
    var c = window.TROCA_CLIENTE;
    // compara pelo texto: a lista pode ter sido recarregada do banco (objetos novos) com a janela aberta
    historico = historico.filter(function (x) { return x.termo.toLowerCase() !== h.termo.toLowerCase(); });
    if (!desenharHistorico()) fecharHistorico();
    try {
      var q = c.from("buscas").delete();
      await (h.id ? q.eq("id", h.id) : q.ilike("termo", h.termo));
    } catch (e) { /* a lista na tela já mudou; na próxima visita volta se não apagou */ }
  }

  porId("limpar-historico").addEventListener("click", async function () {
    var c = window.TROCA_CLIENTE;
    historico = [];
    fecharHistorico();
    devolvendoFoco = true;
    campoTermo.focus();
    devolvendoFoco = false;
    try { await c.from("buscas").delete().not("id", "is", null); } catch (e) { /* idem */ }
  });

  /* ---------- resultados ---------- */
  function capaDaCaixa(item) {
    var capa = el("div", "capa-grande oferta__capa");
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
      capa.appendChild(img);
    }
    capa.appendChild(reserva);
    return capa;
  }

  function caixaDeOferta(item) {
    var li = el("li", "oferta");
    var botao = el("button", "oferta__botao");
    botao.type = "button";
    botao.setAttribute("aria-label", "See details of " + (item.titulo || "this book"));
    botao.appendChild(capaDaCaixa(item));
    botao.appendChild(el("h3", "oferta__titulo", item.titulo || "Untitled"));
    if (item.autores) botao.appendChild(el("p", "oferta__autor", item.autores));
    if (item.paginas) botao.appendChild(el("p", "oferta__paginas", item.paginas + " pages"));
    var etiquetas = el("p", "oferta__etiquetas");
    (item.generos || []).slice(0, 2).forEach(function (g) {
      var nome = window.TROCA_GENEROS.nome(g);
      if (nome) etiquetas.appendChild(el("span", "oferta__genero", nome));
    });
    etiquetas.appendChild(el("span", "oferta__tipo", NOMES_DA_OFERTA[item.oferta] || item.oferta));
    botao.appendChild(etiquetas);
    botao.addEventListener("click", function () { abrirDetalhes(item, botao); });
    li.appendChild(botao);
    return li;
  }

  function desenharGrade(adicionando, desdeIndice) {
    if (!adicionando) grade.textContent = "";
    var carrosselLigado = !modoBusca() && !modoTodos();
    if (carrosselLigado) {
      // "Books for you": uma fileira com 5 livros por vez, setas para ver os próximos e, no último lugar, "See all books"
      itens.slice(0, LIVROS_NO_CARROSSEL).forEach(function (item) { grade.appendChild(caixaDeOferta(item)); });
      if (itens.length) grade.appendChild(caixaVerTodos());
    } else {
      for (var i = desdeIndice || 0; i < itens.length; i++) grade.appendChild(caixaDeOferta(itens[i]));
    }
    botaoMais.hidden = !(temMais && (modoBusca() || modoTodos()));
    atualizarLinkTodos();
    configurarCarrossel(carrosselLigado);
  }

  // a caixa do último lugar: leva à tela com todos os livros
  function caixaVerTodos() {
    var li = el("li", "oferta oferta--todos");
    var a = el("a", "oferta__botao oferta__ver-todos");
    a.setAttribute("href", "#all");
    var icone = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icone.setAttribute("viewBox", "0 0 96 64");
    icone.setAttribute("aria-hidden", "true");
    icone.setAttribute("class", "oferta__ver-todos-icone");
    // uma prateleira com lombadas de livros em alturas e tons diferentes
    icone.innerHTML = '<rect x="6" y="14" width="12" height="42" rx="3" fill="#ffffff"/>' +
      '<rect x="21" y="6" width="12" height="50" rx="3" fill="#99f6e4"/>' +
      '<rect x="36" y="18" width="12" height="38" rx="3" fill="#ffffff" fill-opacity="0.8"/>' +
      '<rect x="51" y="8" width="12" height="48" rx="3" fill="#5eead4"/>' +
      '<path d="M67 56 L72 14 L84 16 L79 58 Z" fill="#ffffff" fill-opacity="0.9"/>' +
      '<rect x="2" y="56" width="92" height="4" rx="2" fill="#ffffff" fill-opacity="0.55"/>';
    a.appendChild(icone);
    a.appendChild(el("span", "oferta__ver-todos-texto", "See all books"));
    var seta = el("span", "oferta__ver-todos-seta", "\u2192");
    seta.setAttribute("aria-hidden", "true");
    a.appendChild(seta);
    li.appendChild(a);
    return li;
  }

  /* ---------- carrossel de "Books for you" ---------- */
  function livrosPorPagina() {
    var largura = carrossel.clientWidth || window.innerWidth;
    return largura >= 820 ? 5 : largura >= 560 ? 3 : 2;
  }

  function totalDePaginas() {
    return Math.max(1, Math.ceil(grade.children.length / livrosPorPagina()));
  }

  // mostra a página n do carrossel: a fileira desliza e só os lugares da página ficam acessíveis ao teclado
  function irParaPagina(n, semAnimar) {
    var pp = livrosPorPagina();
    var total = totalDePaginas();
    paginaCarrossel = Math.min(Math.max(n, 0), total - 1);
    grade.style.setProperty("--pp", String(pp));
    if (semAnimar) grade.style.transition = "none";
    grade.style.transform = paginaCarrossel ? "translateX(calc(" + (-paginaCarrossel) + " * (100% + 16px)))" : "";
    if (semAnimar) { void grade.offsetWidth; grade.style.transition = ""; }
    Array.prototype.forEach.call(grade.children, function (li, i) {
      var visivel = i >= paginaCarrossel * pp && i < (paginaCarrossel + 1) * pp;
      if (visivel) li.removeAttribute("inert"); else li.setAttribute("inert", "");
    });
    setaAnt.hidden = paginaCarrossel === 0;
    setaProx.hidden = paginaCarrossel >= total - 1;
  }

  function configurarCarrossel(ligado) {
    grade.classList.toggle("ofertas__grade--carrossel", ligado);
    carrossel.classList.toggle("carrossel--ligado", ligado);
    if (!ligado) {
      grade.style.transform = "";
      grade.style.removeProperty("--pp");
      setaAnt.hidden = true;
      setaProx.hidden = true;
      Array.prototype.forEach.call(grade.children, function (li) { li.removeAttribute("inert"); });
      return;
    }
    irParaPagina(0, true);
  }
  setaProx.addEventListener("click", function () { irParaPagina(paginaCarrossel + 1); setaAnt.focus(); });
  setaAnt.addEventListener("click", function () { irParaPagina(paginaCarrossel - 1); setaProx.hidden ? setaAnt.focus() : setaProx.focus(); });
  window.addEventListener("resize", function () { if (carrossel.classList.contains("carrossel--ligado")) irParaPagina(paginaCarrossel, true); });

  // O link do alto da lista: "Show all books" (na lista normal), "Back" (na lista de todos), escondido nos resultados.
  function atualizarLinkTodos() {
    if (modoTodos()) {
      linkTodos.hidden = false;
      linkTodos.textContent = "\u2190 Back to books for you";
      linkTodos.setAttribute("href", "#");
    } else {
      // na lista "Books for you" quem leva a todos os livros é a última caixa; nos resultados da busca não há link
      linkTodos.hidden = true;
      linkTodos.textContent = "Show all books";
      linkTodos.setAttribute("href", "#all");
    }
  }

  function escreverTitulo() {
    if (modoTodos()) { titulo.textContent = "All books (A\u2013Z)"; return; }
    if (!modoBusca()) { titulo.textContent = "Books for you"; return; }
    titulo.textContent = estado.termo ? "Results for \u201c" + estado.termo + "\u201d" : "Results";
  }

  // novo = recomeçar do zero; senão, "Load more"
  // Mostra a rodinha de carregando no lugar do texto (o texto fica só para leitores de tela).
  function comRoda(el, texto) {
    el.textContent = "";
    var r = document.createElement("span");
    r.className = "roda";
    r.setAttribute("aria-hidden", "true");
    var t = document.createElement("span");
    t.className = "so-leitor";
    t.textContent = texto;
    el.appendChild(r);
    el.appendChild(t);
  }

  async function buscar(novo) {
    var c = window.TROCA_CLIENTE;
    var meu = ++pedido;
    escreverTitulo();
    atualizarLinkTodos();
    if (novo) {
      itens = [];
      temMais = false;
      grade.textContent = "";
      botaoMais.hidden = true;
    }
    comRoda(status, novo ? "Loading\u2026" : "Loading more\u2026");
    botaoMais.disabled = true;
    try {
      var r;
      if (modoTodos()) {
        var antes = itens.length;
        r = await c.rpc("todos_os_livros", { p_limite: POR_PAGINA, p_pular: novo ? 0 : antes });
        if (meu !== pedido) return;
        if (r.error) throw r.error;
        var todos = (r.data && r.data.itens) || [];
        temMais = Boolean(r.data && r.data.mais);
        itens = novo ? todos : itens.concat(todos);
        status.textContent = itens.length ? "" : "There are no books from other students yet. Check back soon!";
        desenharGrade(!novo, novo ? 0 : antes);
      } else if (!modoBusca()) {
        r = await c.rpc("ofertas_para_mim", { p_limite: LIVROS_NO_CARROSSEL });
        if (meu !== pedido) return;
        if (r.error) throw r.error;
        itens = r.data || [];
        temMais = false;
        status.textContent = itens.length ? "" : "There are no books from other students yet. Check back soon!";
        desenharGrade(false);
      } else {
        var desde = itens.length;
        r = await c.rpc("buscar_livros", {
          p_termo: estado.termo || null,
          p_generos: estado.generos.length ? estado.generos : null,
          p_pag_min: estado.pagMin,
          p_pag_max: estado.pagMax,
          p_idiomas: estado.idiomas.length ? estado.idiomas : null,
          p_oferta: estado.oferta || null,
          p_limite: POR_PAGINA,
          p_pular: novo ? 0 : desde
        });
        if (meu !== pedido) return;
        if (r.error) throw r.error;
        var achados = (r.data && r.data.itens) || [];
        temMais = Boolean(r.data && r.data.mais);
        itens = novo ? achados : itens.concat(achados);
        // a busca aceita erros de digitação: se nenhum livro bateu exato, avisa que são resultados parecidos
        if (novo) buscaAproximada = Boolean(r.data && r.data.aproximada) && Boolean(estado.termo);
        var contagem = itens.length === 1 ? "1 book" : itens.length + (temMais ? "+" : "") + " books";
        status.textContent = itens.length
          ? (buscaAproximada
              ? "Showing results close to \u201c" + estado.termo + "\u201d: " + contagem + "."
              : contagem + " found.")
          : "No books found. Try other words or fewer filters.";
        desenharGrade(!novo, novo ? 0 : desde);
      }
    } catch (e) {
      if (meu !== pedido) return;
      status.textContent = "We couldn't load the books. Check your internet and try again.";
      botaoMais.hidden = true;
    } finally {
      if (meu === pedido) botaoMais.disabled = false;
    }
  }

  function enviarBusca() {
    estado.termo = termoDigitado();
    if (!lerFiltros()) return;
    if (estado.termo) guardarNoHistorico(estado.termo);
    buscar(true);
  }

  formBusca.addEventListener("submit", function (e) {
    e.preventDefault();
    fecharHistorico();
    enviarBusca();
  });
  botaoMais.addEventListener("click", function () { buscar(false); });

  // "Show all books" e "Back": só trocam o endereço (#all); a tela se refaz sozinha
  function aplicarModoTodos() {
    secaoHome.classList.toggle("home--todos", modoTodos());
    if (modoTodos()) { fecharHistorico(); painelFiltros.hidden = true; botaoFiltros.setAttribute("aria-expanded", "false"); }
  }
  window.addEventListener("hashchange", function () {
    aplicarModoTodos();
    buscar(true);
    window.scrollTo(0, 0);
  });

  /* ---------- detalhes de um livro ---------- */
  var dialogo = porId("dialogo-oferta");
  var focoDoDialogo = null;
  var itemAberto = null;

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
  dialogo.addEventListener("cancel", function (e) { e.preventDefault(); fecharDialogo(); });
  dialogo.addEventListener("click", function (e) { if (e.target === dialogo) fecharDialogo(); });
  porId("detalhe-fechar").addEventListener("click", fecharDialogo);
  dialogo.addEventListener("close", function () {
    if (focoDoDialogo && document.body.contains(focoDoDialogo)) focoDoDialogo.focus();
    focoDoDialogo = null;
  });

  function linhaDeDado(lista, nome, valor) {
    if (!valor) return;
    lista.appendChild(el("dt", "", nome));
    lista.appendChild(el("dd", "", valor));
  }

  async function abrirDetalhes(item, foco) {
    if (dialogo.open) return;
    focoDoDialogo = foco;
    itemAberto = item;
    var capa = porId("detalhe-capa");
    capa.textContent = "";
    var nova = capaDaCaixa(item);
    while (nova.firstChild) capa.appendChild(nova.firstChild);
    porId("detalhe-titulo").textContent = item.titulo || "Untitled";
    porId("detalhe-autor").textContent = item.autores ? "by " + item.autores : "";
    var dados = porId("detalhe-dados");
    dados.textContent = "";
    linhaDeDado(dados, "Pages", item.paginas ? String(item.paginas) : "");
    linhaDeDado(dados, "Genre", (item.generos || []).map(function (g) { return window.TROCA_GENEROS.nome(g); }).filter(Boolean).join(", "));
    linhaDeDado(dados, "Language", item.idioma ? window.TROCA_IDIOMAS.nome(item.idioma) : "");
    linhaDeDado(dados, "Offer", NOMES_DA_OFERTA[item.oferta] || "");
    var nota = porId("detalhe-nota");
    nota.textContent = "";
    // troca, doação ou os dois, conforme a oferta deste exemplar
    var temTroca = item.oferta === "troca" || item.oferta === "ambos";
    var temDoacao = item.oferta === "doacao" || item.oferta === "ambos";
    porId("detalhe-pedir").hidden = !temTroca;
    porId("detalhe-doar").hidden = !temDoacao;
    porId("detalhe-doar").textContent = temTroca ? "Request as a donation" : "Request this book";
    dialogo.showModal();
    porId("detalhe-fechar").focus();
    // a observação do dono (se houver) chega logo depois
    try {
      var r = await window.TROCA_CLIENTE.from("exemplares").select("observacao").eq("id", item.exemplar).maybeSingle();
      if (!r.error && r.data && r.data.observacao && dialogo.open) nota.textContent = "Owner\u2019s note: " + r.data.observacao;
    } catch (e) { /* sem nota */ }
  }

  /* ---------- pedir uma troca ---------- */
  var MENSAGENS_DE_ERRO = {
    "sem-donos": "No one has this book available for a swap right now.",
    "exemplar-indisponivel": "Someone else just asked for this copy. Try another one or come back later.",
    "limite-de-doacoes": "You already have 3 donations in progress. Finish or cancel one first.",
    "limite-de-pedidos": "You already have 5 open requests. Cancel one or wait for an answer first.",
    "sem-livros-para-oferecer": "You need at least one available book marked for swap before you can ask for one. Add a book first.",
    "perfil-incompleto": "Finish your profile before asking for a swap.",
    "livro-nao-encontrado": "This book is no longer in the catalog.",
    "sem-login": "Please log in again."
  };

  function textoDoErro(e) {
    var m = (e && e.message) ? String(e.message) : "";
    var achou = Object.keys(MENSAGENS_DE_ERRO).filter(function (k) { return m.indexOf(k) !== -1; })[0];
    return achou ? MENSAGENS_DE_ERRO[achou] : "We couldn't send the request. Check your connection and try again.";
  }

  var dialogoPedir = porId("dialogo-pedir");
  var formPedir = porId("form-pedir");
  var listaPedir = porId("pedir-lista");
  var botaoEnviar = porId("pedir-enviar");
  var erroPedir = porId("pedir-erro");
  var enviando = false;

  function fecharPedir() {
    if (!dialogoPedir.open || dialogoPedir.classList.contains("is-saindo")) return;
    if (semMovimento()) { dialogoPedir.close(); return; }
    var feito = false;
    function fim() {
      if (feito) return;
      feito = true;
      dialogoPedir.removeEventListener("animationend", aoAcabar);
      dialogoPedir.classList.remove("is-saindo");
      if (dialogoPedir.open) dialogoPedir.close();
    }
    function aoAcabar(e) { if (e.target === dialogoPedir) fim(); }
    dialogoPedir.addEventListener("animationend", aoAcabar);
    dialogoPedir.classList.add("is-saindo");
    window.setTimeout(fim, 400);
  }
  dialogoPedir.addEventListener("cancel", function (e) { e.preventDefault(); if (!enviando) fecharPedir(); });
  dialogoPedir.addEventListener("click", function (e) { if (e.target === dialogoPedir && !enviando) fecharPedir(); });
  porId("pedir-cancelar").addEventListener("click", function () { if (!enviando) fecharPedir(); });

  // quantos livros serão oferecidos (a prévia da janela); o botão só ativa com pelo menos 1
  var totalOferecido = 0;
  function atualizarBotaoEnviar() {
    botaoEnviar.disabled = enviando || totalOferecido === 0;
  }

  async function abrirPedir() {
    if (!itemAberto || dialogoPedir.open) return;
    var item = itemAberto;
    erroPedir.textContent = "";
    listaPedir.hidden = true;
    var antigos = listaPedir.querySelectorAll(".pedir__item");
    for (var i = 0; i < antigos.length; i++) antigos[i].remove();
    totalOferecido = 0;
    var vazio = porId("pedir-vazio");
    vazio.hidden = true;
    botaoEnviar.disabled = true;
    porId("pedir-carregando").hidden = false;
    porId("pedir-texto").textContent = "You are asking for \u201c" + (item.titulo || "this book") + "\u201d. Everyone who has it will see all your books that are available for swap and can accept one of them.";
    dialogoPedir.showModal();
    porId("pedir-cancelar").focus();

    try {
      var conta = await window.TROCA_PRONTO;
      var r = await window.TROCA_CLIENTE.from("exemplares")
        .select("id, isbn13, estado, oferta, livros(titulo, autores)")
        .eq("dono_id", conta.usuario.id)
        .eq("disponivel", true)
        .in("oferta", ["troca", "ambos"])
        .neq("isbn13", item.isbn13)
        .order("criado_em", { ascending: false });
      if (r.error) throw r.error;
      porId("pedir-carregando").hidden = true;
      if (!dialogoPedir.open) return;
      var meus = r.data || [];
      if (!meus.length) {
        vazio.hidden = false;
        vazio.textContent = "You need at least one available book marked for swap before you can ask for one. Add a book first.";
        return;
      }
      totalOferecido = meus.length;
      porId("pedir-legenda").textContent = meus.length === 1
        ? "This book will be offered in exchange"
        : "These " + meus.length + " books will be offered in exchange";
      meus.forEach(function (ex) {
        var item = el("div", "pedir__item");
        var texto = el("span", "pedir__texto");
        texto.appendChild(el("strong", "", (ex.livros && ex.livros.titulo) || "Untitled"));
        if (ex.livros && ex.livros.autores) texto.appendChild(el("small", "", ex.livros.autores));
        item.appendChild(texto);
        listaPedir.appendChild(item);
      });
      listaPedir.hidden = false;
      atualizarBotaoEnviar();
    } catch (e) {
      porId("pedir-carregando").hidden = true;
      erroPedir.textContent = "We couldn't load your books. Close this window and try again.";
    }
  }
  porId("detalhe-pedir").addEventListener("click", abrirPedir);

  // Botão ocupado: a rodinha pequena vem antes do texto ("Saving…").
  function botaoComRoda(botao, texto) {
    botao.textContent = "";
    var r = document.createElement("span");
    r.className = "roda-botao";
    r.setAttribute("aria-hidden", "true");
    botao.appendChild(r);
    botao.appendChild(document.createTextNode(texto));
  }

  formPedir.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (enviando || !itemAberto) return;
    if (!totalOferecido) return;
    enviando = true;
    botaoEnviar.disabled = true;
    botaoComRoda(botaoEnviar, "Sending…");
    erroPedir.textContent = "";
    try {
      var r = await window.TROCA_CLIENTE.rpc("pedir_troca", { p_isbn: itemAberto.isbn13 });
      if (r.error) throw r.error;
      var res = r.data || {};
      enviando = false;
      botaoEnviar.textContent = "Send request";
      fecharPedir();
      fecharDialogo();
      mostrarAviso(res.ja_existia
        ? "You already had an open request for this book. We kept it."
        : "Request sent to " + res.convites + (res.convites === 1 ? " person" : " people") + ". You can follow it in Requests.");
    } catch (err) {
      enviando = false;
      botaoEnviar.textContent = "Send request";
      erroPedir.textContent = textoDoErro(err);
      atualizarBotaoEnviar();
    }
  });

  /* ---------- pedir uma doação ---------- */
  // Quem doa não aceita nem recusa: ao confirmar, o exemplar é reservado e a conversa abre na hora.
  var dialogoDoar = porId("dialogo-doar");
  var formDoar = porId("form-doar");
  var botaoDoar = porId("doar-enviar");
  var erroDoar = porId("doar-erro");
  var enviandoDoacao = false;

  function fecharDoar() {
    if (!dialogoDoar.open || dialogoDoar.classList.contains("is-saindo")) return;
    if (semMovimento()) { dialogoDoar.close(); return; }
    var feito = false;
    function fim() {
      if (feito) return;
      feito = true;
      dialogoDoar.removeEventListener("animationend", aoAcabar);
      dialogoDoar.classList.remove("is-saindo");
      if (dialogoDoar.open) dialogoDoar.close();
    }
    function aoAcabar(e) { if (e.target === dialogoDoar) fim(); }
    dialogoDoar.addEventListener("animationend", aoAcabar);
    dialogoDoar.classList.add("is-saindo");
    window.setTimeout(fim, 400);
  }
  dialogoDoar.addEventListener("cancel", function (e) { e.preventDefault(); if (!enviandoDoacao) fecharDoar(); });
  dialogoDoar.addEventListener("click", function (e) { if (e.target === dialogoDoar && !enviandoDoacao) fecharDoar(); });
  porId("doar-cancelar").addEventListener("click", function () { if (!enviandoDoacao) fecharDoar(); });

  porId("detalhe-doar").addEventListener("click", function () {
    if (!itemAberto || dialogoDoar.open) return;
    erroDoar.textContent = "";
    botaoDoar.disabled = false;
    porId("doar-texto").textContent = "You are asking for \u201c" + (itemAberto.titulo || "this book") +
      "\u201d as a donation. The owner can\u2019t say no: the copy is reserved for you and a chat opens with them to arrange the handover.";
    dialogoDoar.showModal();
    porId("doar-cancelar").focus();
  });

  formDoar.addEventListener("submit", async function (e) {
    e.preventDefault();
    if (enviandoDoacao || !itemAberto || !itemAberto.exemplar) return;
    enviandoDoacao = true;
    botaoDoar.disabled = true;
    botaoComRoda(botaoDoar, "Asking\u2026");
    erroDoar.textContent = "";
    try {
      var r = await window.TROCA_CLIENTE.rpc("pedir_doacao", { p_exemplar: itemAberto.exemplar });
      if (r.error) throw r.error;
      var id = r.data && r.data.troca_id;
      if (!id || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("sem id");
      window.location.href = "pedidos.html#ongoing/" + encodeURIComponent(id);
    } catch (err) {
      enviandoDoacao = false;
      botaoDoar.textContent = "Yes, ask for it";
      botaoDoar.disabled = false;
      erroDoar.textContent = textoDoErro(err);
    }
  });

  // aviso rápido no alto da tela (some sozinho); só texto
  function mostrarAviso(texto) {
    var velho = document.getElementById("aviso-rapido");
    if (velho) velho.remove();
    var p = el("p", "aviso-rapido", texto);
    p.id = "aviso-rapido";
    p.setAttribute("role", "status");
    document.body.appendChild(p);
    window.setTimeout(function () { if (p.parentNode) p.remove(); }, 6000);
  }

  /* ---------- começo ---------- */
  window.TROCA_PRONTO.then(async function (conta) {
    if (!conta) return;
    atualizarContagem();
    carregarHistorico();
    aplicarModoTodos();
    buscar(true);
  });
})();
