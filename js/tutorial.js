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

   Os textos estão em inglês (o idioma do site); para mudar um passo,
   edite a lista PASSOS abaixo.
   ========================================================== */
(function () {
  "use strict";

  var PASSOS = [
    {
      titulo: "Find the ISBN on the book",
      texto: "Grab the book and turn it over to the back cover. Just above the barcode you'll see the letters ISBN, " +
        "followed by 10 or 13 digits. That number is the key to everything: it's how the site finds your book. " +
        "The number printed right below the barcode (13 digits, usually starting with 978) is the same ISBN, so you can use that one too.",
      figura: true,
      alvo: null,
      botao: "I found the ISBN"
    },
    {
      titulo: "Type the ISBN and click Search",
      texto: "Type the number in the highlighted box (numbers only; the hyphens appear by themselves) and click " +
        "“Search for book”. The site looks up the title, the author and the cover for you.",
      figura: false,
      alvo: "#form-isbn",
      botao: null
    },
    {
      titulo: "Is this your book?",
      texto: "Compare the cover, the title and the author with the book in your hands. If it's the one, click Yes. " +
        "If not, click No and try the ISBN again.",
      figura: false,
      alvo: "#passo-confirmar .livro-confirma",
      botao: null
    },
    {
      titulo: "Check the details",
      texto: "These details come from public databases and can have mistakes. Read the title and the author, " +
        "pick 1 or 2 genres and the language, and fix anything that's wrong. Green boxes were filled in by the site; " +
        "white boxes are for you to fill in.",
      figura: false,
      alvo: "#form-livro .livro-campos",
      botao: "Looks good"
    },
    {
      titulo: "Tell us what you want to do",
      texto: "Choose Swap, Donate or Either, and tick the promise that your book is in good condition. " +
        "The site won't let you save without these.",
      figura: false,
      alvo: "#grupo-oferta",
      botao: null
    },
    {
      titulo: "Now just add it",
      texto: "If you like, write a note, for example if the book has underlining. Then click “Add book”. " +
        "That's it: your first book is on the site!",
      figura: false,
      alvo: "#botao-salvar",
      botao: null
    }
  ];


  function porId(id) {
    return document.getElementById(id);
  }

  function iniciar() {
    var painel = porId("tutorial");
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
      textoEl.textContent = passo.texto;
      figura.hidden = !passo.figura;
      proximo.hidden = !passo.botao;
      if (passo.botao) proximo.textContent = passo.botao;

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

    painel.hidden = false;
    irPara(1);

    return {
      evento: function (nome) {
        if (encerrado) return;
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
