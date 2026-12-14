/* ==========================================================
   Tutorial "descarado" de cadastro de livro.

   Aparece na tela cadastrar-livro.html quando o endereço tem
   ?tutorial=1 (a última etapa do cadastro leva para lá).

   É um tutorial sobre o formulário DE VERDADE: o primeiro livro é
   cadastrado de verdade. Cada passo mostra, em letras grandes, o que
   fazer, e faz o campo certo piscar. O js/livros.js avisa o tutorial
   do que está acontecendo, chamando  tutorial.evento("...")  com:
     "livro-mostrado"  o formulário do livro apareceu (achou ou não)
     "voltou-ao-isbn"  a pessoa voltou para digitar outro ISBN
     "escolheu"        a pessoa marcou o estado ou o que quer fazer
     "salvou"          o livro foi salvo (fim do tutorial)

   Os textos estão em inglês (o idioma do site); para mudar um passo,
   edite a lista PASSOS abaixo.
   ========================================================== */
(function () {
  "use strict";

  var PASSOS = [
    {
      titulo: "Find the ISBN on the book",
      texto: "Grab the book and turn it over to the back cover. Near the barcode you'll see the letters ISBN, " +
        "followed by 10 or 13 digits. That number is the key to everything: it's how the site finds your book.",
      figura: true,
      alvo: null,
      botao: "I found the ISBN"
    },
    {
      titulo: "Type the ISBN and click Search",
      texto: "Type the number in the blinking field (with or without hyphens) and click “Search book”. " +
        "The site looks up the title, the author and the cover for you.",
      figura: false,
      alvo: "#form-isbn",
      botao: null
    },
    {
      titulo: "Check the details",
      texto: "These details come from public databases and can have mistakes. Read the title and the author " +
        "and fix anything that's wrong. If the book wasn't found, just fill it in yourself.",
      figura: false,
      alvo: "#dados-do-livro",
      botao: "Looks good"
    },
    {
      titulo: "Tell us how your book is",
      texto: "Choose the condition of your copy and what you want to do with it: swap, donate or both. " +
        "The site won't let you save without this.",
      figura: false,
      alvo: "#bloco-exemplar",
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
    var atual = 0;       // número do passo (1 a 5); 0 = tutorial encerrado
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

    function estadoEOfertaEscolhidos() {
      return Boolean(document.querySelector("input[name='estado']:checked") &&
        document.querySelector("input[name='oferta']:checked"));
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
      else if (atual === 3) {
        irPara(4);
        // se a pessoa já tinha escolhido tudo, segue direto para o último passo
        if (estadoEOfertaEscolhidos()) irPara(5);
      }
    });
    porId("tutorial-pular").addEventListener("click", encerrar);

    painel.hidden = false;
    irPara(1);

    return {
      evento: function (nome) {
        if (encerrado) return;
        if (nome === "livro-mostrado" && atual < 3) irPara(3);
        else if (nome === "voltou-ao-isbn") irPara(2);
        else if (nome === "escolheu" && atual === 4 && estadoEOfertaEscolhidos()) irPara(5);
        else if (nome === "salvou") encerrar();
      }
    };
  }

  window.TutorialLivro = { iniciar: iniciar };
})();
