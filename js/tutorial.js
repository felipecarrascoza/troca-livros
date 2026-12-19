/* ==========================================================
   Tutorial "descarado" de cadastro de livro.

   Aparece na tela cadastrar-livro.html quando o endereço tem
   ?tutorial=1 (a última etapa do cadastro leva para lá).

   É um tutorial sobre o formulário DE VERDADE: o primeiro livro é
   cadastrado de verdade. Cada passo mostra, em letras grandes, o que
   fazer, e faz o campo certo piscar. O js/livros.js avisa o tutorial
   do que está acontecendo, chamando  tutorial.evento("...")  com:
     "passo-isbn"       a tela de digitar o ISBN está aparecendo
     "passo-confirmar"  a tela "Is this your book?" está aparecendo
     "passo-dados"      a tela com os dados e as escolhas do exemplar está aparecendo
     "passo-sucesso"    o livro foi salvo (fim do tutorial)
     "escolheu"         a pessoa mexeu na oferta ou no compromisso
     "autor-retirado"   o site achou tudo do livro e tirou o autor do formulário de propósito (para treinar)

   Os textos estão em inglês (o idioma do site); para mudar um passo,
   edite a lista PASSOS abaixo.
   ========================================================== */
(function () {
  "use strict";

  var autorRetirado = false;   // o site tirou o autor do formulário de propósito (o texto do passo 4 muda)

  var PASSOS = [
    {
      titulo: "Find the ISBN on the book",
      texto: "Grab the book and turn it over to the back cover. Just above the barcode you'll see the letters ISBN, " +
        "followed by 10 or 13 digits. That number is the key to everything: it's how the site finds your book. " +
        "The number printed right below the barcode (13 digits, usually starting with 978) is the same ISBN, so you can use that one too. " +
        "Typing is not the only way: the barcode itself carries the ISBN, so when you add books later you can also tap " +
        "“Scan with my camera” on the Add a book screen and point your camera at the barcode. Here in the tutorial, let's type it.",
      figura: true,
      corpo: false,     // só explicação: o formulário ainda não entra na janela
      alvo: null,
      botao: "I found the ISBN"
    },
    {
      titulo: "Type the ISBN and click Search",
      texto: "Type the number in the highlighted box (numbers only; the hyphens appear by themselves) and click " +
        "“Search for book”. The site looks up the title, the author and the cover for you.",
      figura: false,
      corpo: true,      // o formulário de verdade aparece dentro da janela
      alvo: "#form-isbn",
      botao: null
    },
    {
      titulo: "Is this your book?",
      texto: "Compare the cover, the title and the author with the book in your hands. If it's the one, click Yes. " +
        "If not, click No and try the ISBN again.",
      figura: false,
      corpo: true,      // o formulário de verdade aparece dentro da janela
      alvo: "#passo-confirmar .livro-confirma",
      botao: null
    },
    {
      titulo: "Check the details",
      texto: function () {
        var base = "These details come from public databases and can have mistakes. Read the title and the author, " +
          "pick 1 or 2 genres and the language, and fix anything that's wrong. Green boxes were filled in by the site; " +
          "white boxes are for you to fill in. If you don't know something, like the year of the edition, you can look it up: " +
          "it is usually on the copyright page inside the book, or you can search for it online.";
        return autorRetirado
          ? base + " For practice, we left the author box empty on purpose: look at the cover and type the author yourself. " +
            "Trying to change a green box shows a warning first, because that information came from a source."
          : base;
      },
      figura: false,
      corpo: true,      // o formulário de verdade aparece dentro da janela
      alvo: "#form-livro .livro-campos",
      botao: "Looks good"
    },
    {
      titulo: "Tell us what you want to do",
      texto: "Choose Swap, Donate or Either, and tick the promise that your book is in good condition. " +
        "The site won't let you save without these.",
      figura: false,
      corpo: true,      // o formulário de verdade aparece dentro da janela
      alvo: "#grupo-oferta",
      botao: null
    },
    {
      titulo: "Now just add it",
      texto: "If you like, write a note, for example if the book has underlining. Then click “Add book”. " +
        "That's it: your first book is on the site!",
      figura: false,
      corpo: true,      // o formulário de verdade aparece dentro da janela
      alvo: "#botao-salvar",
      botao: null
    }
  ];


  function porId(id) {
    return document.getElementById(id);
  }

  function iniciar() {
    autorRetirado = false;
    var painel = porId("tutorial");
    var fundo = porId("tutorial-fundo");
    var corpo = porId("tutorial-corpo");
    if (!painel) return null;

    var passoEl = porId("tutorial-passo");
    var pontos = porId("tutorial-pontos");
    var tituloEl = porId("tutorial-titulo");
    var textoEl = porId("tutorial-texto");
    var figura = porId("tutorial-figura");
    var proximo = porId("tutorial-proximo");
    var reduzirMovimento = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var atual = 0;       // número do passo (1 a 6); 0 = tutorial encerrado
    var encerrado = false;

    // um tracinho para cada passo
    PASSOS.forEach(function () {
      pontos.appendChild(document.createElement("li"));
    });

    // A página de trás fica embaçada E inacessível (nem o teclado entra nela). Janelas <dialog> (aviso de
    // "mudar informação") ficam de fora: elas abrem por cima de tudo e precisam funcionar.
    function bloquearPagina(ligado) {
      Array.prototype.forEach.call(document.body.children, function (el) {
        if (el === painel || el === fundo || el.tagName === "SCRIPT" || el.tagName === "DIALOG") return;
        if (ligado) el.setAttribute("inert", ""); else el.removeAttribute("inert");
      });
    }

    // As etapas reais do Add a book vão para dentro da janela e voltam para o lugar quando o tutorial acaba.
    var MOVIDAS = ["passo-isbn", "passo-confirmar", "passo-dados"];
    var origem = [];
    function levarEtapasParaAJanela() {
      MOVIDAS.forEach(function (id) {
        var el = porId(id);
        if (!el) return;
        origem.push({ el: el, pai: el.parentNode, depois: el.nextSibling });
      });
      origem.forEach(function (o) { corpo.appendChild(o.el); });
    }
    function devolverEtapas() {
      for (var k = origem.length - 1; k >= 0; k--) {
        var o = origem[k];
        o.pai.insertBefore(o.el, o.depois);
      }
      origem = [];
    }

    function limparDestaque() {
      document.querySelectorAll(".tutorial-alvo").forEach(function (el) {
        el.classList.remove("tutorial-alvo");
      });
    }

    function ofertaEscolhida() {
      var c = document.getElementById("compromisso");
      return Boolean(document.querySelector("input[name='oferta']:checked") && c && c.checked);
    }

    function irPara(n) {
      if (encerrado) return;
      atual = n;
      var passo = PASSOS[n - 1];
      passoEl.textContent = "Tutorial · tip " + n + " of " + PASSOS.length;
      Array.prototype.forEach.call(pontos.children, function (li, i) {
        li.className = i + 1 < n ? "feito" : i + 1 === n ? "atual" : "";
      });
      tituloEl.textContent = passo.titulo;
      textoEl.textContent = typeof passo.texto === "function" ? passo.texto() : passo.texto;
      figura.hidden = !passo.figura;
      proximo.hidden = !passo.botao;
      if (passo.botao) proximo.textContent = passo.botao;

      corpo.hidden = !passo.corpo;
      if (!passo.corpo && proximo.offsetParent !== null) proximo.focus({ preventScroll: true });
      if (n === 2) {
        var campoIsbn = porId("isbn");
        if (campoIsbn) campoIsbn.focus({ preventScroll: true });
      }

      limparDestaque();
      var alvo = passo.alvo ? document.querySelector(passo.alvo) : null;
      if (alvo && !alvo.hidden) {
        alvo.classList.add("tutorial-alvo");
        alvo.scrollIntoView({ behavior: reduzirMovimento ? "auto" : "smooth", block: "center" });
      }
    }

    function encerrar() {
      encerrado = true;
      atual = 0;
      limparDestaque();
      bloquearPagina(false);
      devolverEtapas();
      fundo.hidden = true;
      painel.hidden = true;
    }

    proximo.addEventListener("click", function () {
      if (atual === 1) irPara(2);
      else if (atual === 4) {
        irPara(5);
        // se a pessoa já tinha escolhido tudo, segue direto para o último passo
        if (ofertaEscolhida()) irPara(6);
      }
    });
    porId("tutorial-pular").addEventListener("click", encerrar);

    levarEtapasParaAJanela();
    painel.hidden = false;
    painel.setAttribute("aria-modal", "true");
    fundo.hidden = false;
    bloquearPagina(true);
    irPara(1);

    return {
      evento: function (nome) {
        if (encerrado) return;
        if (nome === "autor-retirado") { autorRetirado = true; return; }
        if (nome === "passo-isbn" && atual > 1) irPara(2);
        else if (nome === "passo-confirmar") irPara(3);
        else if (nome === "passo-dados" && atual < 4) irPara(4);
        else if (nome === "escolheu" && atual === 5 && ofertaEscolhida()) irPara(6);
        else if (nome === "passo-sucesso") encerrar();
      }
    };
  }

  window.TutorialLivro = { iniciar: iniciar };
})();
