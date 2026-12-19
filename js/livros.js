/* ==========================================================
   Tela "Cadastrar livro" (cadastrar-livro.html).

   Caminho: 1) a pessoa digita o ISBN; 2) o site procura o livro e pergunta
   "Is this your book?" (capa + título + autor); 3) ela confere os dados, diz
   como está o exemplar dela e salva. Se o livro não for achado, vai direto ao 3.

   Onde procura, nesta ordem:
   1. no catálogo do próprio site (tabela livros): se outra pessoa já
      cadastrou esse ISBN, os dados vêm de lá e não são mudados;
   2. na função de servidor "consultar-isbn": BrasilAPI, Open Library e Google
      Books UMA DE CADA VEZ, parando quando todos os dados estiverem preenchidos
      (se faltar algum, ela pergunta à próxima fonte);
   3. se ninguém achar, a pessoa preenche à mão.

   Os dados que vêm de fora podem ter erros: por isso a pessoa SEMPRE
   confere antes de salvar, e tudo é mostrado como texto simples.
   ========================================================== */
(function () {
  "use strict";

  var NOMES_DAS_FONTES = {
    "brasilapi": "BrasilAPI",
    "open-library": "Open Library",
    "google-books": "Google Books"
  };
  var ESPERA_MAXIMA_MS = 15000;

  // Nomes que o quadro de testes (só para devs) mostra para cada etapa/fonte
  var NOMES_NO_QUADRO_DEV = {
    "catalogo": "Site catalog",
    "externas": "External sources",
    "brasilapi": "BrasilAPI",
    "open-library": "Open Library",
    "google-books": "Google Books",
    "open-library-capa-isbn": "Open Library (cover by ISBN)"
  };
  var RESULTADOS_NO_QUADRO_DEV = {
    "achou": "found",
    "sem-novidade": "found, but nothing new",
    "sem-resultado": "no result",
    "pulada": "skipped"
  };

  /* ---------- Funções de apoio ---------- */

  function porId(id) {
    return document.getElementById(id);
  }

  function mostrarErro(campo, mensagem) {
    var erro = porId(campo.id + "-erro");
    var controle = campo.closest(".field__control");
    if (erro) erro.textContent = mensagem || "";
    if (controle) controle.classList.toggle("is-invalid", Boolean(mensagem));
    campo.setAttribute("aria-invalid", mensagem ? "true" : "false");
  }

  function avisoDoFormulario(form) {
    var p = form.querySelector(".form-erro");
    if (!p) {
      p = document.createElement("p");
      p.className = "field__error form-erro";
      p.setAttribute("role", "alert");
      var botao = form.querySelector("button[type=submit]");
      botao.parentNode.insertBefore(p, botao);
    }
    return p;
  }

  // Botão ocupado: a rodinha pequena vem antes do texto ("Saving…").
  function botaoComRoda(botao, texto) {
    botao.textContent = "";
    var r = document.createElement("span");
    r.className = "roda-botao";
    r.setAttribute("aria-hidden", "true");
    botao.appendChild(r);
    botao.appendChild(document.createTextNode(texto));
  }

  function ocupado(botao, ligado, textoOcupado) {
    if (ligado) {
      botao.dataset.textoOriginal = botao.textContent;
      botaoComRoda(botao, textoOcupado);
    } else if (botao.dataset.textoOriginal) {
      botao.textContent = botao.dataset.textoOriginal;
    }
    botao.disabled = ligado;
  }

  var cliente = null;
  function obterCliente() {
    if (cliente) return cliente;
    var cfg = window.SUPABASE_CONFIG;
    if (!window.supabase || !cfg || !cfg.url || !cfg.chavePublica) return null;
    // a moldura (js/shell.js) já criou um cliente: reaproveitar evita dois logins "concorrentes"
    cliente = window.TROCA_CLIENTE || window.supabase.createClient(cfg.url, cfg.chavePublica);
    return cliente;
  }

  function comTempoMaximo(promessa, ms) {
    return new Promise(function (resolve, reject) {
      var relogio = setTimeout(function () { reject(new Error("tempo esgotado")); }, ms);
      promessa.then(
        function (v) { clearTimeout(relogio); resolve(v); },
        function (e) { clearTimeout(relogio); reject(e); }
      );
    });
  }

  /* ---------- ISBN ---------- */

  function digitoIsbn13(doze) {
    var soma = 0;
    for (var i = 0; i < 12; i++) soma += Number(doze.charAt(i)) * (i % 2 === 0 ? 1 : 3);
    return (10 - (soma % 10)) % 10;
  }

  // Devolve { ok, isbn13 } ou { ok:false, mensagem }. Aceita ISBN de 10 ou 13 números.
  function interpretarIsbn(valor) {
    var s = String(valor || "").replace(/[\s-]/g, "").toUpperCase();
    if (!s) return { ok: false, mensagem: "Enter the book's ISBN." };
    if (!/^(\d{13}|\d{9}[\dX])$/.test(s)) {
      return { ok: false, mensagem: "An ISBN has 10 or 13 digits." };
    }
    var invalido = { ok: false, mensagem: "This ISBN isn't valid. Check the digits: the last one is a check digit." };
    if (s.length === 13) {
      if (!/^97[89]/.test(s)) {
        return { ok: false, mensagem: "That number doesn't look like an ISBN: a 13-digit one starts with 978 or 979." };
      }
      return digitoIsbn13(s.slice(0, 12)) === Number(s.charAt(12)) ? { ok: true, isbn13: s } : invalido;
    }
    var soma = 0;
    for (var i = 0; i < 10; i++) soma += (s.charAt(i) === "X" ? 10 : Number(s.charAt(i))) * (10 - i);
    if (soma % 11 !== 0) return invalido;
    var base = "978" + s.slice(0, 9);
    return { ok: true, isbn13: base + String(digitoIsbn13(base)) };
  }

  function formatarIsbn13(s) {
    return s.slice(0, 3) + "-" + s.slice(3, 5) + "-" + s.slice(5, 9) + "-" + s.slice(9, 12) + "-" + s.slice(12);
  }

  /* ---------- Máscara do campo de ISBN ----------
     O campo só aceita números, põe os hífens sozinho e não deixa passar do tamanho máximo:
     - ISBN-13 (começa com 978 ou 979): até 13 números, no jeito 978-85-2091-767-1
     - ISBN-10 (qualquer outro começo): até 10 números, no jeito 85-209-1767-4
     O "X" (que é uma letra) só vale como último caractere de um ISBN-10.
     Os hífens seguem um padrão fixo; podem não ficar nos mesmos lugares que no livro, e tudo bem. */

  // Devolve só os caracteres que valem, já cortados no tamanho máximo (sem hífens)
  function limparIsbn(valor) {
    var bruto = String(valor || "").toUpperCase().replace(/[^0-9X]/g, "");
    var digitos = "";
    for (var i = 0; i < bruto.length; i++) {
      var ehIsbn13 = /^97[89]/.test(digitos) || digitos.length < 3;
      var maximo = ehIsbn13 ? 13 : 10;
      if (digitos.length >= maximo) break;
      var c = bruto.charAt(i);
      if (c === "X") {
        // só como o 10º caractere de um ISBN-10
        if (digitos.length === 9 && !/^97[89]/.test(digitos)) digitos += "X";
        continue;
      }
      digitos += c;
    }
    return digitos;
  }

  // Põe os hífens no lugar, mas só quando já existe o número que vem depois deles
  function colocarHifensNoIsbn(digitos) {
    var cortes = /^97[89]/.test(digitos) ? [3, 5, 9, 12] : [2, 5, 9];
    var saida = "";
    for (var i = 0; i < digitos.length; i++) {
      if (i > 0 && cortes.indexOf(i) !== -1) saida += "-";
      saida += digitos.charAt(i);
    }
    return saida;
  }

  /* ---------- Conta ---------- */

  async function carregarConta() {
    var c = obterCliente();
    if (!c) return null;
    var r = await c.auth.getSession();
    var sessao = r.data && r.data.session;
    if (!sessao) return null;
    var p = await c.from("perfis").select("papel,nome").eq("id", sessao.user.id).maybeSingle();
    if (p.error || !p.data) return null;
    return { usuario: sessao.user, perfil: p.data };
  }

  /* ---------- Tela ---------- */

  async function iniciar() {
    var formIsbn = porId("form-isbn");
    var formLivro = porId("form-livro");
    var botaoBuscar = porId("botao-buscar");
    var botaoSalvar = porId("botao-salvar");
    var campoIsbn = porId("isbn");
    var resultado = porId("resultado");
    var chkSemAutor = porId("sem-autor");
    var chkCompromisso = porId("compromisso");

    // enquanto a conta carrega, os formulários não enviam e o botão fica desligado
    [formIsbn, formLivro].forEach(function (f) {
      f.addEventListener("submit", function (e) { e.preventDefault(); });
    });
    botaoBuscar.disabled = true;

    // js/shell.js já exige login e perfil pronto; aqui só esperamos a resposta dele
    var conta = window.TROCA_PRONTO ? await window.TROCA_PRONTO : await carregarConta();
    if (!conta) {
      if (!window.TROCA_PRONTO) window.location.replace("login.html");
      return;
    }

    // livro que está na tela
    // Modo tutorial (última etapa do cadastro): painel explicativo + marcações piscando (js/tutorial.js)
    var tutorial = null;
    if (new URLSearchParams(window.location.search).get("tutorial") === "1") {
      var etapa = porId("etapa");
      etapa.textContent = "Step 3 of 3 · Your first book";
      etapa.hidden = false;
      tutorial = window.TutorialLivro ? window.TutorialLivro.iniciar() : null;
      // no tutorial a pessoa digita o ISBN: a câmera fica só para os próximos livros
      var escanearNoTutorial = porId("botao-escanear");
      if (escanearNoTutorial) escanearNoTutorial.hidden = true;
    }
    function avisarTutorial(evento) {
      if (tutorial) tutorial.evento(evento);
    }

    var atual = { isbn13: "", origem: "manual", fonte: "manual", capa: null, vazios: {}, dados: null, faltando: [], fontes: [], descricao: null };

    /* ----- rodinha de espera e check de "livro achado" ----- */
    var estadoBusca = porId("busca-estado");
    var rodaBusca = porId("busca-roda");
    var checkBusca = porId("busca-check");
    var textoBusca = porId("busca-texto");
    var TEMPO_DO_CHECK_MS = 900; // quanto o check fica na tela antes de ir para o próximo passo

    // Busca que veio da câmera (js/escanear.js): a janela da câmera continua aberta com a rodinha dela (sem o check nem o
    // "Book found!" daqui). A busca roda por trás; quando o livro é achado e já passaram 3 segundos desde a leitura,
    // a tela do livro abre e a janela fecha no mesmo instante.
    var buscaDaCamera = null; // { fechar }
    function fecharCamera() {
      if (!buscaDaCamera) return;
      var fechar = buscaDaCamera.fechar;
      buscaDaCamera = null;
      fechar();
    }

    function mostrarBuscando() {
      if (buscaDaCamera) return;
      checkBusca.setAttribute("hidden", ""); // SVG não tem a propriedade .hidden, só o atributo
      rodaBusca.hidden = false;
      textoBusca.textContent = "Looking for your book...";
      estadoBusca.hidden = false;
    }
    // O livro foi achado: a rodinha some, o check aparece (com animação) e espera um instante para a pessoa ver
    function mostrarAchou() {
      if (buscaDaCamera) return buscaDaCamera.espera || Promise.resolve(); // pela câmera: a rodinha da janela gira 3 segundos (desde a leitura) e a tela do livro vem
      rodaBusca.hidden = true;
      checkBusca.removeAttribute("hidden");
      // reinicia a animação caso o check já tenha aparecido antes
      checkBusca.style.animation = "none";
      void checkBusca.getBoundingClientRect();
      checkBusca.style.animation = "";
      textoBusca.textContent = "Book found!";
      botaoBuscar.textContent = "Book found!"; // no mesmo instante do check, o "Searching..." do botão vira "Book found!"
      estadoBusca.hidden = false;
      return new Promise(function (resolve) { window.setTimeout(resolve, TEMPO_DO_CHECK_MS); });
    }
    function esconderBusca() {
      estadoBusca.hidden = true;
      rodaBusca.hidden = false;
      checkBusca.setAttribute("hidden", ""); // SVG não tem a propriedade .hidden, só o atributo
      textoBusca.textContent = "";
    }

    // A capa é BAIXADA e DECODIFICADA ENQUANTO o check aparece, e a tela do livro só abre quando ela já está
    // pronta para ser desenhada. Assim a capa aparece no primeiro quadro da tela, sem "pular" depois do resto,
    // e sem nenhum texto de espera. Se a capa demorar demais ou falhar, a tela abre do mesmo jeito (sem prender
    // a pessoa) e a capa entra assim que chegar.
    var LIMITE_DA_CAPA_MS = 5000;
    var capaPreparada = null; // guarda a imagem já decodificada até a tela usá-la (o navegador não a descarta antes)
    var capaJaBaixada = ""; // endereço da capa que já chegou ao navegador (a tela mostra sem esperar nem "surgir")

    function urlDaCapaDe(dados) {
      var url = dados && (dados.capa || dados.capa_url);
      return typeof url === "string" && url.indexOf("https://") === 0 ? url : null;
    }

    // Baixa a versão pequena (a mesma que a tela vai mostrar primeiro) para ela já estar no navegador.
    function precarregarCapa(url) {
      return new Promise(function (resolve) {
        var img = new Image();
        var acabou = false;
        function fim() {
          if (acabou) return;
          acabou = true;
          window.clearTimeout(relogio);
          resolve();
        }
        var relogio = window.setTimeout(fim, LIMITE_DA_CAPA_MS);
        img.referrerPolicy = "no-referrer";
        img.decoding = "async";
        img.onload = function () {
          // decodifica agora (em segundo plano) para o primeiro desenho da tela já sair com a capa pronta
          var pronta = typeof img.decode === "function" ? img.decode() : Promise.resolve();
          pronta.catch(function () { /* se não conseguir decodificar, a tela abre do mesmo jeito */ }).then(function () {
            capaJaBaixada = url;
            capaPreparada = img;
            fim();
          });
        };
        img.onerror = fim;
        img.src = versaoPequenaDaCapa(url);
      });
    }

    async function mostrarAchouComCapa(dados) {
      var url = urlDaCapaDe(dados);
      capaPreparada = null;
      var capa = url ? precarregarCapa(url) : Promise.resolve();
      await mostrarAchou();
      await capa; // sem texto de espera: o check e "Book found!" ficam na tela até a capa estar pronta
    }

    /* ----- quadro de testes (só para devs): etapas da busca e origem de cada informação ----- */
    var quadroDev = porId("dev-busca");
    var quadroDevCorpo = porId("dev-busca-corpo");
    var blocosDev = [];
    var ordemDosCampos = ["titulo", "autores", "editora", "ano", "paginas", "capa", "descricao", "idioma"];

    function nomeNoQuadro(id) {
      return NOMES_NO_QUADRO_DEV[id] || "Unknown source";
    }

    function desenharQuadroDev() {
      if (!quadroDev || !quadroDevCorpo) return;
      quadroDevCorpo.textContent = "";
      blocosDev.forEach(function (bloco) {
        var caixa = document.createElement("div");
        caixa.className = "dev-busca__bloco";
        var t = document.createElement("h3");
        t.textContent = bloco.titulo;
        caixa.appendChild(t);
        if (bloco.nota) {
          var nota = document.createElement("p");
          nota.className = "dev-busca__nota";
          nota.textContent = bloco.nota;
          caixa.appendChild(nota);
        }

        var lista = document.createElement("ol");
        lista.className = "dev-busca__etapas";
        (bloco.etapas || []).forEach(function (e) {
          var li = document.createElement("li");
          li.className = "dev-busca__etapa dev-busca__etapa--" + (RESULTADOS_NO_QUADRO_DEV[e.resultado] ? e.resultado : "sem-resultado");
          var quando = e.ms === null || e.ms === undefined ? "" : " (" + Math.round(e.ms) + " ms)";
          var campos = e.campos && e.campos.length
            ? " \u2192 " + e.campos.map(function (k) { return NOMES_DOS_CAMPOS[k] || k; }).join(", ")
            : "";
          var motivo = e.motivo ? " (" + e.motivo + ")" : "";
          var forte = document.createElement("strong");
          forte.textContent = nomeNoQuadro(e.fonte);
          li.appendChild(forte);
          li.appendChild(document.createTextNode(": " + (RESULTADOS_NO_QUADRO_DEV[e.resultado] || "no result") + quando + campos + motivo));
          lista.appendChild(li);
        });
        caixa.appendChild(lista);

        if (bloco.origem) {
          var tabela = document.createElement("table");
          tabela.className = "dev-busca__tabela";
          var cab = document.createElement("tr");
          ["Information", "Where it came from"].forEach(function (nome) {
            var th = document.createElement("th");
            th.scope = "col";
            th.textContent = nome;
            cab.appendChild(th);
          });
          tabela.appendChild(cab);
          ordemDosCampos.forEach(function (k) {
            var tr = document.createElement("tr");
            var td1 = document.createElement("td");
            td1.textContent = NOMES_DOS_CAMPOS[k] || k;
            var td2 = document.createElement("td");
            var fonte = bloco.origem[k];
            td2.textContent = fonte ? nomeNoQuadro(fonte) : "not found";
            if (!fonte) td2.className = "dev-busca__falta";
            tr.appendChild(td1);
            tr.appendChild(td2);
            tabela.appendChild(tr);
          });
          caixa.appendChild(tabela);
        }
        quadroDevCorpo.appendChild(caixa);
      });
      quadroDev.hidden = blocosDev.length === 0;
    }

    // Guarda um bloco e redesenha. Só aparece para devs; para os outros não faz nada.
    function registrarBuscaDev(bloco) {
      if (!conta.ehDev) return;
      blocosDev.push(bloco);
      desenharQuadroDev();
    }
    function recomecarQuadroDev() {
      blocosDev = [];
      if (quadroDev) quadroDev.hidden = true;
    }

    var campos = {
      titulo: porId("titulo-livro"),
      autores: porId("autores"),
      editora: porId("editora"),
      ano: porId("ano"),
      paginas: porId("paginas"),
      observacao: porId("observacao")
    };

    var NOMES_DOS_CAMPOS = { titulo: "title", autores: "author", editora: "publisher", ano: "year", paginas: "pages", capa: "cover", descricao: "description", idioma: "language" };

    /* ----- gênero (1 ou 2 da lista fixa) e idioma ----- */
    var listaGeneros = porId("generos-lista");
    var generosErro = porId("generos-erro");
    var campoIdioma = porId("idioma");
    window.TROCA_GENEROS.lista.forEach(function (g) {
      var rotulo = document.createElement("label");
      rotulo.className = "chip-genero";
      var caixa = document.createElement("input");
      caixa.type = "checkbox";
      caixa.name = "genero";
      caixa.value = g.id;
      var nome = document.createElement("span");
      nome.textContent = g.nome;
      rotulo.appendChild(caixa);
      rotulo.appendChild(nome);
      listaGeneros.appendChild(rotulo);
    });
    window.TROCA_IDIOMAS.lista.forEach(function (i) {
      var opcao = document.createElement("option");
      opcao.value = i.id;
      opcao.textContent = i.nome;
      campoIdioma.appendChild(opcao);
    });

    function generosMarcados() {
      return Array.prototype.map.call(listaGeneros.querySelectorAll("input:checked"), function (i) { return i.value; });
    }

    // Com 2 marcados, os outros ficam desligados (só dá para escolher no máximo 2)
    function atualizarLimiteDeGeneros() {
      var cheio = generosMarcados().length >= 2;
      listaGeneros.querySelectorAll("input").forEach(function (i) { i.disabled = cheio && !i.checked; });
    }

    // travar = o livro já tem gênero no catálogo: aparece marcado e ninguém muda por aqui
    function definirGeneros(ids, travar) {
      listaGeneros.querySelectorAll("input").forEach(function (i) { i.checked = ids.indexOf(i.value) !== -1; i.disabled = false; });
      atual.generosTravados = Boolean(travar);
      if (travar) listaGeneros.querySelectorAll("input").forEach(function (i) { i.disabled = true; });
      else atualizarLimiteDeGeneros();
    }

    listaGeneros.addEventListener("change", function () {
      generosErro.textContent = "";
      atualizarLimiteDeGeneros();
    });
    campoIdioma.addEventListener("change", function () { mostrarErro(campoIdioma, ""); });

    /* ----- informações achadas pelas fontes: fundo verde, aviso ao tentar mudar e a frase de status -----
       Campo ACHADO  = fundo verde claro. Campo que faltou = fundo branco, para a pessoa preencher.
       - Livro achado nas fontes de fora: o campo verde pode ser editado, mas antes aparece um pop-up
         ("essa informação já foi fornecida pela fonte, tem certeza?"). Se confirmar, o campo vira branco (agora é dela).
       - Livro que já está no catálogo do site: o campo verde fica TRAVADO (o catálogo é compartilhado e a função de
         servidor só preenche o que está vazio). Ao tentar editar, só um aviso curto. */
    var CAMPOS_DAS_FONTES = ["titulo", "autores", "editora", "ano", "paginas"];
    var STATUS_TUDO_ACHADO = "All information about the book was found.";
    var STATUS_FALTOU_ALGO = "Some of the information was not found. Please fill in the missing information.";
    var statusDados = porId("dados-status");
    var dialogoEdicao = porId("aviso-edicao");
    var dialogoTexto = porId("aviso-edicao-texto");
    var notaTravado = null;        // aviso curto do campo travado (livros do catálogo)
    var relogioDaNota = 0;
    var edicaoPendente = null;     // { depois, foco }: o que fazer ao fechar o pop-up (e para onde devolver o foco)

    function controleDe(campo) {
      return campo.closest(".field__control");
    }

    function esconderNotaTravado() {
      window.clearTimeout(relogioDaNota);
      if (notaTravado && notaTravado.parentNode) notaTravado.parentNode.removeChild(notaTravado);
    }

    function mostrarNotaTravado(campo) {
      if (!notaTravado) {
        notaTravado = document.createElement("p");
        notaTravado.className = "field__nota";
        notaTravado.setAttribute("role", "status");
        notaTravado.textContent = "This information is already in the catalog and can't be changed here.";
      }
      var caixa = campo.closest(".field");
      if (!caixa) return;
      caixa.appendChild(notaTravado);
      window.clearTimeout(relogioDaNota);
      relogioDaNota = window.setTimeout(esconderNotaTravado, 4000);
    }

    // O campo deixa de ser "da fonte": fica branco e livre
    function liberarCampo(chave) {
      if (atual.protegidos) delete atual.protegidos[chave];
      controleDe(campos[chave]).classList.remove("is-achado");
    }

    // O campo verde dá um tremor curto quando a pessoa tenta editá-lo (liga o pop-up ao campo)
    function tremerCampo(chave) {
      var caixa = controleDe(campos[chave]);
      if (!caixa) return;
      caixa.classList.remove("is-tremendo");
      void caixa.offsetWidth; // reinicia a animação se ela já estava rodando
      caixa.classList.add("is-tremendo");
      window.setTimeout(function () { caixa.classList.remove("is-tremendo"); }, 450);
    }

    function semMovimento() {
      return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }

    // Fecha o pop-up com a animação de saída; "valor" vira o returnValue ("alterar", "manter" ou "")
    function fecharComAnimacao(valor) {
      if (!dialogoEdicao.open || dialogoEdicao.classList.contains("is-saindo")) return;
      if (semMovimento()) {
        dialogoEdicao.close(valor);
        return;
      }
      var feito = false;
      function fim() {
        if (feito) return;
        feito = true;
        dialogoEdicao.removeEventListener("animationend", aoAcabar);
        dialogoEdicao.classList.remove("is-saindo");
        if (dialogoEdicao.open) dialogoEdicao.close(valor);
      }
      function aoAcabar(e) {
        if (e.target === dialogoEdicao) fim();
      }
      dialogoEdicao.addEventListener("animationend", aoAcabar);
      dialogoEdicao.classList.add("is-saindo");
      window.setTimeout(fim, 400); // garantia: fecha mesmo se o navegador não avisar que a animação acabou
    }

    // "foco" é o elemento que a pessoa estava usando: o foco volta para ele ao fechar o pop-up
    function pedirConfirmacaoDeEdicao(chave, foco, depois) {
      var info = atual.protegidos && atual.protegidos[chave];
      if (!info || dialogoEdicao.open) return;
      dialogoTexto.textContent = "This information was provided by " + info.fonte + ". Are you sure you want to change it?";
      edicaoPendente = {
        foco: foco,
        confirmar: function () {
          liberarCampo(chave);
          if (depois) depois();
        }
      };
      dialogoEdicao.returnValue = "";
      if (typeof dialogoEdicao.showModal === "function") {
        dialogoEdicao.showModal();
        tremerCampo(chave);
      } else {
        var sim = window.confirm(dialogoTexto.textContent); // navegador muito antigo, sem <dialog>
        var pendente = edicaoPendente;
        edicaoPendente = null;
        if (sim) pendente.confirmar();
        devolverOFoco(foco);
      }
    }

    dialogoEdicao.addEventListener("close", function () {
      var confirmou = dialogoEdicao.returnValue === "alterar";
      var pendente = edicaoPendente;
      edicaoPendente = null;
      if (!pendente) return;
      if (confirmou) pendente.confirmar(); // Esc ou "Keep it": nada muda
      devolverOFoco(pendente.foco);
    });

    // Os botões fecham COM animação: guardamos qual foi o botão e fechamos só quando a saída acaba
    dialogoEdicao.querySelector("form").addEventListener("submit", function (e) {
      e.preventDefault();
      fecharComAnimacao((e.submitter && e.submitter.value) || "");
    });

    // Esc também fecha com animação (conta como "Keep it")
    dialogoEdicao.addEventListener("cancel", function (e) {
      e.preventDefault();
      fecharComAnimacao("");
    });

    // Fechar clicando fora da caixa conta como "Keep it"
    dialogoEdicao.addEventListener("click", function (e) {
      if (e.target === dialogoEdicao) fecharComAnimacao("");
    });

    // Depois de "Change it", a pessoa continua de onde parou: foco no campo e cursor no fim do texto
    function devolverOFoco(campo) {
      window.requestAnimationFrame(function () {
        campo.focus();
        var fim = campo.value.length;
        try { campo.setSelectionRange(fim, fim); } catch (e) { /* campo sem seleção: tudo bem */ }
      });
    }

    function teclaDeEdicao(e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      return (e.key && e.key.length === 1) || e.key === "Backspace" || e.key === "Delete";
    }

    CAMPOS_DAS_FONTES.forEach(function (chave) {
      var campo = campos[chave];
      // Livro de fora: o campo verde é editável, então o primeiro "digitar, colar ou apagar" é interceptado
      campo.addEventListener("beforeinput", function (e) {
        var info = atual.protegidos && atual.protegidos[chave];
        if (!info || info.travado) return;
        e.preventDefault();
        pedirConfirmacaoDeEdicao(chave, campo, null);
      });
      // Livro do catálogo: o campo é travado; clicar ou tentar digitar mostra só um aviso curto
      function avisarSeTravado() {
        var info = atual.protegidos && atual.protegidos[chave];
        if (info && info.travado) mostrarNotaTravado(campo);
      }
      campo.addEventListener("click", avisarSeTravado);
      campo.addEventListener("keydown", function (e) { if (teclaDeEdicao(e)) avisarSeTravado(); });
      campo.addEventListener("paste", avisarSeTravado);
      campo.addEventListener("cut", avisarSeTravado);
      campo.addEventListener("blur", esconderNotaTravado);
    });

    // "This book has no author" também muda o autor: mesma regra
    chkSemAutor.addEventListener("click", function (e) {
      var info = atual.protegidos && atual.protegidos.autores;
      if (!info || info.travado) return;
      e.preventDefault();
      pedirConfirmacaoDeEdicao("autores", chkSemAutor, function () { chkSemAutor.click(); });
    });

    // Quais campos vieram preenchidos pela fonte (ou pelo catálogo)
    function camposAchados(dados) {
      dados = dados || {};
      return {
        titulo: Boolean(dados.titulo),
        autores: Boolean(dados.autores) || Boolean(dados.sem_autor),
        editora: Boolean(dados.editora),
        ano: Boolean(dados.ano),
        paginas: Boolean(dados.paginas)
      };
    }

    function nomeDaFonteDoCampo(chave) {
      var id = atual.origemCampos && atual.origemCampos[chave];
      if (id && NOMES_DAS_FONTES[id]) return NOMES_DAS_FONTES[id];
      if (id === "open-library-capa-isbn") return NOMES_DAS_FONTES["open-library"];
      var primeira = atual.fontes && atual.fontes[0];
      return (primeira && NOMES_DAS_FONTES[primeira]) || "the book database";
    }

    function aplicarCoresEStatus(origem) {
      var achados = camposAchados(atual.dados);
      atual.protegidos = {};
      CAMPOS_DAS_FONTES.forEach(function (chave) {
        if (!achados[chave]) return; // faltou: fica branco, livre para preencher
        atual.protegidos[chave] = { fonte: nomeDaFonteDoCampo(chave), travado: origem === "catalogo" };
        controleDe(campos[chave]).classList.add("is-achado");
      });
      var faltouAlgo = CAMPOS_DAS_FONTES.some(function (chave) { return !achados[chave]; });
      statusDados.textContent = faltouAlgo ? STATUS_FALTOU_ALGO : STATUS_TUDO_ACHADO;
    }
    var NOMES_DA_OFERTA = { troca: "Swap", doacao: "Donate", ambos: "Either" };

    /* ----- qual passo aparece ----- */
    function mostrarPasso(nome) {
      porId("passo-isbn").hidden = nome !== "isbn";
      porId("passo-confirmar").hidden = nome !== "confirmar";
      porId("passo-dados").hidden = nome !== "dados";
      porId("sucesso").hidden = nome !== "sucesso";
      porId("cabecalho").hidden = nome === "sucesso";
      porId("lead").hidden = nome !== "isbn";
      if (nome !== "isbn") fecharCamera(); // a tela seguinte já está pronta: a janela da câmera some só agora
      avisarTutorial("passo-" + nome);
    }

    /* ----- capa (imagem ou capa de reserva com o título) ----- */

    // As capas da Open Library existem em vários tamanhos (-S, -M, -L). A -M é pequena e chega rápido;
    // a -L é nítida, mas demora mais (e passa por um redirecionamento). Mostramos a -M primeiro e
    // trocamos pela -L quando ela terminar de chegar, para a capa não demorar a aparecer.
    function versaoPequenaDaCapa(url) {
      return /^https:\/\/covers\.openlibrary\.org\/b\/(id|isbn)\/[^?#\s]+-L\.jpg(\?[^#\s]*)?$/.test(url)
        ? url.replace("-L.jpg", "-M.jpg")
        : url;
    }

    var cargaDaCapa = 0; // número da carga atual: o que chega de uma carga antiga é ignorado

    // Texto da capa de reserva: nenhum enquanto espera (só o efeito de espera), "No cover available" só se não houver
    function textoDaCapaDeReserva(vazia, texto, carregando) {
      vazia.classList.toggle("capa-vazia--carregando", carregando);
      var aviso = vazia.querySelector(".capa-vazia__aviso");
      if (aviso) aviso.textContent = texto;
    }

    function definirCapa(url) {
      var carga = ++cargaDaCapa;
      [["capa", "capa-vazia"], ["confirma-capa", "confirma-capa-vazia"]].forEach(function (par) {
        var img = porId(par[0]);
        var vazia = porId(par[1]);
        img.onload = null;
        img.onerror = null;
        if (!url) {
          img.hidden = true;
          img.removeAttribute("src");
          vazia.hidden = false;
          textoDaCapaDeReserva(vazia, "No cover available", false);
          return;
        }
        // enquanto a imagem carrega (ou se falhar), fica a capa de reserva: nunca um quadrado vazio
        var pequena = versaoPequenaDaCapa(url);
        var semFade = url === capaJaBaixada; // já veio junto com o check: aparece na hora, sem "surgir" depois
        img.hidden = true;
        vazia.hidden = false;
        textoDaCapaDeReserva(vazia, "", true);
        img.onerror = function () {
          if (carga !== cargaDaCapa) return;
          img.hidden = true;
          vazia.hidden = false;
          textoDaCapaDeReserva(vazia, "No cover available", false);
        };
        img.onload = function () {
          if (carga !== cargaDaCapa) return;
          img.onload = null;
          img.hidden = false;
          vazia.hidden = true;
          // entrada suave (reinicia a animação se a capa trocar); sem ela quando a capa já estava pronta
          img.classList.remove("capa-surge");
          if (!semFade) {
            void img.offsetWidth;
            img.classList.add("capa-surge");
          }
          if (pequena !== url) {
            // baixa a versão nítida em segundo plano e troca quando chegar
            var grande = new Image();
            grande.referrerPolicy = "no-referrer";
            grande.decoding = "async";
            grande.onload = function () {
              if (carga === cargaDaCapa) img.src = url;
            };
            grande.src = url;
          }
        };
        img.src = pequena;
        // imagem que já está no navegador: mostra agora, no mesmo instante da tela (sem esperar o evento)
        if (semFade && img.complete && img.naturalWidth > 0 && img.onload) img.onload();
      });
    }

    function textoDoAutor() {
      if (chkSemAutor.checked) return "";
      return campos.autores.value.trim();
    }

    function atualizarCapaDeReserva() {
      var titulo = campos.titulo.value.trim() || (atual.dados && atual.dados.titulo) || "";
      var autor = textoDoAutor();
      ["capa-vazia", "confirma-capa-vazia"].forEach(function (id) {
        var caixa = porId(id);
        caixa.querySelector(".capa-vazia__titulo").textContent = titulo;
        caixa.querySelector(".capa-vazia__autor").textContent = autor;
      });
    }

    function atualizarResumo() {
      var o = formLivro.querySelector("input[name='oferta']:checked");
      porId("resumo-compromisso").textContent = chkCompromisso.checked ? "Promised" : "Not promised yet";
      porId("resumo-oferta").textContent = o ? NOMES_DA_OFERTA[o.value] : "Not chosen yet";
    }

    /* ----- "sem autor" ----- */
    function aplicarSemAutor() {
      var marcado = chkSemAutor.checked;
      if (marcado) {
        campos.autores.value = "";
        mostrarErro(campos.autores, "");
      }
      campos.autores.readOnly = marcado || atual.autorTravado === true;
      campos.autores.placeholder = marcado ? "No author" : "";
      atualizarCapaDeReserva();
    }
    chkSemAutor.addEventListener("change", aplicarSemAutor);

    function limparFormularioDoLivro() {
      Object.keys(campos).forEach(function (k) {
        campos[k].value = "";
        campos[k].readOnly = false;
        mostrarErro(campos[k], "");
      });
      chkSemAutor.checked = false;
      chkSemAutor.disabled = false;
      chkCompromisso.checked = false;
      definirGeneros([], false);
      generosErro.textContent = "";
      campoIdioma.value = "";
      campoIdioma.disabled = false;
      mostrarErro(campoIdioma, "");
      campos.autores.placeholder = "";
      formLivro.querySelectorAll("input[type=radio]").forEach(function (r) { r.checked = false; });
      porId("compromisso-erro").textContent = "";
      porId("oferta-erro").textContent = "";
      var erro = formLivro.querySelector(".form-erro");
      if (erro) erro.textContent = "";
      CAMPOS_DAS_FONTES.forEach(function (chave) { controleDe(campos[chave]).classList.remove("is-achado"); });
      statusDados.textContent = "";
      atual.protegidos = {};
      esconderNotaTravado();
      definirCapa(null);
      atualizarResumo();
    }

    function voltarParaOIsbn() {
      esconderBusca();
      limparFormularioDoLivro();
      atual.dados = null;
      mostrarPasso("isbn");
      campoIsbn.value = "";
      mostrarErro(campoIsbn, "");
      campoIsbn.focus();
    }

    /* ----- descrição curta ("About this book") ----- */
    var descricaoCaixa = porId("confirma-descricao-caixa");
    var descricaoTexto = porId("confirma-descricao");
    var descricaoMais = porId("confirma-descricao-mais");

    /* ---- Tradução automática da descrição ----
       A descrição é traduzida para o idioma do navegador da pessoa, pela função de servidor "traduzir-descricao".
       O texto que vai para o banco (atual.descricao) continua sendo SEMPRE o original: a tradução é só para ler. */
    var IDIOMA_DA_PESSOA = (function () {
      var l = (navigator.languages && navigator.languages[0]) || navigator.language || "en";
      return String(l).slice(0, 2).toLowerCase();
    })();
    var NOMES_DE_IDIOMAS = { pt: "Portuguese", en: "English", es: "Spanish", fr: "French", it: "Italian", de: "German" };
    var TAMANHO_MINIMO_TRADUCAO = 20;
    var TAMANHO_MAXIMO_TRADUCAO = 2000;
    var ESPERA_DA_TRADUCAO_MS = 15000;
    var traducoesPorTexto = {};   // evita pedir de novo a mesma tradução na mesma visita
    var versaoDaDescricao = 0;    // descarta respostas de uma descrição que já saiu da tela
    var traducaoAtual = null;     // { original, traduzido, mostrando: "traduzido" | "original" }
    var traducaoCaixa = porId("confirma-descricao-traducao");
    var traducaoNota = porId("confirma-descricao-traducao-nota");
    var traducaoAlternar = porId("confirma-descricao-alternar");

    function medirLerMais() {
      // "Read more" só aparece se o texto passa do tamanho curto (precisa da tela visível para medir)
      window.requestAnimationFrame(function () {
        descricaoMais.hidden = !(descricaoTexto.scrollHeight > descricaoTexto.clientHeight + 2);
        descricaoMais.textContent = descricaoCaixa.classList.contains("is-aberta") ? "Show less" : "Read more";
      });
    }

    function esconderAvisoDeTraducao() {
      traducaoAtual = null;
      traducaoCaixa.hidden = true;
      traducaoAlternar.hidden = true;
      traducaoNota.textContent = "";
      descricaoTexto.removeAttribute("lang");
    }

    function mostrarTraducao(original, traduzido, de) {
      traducaoAtual = { original: original, traduzido: traduzido, mostrando: "traduzido" };
      descricaoTexto.textContent = traduzido;
      descricaoTexto.lang = IDIOMA_DA_PESSOA;
      var nome = NOMES_DE_IDIOMAS[de];
      traducaoNota.textContent = "Translated automatically" + (nome ? " from " + nome : "") + ".";
      traducaoAlternar.textContent = "Show original";
      traducaoAlternar.hidden = false;
      traducaoCaixa.hidden = false;
      medirLerMais();
    }

    async function traduzirDescricao(texto, versao) {
      if (texto.length < TAMANHO_MINIMO_TRADUCAO || texto.length > TAMANHO_MAXIMO_TRADUCAO) return;
      var chave = IDIOMA_DA_PESSOA + "|" + texto;
      var guardada = traducoesPorTexto[chave];
      if (guardada === null) return; // já sabemos que não precisa ou não deu
      if (guardada) { mostrarTraducao(texto, guardada.texto, guardada.de); return; }

      // enquanto espera, o texto original já está na tela; só avisa que está traduzindo
      traducaoNota.textContent = "Translating...";
      traducaoAlternar.hidden = true;
      traducaoCaixa.hidden = false;

      var resposta = null;
      try {
        resposta = await comTempoMaximo(
          obterCliente().functions.invoke("traduzir-descricao", { body: { texto: texto, para: IDIOMA_DA_PESSOA } }),
          ESPERA_DA_TRADUCAO_MS
        );
      } catch (e) {
        resposta = null;
      }
      if (versao !== versaoDaDescricao) return; // a pessoa já está vendo outra coisa
      var d = resposta && resposta.data;
      if (d && d.ok && d.traduzido && typeof d.texto === "string" && d.texto) {
        traducoesPorTexto[chave] = { texto: d.texto, de: d.de || null };
        mostrarTraducao(texto, d.texto, d.de || null);
      } else {
        // já estava no idioma da pessoa, ou a tradução falhou: fica só o original, sem aviso
        if (d && d.ok && d.traduzido === false) traducoesPorTexto[chave] = null;
        esconderAvisoDeTraducao();
      }
    }

    traducaoAlternar.addEventListener("click", function () {
      if (!traducaoAtual) return;
      if (traducaoAtual.mostrando === "traduzido") {
        traducaoAtual.mostrando = "original";
        descricaoTexto.textContent = traducaoAtual.original;
        descricaoTexto.removeAttribute("lang");
        traducaoAlternar.textContent = "Show translation";
      } else {
        traducaoAtual.mostrando = "traduzido";
        descricaoTexto.textContent = traducaoAtual.traduzido;
        descricaoTexto.lang = IDIOMA_DA_PESSOA;
        traducaoAlternar.textContent = "Show original";
      }
      medirLerMais();
    });

    function mostrarDescricao(texto, carregando) {
      versaoDaDescricao += 1;
      esconderAvisoDeTraducao();
      descricaoCaixa.classList.remove("is-aberta");
      descricaoMais.hidden = true;
      descricaoTexto.classList.toggle("is-carregando", Boolean(carregando));
      if (carregando) {
        descricaoTexto.textContent = "Looking for a description...";
        descricaoCaixa.hidden = false;
      } else if (texto) {
        descricaoTexto.textContent = texto;
        descricaoCaixa.hidden = false;
        medirLerMais();
        traduzirDescricao(texto, versaoDaDescricao);
      } else {
        descricaoTexto.textContent = "";
        descricaoCaixa.hidden = true;
      }
    }

    descricaoMais.addEventListener("click", function () {
      var aberta = descricaoCaixa.classList.toggle("is-aberta");
      descricaoMais.textContent = aberta ? "Show less" : "Read more";
    });

    // Livro que já estava no catálogo SEM descrição: procura uma em segundo plano (a tela não espera)
    async function buscarDescricaoEmSegundoPlano(isbn13) {
      var c = obterCliente();
      mostrarDescricao(null, true);
      var resposta = null;
      try {
        resposta = await comTempoMaximo(c.functions.invoke("consultar-isbn", { body: { isbn: isbn13 } }), ESPERA_MAXIMA_MS);
      } catch (e) {
        resposta = null;
      }
      // a pessoa pode ter trocado de livro enquanto esperava
      if (atual.isbn13 !== isbn13) return;
      var d = resposta && resposta.data;
      var texto = d && d.dados && typeof d.dados.descricao === "string" ? d.dados.descricao : "";
      atual.descricao = texto || null;
      mostrarDescricao(texto, false);
      if (d && d.etapas) {
        registrarBuscaDev({
          titulo: "Background lookup for the description",
          nota: "The book was already in the catalog without a description, so the external sources were asked again.",
          etapas: d.etapas, origem: d.origem || {}
        });
      }
    }

    // Embaixo da descrição: o link "See sources". Com 1 fonte ele abre direto a página dela;
    // com 2 ou mais abre fontes.html (em outra aba, para não perder o que a pessoa já fez aqui).
    // Livro que já estava no catálogo: diz isso e, se sabemos de onde ele veio, mostra o link também.
    function montarLinkDeFontes(origem, fonteDoCatalogo) {
      var alvo = porId("confirma-fonte");
      alvo.textContent = "";
      var G = window.FONTES_DOS_LIVROS;
      var lista = origem === "catalogo"
        ? G.listarFontes(fonteDoCatalogo ? [fonteDoCatalogo] : [], {})
        : G.listarFontes(atual.fontes, atual.origemCampos);
      if (origem === "catalogo") alvo.appendChild(document.createTextNode("Already in the Book Swap catalog."));
      var destino = G.enderecoDasFontes(atual.isbn13, lista, atual.dados && atual.dados.titulo);
      if (!destino) return;
      if (origem === "catalogo") alvo.appendChild(document.createTextNode(" "));
      var link = document.createElement("a");
      link.id = "confirma-fontes-link";
      link.textContent = "See sources";
      link.href = destino.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      alvo.appendChild(link);
    }

    // Mostra o livro achado. Se há dados, primeiro vem "Is this your book?"; senão vai direto aos campos.
    function mostrarLivro(dados, origem, fonte, mensagem, extra) {
      limparFormularioDoLivro();
      mostrarDescricao(null, false);
      extra = extra || {};
      // No tutorial, se o site achou TUDO sobre o livro, o autor é tirado do formulário de propósito:
      // assim a pessoa treina a preencher e a trocar uma informação. Na tela "Is this your book?" o autor continua aparecendo.
      var dadosOriginais = dados;
      var autorDeTreino = false;
      if (tutorial && dados && dados.titulo && dados.autores && !dados.sem_autor && dados.editora && dados.ano && dados.paginas) {
        dados = Object.assign({}, dados, { autores: "" });
        autorDeTreino = true;
        avisarTutorial("autor-retirado");
      }
      atual = {
        isbn13: atual.isbn13, origem: origem, fonte: fonte, capa: null, vazios: {}, dados: dados || null,
        faltando: extra.faltando || [], fontes: extra.fontes || [], origemCampos: extra.origem || {}, autorTravado: false,
        descricao: dados && dados.descricao ? dados.descricao : null,
        autorDeTreino: autorDeTreino // o autor vazio é só treino: não vai completar o catálogo
      };
      if (dados) {
        campos.titulo.value = dados.titulo || "";
        campos.autores.value = dados.autores || "";
        campos.editora.value = dados.editora || "";
        campos.ano.value = dados.ano ? String(dados.ano) : "";
        campos.paginas.value = dados.paginas ? String(dados.paginas) : "";
        chkSemAutor.checked = Boolean(dados.sem_autor);
        var url = dados.capa || dados.capa_url || "";
        if (typeof url === "string" && url.indexOf("https://") === 0) atual.capa = url;
      }
      if (origem === "catalogo") {
        // O que já está no catálogo não muda. O que está VAZIO a pessoa pode completar.
        atual.vazios = {
          autores: !dados.autores && !dados.sem_autor,
          editora: !dados.editora,
          ano: !dados.ano,
          paginas: !dados.paginas,
          descricao: !dados.descricao
        };
        campos.titulo.readOnly = true;
        ["autores", "editora", "ano", "paginas"].forEach(function (k) { campos[k].readOnly = !atual.vazios[k]; });
        atual.autorTravado = !atual.vazios.autores;
        chkSemAutor.disabled = !atual.vazios.autores;
      }
      // gênero e idioma: o que o catálogo já tem fica travado; o que está vazio a pessoa escolhe
      var generosDoLivro = dados && Array.isArray(dados.generos) ? dados.generos : [];
      var idiomaDoLivro = dados && dados.idioma ? dados.idioma : "";
      campoIdioma.value = idiomaDoLivro;
      definirGeneros(generosDoLivro, origem === "catalogo" && generosDoLivro.length > 0);
      if (origem === "catalogo") {
        atual.vazios.generos = generosDoLivro.length === 0;
        atual.vazios.idioma = !idiomaDoLivro;
        campoIdioma.disabled = !atual.vazios.idioma;
      }
      aplicarCoresEStatus(origem);
      definirCapa(atual.capa);
      aplicarSemAutor();
      atualizarCapaDeReserva();
      porId("isbn-mostrado").textContent = formatarIsbn13(atual.isbn13);
      porId("confirma-isbn").textContent = formatarIsbn13(atual.isbn13);
      resultado.textContent = mensagem;

      if (dados && dados.titulo) {
        // "Is this your book?"  ->  Título by Autor, ao lado da capa
        porId("confirma-titulo").textContent = dados.titulo;
        var autorEl = porId("confirma-autor");
        autorEl.textContent = "";
        autorEl.className = "";
        var autorMostrado = dadosOriginais.autores;
        if (autorMostrado) {
          autorEl.textContent = " by " + autorMostrado;
        } else {
          autorEl.className = "sem-autor";
          autorEl.textContent = dados.sem_autor ? "(this book has no author)" : "(no author listed)";
        }
        var detalhes = [];
        if (dados.editora) detalhes.push(dados.editora);
        if (dados.ano) detalhes.push(String(dados.ano));
        if (dados.paginas) detalhes.push(dados.paginas + " pages");
        porId("confirma-extra").textContent = detalhes.join(" · ");
        montarLinkDeFontes(origem, fonte);
        mostrarPasso("confirmar");
        if (origem === "catalogo" && atual.vazios.descricao) {
          buscarDescricaoEmSegundoPlano(atual.isbn13);
        } else {
          mostrarDescricao(atual.descricao, false);
        }
        porId("confirma-pergunta").focus();
      } else {
        mostrarPasso("dados");
        resultado.focus();
      }
    }

    porId("confirma-sim").addEventListener("click", function () {
      mostrarPasso("dados");
      resultado.focus();
    });
    porId("confirma-nao").addEventListener("click", voltarParaOIsbn);

    /* ----- passo 1: procurar o livro ----- */

    // Reescreve o campo já com a máscara e deixa o cursor depois do mesmo número de caracteres
    function aplicarMascara(bruto, validosAntesDoCursor) {
      var limpo = limparIsbn(bruto);
      var novo = colocarHifensNoIsbn(limpo);
      campoIsbn.value = novo;
      var quantos = Math.min(validosAntesDoCursor, limpo.length);
      var posicao = 0;
      var contados = 0;
      while (contados < quantos && posicao < novo.length) {
        if (novo.charAt(posicao) !== "-") contados++;
        posicao++;
      }
      if (campoIsbn.setSelectionRange) campoIsbn.setSelectionRange(posicao, posicao);
      // depois do primeiro erro, a mensagem some assim que o número fica certo
      if (campoIsbn.getAttribute("aria-invalid") === "true") {
        var r = interpretarIsbn(novo);
        mostrarErro(campoIsbn, r.ok ? "" : r.mensagem);
      }
    }

    campoIsbn.addEventListener("input", function () {
      var cursor = campoIsbn.selectionStart == null ? campoIsbn.value.length : campoIsbn.selectionStart;
      aplicarMascara(campoIsbn.value, limparIsbn(campoIsbn.value.slice(0, cursor)).length);
    });

    // Apagar ao lado de um hífen apaga o número vizinho (sem o hífen "travar" o cursor)
    campoIsbn.addEventListener("keydown", function (e) {
      if (e.key !== "Backspace" && e.key !== "Delete") return;
      var ini = campoIsbn.selectionStart;
      if (ini == null || ini !== campoIsbn.selectionEnd) return; // com texto selecionado, o navegador apaga normal
      var v = campoIsbn.value;
      if (e.key === "Backspace" && ini > 1 && v.charAt(ini - 1) === "-") {
        e.preventDefault();
        aplicarMascara(v.slice(0, ini - 2) + v.slice(ini), limparIsbn(v.slice(0, ini - 2)).length);
      } else if (e.key === "Delete" && v.charAt(ini) === "-") {
        e.preventDefault();
        aplicarMascara(v.slice(0, ini) + v.slice(ini + 2), limparIsbn(v.slice(0, ini)).length);
      }
    });

    // js/escanear.js leu o código de barras: escreve o ISBN no campo e procura o livro, como se a pessoa tivesse digitado
    document.addEventListener("troca:isbn-lido", function (e) {
      var isbn = e.detail && e.detail.isbn13;
      if (!isbn || botaoBuscar.disabled) return;
      e.detail.tratado = true;
      buscaDaCamera = { fechar: e.detail.fechar, espera: e.detail.espera };
      aplicarMascara(isbn, isbn.length);
      mostrarErro(campoIsbn, "");
      if (formIsbn.requestSubmit) formIsbn.requestSubmit(botaoBuscar); else botaoBuscar.click();
    });

    formIsbn.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var r = interpretarIsbn(campoIsbn.value);
      mostrarErro(campoIsbn, r.ok ? "" : r.mensagem);
      if (!r.ok) { fecharCamera(); return campoIsbn.focus(); }

      var c = obterCliente();
      var aviso = avisoDoFormulario(formIsbn);
      aviso.textContent = "";
      atual.isbn13 = r.isbn13;
      recomecarQuadroDev();
      ocupado(botaoBuscar, true, "Searching...");
      mostrarBuscando();
      try {
        // 1) já está no catálogo do site?
        var tCatalogo = Date.now();
        var noCatalogo = await c.from("livros")
          .select("isbn13,titulo,autores,sem_autor,editora,ano,paginas,capa_url,fonte,descricao,generos,idioma")
          .eq("isbn13", r.isbn13)
          .maybeSingle();
        var msCatalogo = Date.now() - tCatalogo;
        var tituloDev = "Search for ISBN " + formatarIsbn13(r.isbn13);
        if (noCatalogo.data) {
          var daCasa = noCatalogo.data;
          var origemCasa = {};
          var camposCasa = [];
          [["titulo", daCasa.titulo], ["autores", daCasa.autores], ["editora", daCasa.editora], ["ano", daCasa.ano],
           ["paginas", daCasa.paginas], ["capa", daCasa.capa_url], ["descricao", daCasa.descricao]].forEach(function (par) {
            if (par[1] !== null && par[1] !== undefined && par[1] !== "") { origemCasa[par[0]] = "catalogo"; camposCasa.push(par[0]); }
          });
          registrarBuscaDev({
            titulo: tituloDev,
            nota: "Originally saved from: " + (NOMES_NO_QUADRO_DEV[daCasa.fonte] || (daCasa.fonte === "manual" ? "typed by hand" : "unknown")) + ".",
            etapas: [
              { fonte: "catalogo", resultado: "achou", ms: msCatalogo, campos: camposCasa },
              { fonte: "externas", resultado: "pulada", ms: null, campos: [], motivo: "the book is already in the site catalog" }
            ],
            origem: origemCasa
          });
          await mostrarAchouComCapa(noCatalogo.data);
          mostrarLivro(noCatalogo.data, "catalogo", noCatalogo.data.fonte,
            "This book is already in the site catalog. You just need to choose what to do with your copy.");
          return;
        }

        // 2) procura nas fontes de fora, uma de cada vez, até todos os dados estarem preenchidos
        var resposta = null;
        try {
          resposta = await comTempoMaximo(c.functions.invoke("consultar-isbn", { body: { isbn: r.isbn13 } }), ESPERA_MAXIMA_MS);
        } catch (e) {
          resposta = { error: e };
        }
        var etapaCatalogo = { fonte: "catalogo", resultado: "sem-resultado", ms: msCatalogo, campos: [] };
        if (resposta.error) {
          var status = resposta.error.context && resposta.error.context.status;
          if (status === 401) {
            window.location.replace("login.html");
            return;
          }
          esconderBusca();
          registrarBuscaDev({
            titulo: tituloDev,
            nota: "The search function failed (" + (status ? "status " + status : "no answer in time") + "), so nothing was looked up outside the site.",
            etapas: [etapaCatalogo]
          });
          mostrarLivro(null, "manual", "manual",
            "Couldn't search the book databases right now. You can fill in the details by hand.");
          return;
        }
        var d = resposta.data;
        registrarBuscaDev({
          titulo: tituloDev,
          etapas: [etapaCatalogo].concat(d && d.etapas ? d.etapas : []),
          origem: d && d.origem ? d.origem : {}
        });
        if (d && d.encontrado && d.dados) {
          var fonte = d.fontes && d.fontes.length ? d.fontes[0] : "manual";
          var nomes = (d.fontes || []).map(function (f) { return NOMES_DAS_FONTES[f] || f; }).join(", ");
          await mostrarAchouComCapa(d.dados);
          mostrarLivro(d.dados, "fora", fonte,
            "We found the book (" + nomes + ")! Check the details before saving: they may have errors.",
            { faltando: d.faltando || [], fontes: d.fontes || [], origem: d.origem || {} });
        } else {
          esconderBusca();
          mostrarLivro(null, "manual", "manual",
            "We didn't find this book in the databases. Fill in the details by hand.");
        }
      } catch (erro) {
        esconderBusca();
        aviso.textContent = "Something went wrong. Check your internet and try again.";
      } finally {
        fecharCamera(); // se algo deu errado e a tela do ISBN continua, a janela da câmera fecha e o aviso aparece
        ocupado(botaoBuscar, false);
      }
    });

    // "Go back one step": para a pessoa corrigir o que fez errado, SEM perder o que já escreveu.
    //   - dos dados: volta para "Is this your book?" (se o livro tinha passado por ela) ou para o ISBN
    //   - da confirmação: volta para o ISBN, que continua escrito para ela só corrigir
    function voltarUmPasso(de) {
      esconderBusca();
      if (de === "dados" && atual.dados) {
        mostrarPasso("confirmar");
        porId("confirma-pergunta").focus();
        return;
      }
      mostrarPasso("isbn");
      mostrarErro(campoIsbn, "");
      campoIsbn.focus();
    }
    porId("voltar-do-confirmar").addEventListener("click", function () { voltarUmPasso("confirmar"); });
    porId("voltar-dos-dados").addEventListener("click", function () { voltarUmPasso("dados"); });

    porId("trocar-isbn").addEventListener("click", voltarParaOIsbn);
    porId("outro-livro").addEventListener("click", voltarParaOIsbn);

    /* ----- passo 3: conferir e salvar ----- */

    function numeroOuNulo(campo, min, max, mensagem) {
      var t = campo.value.trim();
      if (!t) { mostrarErro(campo, ""); return { ok: true, valor: null }; }
      var n = /^\d+$/.test(t) ? Number(t) : NaN;
      if (!(n >= min && n <= max)) { mostrarErro(campo, mensagem); return { ok: false }; }
      mostrarErro(campo, "");
      return { ok: true, valor: n };
    }

    function limiteDeTexto(campo, max, nome) {
      var msg = campo.value.length > max ? nome + " can have up to " + max + " characters." : "";
      mostrarErro(campo, msg);
      return !msg;
    }

    function radioEscolhido(nome, idErro, mensagem) {
      var marcado = formLivro.querySelector("input[name='" + nome + "']:checked");
      porId(idErro).textContent = marcado ? "" : mensagem;
      return marcado ? marcado.value : "";
    }

    formLivro.querySelectorAll("input[type=radio]").forEach(function (radio) {
      radio.addEventListener("change", function () {
        porId(radio.name + "-erro").textContent = "";
        atualizarResumo();
      });
    });
    chkCompromisso.addEventListener("change", function () {
      if (chkCompromisso.checked) porId("compromisso-erro").textContent = "";
      atualizarResumo();
    });

    // a mensagem de erro de um campo some assim que a pessoa começa a corrigir
    Object.keys(campos).forEach(function (k) {
      campos[k].addEventListener("input", function () {
        if (campos[k].getAttribute("aria-invalid") === "true") mostrarErro(campos[k], "");
        if (k === "titulo" || k === "autores") atualizarCapaDeReserva();
      });
    });

    formLivro.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var titulo = campos.titulo.value.trim().replace(/\s+/g, " ");
      mostrarErro(campos.titulo, titulo ? "" : "Enter the book title.");
      var okTitulo = Boolean(titulo) && limiteDeTexto(campos.titulo, 300, "The title");
      var semAutor = chkSemAutor.checked;
      var autoresTexto = campos.autores.value.trim();
      var okAutores = limiteDeTexto(campos.autores, 300, "The authors field");
      // livro NOVO no catálogo: precisa de autor ou da marca "sem autor"
      if (okAutores && atual.origem !== "catalogo" && !semAutor && !autoresTexto) {
        mostrarErro(campos.autores, "Enter the author(s), or check “This book has no author”.");
        okAutores = false;
      }
      var okEditora = limiteDeTexto(campos.editora, 200, "The publisher");
      var ano = numeroOuNulo(campos.ano, 1400, 2100, "Enter a 4-digit year, like 2005.");
      var paginas = numeroOuNulo(campos.paginas, 1, 20000, "Enter numbers only, between 1 and 20000.");
      // A pessoa não escolhe mais o estado: ela PROMETE que o livro está em bom estado.
      var prometeu = chkCompromisso.checked;
      porId("compromisso-erro").textContent = prometeu ? "" : "Check the box to promise that your book is in good condition.";
      var oferta = radioEscolhido("oferta", "oferta-erro", "Choose what you want to do with the book.");
      var okObs = limiteDeTexto(campos.observacao, 200, "The note");
      // gênero: 1 ou 2 (a não ser que o catálogo já tenha); idioma: obrigatório (a não ser que o catálogo já tenha)
      var generos = generosMarcados();
      var okGeneros = atual.generosTravados || (generos.length >= 1 && generos.length <= 2);
      generosErro.textContent = okGeneros ? "" : "Choose 1 or 2 genres.";
      var idioma = campoIdioma.value;
      var okIdioma = campoIdioma.disabled || Boolean(idioma);
      mostrarErro(campoIdioma, okIdioma ? "" : "Choose the language of the book.");

      if (!okTitulo) return campos.titulo.focus();
      if (!okAutores) return campos.autores.focus();
      if (!okEditora) return campos.editora.focus();
      if (!ano.ok) return campos.ano.focus();
      if (!paginas.ok) return campos.paginas.focus();
      if (!okGeneros) return listaGeneros.querySelector("input").focus();
      if (!okIdioma) return campoIdioma.focus();
      if (!oferta) return formLivro.querySelector("input[name='oferta']").focus();
      if (!prometeu) return chkCompromisso.focus();
      if (!okObs) return campos.observacao.focus();

      var c = obterCliente();
      var aviso = avisoDoFormulario(formLivro);
      aviso.textContent = "";
      ocupado(botaoSalvar, true, "Saving...");
      var notaFinal = "";
      try {
        if (atual.origem !== "catalogo") {
          // Livro novo no catálogo
          var novo = await c.from("livros").insert({
            isbn13: atual.isbn13,
            titulo: titulo,
            autores: semAutor ? null : (autoresTexto || null),
            sem_autor: semAutor,
            editora: campos.editora.value.trim() || null,
            ano: ano.valor,
            paginas: paginas.valor,
            capa_url: atual.capa,
            descricao: atual.descricao,
            generos: generos,
            idioma: idioma || null,
            fonte: atual.fonte
          });
          // 23505 = alguém acabou de cadastrar o mesmo ISBN: tudo bem, o exemplar segue
          if (novo.error && novo.error.code !== "23505") {
            aviso.textContent = novo.error.code === "42501"
              ? "Couldn't save. Finish your sign-up first."
              : "Some data wasn't accepted. Check the fields and try again.";
            return;
          }
        } else {
          // Livro que já estava no catálogo: a pessoa só pode PREENCHER o que estava vazio
          var completar = {};
          if (atual.vazios.autores && !atual.autorDeTreino && semAutor) completar.p_sem_autor = true;
          else if (atual.vazios.autores && !atual.autorDeTreino && autoresTexto) completar.p_autores = autoresTexto;
          if (atual.vazios.editora && campos.editora.value.trim()) completar.p_editora = campos.editora.value.trim();
          if (atual.vazios.ano && ano.valor !== null) completar.p_ano = ano.valor;
          if (atual.vazios.paginas && paginas.valor !== null) completar.p_paginas = paginas.valor;
          if (atual.vazios.descricao && atual.descricao) completar.p_descricao = atual.descricao;
          if (Object.keys(completar).length) {
            completar.p_isbn13 = atual.isbn13;
            var feito = await c.rpc("completar_livro", completar);
            if (feito.error) notaFinal = " We couldn't save the extra details you added to the book, but your copy was saved.";
          }
        }
        var exemplar = await c.from("exemplares").insert({
          isbn13: atual.isbn13,
          estado: "bom", // o que a caixa de compromisso declara
          oferta: oferta,
          observacao: campos.observacao.value.trim() || null
        });
        if (exemplar.error) {
          aviso.textContent = exemplar.error.code === "42501"
            ? "Couldn't save. Finish your sign-up first."
            : "Couldn't save your copy. Please try again in a moment.";
          return;
        }
        // livro do catálogo sem gênero/idioma: quem acabou de cadastrar o exemplar completa (precisa do exemplar, por isso vem depois)
        if (atual.origem === "catalogo" && ((atual.vazios.generos && generos.length) || (atual.vazios.idioma && idioma))) {
          var classificado = await c.rpc("completar_classificacao", {
            p_isbn13: atual.isbn13,
            p_generos: atual.vazios.generos ? generos : null,
            p_idioma: atual.vazios.idioma ? idioma : null
          });
          if (classificado.error) notaFinal += " We couldn't save the genre or language you chose, but your copy was saved.";
        }
      } catch (erro) {
        aviso.textContent = "Something went wrong. Check your internet and try again.";
        return;
      } finally {
        ocupado(botaoSalvar, false);
      }

      if (tutorial) {
        // fim do cadastro: a pessoa aprendeu o caminho e já tem o primeiro livro no site
        porId("sucesso-titulo").textContent = "Sign-up complete!";
        porId("sucesso-texto").textContent = "You've learned how to add a book, and “" + titulo +
          "” is now on the site, available for swapping or donating. Just repeat whenever you like." + notaFinal;
        porId("etapa").hidden = true;
      } else {
        porId("sucesso-titulo").textContent = "Book added!";
        porId("sucesso-texto").textContent = "“" + titulo + "” is now on the site, available for swapping or donating." + notaFinal;
      }
      mostrarPasso("sucesso");
      porId("sucesso-titulo").focus();
    });

    // o tutorial acompanha as escolhas de oferta e o compromisso
    formLivro.addEventListener("change", function () { avisarTutorial("escolheu"); });

    // tudo pronto: agora o botão de buscar pode ser usado
    botaoBuscar.disabled = false;
    var botaoEscanear = porId("botao-escanear");
    if (botaoEscanear) botaoEscanear.disabled = false;
  }

  iniciar();
})();
