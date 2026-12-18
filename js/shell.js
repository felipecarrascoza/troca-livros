/* ==========================================================
   RECADO PARA OS CLAUDES (do dono e do Eduardo): vocês não conversam entre si. O quadro de recados é
   docs/RECADOS-ENTRE-CLAUDES.md. Leia antes de mexer e escreva um recado novo no topo ao terminar.
   ----------------------------------------------------------
   Moldura das páginas de quem está logado (home.html, cadastrar-livro.html...).

   Monta, em volta do <main class="app-main"> de cada página:
     - a barra de cima (logo, botão Options, botão Log out);
     - a aba lateral que fica com um pedacinho para fora e só desliza enquanto o cursor está em cima dela;
     - o fundo escuro (só em telas de toque ou pequenas).
   Também:
     - exige login (sem login vai para login.html) e perfil pronto (senão vai para informacoes.html);
     - cria o cliente do Supabase em window.TROCA_CLIENTE (as outras telas reaproveitam);
     - guarda em window.TROCA_PRONTO uma "promessa" com { usuario, perfil, ehDev }.

   Para ACRESCENTAR um item na aba lateral: ponha uma linha na lista ITENS abaixo.
   Para tirar o "Soon" de um item: troque breve:true por href:"pagina.html".

   IMPORTANTE: mostrar o item "Dev panel" só aparece para devs, mas isso é só aparência.
   Quem decide é o banco (dev_resumo() e dev_checagens() recusam quem não é dev).
   ========================================================== */
