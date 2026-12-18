/* ==========================================================
   Painel dos devs (dev.html).

   Só mostra NÚMEROS e resultados de checagens. Quem decide se a pessoa
   pode ver é o BANCO: as funções dev_resumo() e dev_checagens() recusam
   (erro 42501) quem não está na tabela "devs". Esconder a página não
   protege nada, então não confie nisso.

   Tudo é escrito na tela com textContent (nunca innerHTML), por segurança.
   ========================================================== */
(function () {
  "use strict";

  var cfg = window.SUPABASE_CONFIG;
  var cliente = window.supabase && cfg ? window.supabase.createClient(cfg.url, cfg.chavePublica) : null;

  function porId(id) { return document.getElementById(id); }

  function mostrarSo(id) {
    ["carregando", "precisa-login", "sem-acesso", "erro-geral", "painel"].forEach(function (x) {
      porId(x).hidden = x !== id;
    });
  }

  function erroGeral(texto) {
    porId("erro-geral").textContent = texto;
    mostrarSo("erro-geral");
  }

  /* ---------- Abas ---------- */

  var ABAS = ["servidor", "checagens", "contas", "livros", "trocas"];

  function abrirAba(nome, focar) {
    if (ABAS.indexOf(nome) === -1) nome = ABAS[0];
    ABAS.forEach(function (a) {
      var botao = porId("aba-" + a);
      var ativa = a === nome;
      botao.setAttribute("aria-selected", String(ativa));
      botao.tabIndex = ativa ? 0 : -1;
      porId("painel-" + a).hidden = !ativa;
      if (ativa && focar) botao.focus();
    });
    // a aba aberta vai para o endereço: atualizar a página ou mandar o link mantém a aba
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", "#" + nome);
    }
  }

  function iniciarAbas() {
    ABAS.forEach(function (a, i) {
      porId("aba-" + a).addEventListener("click", function () { abrirAba(a); });
      porId("aba-" + a).addEventListener("keydown", function (e) {
        var alvo = null;
        if (e.key === "ArrowRight") alvo = ABAS[(i + 1) % ABAS.length];
        else if (e.key === "ArrowLeft") alvo = ABAS[(i + ABAS.length - 1) % ABAS.length];
        else if (e.key === "Home") alvo = ABAS[0];
        else if (e.key === "End") alvo = ABAS[ABAS.length - 1];
        if (alvo) {
          e.preventDefault();
          abrirAba(alvo, true);
        }
      });
    });
    abrirAba(window.location.hash.replace("#", ""));
    window.addEventListener("hashchange", function () {
      abrirAba(window.location.hash.replace("#", ""));
    });
  }

  function limpar(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  /* ---------- Atualização automática (a cada 30 segundos) ----------
     Os números NÃO são apagados e redesenhados: cada linha é reaproveitada e
     só o texto que mudou é trocado, com um pisca suave. Se nada mudou, a
     tela não é tocada (só a linha "Last check" avisa que o site conferiu). */
  var INTERVALO_MS = 30000;
  var jaDesenhou = false;      // depois do primeiro desenho, o que mudar pisca
  var ultimaAssinatura = "";   // os números da última vez (sem a hora), para ver se mudou algo
  var emAndamento = false;     // evita duas consultas ao mesmo tempo
  var temporizador = null;
  var ultimaChecagem = 0;
  var ultimaHoraOk = "";

  function piscar(el) {
    el.classList.remove("dev__mudou");
    void el.offsetWidth; // reinicia a animação se já estava piscando
    el.classList.add("dev__mudou");
  }

  function ficar(lista) { return Array.prototype.slice.call(lista.children); }

  // Deixa a lista igual a "itens" mexendo o mínimo: reaproveita as linhas que já existem
  // (pela chave), troca só o texto que mudou, acrescenta as novas e tira as que sumiram.
  // item: { chave, rotulo, valor, silencioso }  (silencioso = muda sem piscar)
  function atualizarLinhas(ul, itens) {
    var existentes = {};
    ficar(ul).forEach(function (li) { existentes[li.dataset.chave] = li; });
    var mantidas = {};
    itens.forEach(function (it, i) {
      var valor = String(it.valor);
      var li = existentes[it.chave];
      if (!li) {
        li = document.createElement("li");
        li.dataset.chave = it.chave;
        var a = document.createElement("span");
        var b = document.createElement("strong");
        a.textContent = it.rotulo;
        b.textContent = valor;
        li.appendChild(a);
        li.appendChild(b);
        if (jaDesenhou && !it.silencioso) piscar(li);
      } else {
        var rotulo = li.firstChild;
        var forte = li.lastChild;
        if (rotulo.textContent !== it.rotulo) rotulo.textContent = it.rotulo;
        if (forte.textContent !== valor) {
          forte.textContent = valor;
          if (!it.silencioso) piscar(li);
        }
      }
      mantidas[it.chave] = true;
      if (ul.children[i] !== li) ul.insertBefore(li, ul.children[i] || null);
    });
    ficar(ul).forEach(function (li) {
      if (!mantidas[li.dataset.chave]) ul.removeChild(li);
    });
  }

  // O mesmo para os quadradinhos de números grandes.
  // item.acao = { texto, href }: um botão-link ao lado do número (criado uma vez, nunca refeito)
  function atualizarNumeros(caixa, itens) {
    var existentes = {};
    ficar(caixa).forEach(function (d) { existentes[d.dataset.chave] = d; });
    var mantidas = {};
    itens.forEach(function (it, i) {
      var valor = String(it.valor);
      var d = existentes[it.chave];
      if (!d) {
        d = document.createElement("div");
        d.className = "dev__numero";
        d.dataset.chave = it.chave;
        var s = document.createElement("strong");
        var p = document.createElement("span");
        s.textContent = valor;
        p.textContent = it.rotulo;
        d.appendChild(s);
        d.appendChild(p);
        if (it.acao) {
          var botao = document.createElement("a");
          botao.className = "dev__botao dev__botao--leve";
          botao.href = it.acao.href;
          botao.textContent = it.acao.texto;
          d.classList.add("dev__numero--acao");
          d.appendChild(botao);
        }
        if (jaDesenhou) piscar(d);
      } else {
        var forte = d.firstChild;
        if (forte.textContent !== valor) {
          forte.textContent = valor;
          piscar(d);
        }
      }
      mantidas[it.chave] = true;
      if (caixa.children[i] !== d) caixa.insertBefore(d, caixa.children[i] || null);
    });
    ficar(caixa).forEach(function (d) {
      if (!mantidas[d.dataset.chave]) caixa.removeChild(d);
    });
  }

  function dataCurta(iso) {
    var d = new Date(iso);
    return isNaN(d) ? String(iso) : d.toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" });
  }

  // Cada grupo mostra o número exato de contas (o banco não esconde mais grupos pequenos)
  function grupos(idLista, itens, vazio) {
    var lista = [];
    if (!itens || !itens.length) {
      lista.push({ chave: "__vazio", rotulo: vazio || "No data yet", valor: "—" });
    } else {
      itens.forEach(function (g) {
        lista.push({ chave: g.grupo, rotulo: g.grupo, valor: g.total == null ? "—" : g.total });
      });
    }
    atualizarLinhas(porId(idLista), lista);
  }

  function desenhar(r) {
    atualizarNumeros(porId("numeros-contas"), [
      { chave: "contas", valor: r.contas, rotulo: "student accounts (devs excluded)", acao: { texto: "View accounts", href: "dev-contas.html" } },
      { chave: "completos", valor: r.perfis_completos, rotulo: "with a complete profile" },
      { chave: "so-conta", valor: r.contas - r.perfis_completos, rotulo: "only created the account" }
    ]);

    var dias = [];
    if (r.cadastros_por_dia && r.cadastros_por_dia.length) {
      r.cadastros_por_dia.forEach(function (d) {
        var dia = new Date(d.dia + "T12:00:00").toLocaleDateString("en-US");
        dias.push({ chave: "dia-" + d.dia, rotulo: dia, valor: d.total });
      });
    } else {
      dias.push({ chave: "__vazio", rotulo: "No sign-ups in the last 14 days", valor: "—" });
    }
    if (r.ultimo_cadastro_em) dias.push({ chave: "__ultimo", rotulo: "Last sign-up", valor: dataCurta(r.ultimo_cadastro_em) });
    atualizarLinhas(porId("lista-dias"), dias);

    grupos("lista-ano", r.por_ano);
    // os valores guardados no banco continuam em português; aqui só o texto da tela muda
    function renomear(itens, nomes) {
      return (itens || []).map(function (g) {
        return { grupo: nomes[g.grupo] || g.grupo, total: g.total };
      });
    }
    grupos("lista-programa", renomear(r.por_programa, { Internacional: "International", Brasileiro: "Brazilian" }));
    grupos("lista-periodo", renomear(r.por_periodo, { Diurno: "Daytime", Integral: "Full-time" }));

    atualizarNumeros(porId("numeros-livros"), [
      { chave: "livros", valor: r.livros, rotulo: "books in the catalog", acao: { texto: "View books", href: "dev-livros.html" } },
      { chave: "exemplares", valor: r.exemplares, rotulo: "copies" },
      { chave: "disponiveis", valor: r.exemplares_disponiveis, rotulo: "available" }
    ]);
    grupos("lista-fonte", r.livros_por_fonte, "No books yet");
    var nomesOferta = { troca: "Swap", doacao: "Donate", ambos: "Either" };
    grupos("lista-oferta", (r.exemplares_por_oferta || []).map(function (g) {
      return { grupo: nomesOferta[g.grupo] || g.grupo, total: g.total };
    }), "No copies yet");

    porId("gerado-em").textContent = "Numbers generated at " + dataCurta(r.gerado_em) + ".";
  }

  // Aba "Swaps": números das trocas e das denúncias (função dev_resumo_trocas, só para devs)
  function desenharTrocas(t) {
    atualizarNumeros(porId("numeros-trocas"), [
      { chave: "andamento", valor: t.trocas_em_andamento, rotulo: "swaps in progress" },
      { chave: "concluidas", valor: t.trocas_concluidas, rotulo: "swaps done" },
      { chave: "canceladas", valor: t.trocas_canceladas, rotulo: "swaps cancelled" },
      { chave: "doacoes-andamento", valor: t.doacoes_em_andamento, rotulo: "donations in progress" },
      { chave: "doacoes-concluidas", valor: t.doacoes_concluidas, rotulo: "donations done" },
      { chave: "doacoes-canceladas", valor: t.doacoes_canceladas, rotulo: "donations cancelled" },
      { chave: "pedidos", valor: t.pedidos_abertos, rotulo: "open requests" },
      { chave: "denuncias", valor: t.denuncias_abertas, rotulo: "open reports", acao: { texto: "View reports", href: "dev-denuncias.html" } }
    ]);
    porId("alerta-denuncias").hidden = !(t.denuncias_abertas > 0);
  }

  // Mede se o servidor de login responde e quanto demora.
  // Os tempos mudam um pouco a cada medida, então trocam em silêncio (sem piscar);
  // só um problema de verdade pisca.
  async function medirServidor(msResumo) {
    var inicio = performance.now();
    var auth;
    var problema = false;
    try {
      var resp = await fetch(cfg.url + "/auth/v1/health", { headers: { apikey: cfg.chavePublica } });
      problema = !resp.ok;
      auth = resp.ok ? "responding, " + Math.round(performance.now() - inicio) + " ms" : "PROBLEM (code " + resp.status + ")";
    } catch (e) {
      problema = true;
      auth = "NOT RESPONDING";
    }
    var biblioteca = window.supabase && window.supabase.createClient;
    atualizarLinhas(porId("lista-servidor"), [
      { chave: "auth", rotulo: "Login (Auth)", valor: auth, silencioso: !problema },
      { chave: "banco", rotulo: "Database (summary)", valor: msResumo + " ms", silencioso: true },
      { chave: "biblioteca", rotulo: "Supabase library", valor: biblioteca ? "loaded" : "DID NOT LOAD", silencioso: !!biblioteca }
    ]);
  }

  function dizerVerificacao(deuCerto) {
    var el = porId("verificado-em");
    var agora = new Date().toLocaleTimeString("en-US");
    if (deuCerto) {
      ultimaHoraOk = agora;
      el.textContent = "Updates by itself every 30 seconds. Last check: " + agora + ".";
    } else {
      el.textContent = "Couldn't update just now. Still showing the numbers from " + ultimaHoraOk + ". Trying again in 30 seconds.";
    }
  }

  // primeira = true: a abertura do painel (mostra "Loading...", erros grandes e roda as checagens).
  // primeira = false: a atualização automática (nunca esconde o painel nem apaga os números).
  async function carregar(primeira) {
    if (emAndamento) return;
    emAndamento = true;
    ultimaChecagem = Date.now();
    try {
      var inicio = performance.now();
      var resposta = await cliente.rpc("dev_resumo");
      var ms = Math.round(performance.now() - inicio);
      if (resposta.error) {
        if (resposta.error.code === "42501") {
          pararTemporizador();
          return mostrarSo("sem-acesso");
        }
        if (primeira) {
          return erroGeral("Couldn't load the numbers (" + (resposta.error.code || "error") + "). If the project sat idle for days, it may be paused on Supabase.");
        }
        dizerVerificacao(false);
        return;
      }
      // só mexe na tela se algum número mudou (a hora de geração não conta)
      var assinatura = JSON.stringify(Object.assign({}, resposta.data, { gerado_em: null }));
      if (assinatura !== ultimaAssinatura) {
        desenhar(resposta.data);
        ultimaAssinatura = assinatura;
      }
      try {
        var rt = await cliente.rpc("dev_resumo_trocas");
        if (!rt.error && rt.data) desenharTrocas(rt.data);
      } catch (e) { /* a aba Swaps só fica sem atualizar */ }
      var abrindo = !jaDesenhou;
      jaDesenhou = true;
      if (abrindo) mostrarSo("painel");
      dizerVerificacao(true);
      medirServidor(ms);
      if (primeira) {
        rodarChecagens(); // roda sozinha, para a bolinha vermelha avisar se algo falhar
        iniciarTemporizador();
      }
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

  // A cada 30 segundos, só com a página à vista (aba escondida não gasta consulta).
  // Ao voltar para a aba, atualiza na hora se já passou o tempo.
  function iniciarTemporizador() {
    if (temporizador) return;
    temporizador = setInterval(function () {
      if (!document.hidden) carregar(false);
    }, INTERVALO_MS);
    document.addEventListener("visibilitychange", function () {
      if (temporizador && !document.hidden && Date.now() - ultimaChecagem >= INTERVALO_MS) carregar(false);
    });
  }

  async function rodarChecagens() {
    var botao = porId("rodar-checagens");
    var lista = porId("lista-checagens");
    botao.disabled = true;
    botao.textContent = "";
    var rodaChecagem = document.createElement("span");
    rodaChecagem.className = "roda-botao";
    rodaChecagem.setAttribute("aria-hidden", "true");
    botao.appendChild(rodaChecagem);
    botao.appendChild(document.createTextNode("Running..."));
    limpar(lista);
    porId("alerta-checagens").hidden = true;
    var resposta = await cliente.rpc("dev_checagens");
    botao.disabled = false;
    botao.textContent = "Run checks again";
    if (resposta.error) {
      var li = document.createElement("li");
      li.textContent = "Couldn't run the checks (" + (resposta.error.code || "error") + ").";
      lista.appendChild(li);
      return;
    }
    var falhas = 0;
    resposta.data.forEach(function (c) {
      if (!c.ok) falhas += 1;
      var li = document.createElement("li");
      var selo = document.createElement("span");
      selo.className = "dev__selo " + (c.ok ? "dev__selo--ok" : "dev__selo--falhou");
      selo.textContent = c.ok ? "OK" : "FAILED";
      var nome = document.createElement("span");
      nome.textContent = c.nome;
      var detalhe = document.createElement("small");
      detalhe.textContent = c.detalhe;
      li.appendChild(selo);
      li.appendChild(nome);
      li.appendChild(detalhe);
      lista.appendChild(li);
    });
    porId("alerta-checagens").hidden = falhas === 0;
    var resumo = document.createElement("li");
    resumo.textContent = falhas === 0
      ? "All good: " + resposta.data.length + " of " + resposta.data.length + " checks passed."
      : "WARNING: " + falhas + " check(s) failed.";
    lista.insertBefore(resumo, lista.firstChild);
  }

  async function iniciar() {
    if (!cliente) return erroGeral("Couldn't load the server library. Reload the page.");
    var sessao = (await cliente.auth.getSession()).data.session;
    if (!sessao) return mostrarSo("precisa-login");
    await carregar(true);
  }

  iniciarAbas();
  porId("rodar-checagens").addEventListener("click", rodarChecagens);

  iniciar().catch(function () {
    erroGeral("Something went wrong while loading. Please try again in a moment.");
  });
})();
