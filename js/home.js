/* Página principal (home.html): só escreve a saudação com o primeiro nome.
   A moldura (barra de cima, aba lateral) e o login vêm de js/shell.js. */
(function () {
  "use strict";
  if (!window.TROCA_PRONTO) return;
  window.TROCA_PRONTO.then(function (conta) {
    if (!conta) return;
    var primeiro = String(conta.perfil.nome || "").trim().split(/\s+/)[0];
    var h = document.getElementById("saudacao");
    if (h && primeiro) h.textContent = "Hi, " + primeiro + "!";
  });
})();
