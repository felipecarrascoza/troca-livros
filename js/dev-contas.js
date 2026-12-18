/* ==========================================================
   Tela das contas dos devs (dev-contas.html): uma planilha com
   primeiro nome, grade, livros cadastrados, trocas e doações.

   - Quem decide se a pessoa pode ver é o BANCO: dev_contas() e
     dev_livros_da_conta() recusam (erro 42501) quem não está na tabela "devs".
   - Tudo é escrito na tela com textContent (nunca innerHTML), por segurança.
   - A planilha se atualiza sozinha a cada 30 segundos, no mesmo lugar:
     só o que mudou é trocado (como no painel, js/dev.js).
   - Filtro (grade) e ordem (A–Z, doações crescente/decrescente) são feitos aqui,
     no navegador, com os dados que já chegaram.
   - Trocas e doações vêm sempre 0: o site ainda não registra isso.
   ========================================================== */
(function () {
  "use strict";

  var cfg = window.SUPABASE_CONFIG;
  var cliente = window.supabase && cfg ? window.supabase.createClient(cfg.url, cfg.chavePublica) : null;

  var INTERVALO_MS = 30000;
  var ESPERA_DO_BALAO_MS = 1000;    // mouse parado em cima do número por 1 segundo
  var FECHAR_DO_BALAO_MS = 250;     // folga para o mouse ir do número até a telinha
  var ORDEM_DAS_GRADES = ["Sixth grade", "Seventh grade", "Eighth grade", "Ninth grade", "Tenth grade", "Eleventh grade", "Twelfth grade", "Graduated"];
  var NOMES_DA_OFERTA = { troca: "Swap", doacao: "Donate", ambos: "Either" };

  var dados = [];                   // as contas, como vieram do banco
  var porConta = {};                // conta (código interno) -> dados dela
  var filtros = { grade: "", ordem: "nome" };
  var jaDesenhou = false;
  var ultimaAssinatura = "";
  var emAndamento = false;
  var temporizador = null;
  var ultimaChecagem = 0;
  var ultimaHoraOk = "";

  function porId(id) { return document.getElementById(id); }
  function lista(el) { return Array.prototype.slice.call(el.children); }

  function mostrarSo(id) {
    ["carregando", "precisa-login", "sem-acesso", "erro-geral", "painel"].forEach(function (x) {
      porId(x).hidden = x !== id;
    });
  }

  function erroGeral(texto) {
    porId("erro-geral").textContent = texto;
    mostrarSo("erro-geral");
  }

  function piscar(el) {
    el.classList.remove("dev__mudou");
    void el.offsetWidth; // reinicia a animação se já estava piscando
    el.classList.add("dev__mudou");
  }

  /* ---------- Filtro e ordem ---------- */

  function comparaNome(a, b) {
    if (a.nome == null && b.nome == null) return 0;
    if (a.nome == null) return 1;   // quem ainda não terminou o cadastro vai para o fim
    if (b.nome == null) return -1;
    return a.nome.localeCompare(b.nome, "en", { sensitivity: "base" });
  }

  function comparaConta(a, b) { return a.conta < b.conta ? -1 : a.conta > b.conta ? 1 : 0; }

  function visiveis() {
    var itens = dados.filter(function (c) { return !filtros.grade || c.grade === filtros.grade; });
    itens.sort(function (a, b) {
      if (filtros.ordem === "doacoes-cresc") return (a.doacoes - b.doacoes) || comparaNome(a, b) || comparaConta(a, b);
      if (filtros.ordem === "doacoes-desc") return (b.doacoes - a.doacoes) || comparaNome(a, b) || comparaConta(a, b);
      return comparaNome(a, b) || comparaConta(a, b);
    });
    return itens;
  }

  // As grades que existem nos dados, na ordem da escola
  function gradesPresentes() {
    var vistas = {};
    dados.forEach(function (c) { if (c.grade) vistas[c.grade] = true; });
    var nomes = Object.keys(vistas);
    nomes.sort(function (a, b) {
      var ia = ORDEM_DAS_GRADES.indexOf(a), ib = ORDEM_DAS_GRADES.indexOf(b);
      if (ia === -1) ia = 99;
      if (ib === -1) ib = 99;
      return ia - ib || a.localeCompare(b);
    });
    return nomes;
  }

  function atualizarOpcoesDeGrade() {
    var seletor = porId("filtro-grade");
    var nomes = gradesPresentes();
    var atuais = lista(seletor).slice(1).map(function (o) { return o.value; });
    if (JSON.stringify(atuais) !== JSON.stringify(nomes)) {
      lista(seletor).slice(1).forEach(function (o) { seletor.removeChild(o); });
      nomes.forEach(function (n) {
        var o = document.createElement("option");
        o.value = n;
        o.textContent = n;
        seletor.appendChild(o);
      });
    }
    // se a grade escolhida deixou de existir, volta para "All grades"
    if (filtros.grade && nomes.indexOf(filtros.grade) === -1) filtros.grade = "";
    seletor.value = filtros.grade;
  }

  /* ---------- Linhas da planilha ---------- */

  function definirTexto(el, texto, piscarSeMudou) {
    if (el.textContent === texto) return;
    el.textContent = texto;
    if (piscarSeMudou) piscar(el);
  }

  function celulaDeLivros(td, c, piscarSeMudou) {
    var botao = td.firstChild && td.firstChild.nodeType === 1 ? td.firstChild : null;
    var texto = String(c.livros);
    if (c.livros > 0) {
      if (!botao) {
        td.textContent = "";
        botao = document.createElement("button");
        botao.type = "button";
        botao.className = "planilha__livros";
        botao.setAttribute("aria-haspopup", "dialog");
        botao.setAttribute("aria-expanded", "false");
        td.appendChild(botao);
        botao.textContent = texto;
      } else if (botao.textContent !== texto) {
        botao.textContent = texto;
        if (piscarSeMudou) piscar(td);
      }
      botao.dataset.conta = c.conta;
      botao.setAttribute("aria-label", texto + (c.livros === 1 ? " book" : " books") + (c.nome ? ", " + c.nome : "") + ". Show details");
    } else {
      if (botao) {
        if (balaoConta === c.conta) fecharBalao(false);
        td.removeChild(botao);
      }
      definirTexto(td, texto, piscarSeMudou);
    }
  }

  function preencherLinha(tr, c, piscarSeMudou) {
    var tds = tr.children;
    definirTexto(tds[0], c.nome || "—", piscarSeMudou);
    definirTexto(tds[1], c.grade || "—", piscarSeMudou);
    celulaDeLivros(tds[2], c, piscarSeMudou);
    definirTexto(tds[3], String(c.trocas), piscarSeMudou);
    definirTexto(tds[4], String(c.doacoes), piscarSeMudou);
  }

  function criarLinha(c) {
    var tr = document.createElement("tr");
    tr.dataset.chave = c.conta;
    for (var i = 0; i < 5; i++) {
      var td = document.createElement("td");
      if (i >= 2) td.className = "num";
      tr.appendChild(td);
    }
    preencherLinha(tr, c, false);
    return tr;
  }

  // Deixa a planilha igual à lista, mexendo o mínimo: reaproveita as linhas (pela conta),
  // troca só o texto que mudou. piscarMudancas = true só quando vieram dados novos do servidor
  // (mudar o filtro ou a ordem não faz nada piscar).
  function desenharLinhas(piscarMudancas) {
    var corpo = porId("corpo");
    var itens = visiveis();
    var existentes = {};
    lista(corpo).forEach(function (tr) { existentes[tr.dataset.chave] = tr; });
    var mantidas = {};
    itens.forEach(function (c, i) {
      var tr = existentes[c.conta];
      if (!tr) {
        tr = criarLinha(c);
      } else {
        preencherLinha(tr, c, piscarMudancas && jaDesenhou);
      }
      mantidas[c.conta] = true;
      if (corpo.children[i] !== tr) corpo.insertBefore(tr, corpo.children[i] || null);
    });
    lista(corpo).forEach(function (tr) {
      if (!mantidas[tr.dataset.chave]) {
        if (balaoConta === tr.dataset.chave) fecharBalao(false);
        corpo.removeChild(tr);
      }
    });
    porId("vazio").hidden = itens.length > 0;
    var total = dados.length;
    porId("resumo").textContent = "Showing " + itens.length + " of " + total + (total === 1 ? " account" : " accounts") + ".";
  }

  /* ---------- Filtro: botão e menu ---------- */

  function menuAberto() { return !porId("filtro-menu").hidden; }

  function abrirMenu(abrir) {
    porId("filtro-menu").hidden = !abrir;
    porId("filtro-botao").setAttribute("aria-expanded", String(abrir));
  }

  function iniciarFiltro() {
    porId("filtro-botao").addEventListener("click", function () { abrirMenu(!menuAberto()); });
    porId("filtro-grade").addEventListener("change", function () {
      filtros.grade = this.value;
      desenharLinhas(false);
    });
    Array.prototype.forEach.call(document.querySelectorAll('input[name="ordem"]'), function (r) {
      r.addEventListener("change", function () {
        if (!r.checked) return;
        filtros.ordem = r.value;
        desenharLinhas(false);
      });
    });
    porId("filtro-limpar").addEventListener("click", function () {
      filtros.grade = "";
      filtros.ordem = "nome";
      porId("filtro-grade").value = "";
      document.querySelector('input[name="ordem"][value="nome"]').checked = true;
      desenharLinhas(false);
    });
    document.addEventListener("click", function (e) {
      if (menuAberto() && !e.target.closest(".planilha__filtro")) abrirMenu(false);
    });
    porId("filtro-menu").addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        abrirMenu(false);
        porId("filtro-botao").focus();
      }
    });
  }

  /* ---------- Telinha do número de livros ---------- */

  var balao = porId("balao");
  var balaoConta = null;       // de quem é a telinha aberta
  var balaoBotao = null;       // o número onde ela está presa
  var temporizadorAbrir = null;
  var temporizadorFechar = null;

  function textoDoBalao(c) {
    var nome = c.nome || "This account";
    return nome + " registered " + c.livros + (c.livros === 1 ? " book." : " books.");
  }

  function posicionarBalao() {
    if (!balaoBotao) return;
    var r = balaoBotao.getBoundingClientRect();
    var largura = balao.offsetWidth;
    var altura = balao.offsetHeight;
    var esquerda = Math.min(Math.max(8, r.left + r.width / 2 - largura / 2), window.innerWidth - largura - 8);
    var topo = r.top - altura - 8;        // sobe, acima do número
    if (topo < 8) topo = r.bottom + 8;    // sem espaço em cima: desce
    balao.style.left = esquerda + "px";
    balao.style.top = topo + "px";
  }

  function abrirBalao(botao, focar) {
    var c = porConta[botao.dataset.conta];
    if (!c || c.livros < 1) return;
    cancelarAbrir();
    cancelarFechar();
    if (balaoBotao && balaoBotao !== botao) balaoBotao.setAttribute("aria-expanded", "false");
    balaoConta = c.conta;
    balaoBotao = botao;
    botao.setAttribute("aria-expanded", "true");
    porId("balao-texto").textContent = textoDoBalao(c);
    balao.hidden = false;
    posicionarBalao();
    if (focar) porId("balao-ver").focus();
  }

  function fecharBalao(devolverFoco) {
    cancelarAbrir();
    cancelarFechar();
    if (balaoBotao) {
      balaoBotao.setAttribute("aria-expanded", "false");
      if (devolverFoco && document.body.contains(balaoBotao)) balaoBotao.focus();
    }
    balao.hidden = true;
    balaoConta = null;
    balaoBotao = null;
  }

  function cancelarAbrir() { if (temporizadorAbrir) clearTimeout(temporizadorAbrir); temporizadorAbrir = null; }
  function cancelarFechar() { if (temporizadorFechar) clearTimeout(temporizadorFechar); temporizadorFechar = null; }
  function agendarFechar() {
    cancelarFechar();
    temporizadorFechar = setTimeout(function () { fecharBalao(false); }, FECHAR_DO_BALAO_MS);
  }

  function iniciarBalao() {
    var corpo = porId("corpo");

    // mouse: parado 1 segundo em cima do número abre a telinha
    corpo.addEventListener("pointerover", function (e) {
      if (e.pointerType !== "mouse") return;
      var botao = e.target.closest(".planilha__livros");
      if (!botao || (e.relatedTarget && botao.contains(e.relatedTarget))) return;
      cancelarFechar();
      if (balaoBotao === botao && !balao.hidden) return;
      cancelarAbrir();
      temporizadorAbrir = setTimeout(function () { abrirBalao(botao, false); }, ESPERA_DO_BALAO_MS);
    });
    corpo.addEventListener("pointerout", function (e) {
      if (e.pointerType !== "mouse") return;
      var botao = e.target.closest(".planilha__livros");
      if (!botao || (e.relatedTarget && botao.contains(e.relatedTarget))) return;
      cancelarAbrir();
      if (!balao.hidden && balaoBotao === botao) agendarFechar();
    });
    balao.addEventListener("pointerenter", cancelarFechar);
    balao.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse") agendarFechar();
    });

    // teclado e toque (não existe "mouse em cima"): clicar abre na hora
    corpo.addEventListener("click", function (e) {
      var botao = e.target.closest(".planilha__livros");
      if (!botao) return;
      if (balaoBotao === botao && !balao.hidden) fecharBalao(true);
      else abrirBalao(botao, true);
    });

    document.addEventListener("click", function (e) {
      if (!balao.hidden && !e.target.closest("#balao") && !e.target.closest(".planilha__livros")) fecharBalao(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !balao.hidden && !porId("dialogo-livros").open) {
        var estavaDentro = balao.contains(document.activeElement);
        fecharBalao(estavaDentro || (balaoBotao && document.activeElement === balaoBotao));
      }
    });
    window.addEventListener("resize", function () { if (!balao.hidden) fecharBalao(false); });
    window.addEventListener("scroll", function () { if (!balao.hidden) fecharBalao(false); }, true);

    porId("balao-ver").addEventListener("click", function () {
      var c = porConta[balaoConta];
      var botao = balaoBotao;
      if (!c) return;
      fecharBalao(false);
      abrirLivros(c, botao);
    });
  }

  /* ---------- Janela "View books" ---------- */

  var dialogo = porId("dialogo-livros");
  var livrosConta = null;       // conta cuja lista está aberta
  var livrosBotao = null;       // para devolver o foco
  var pedidoDeLivros = 0;       // ignora respostas velhas

  function dataCurta(iso) {
    var d = new Date(iso);
    return isNaN(d) ? String(iso) : d.toLocaleDateString("en-US");
  }

  function desenharLivros(itens) {
    var corpo = porId("dialogo-corpo");
    while (corpo.firstChild) corpo.removeChild(corpo.firstChild);
    itens.forEach(function (l) {
      var tr = document.createElement("tr");
      [l.titulo || "—", l.autores || "—", NOMES_DA_OFERTA[l.oferta] || l.oferta, l.disponivel ? "Yes" : "No", dataCurta(l.criado_em)].forEach(function (t) {
        var td = document.createElement("td");
        td.textContent = t;
        tr.appendChild(td);
      });
      corpo.appendChild(tr);
    });
  }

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

  async function carregarLivros(c, mostrarCarregando) {
    var pedido = ++pedidoDeLivros;
    var estado = porId("dialogo-estado");
    if (mostrarCarregando) {
      comRoda(estado, "Loading...");
      porId("dialogo-tabela").hidden = true;
    }
    try {
      var r = await cliente.rpc("dev_livros_da_conta", { p_conta: c.conta });
      if (pedido !== pedidoDeLivros || livrosConta !== c.conta) return;
      if (r.error) {
        estado.textContent = r.error.code === "42501" ? "Restricted access." : "Couldn't load the books. Please try again in a moment.";
        return;
      }
      var itens = r.data || [];
      if (!itens.length) {
        porId("dialogo-tabela").hidden = true;
        estado.textContent = "No books registered.";
        return;
      }
      desenharLivros(itens);
      estado.textContent = itens.length + (itens.length === 1 ? " book." : " books.");
      porId("dialogo-tabela").hidden = false;
    } catch (e) {
      if (pedido !== pedidoDeLivros) return;
      estado.textContent = "Couldn't load the books. Check your internet and try again.";
    }
  }

  function abrirLivros(c, botao) {
    livrosConta = c.conta;
    livrosBotao = botao;
    porId("dialogo-titulo").textContent = "Books registered by " + (c.nome || "this account");
    desenharLivros([]);
    dialogo.showModal();
    carregarLivros(c, true);
  }

  function iniciarJanelaDeLivros() {
    porId("dialogo-fechar").addEventListener("click", function () { dialogo.close(); });
    dialogo.addEventListener("click", function (e) { if (e.target === dialogo) dialogo.close(); });
    dialogo.addEventListener("close", function () {
      pedidoDeLivros++;
      livrosConta = null;
      var botao = livrosBotao;
      livrosBotao = null;
      if (botao && document.body.contains(botao)) botao.focus();
    });
  }

  /* ---------- Buscar os dados (e atualizar sozinho a cada 30 s) ---------- */

  function dizerVerificacao(deuCerto) {
    var el = porId("verificado-em");
    var agora = new Date().toLocaleTimeString("en-US");
    if (deuCerto) {
      ultimaHoraOk = agora;
      el.textContent = "Updates by itself every 30 seconds. Last check: " + agora + ".";
    } else {
      el.textContent = "Couldn't update just now. Still showing the list from " + ultimaHoraOk + ". Trying again in 30 seconds.";
    }
  }

  // primeira = true: a abertura da página (mostra "Loading..." e erros grandes).
  // primeira = false: a atualização automática (nunca esconde a planilha nem apaga os dados).
  async function carregar(primeira) {
    if (emAndamento) return;
    emAndamento = true;
    ultimaChecagem = Date.now();
    try {
      var resposta = await cliente.rpc("dev_contas");
      if (resposta.error) {
        if (resposta.error.code === "42501") {
          pararTemporizador();
          return mostrarSo("sem-acesso");
        }
        if (primeira) {
          return erroGeral("Couldn't load the accounts (" + (resposta.error.code || "error") + "). If the project sat idle for days, it may be paused on Supabase.");
        }
        dizerVerificacao(false);
        return;
      }
      var novos = resposta.data || [];
      var assinatura = JSON.stringify(novos);
      var mudou = assinatura !== ultimaAssinatura;
      if (mudou) {
        var antigoLivros = {};
        dados.forEach(function (c) { antigoLivros[c.conta] = c.livros; });
        dados = novos;
        porConta = {};
        dados.forEach(function (c) { porConta[c.conta] = c; });
        ultimaAssinatura = assinatura;
        atualizarOpcoesDeGrade();
        desenharLinhas(true);
        // a telinha e a janela abertas acompanham os dados novos
        if (balaoConta) {
          var cb = porConta[balaoConta];
          if (cb && cb.livros > 0) { porId("balao-texto").textContent = textoDoBalao(cb); posicionarBalao(); }
          else fecharBalao(false);
        }
        if (livrosConta) {
          var cl = porConta[livrosConta];
          if (!cl) dialogo.close();
          else if (cl.livros !== antigoLivros[cl.conta]) carregarLivros(cl, false);
        }
      }
      var abrindo = !jaDesenhou;
      jaDesenhou = true;
      if (abrindo) mostrarSo("painel");
      dizerVerificacao(true);
      if (primeira) iniciarTemporizador();
    } catch (e) {
      if (primeira) throw e;
      dizerVerificacao(false);
    } finally {
      emAndamento = false;
    }
  }

  function pararTemporizador() {
    if (temporizador) clearInterval(temporizador);
    temporizador = null;
  }

  // A cada 30 segundos, só com a página à vista. Ao voltar para a aba, atualiza na hora se já passou o tempo.
  function iniciarTemporizador() {
    if (temporizador) return;
    temporizador = setInterval(function () {
      if (!document.hidden) carregar(false);
    }, INTERVALO_MS);
    document.addEventListener("visibilitychange", function () {
      if (temporizador && !document.hidden && Date.now() - ultimaChecagem >= INTERVALO_MS) carregar(false);
    });
  }

  async function iniciar() {
    if (!cliente) return erroGeral("Couldn't load the server library. Reload the page.");
    var sessao = (await cliente.auth.getSession()).data.session;
    if (!sessao) return mostrarSo("precisa-login");
    await carregar(true);
  }

  iniciarFiltro();
  iniciarBalao();
  iniciarJanelaDeLivros();
  iniciar().catch(function () {
    erroGeral("Something went wrong while loading. Please try again in a moment.");
  });
})();
