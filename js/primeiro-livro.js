/* ==========================================================
   Última etapa do cadastro: "Add your first book".

   - "Add it now" abre a tela de cadastrar livro em modo tutorial
     (cadastrar-livro.html?tutorial=1, ver js/tutorial.js).
   - "Do this later" termina o cadastro aqui, sem cadastrar nada.

   Só entra aqui quem já completou as etapas anteriores:
   - aluno: nome, programa, ano e período;
   - professor (hoje desligado): nome e pelo menos um dia com horário.
   ========================================================== */
(function () {
  "use strict";

  function porId(id) {
    return document.getElementById(id);
  }

  var cliente = null;
  function obterCliente() {
    if (cliente) return cliente;
    var cfg = window.SUPABASE_CONFIG;
    if (!window.supabase || !cfg || !cfg.url || !cfg.chavePublica) return null;
    cliente = window.supabase.createClient(cfg.url, cfg.chavePublica);
    return cliente;
  }

  function primeiroNome(nome) {
    return String(nome || "").trim().split(/\s+/)[0];
  }

  async function iniciar() {
    var aceitar = porId("aceitar");
    var pular = porId("pular");
    // enquanto a conta carrega, os botões ficam desligados (evita clique ignorado)
    aceitar.setAttribute("aria-disabled", "true");
    aceitar.addEventListener("click", function (e) {
      if (aceitar.getAttribute("aria-disabled") === "true") e.preventDefault();
    });
    pular.disabled = true;

    var c = obterCliente();
    var sessao = c ? (await c.auth.getSession()).data.session : null;
    if (!sessao) {
      window.location.replace("login.html");
      return;
    }
    var p = await c.from("perfis")
      .select("papel,nome,programa,ano,periodo")
      .eq("id", sessao.user.id)
      .maybeSingle();
    var perfil = p.data;
    if (p.error || !perfil || !perfil.nome) {
      window.location.replace("informacoes.html");
      return;
    }
    if (perfil.papel === "aluno" && !(perfil.programa && perfil.ano && perfil.periodo)) {
      window.location.replace("informacoes.html");
      return;
    }
    if (perfil.papel === "professor") {
      var h = await c.from("horarios_professor").select("dia").eq("professor_id", sessao.user.id).limit(1);
      if (h.error || !h.data || !h.data.length) {
        window.location.replace("professor-dias.html");
        return;
      }
    }

    // o contador de etapas depende do tipo de conta
    var total = perfil.papel === "professor" ? 5 : 3;
    porId("etapa").textContent = "Step " + total + " of " + total + " · Your first book";

    aceitar.removeAttribute("aria-disabled");
    pular.disabled = false;

    pular.addEventListener("click", function () {
      porId("sucesso-texto").textContent = "Welcome, " + primeiroNome(perfil.nome) +
        "! Whenever you like, add a book with the button below.";
      porId("oferta").hidden = true;
      porId("etapa").hidden = true;
      porId("sucesso").hidden = false;
      porId("sucesso-titulo").focus();
    });
  }

  iniciar();
})();
