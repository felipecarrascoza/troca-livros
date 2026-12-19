/* ==========================================================
   Troca-Livros: botão "Scan with my camera" da tela Add a book.
   O código de barras de um livro (EAN-13) guarda o ISBN-13: começa com 978 ou 979.
   - Pede a câmera (precisa de HTTPS; o GitHub Pages já é) e mostra o vídeo numa janela.
   - Lê com o BarcodeDetector do navegador, quando existe; senão usa a biblioteca ZXing
     guardada em js/vendor (carregada só na primeira vez que alguém escaneia).
   - Só olha o que está DENTRO da moldura da tela (o retângulo com a linha animada): um código fora dela não conta.
   - Só aceita código com 13 dígitos, começando em 978/979, com o dígito verificador certo.
   - Quando acha, congela a imagem, mostra uma rodinha por cima dela (3 segundos), mantém a janela aberta e avisa o
     js/livros.js com o evento "troca:isbn-lido" ({ detail: { isbn13, fechar, espera } }). Ele preenche o campo, procura
     o livro por trás e, passados os 3 segundos (detail.espera), mostra a página do livro e chama detail.fechar().
   Nada do vídeo sai do aparelho: a leitura acontece no próprio navegador.
   ========================================================== */
(function () {
  "use strict";

  var botao = document.getElementById("botao-escanear");
  var dialogo = document.getElementById("dialogo-camera");
  if (!botao || !dialogo) return;

  // Sem câmera ou sem HTTPS o navegador não oferece isto: o botão nem aparece.
  if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) {
    botao.hidden = true;
    return;
  }

  var video = document.getElementById("camera-video");
  var quadro = dialogo.querySelector(".camera__quadro");
  var status = document.getElementById("camera-status");
  var botaoFechar = document.getElementById("camera-fechar");
  var BIBLIOTECA = "js/vendor/zxing-library-0.21.3.min.js";
  var DICA_DEPOIS_DE_MS = 12000;

  var guia = dialogo.querySelector(".camera__guia");
  var recorte = document.createElement("canvas"); // só a parte do vídeo que está dentro da moldura
  var contexto = recorte.getContext("2d", { willReadFrequently: true });
  var INTERVALO_MS = 120;
  var ESPERA_APOS_LER_MS = 3000;   // a rodinha gira por (pelo menos) 3 segundos depois de ler o código, e então vem a página do livro
  var espera = document.getElementById("camera-espera");

  var stream = null;
  var ativo = false;        // a janela está aberta e lendo
  var leitorZxing = null;
  var relogioDica = null;
  var relogioLeitura = null;
  var promessaBiblioteca = null;

  function escrever(texto, erro) {
    status.textContent = texto;
    status.classList.toggle("is-erro", !!erro);
  }

  // ISBN-13 válido a partir do texto lido: 13 números, 978/979 na frente e dígito verificador certo
  function isbnDoCodigo(texto) {
    var s = String(texto || "").replace(/\D/g, "");
    if (s.length !== 13 || !/^97[89]/.test(s)) return null;
    var soma = 0;
    for (var i = 0; i < 12; i++) soma += Number(s.charAt(i)) * (i % 2 ? 3 : 1);
    return (10 - (soma % 10)) % 10 === Number(s.charAt(12)) ? s : null;
  }

  function carregarBiblioteca() {
    if (window.ZXing) return Promise.resolve();
    if (promessaBiblioteca) return promessaBiblioteca;
    promessaBiblioteca = new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = BIBLIOTECA;
      s.onload = function () { resolve(); };
      s.onerror = function () { promessaBiblioteca = null; reject(new Error("biblioteca")); };
      document.head.appendChild(s);
    });
    return promessaBiblioteca;
  }

  function parar() {
    ativo = false;
    window.clearTimeout(relogioDica);
    window.clearTimeout(relogioLeitura);
    leitorZxing = null;
    if (stream) {
      stream.getTracks().forEach(function (t) { t.stop(); });
      stream = null;
    }
    video.pause();
    video.srcObject = null;
  }

  // Um texto lido: se for um ISBN de verdade, termina; senão explica e continua procurando
  var ultimoAviso = "";
  function tratarLeitura(texto) {
    if (!ativo) return;
    var isbn = isbnDoCodigo(texto);
    if (!isbn) {
      var digitos = String(texto || "").replace(/\D/g, "");
      if (digitos && digitos !== ultimoAviso) {
        ultimoAviso = digitos;
        escrever("That barcode is not a book ISBN (it should start with 978 or 979). Try the one on the back cover.", true);
      }
      return;
    }
    // achou: para de ler e congela a imagem, sem mensagem nenhuma. A janela só fecha quando a tela do livro estiver pronta.
    ativo = false;
    window.clearTimeout(relogioDica);
    window.clearTimeout(relogioLeitura);
    video.pause();
    quadro.classList.add("is-lido");
    if (espera) espera.hidden = false;
    var detalhe = {
      isbn13: isbn,
      tratado: false,
      // o js/livros.js só abre a página do livro depois disto (3 segundos contados desde a leitura)
      espera: new Promise(function (resolve) { window.setTimeout(resolve, ESPERA_APOS_LER_MS); }),
      fechar: function () {
        parar();
        if (dialogo.open) dialogo.close();
      }
    };
    document.dispatchEvent(new CustomEvent("troca:isbn-lido", { detail: detalhe }));
    if (!detalhe.tratado) detalhe.fechar(); // ninguém assumiu a busca: não deixa a janela presa
  }

  // A parte do vídeo que está dentro da moldura (.camera__guia), em pixels do vídeo.
  // O vídeo é mostrado com object-fit: cover, então o que aparece na tela é um recorte centralizado do quadro.
  function recorteDaMoldura() {
    var vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh || !guia) return null;
    var q = quadro.getBoundingClientRect();
    var g = guia.getBoundingClientRect();
    if (!q.width || !q.height) return null;
    var escala = Math.max(q.width / vw, q.height / vh);
    var ox = (q.width - vw * escala) / 2;
    var oy = (q.height - vh * escala) / 2;
    var x0 = Math.max(0, (g.left - q.left - ox) / escala);
    var y0 = Math.max(0, (g.top - q.top - oy) / escala);
    var x1 = Math.min(vw, (g.right - q.left - ox) / escala);
    var y1 = Math.min(vh, (g.bottom - q.top - oy) / escala);
    if (x1 - x0 < 40 || y1 - y0 < 40) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function lerComZxing(canvas) {
    try {
      var fonte = new window.ZXing.HTMLCanvasElementLuminanceSource(canvas);
      var mapa = new window.ZXing.BinaryBitmap(new window.ZXing.HybridBinarizer(fonte));
      return leitorZxing.decode(mapa).getText();
    } catch (e) {
      return null; // nenhum código nesta imagem
    }
  }

  // Um ciclo: recorta a moldura, lê, e agenda o próximo. detector é o do navegador (ou null: usa a ZXing).
  function iniciarLeitura(detector) {
    function agendar() {
      if (ativo) relogioLeitura = window.setTimeout(ciclo, INTERVALO_MS);
    }
    function ciclo() {
      if (!ativo) return;
      var r = recorteDaMoldura();
      if (!r) return agendar();
      recorte.width = Math.round(r.w);
      recorte.height = Math.round(r.h);
      contexto.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, recorte.width, recorte.height);
      if (detector) {
        detector.detect(recorte).then(function (achados) {
          if (ativo && achados && achados.length) tratarLeitura(achados[0].rawValue);
        }).catch(function () { /* quadro sem imagem ainda */ }).then(agendar);
      } else {
        var texto = lerComZxing(recorte);
        if (ativo && texto) tratarLeitura(texto);
        agendar();
      }
    }
    ciclo();
  }

  function prepararZxing() {
    return carregarBiblioteca().then(function () {
      var hints = new Map();
      hints.set(window.ZXing.DecodeHintType.POSSIBLE_FORMATS, [window.ZXing.BarcodeFormat.EAN_13]);
      // sem TRY_HARDER: com ele a leitura do EAN-13 falhava nos testes
      leitorZxing = new window.ZXing.MultiFormatReader();
      leitorZxing.setHints(hints);
    });
  }

  async function detectorDoNavegador() {
    if (!("BarcodeDetector" in window)) return null;
    try {
      if (typeof window.BarcodeDetector.getSupportedFormats === "function") {
        var formatos = await window.BarcodeDetector.getSupportedFormats();
        if (formatos.indexOf("ean_13") === -1) return null;
      }
      return new window.BarcodeDetector({ formats: ["ean_13"] });
    } catch (e) {
      return null;
    }
  }

  function mensagemDoErro(e) {
    var nome = e && e.name;
    if (nome === "NotAllowedError" || nome === "SecurityError") {
      return "The camera is blocked. Allow it for this site in your browser settings, or just type the ISBN.";
    }
    if (nome === "NotFoundError" || nome === "OverconstrainedError") {
      return "No camera was found on this device. You can type the ISBN instead.";
    }
    if (nome === "NotReadableError") {
      return "The camera is being used by another app. Close it and try again, or type the ISBN.";
    }
    return "The camera could not start. You can type the ISBN instead.";
  }

  async function abrir() {
    ultimoAviso = "";
    quadro.classList.remove("is-parado", "is-lido");
    if (espera) espera.hidden = true;
    escrever("Starting the camera...", false);
    dialogo.showModal();
    ativo = true;
    try {
      var s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      if (!ativo) { s.getTracks().forEach(function (t) { t.stop(); }); return; } // fechou enquanto esperava a permissão
      stream = s;
      video.srcObject = stream;
      video.setAttribute("playsinline", "");
      video.muted = true;
      try { await video.play(); } catch (e) { /* alguns navegadores só tocam depois de metadados */ }
      if (!ativo) return;
      escrever("Put the barcode inside the frame and hold it steady.", false);
      relogioDica = window.setTimeout(function () {
        if (ativo && !status.classList.contains("is-erro")) {
          escrever("Still looking... Use good light and keep the whole barcode inside the frame. You can also type the ISBN.", false);
        }
      }, DICA_DEPOIS_DE_MS);
      var detector = await detectorDoNavegador();
      if (!ativo) return;
      if (!detector) await prepararZxing();
      if (!ativo) return;
      iniciarLeitura(detector);
    } catch (e) {
      if (!ativo) return;
      parar();
      quadro.classList.add("is-parado");
      escrever(mensagemDoErro(e), true);
    }
  }

  botao.addEventListener("click", abrir);
  botaoFechar.addEventListener("click", function () { dialogo.close(); });
  dialogo.addEventListener("close", parar); // Esc, Cancel ou leitura concluída
  window.addEventListener("pagehide", parar);
})();
