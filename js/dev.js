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

  var ABAS = ["servidor", "checagens", "contas", "livros"];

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

  function linha(lista, rotulo, valor) {
    var li = document.createElement("li");
    var a = document.createElement("span");
    var b = document.createElement("strong");
    a.textContent = rotulo;
    b.textContent = valor;
    li.appendChild(a);
    li.appendChild(b);
    lista.appendChild(li);
  }

  function numero(caixa, valor, rotulo) {
    var d = document.createElement("div");
    d.className = "dev__numero";
    var s = document.createElement("strong");
    var p = document.createElement("span");
    s.textContent = String(valor);
    p.textContent = rotulo;
    d.appendChild(s);
    d.appendChild(p);
    caixa.appendChild(d);
  }

  function dataCurta(iso) {
    var d = new Date(iso);
    return isNaN(d) ? String(iso) : d.toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" });
  }

  // Grupo com menos de 5 pessoas vem sem número ("poucos")
  function grupos(idLista, itens, vazio) {
    var ul = porId(idLista);
    limpar(ul);
    if (!itens || !itens.length) {
      linha(ul, vazio || "No data yet", "—");
      return;
    }
    itens.forEach(function (g) {
      linha(ul, g.grupo, g.poucos ? "few (fewer than 5)" : g.total);
    });
  }

  function desenhar(r) {
    var contas = porId("numeros-contas");
    limpar(contas);
    numero(contas, r.contas, "student accounts (devs excluded)");
    numero(contas, r.perfis_completos, "with a complete profile");
    numero(contas, r.contas - r.perfis_completos, "only created the account");

    var dias = porId("lista-dias");
    limpar(dias);
    if (r.cadastros_por_dia && r.cadastros_por_dia.length) {
      r.cadastros_por_dia.forEach(function (d) {
        linha(dias, new Date(d.dia + "T12:00:00").toLocaleDateString("en-US"), d.total);
      });
    } else {
      linha(dias, "No sign-ups in the last 14 days", "—");
    }
    if (r.ultimo_cadastro_em) linha(dias, "Last sign-up", dataCurta(r.ultimo_cadastro_em));

    grupos("lista-ano", r.por_ano);
    // os valores guardados no banco continuam em português; aqui só o texto da tela muda
    function renomear(itens, nomes) {
      return (itens || []).map(function (g) {
        return { grupo: nomes[g.grupo] || g.grupo, total: g.total, poucos: g.poucos };
      });
    }
    grupos("lista-programa", renomear(r.por_programa, { Internacional: "International", Brasileiro: "Brazilian" }));
    grupos("lista-periodo", renomear(r.por_periodo, { Diurno: "Daytime", Integral: "Full-time" }));

    var livros = porId("numeros-livros");
    limpar(livros);
    numero(livros, r.livros, "books in the catalog");
    numero(livros, r.exemplares, "copies");
    numero(livros, r.exemplares_disponiveis, "available");
    grupos("lista-fonte", r.livros_por_fonte, "No books yet");
    var nomesOferta = { troca: "Swap", doacao: "Donate", ambos: "Swap and donate" };
    grupos("lista-oferta", (r.exemplares_por_oferta || []).map(function (g) {
      return { grupo: nomesOferta[g.grupo] || g.grupo, total: g.total, poucos: g.poucos };
    }), "No copies yet");

    porId("gerado-em").textContent = "Numbers generated at " + dataCurta(r.gerado_em) + ".";
  }

  // Mede se o servidor de login responde e quanto demora
  async function medirServidor(msResumo) {
    var ul = porId("lista-servidor");
    limpar(ul);
    var inicio = performance.now();
    try {
      var resp = await fetch(cfg.url + "/auth/v1/health", { headers: { apikey: cfg.chavePublica } });
      linha(ul, "Login (Auth)", resp.ok ? "responding, " + Math.round(performance.now() - inicio) + " ms" : "PROBLEM (code " + resp.status + ")");
    } catch (e) {
      linha(ul, "Login (Auth)", "NOT RESPONDING");
    }
    linha(ul, "Database (summary)", msResumo + " ms");
    linha(ul, "Supabase library", window.supabase && window.supabase.createClient ? "loaded" : "DID NOT LOAD");
  }

  async function carregar() {
    var inicio = performance.now();
    var resposta = await cliente.rpc("dev_resumo");
    var ms = Math.round(performance.now() - inicio);
    if (resposta.error) {
      if (resposta.error.code === "42501") return mostrarSo("sem-acesso");
      return erroGeral("Couldn't load the numbers (" + (resposta.error.code || "error") + "). If the project sat idle for days, it may be paused on Supabase.");
    }
    desenhar(resposta.data);
    mostrarSo("painel");
    medirServidor(ms);
    rodarChecagens(); // roda sozinha, para a bolinha vermelha avisar se algo falhar
  }

  async function rodarChecagens() {
    var botao = porId("rodar-checagens");
    var lista = porId("lista-checagens");
    botao.disabled = true;
    botao.textContent = "Running...";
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
    await carregar();
  }

  iniciarAbas();
  porId("rodar-checagens").addEventListener("click", rodarChecagens);
  porId("atualizar").addEventListener("click", function () {
    mostrarSo("carregando");
    carregar();
  });

  iniciar().catch(function () {
    erroGeral("Something went wrong while loading. Please try again in a moment.");
  });
})();