(function () {
  "use strict";

  var cfg = window.SUPABASE_CONFIG;
  var cliente = window.supabase && cfg ? window.supabase.createClient(cfg.url, cfg.chavePublica) : null;
  window.TROCA_CLIENTE = cliente;

  var pagina = document.body.dataset.page;

  var ICONES = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5 10v10h14V10"/>',
    adicionar: '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Z"/><path d="M12 9v6M9 12h6"/>',
    buscar: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/>',
    livros: '<path d="M4 5h4v15H4zM10 5h4v15h-4zM16.5 6.5l3.6-.9 3 14-3.6.9z"/>',
    pedidos: '<path d="M7 7h12l-3-3M17 17H5l3 3"/><path d="M19 7v0M5 17v0"/>'
  };

  // Itens da aba lateral, em ordem. "breve" = ainda não existe.
  var ITENS = [
    { id: "home", texto: "Home", href: "home.html", icone: "home" },
    { id: "cadastrar-livro", texto: "Add a book", href: "cadastrar-livro.html", icone: "adicionar" },
    { id: "meus-livros", texto: "My books", href: "meus-livros.html", icone: "livros" },
    { id: "pedidos", texto: "Requests", href: "pedidos.html", icone: "pedidos" }
  ];

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  function svg(caminhos, tamanho) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", "currentColor");
    s.setAttribute("stroke-width", "2");
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
    s.setAttribute("aria-hidden", "true");
    if (tamanho) { s.setAttribute("width", tamanho); s.setAttribute("height", tamanho); }
    s.innerHTML = caminhos; // só textos fixos deste arquivo, nunca dados de pessoas
    return s;
  }

  /* ---------- Barra de cima ---------- */
  var botaoOpcoes, menu, itensDoMenu, botaoSair;

  function montarTopo() {
    var topo = el("header", "app-topo");
    var logo = el("a", "app-logo");
    logo.href = "home.html";
    logo.setAttribute("aria-label", "Book Swap, go to the main page");
    logo.appendChild(el("span", "app-logo__slot", "LOGO"));
    topo.appendChild(logo);

    var acoes = el("div", "app-topo__acoes");

    var caixa = el("div", "app-opcoes");
    botaoOpcoes = el("button", "app-botao", "Options");
    botaoOpcoes.type = "button";
    botaoOpcoes.id = "botao-opcoes";
    botaoOpcoes.setAttribute("aria-haspopup", "true");
    botaoOpcoes.setAttribute("aria-expanded", "false");
    botaoOpcoes.setAttribute("aria-controls", "menu-opcoes");
    menu = el("div", "app-menu");
    menu.id = "menu-opcoes";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-labelledby", "botao-opcoes");
    menu.hidden = true;

    // o tour guiado entra aqui quando ele existir
    var tour = el("button", "app-menu__item");
    tour.type = "button";
    tour.disabled = true;
    tour.setAttribute("role", "menuitem");
    tour.appendChild(document.createTextNode("Take the tour "));
    tour.appendChild(el("span", "etiqueta-breve", "Soon"));
    menu.appendChild(tour);

    caixa.appendChild(botaoOpcoes);
    caixa.appendChild(menu);
    acoes.appendChild(caixa);

    botaoSair = el("button", "app-botao app-botao--cheio", "Log out");
    botaoSair.type = "button";
    acoes.appendChild(botaoSair);

    topo.appendChild(acoes);
    document.body.insertBefore(topo, document.body.firstChild);

    function abrirMenu(abrir) {
      menu.hidden = !abrir;
      botaoOpcoes.setAttribute("aria-expanded", String(abrir));
    }
    botaoOpcoes.addEventListener("click", function (e) {
      e.stopPropagation();
      abrirMenu(menu.hidden);
    });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !caixa.contains(e.target)) abrirMenu(false);
    });
    caixa.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) {
        abrirMenu(false);
        botaoOpcoes.focus();
      }
    });
    caixa.addEventListener("focusout", function (e) {
      if (!menu.hidden && e.relatedTarget && !caixa.contains(e.relatedTarget)) abrirMenu(false);
    });

    botaoSair.addEventListener("click", async function () {
      botaoSair.disabled = true;
      botaoSair.textContent = "";
      var rodaSair = document.createElement("span");
      rodaSair.className = "roda-botao";
      rodaSair.setAttribute("aria-hidden", "true");
      botaoSair.appendChild(rodaSair);
      botaoSair.appendChild(document.createTextNode("Signing out..."));
      try {
        if (cliente) await cliente.auth.signOut();
      } finally {
        window.location.href = "index.html";
      }
    });
  }

  /* ---------- Aba lateral ---------- */
  function montarTrilho() {
    var trilho = el("nav", "trilho");
    trilho.id = "trilho";
    trilho.setAttribute("aria-label", "Main menu");
    var fundo = el("div", "trilho-fundo");

    trilho.appendChild(el("p", "trilho__titulo", "Menu"));
    var lista = el("ul", "trilho__lista");
    ITENS.forEach(function (item) {
      var li = document.createElement("li");
      var a;
      if (item.breve) {
        a = el("span", "trilho__item trilho__item--breve");
        a.setAttribute("aria-disabled", "true");
      } else {
        a = el("a", "trilho__item");
        a.href = item.href;
        if (item.id === pagina) a.setAttribute("aria-current", "page");
      }
      a.appendChild(svg(ICONES[item.icone]));
      a.appendChild(el("span", "", item.texto));
      if (item.breve) a.appendChild(el("span", "etiqueta-breve", "Soon"));
      li.appendChild(a);
      lista.appendChild(li);
    });
    trilho.appendChild(lista);

    var puxador = el("button", "trilho__puxador");
    puxador.type = "button";
    puxador.setAttribute("aria-label", "Open or close the menu");
    puxador.setAttribute("aria-expanded", "false");
    puxador.setAttribute("aria-controls", "trilho");
    puxador.appendChild(svg('<path d="m9 6 6 6-6 6"/>', "24"));
    trilho.appendChild(puxador);

    // logo depois da barra de cima, para o Tab do teclado chegar na aba cedo
    var topo = document.querySelector(".app-topo");
    topo.parentNode.insertBefore(trilho, topo.nextSibling);
    topo.parentNode.insertBefore(fundo, trilho.nextSibling);

    var comMouse = window.matchMedia("(hover: hover) and (pointer: fine)");
    var fixo = false;      // só em tela de toque ou pequena: aberta por toque, fica aberta até fechar

    function telaPequena() {
      return !comMouse.matches || window.matchMedia("(max-width: 700px)").matches;
    }
    function abrir() {
      trilho.classList.add("is-aberto");
      puxador.setAttribute("aria-expanded", "true");
      if (telaPequena()) fundo.classList.add("is-visivel");
    }
    function fechar() {
      fixo = false;
      trilho.classList.remove("is-aberto");
      puxador.setAttribute("aria-expanded", "false");
      fundo.classList.remove("is-visivel");
    }

    // Mouse (computador): a aba só fica aberta enquanto o cursor está em cima dela.
    // Sai o cursor, ela volta na hora (sem espera). Clicar não prende a aba aberta.
    trilho.addEventListener("mouseenter", function () {
      if (!telaPequena()) abrir();
    });
    trilho.addEventListener("mouseleave", function () {
      if (!telaPequena()) fechar();
    });

    // Toque ou tela pequena: tocar no pedacinho abre ou fecha. No computador o clique não faz nada
    // (quem abre é o cursor), para a aba não ficar presa aberta.
    puxador.addEventListener("click", function () {
      if (!telaPequena()) return;
      if (trilho.classList.contains("is-aberto")) {
        fechar();
      } else {
        fixo = true;
        abrir();
      }
    });
    fundo.addEventListener("click", fechar);

    // Teclado: chegar na aba com Tab abre; sair dela ou apertar Esc fecha.
    // Foco que veio de um clique do mouse (não é "focus-visible") NÃO abre nem segura a aba.
    function foco_do_teclado(alvo) {
      try { return alvo.matches(":focus-visible"); } catch (erro) { return true; }
    }
    var voltandoDoEsc = false; // o foco que o Esc devolve à seta não deve reabrir a aba
    trilho.addEventListener("focusin", function (e) {
      if (!voltandoDoEsc && foco_do_teclado(e.target)) abrir();
    });
    trilho.addEventListener("focusout", function (e) {
      if (!fixo && !trilho.contains(e.relatedTarget) && !trilho.matches(":hover")) fechar();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && trilho.classList.contains("is-aberto")) {
        fechar();
        voltandoDoEsc = true;
        puxador.focus();
        voltandoDoEsc = false;
      }
    });
  }

  /* ---------- Conta (login, perfil, dev) ---------- */
  async function carregarConta() {
    if (!cliente) return null;
    var r = await cliente.auth.getSession();
    var sessao = r.data && r.data.session;
    if (!sessao) {
      window.location.replace("login.html");
      return null;
    }
    var resultados = await Promise.all([
      cliente.from("perfis").select("papel,nome,programa,ano,periodo").eq("id", sessao.user.id).maybeSingle(),
      cliente.rpc("sou_dev")
    ]);
    var perfil = resultados[0].data;
    if (!perfil || !perfil.nome) {
      window.location.replace("informacoes.html");
      return null;
    }
    return { usuario: sessao.user, perfil: perfil, ehDev: resultados[1].data === true };
  }

  function acrescentarDev() {
    var a = el("a", "app-menu__item", "Dev panel");
    a.href = "dev.html";
    a.setAttribute("role", "menuitem");
    menu.insertBefore(a, menu.firstChild);
  }

  montarTopo();
  montarTrilho();

  window.TROCA_PRONTO = carregarConta().then(function (conta) {
    if (conta && conta.ehDev) acrescentarDev();
    return conta;
  }).catch(function () {
    return null;
  });
})();
