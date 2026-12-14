/* ==========================================================
   Atalho "Painel dos devs" no site normal (só aparece para devs).

   Como funciona: se a pessoa está logada, perguntamos ao servidor
   "eu sou dev?" (função sou_dev()). Só se a resposta for sim, aparece um
   botão no canto da tela, que leva para dev.html.

   IMPORTANTE: isto só mostra ou esconde um botão. Quem decide quem vê o
   painel é o BANCO (dev_resumo() e dev_checagens() recusam quem não é dev).
   Quem não é dev não vê nada e nenhuma dica de que o painel existe.

   Páginas que usam: index, login, informacoes, primeiro-livro e cadastrar-livro.
   Sem login guardado neste navegador, não faz nenhuma chamada.
   ========================================================== */
(function () {
  "use strict";

  var cfg = window.SUPABASE_CONFIG;
  if (!cfg || !cfg.url) return;

  // O supabase-js guarda a sessão neste navegador com este nome
  var chave = "sb-" + new URL(cfg.url).hostname.split(".")[0] + "-auth-token";
  try {
    if (!window.localStorage.getItem(chave)) return;
  } catch (e) {
    return;
  }

  function mostrar() {
    if (document.querySelector(".atalho-painel-devs")) return;
    var a = document.createElement("a");
    a.className = "atalho-painel-devs";
    a.href = "dev.html";
    a.textContent = "Dev panel \u2192";
    document.body.appendChild(a);
  }

  function perguntar() {
    // cliente só para esta pergunta: não renova sozinho nem lê dados da URL
    var c = window.supabase.createClient(cfg.url, cfg.chavePublica, {
      auth: { autoRefreshToken: false, detectSessionInUrl: false }
    });
    c.auth.getSession()
      .then(function (r) {
        if (!r.data || !r.data.session) return null;
        return c.rpc("sou_dev");
      })
      .then(function (r) {
        if (r && r.data === true) mostrar();
      })
      .catch(function () { /* sem atalho; o site normal continua igual */ });
  }

  // a página de introdução não carrega a biblioteca: carregamos só quando há login guardado
  if (window.supabase && window.supabase.createClient) {
    perguntar();
  } else {
    var s = document.createElement("script");
    s.src = "js/vendor/supabase-js-2.118.0.js";
    s.onload = perguntar;
    document.head.appendChild(s);
  }
})();
