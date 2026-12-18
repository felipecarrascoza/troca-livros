/* ==========================================================
   Denúncias dos devs (dev-denuncias.html): lista as conversas de troca denunciadas e deixa
   o dev ler a conversa e marcar como resolvida.
   - Quem decide é o BANCO: dev_denuncias(), dev_conversa_denunciada() e dev_resolver_denuncia()
     recusam (42501) quem não é dev. Cada leitura de uma conversa fica registrada no banco.
   - Tudo vai para a tela com textContent (nunca innerHTML).
   ========================================================== */
(function () {
  "use strict";

  var cfg = window.SUPABASE_CONFIG;
  var cliente = window.supabase && cfg ? window.supabase.createClient(cfg.url, cfg.chavePublica) : null;

  var MOTIVOS = { rude: "Rude or disrespectful", pessoal: "Personal information", spam: "Spam or off-topic", outro: "Something else" };
  var ESTADOS = { combinando: "In progress", concluida: "Done", cancelada: "Cancelled" };

  var denuncias = [];
  var aberta = null;      // denúncia cuja conversa está aberta no diálogo
  var origem = null;
  var resolvendo = false;

  function porId(id) { return document.getElementById(id); }
  function mostrarSo(id) {
    ["carregando", "precisa-login", "sem-acesso", "erro-geral", "painel"].forEach(function (x) { porId(x).hidden = x !== id; });
  }
  function erroGeral(t) { porId("erro-geral").textContent = t; mostrarSo("erro-geral"); }

  function data(iso) {
    try { return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
    catch (e) { return ""; }
  }
  function celula(tr, texto, classe) {
    var td = document.createElement("td");
    if (classe) td.className = classe;
    td.textContent = texto;
    tr.appendChild(td);
    return td;
  }

  function filtradas() {
    return porId("filtro").value === "todas" ? denuncias : denuncias.filter(function (d) { return d.status === "aberta"; });
  }

  function desenhar() {
    var corpo = porId("corpo");
    var itens = filtradas();
    corpo.textContent = "";
    itens.forEach(function (d) {
      var tr = document.createElement("tr");
      tr.dataset.id = d.id;
      celula(tr, data(d.criado_em));
      celula(tr, MOTIVOS[d.motivo] || d.motivo);
      celula(tr, d.denunciante || "—");
      celula(tr, d.denunciado || "—");
      celula(tr, String(d.mensagens), "num");
      var tdS = document.createElement("td");
      var selo = document.createElement("span");
      selo.className = "denuncias__selo" + (d.status === "resolvida" ? " denuncias__selo--resolvida" : "");
      selo.textContent = d.status === "aberta" ? "Open" : "Resolved";
      tdS.appendChild(selo);
      tr.appendChild(tdS);
      var tdA = document.createElement("td");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "dev__botao dev__botao--leve";
      b.textContent = "View chat";
      b.setAttribute("aria-label", "View the chat reported by " + (d.denunciante || "someone"));
      b.addEventListener("click", function () { abrirConversa(d, b); });
      tdA.appendChild(b);
      tr.appendChild(tdA);
      corpo.appendChild(tr);
    });
    var abertas = denuncias.filter(function (d) { return d.status === "aberta"; }).length;
    porId("resumo").textContent = abertas + (abertas === 1 ? " open report" : " open reports") + " · " + denuncias.length + " in total";
    var vazio = porId("vazio");
    vazio.hidden = itens.length > 0;
    vazio.textContent = porId("filtro").value === "todas" ? "No reports yet." : "No open reports. Nice.";
  }

  /* ---------- Conversa ---------- */
  var dialogo = porId("dialogo-conversa");

  function fecharConversa() {
    if (dialogo.open) dialogo.close();
    if (origem && document.body.contains(origem)) origem.focus();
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

  async function abrirConversa(d, botao) {
    if (dialogo.open) return;
    aberta = d; origem = botao;
    porId("conversa-erro").hidden = true;
    porId("conversa-mensagens").textContent = "";
    comRoda(porId("conversa-info"), "Loading the chat…");
    porId("conversa-detalhe").hidden = true;
    porId("conversa-resolver").hidden = true;
    porId("conversa-resolvida-info").hidden = true;
    porId("conversa-nota").value = "";
    dialogo.showModal();
    porId("conversa-fechar").focus();
    try {
      var r = await cliente.rpc("dev_conversa_denunciada", { p_denuncia: d.id });
      if (r.error) throw r.error;
      var c = r.data;
      porId("conversa-info").textContent = "Reported by " + (c.denunciante || "someone") + " (" + (MOTIVOS[c.denuncia.motivo] || c.denuncia.motivo) + "), chat with " + (c.denunciado || "someone") + " · swap " + (ESTADOS[c.troca_status] || c.troca_status).toLowerCase() + ". This reading was logged.";
      if (c.denuncia.detalhe) {
        porId("conversa-detalhe").textContent = "Details from the reporter: " + c.denuncia.detalhe;
        porId("conversa-detalhe").hidden = false;
      }
      var caixa = porId("conversa-mensagens");
      if (!c.mensagens.length) {
        var vazio = document.createElement("p");
        vazio.className = "dev__dica";
        vazio.textContent = "There are no messages in this chat.";
        caixa.appendChild(vazio);
      }
      c.mensagens.forEach(function (m) {
        var linha = document.createElement("div");
        linha.className = "denuncias__msg" + (m.denunciante ? " denuncias__msg--denunciante" : "");
        var p = document.createElement("p");
        p.textContent = m.texto;
        var s = document.createElement("small");
        s.textContent = (m.autor || "?") + (m.denunciante ? " (reporter)" : "") + " · " + data(m.criado_em);
        linha.appendChild(p);
        linha.appendChild(s);
        caixa.appendChild(linha);
      });
      caixa.scrollTop = caixa.scrollHeight;
      if (c.denuncia.status === "aberta") {
        porId("conversa-resolver").hidden = false;
      } else {
        var info = porId("conversa-resolvida-info");
        info.textContent = "Resolved." + (c.denuncia.nota_dev ? " Note: " + c.denuncia.nota_dev : "");
        info.hidden = false;
      }
    } catch (e) {
      porId("conversa-info").textContent = "";
      var msg = porId("conversa-erro");
      msg.textContent = e && e.code === "42501" ? "Restricted access." : "Couldn't load this chat. Close and try again.";
      msg.hidden = false;
    }
  }

  async function resolver() {
    if (resolvendo || !aberta) return;
    resolvendo = true;
    var botao = porId("conversa-resolvida");
    botao.disabled = true;
    porId("conversa-erro").hidden = true;
    try {
      var r = await cliente.rpc("dev_resolver_denuncia", { p_denuncia: aberta.id, p_nota: porId("conversa-nota").value.trim() || null });
      if (r.error) throw r.error;
      resolvendo = false;
      botao.disabled = false;
      var id = aberta.id;
      fecharConversa();
      await carregar(true);
      var ok = porId("aviso-ok");
      ok.textContent = "Report marked as resolved.";
      ok.hidden = false;
      window.setTimeout(function () { ok.hidden = true; }, 5000);
      origem = document.querySelector('tr[data-id="' + id + '"] button') || null;
    } catch (e) {
      resolvendo = false;
      botao.disabled = false;
      var msg = porId("conversa-erro");
      msg.textContent = "Couldn't save. Try again.";
      msg.hidden = false;
    }
  }

  async function carregar(silencioso) {
    var r = await cliente.rpc("dev_denuncias");
    if (r.error) {
      if (r.error.code === "42501") { mostrarSo("sem-acesso"); return; }
      if (!silencioso) erroGeral("Couldn't load the reports. Check your connection and reload.");
      return;
    }
    denuncias = r.data || [];
    mostrarSo("painel");
    desenhar();
  }

  async function iniciar() {
    if (!cliente) { erroGeral("The site isn't configured."); return; }
    var s = await cliente.auth.getSession();
    if (!s.data || !s.data.session) { mostrarSo("precisa-login"); return; }
    porId("filtro").addEventListener("change", desenhar);
    porId("conversa-fechar").addEventListener("click", fecharConversa);
    porId("conversa-resolvida").addEventListener("click", resolver);
    dialogo.addEventListener("cancel", function (e) { e.preventDefault(); fecharConversa(); });
    dialogo.addEventListener("click", function (e) { if (e.target === dialogo) fecharConversa(); });
    await carregar(false);
  }

  iniciar();
})();
