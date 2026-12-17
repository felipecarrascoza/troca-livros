/* ==========================================================
   Telas de conta (cadastro, informações e, para professores,
   dias e horários na escola, e login).

   Tudo fala com o Supabase de verdade (js/supabase-config.js):
   a conta, o login e o perfil são guardados no servidor. A senha
   nunca fica salva no site. As etapas dependem da SESSÃO de quem
   entrou, não de dados na URL.

   VERSÃO DE DEMONSTRAÇÃO: não há confirmação de e-mail nem
   "esqueci minha senha". O projeto no Supabase está com "Confirm
   email" DESLIGADO, então o cadastro já abre a sessão. Essas telas
   foram guardadas na branch "guardado-confirmacao-e-senha" do GitHub.
   Para trazê-las de volta, veja docs/RESTAURAR-EMAIL-E-SENHA.md.

   Caminhos:
   - Aluno (@alunos.g12.br):
       cadastro -> informacoes                              (2 etapas)
   - Professor (@santanna.g12.br):
       cadastro -> informacoes
                -> professor-dias -> professor-horarios     (4 etapas)
   ========================================================== */
(function () {
  "use strict";

  var DOMINIO_ALUNO = "alunos.g12.br";
  var DOMINIO_PROFESSOR = "santanna.g12.br";

  // PROFESSORES-DESLIGADOS: por enquanto o site é só para alunos (Middle e High School).
  // O código do professor continua aqui, só desligado. Para religar, troque false por true
  // e veja docs/RESTAURAR-PROFESSORES-E-NOTURNO.md (o banco também precisa voltar).
  var PROFESSORES_ATIVOS = false;

  var DIAS = [
    { id: "seg", nome: "Monday" },
    { id: "ter", nome: "Tuesday" },
    { id: "qua", nome: "Wednesday" },
    { id: "qui", nome: "Thursday" },
    { id: "sex", nome: "Friday" }
  ];
  // BRASILEIRO-DESLIGADO: por enquanto só existe o programa Internacional. A pergunta saiu da tela e o
  // site salva este valor sozinho. Para religar o Brasileiro: troque por null, descomente a pergunta em
  // informacoes.html e veja docs/RESTAURAR-PROGRAMA-BRASILEIRO.md (o banco também precisa voltar).
  var PROGRAMA_UNICO = "Internacional";

  var HORA_MIN = "06:00";
  var HORA_MAX = "22:00";

  /* ---------- Funções de apoio ---------- */

  function porId(id) {
    return document.getElementById(id);
  }

  // Mostra ou limpa a mensagem de erro de um campo
  function mostrarErro(campo, mensagem) {
    var erro = porId(campo.id + "-erro");
    var controle = campo.closest(".field__control");
    if (erro) erro.textContent = mensagem || "";
    if (controle) controle.classList.toggle("is-invalid", Boolean(mensagem));
    campo.setAttribute("aria-invalid", mensagem ? "true" : "false");
  }

  // Troca o texto "Etapa X de Y" do topo do card
  function definirEtapa(texto) {
    var el = document.querySelector(".auth-step");
    if (el) el.textContent = texto;
  }

  function primeiroNome(nome) {
    return nome.trim().split(/\s+/)[0];
  }

  // Os dois desenhos do olhinho: aberto (a senha está escondida) e fechado (a senha está à mostra)
  var OLHO_ABERTO = '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>';
  var OLHO_FECHADO = '<path d="M3 10c2.6 4.6 15.4 4.6 18 0"/><path d="M12 15.2V18"/><path d="M7.4 14.2 6 16.6"/><path d="M16.6 14.2 18 16.6"/><path d="M4 11.6 2.4 13.4"/><path d="M20 11.6l1.6 1.8"/>';

  // botões de mostrar/ocultar senha (o olhinho) de qualquer tela:
  // com a senha à mostra o olho fica FECHADO; com a senha escondida o olho fica aberto
  function ativarBotoesSenha() {
    document.querySelectorAll(".toggle-senha").forEach(function (botao) {
      var alvo = porId(botao.dataset.alvo);
      var desenho = botao.querySelector("svg");
      function atualizar(mostrando) {
        if (desenho) desenho.innerHTML = mostrando ? OLHO_FECHADO : OLHO_ABERTO;
        botao.setAttribute("aria-pressed", String(mostrando));
        botao.setAttribute("aria-label", mostrando ? "Hide password" : "Show password");
      }
      if (alvo) atualizar(alvo.type !== "password");
      botao.addEventListener("click", function () {
        var mostrar = alvo.type === "password";
        alvo.type = mostrar ? "text" : "password";
        atualizar(mostrar);
      });
    });
  }

  /* ---------- Servidor (Supabase) ---------- */

  var cliente = null;

  function obterCliente() {
    if (cliente) return cliente;
    var cfg = window.SUPABASE_CONFIG;
    if (!window.supabase || !cfg || !cfg.url || !cfg.chavePublica) return null;
    cliente = window.supabase.createClient(cfg.url, cfg.chavePublica);
    return cliente;
  }

  // Traduz os erros do servidor para uma frase simples (sem mostrar detalhes técnicos)
  function traduzirErro(erro) {
    var texto = String((erro && (erro.message || erro.code)) || "").toLowerCase();
    var status = erro && erro.status;
    if (!erro) return "";
    if (texto.indexOf("invalid login") !== -1) return "Incorrect email or password.";
    if (texto.indexOf("already registered") !== -1 || texto.indexOf("already been registered") !== -1) {
      return "This email already has an account. Use Log In.";
    }
    if (texto.indexOf("not confirmed") !== -1) {
      return "This account has not been confirmed yet. Let the site developers know.";
    }
    if (status === 429 || texto.indexOf("rate limit") !== -1 || texto.indexOf("too many") !== -1 || texto.indexOf("security purposes") !== -1) {
      return "Too many attempts. Wait a few minutes and try again.";
    }
    // a mensagem do banco (gatilho de e-mail) vem em inglês: "Students only for now..."
    if (texto.indexOf("students only") !== -1) {
      return "For now the site is for students only. Use your name.surname@alunos.g12.br email.";
    }
    if (texto.indexOf("database error saving new user") !== -1 || texto.indexOf("school email") !== -1) {
      return "This email cannot create an account. Use your school email.";
    }
    if (texto.indexOf("different from the old") !== -1) return "Choose a password different from the old one.";
    if (texto.indexOf("weak") !== -1 || texto.indexOf("password should") !== -1) {
      return "Weak password. Use at least 8 characters, with letters and numbers.";
    }
    if (texto.indexOf("failed to fetch") !== -1 || texto.indexOf("network") !== -1 || texto.indexOf("load failed") !== -1) {
      return "Couldn't reach the server. Check your internet and try again.";
    }
    return "Something went wrong. Please try again in a moment.";
  }

  // Mensagem de erro do formulário inteiro (acima do botão)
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

  // Trava o botão enquanto o servidor responde (evita clicar duas vezes)
  function ocupado(form, ligado, textoOcupado) {
    var botao = form.querySelector("button[type=submit]");
    if (!botao) return;
    if (ligado) {
      botao.dataset.textoOriginal = botao.textContent;
      botao.textContent = textoOcupado;
    } else if (botao.dataset.textoOriginal) {
      botao.textContent = botao.dataset.textoOriginal;
    }
    botao.disabled = ligado;
  }

  // Quem está com a sessão aberta e qual é o perfil dela. Devolve null se não há sessão.
  async function carregarConta() {
    var c = obterCliente();
    if (!c) return null;
    var r = await c.auth.getSession();
    var sessao = r.data && r.data.session;
    if (!sessao) return null;
    var p = await c.from("perfis")
      .select("papel,nome,programa,ano,periodo,email")
      .eq("id", sessao.user.id)
      .maybeSingle();
    if (p.error || !p.data) return null;
    return { usuario: sessao.user, perfil: p.data };
  }

  // Páginas das etapas: sem sessão volta para o login; devolve a conta ou null
  async function exigirConta() {
    var conta = await carregarConta();
    if (!conta) {
      window.location.replace("login.html");
      return null;
    }
    return conta;
  }

  // Páginas exclusivas de professor (dias e horários)
  async function exigirProfessor() {
    var conta = await exigirConta();
    if (!conta) return null;
    if (conta.perfil.papel !== "professor" || !conta.perfil.nome) {
      window.location.replace("informacoes.html");
      return null;
    }
    return conta;
  }

  // Horários que o professor já salvou antes (lista vazia se não houver)
  async function horariosSalvos(usuarioId) {
    var r = await obterCliente().from("horarios_professor")
      .select("dia,inicio,fim")
      .eq("professor_id", usuarioId);
    return r.error || !r.data ? [] : r.data;
  }

  function diasGuardados() {
    var ids = DIAS.map(function (d) { return d.id; });
    try {
      return (sessionStorage.getItem("troca_dias") || "").split(",").filter(function (d) {
        return ids.indexOf(d) !== -1;
      });
    } catch (e) {
      return [];
    }
  }

  function guardarDias(dias) {
    try { sessionStorage.setItem("troca_dias", dias.join(",")); } catch (e) { /* tudo bem */ }
  }

  function horaCurta(hora) {
    return String(hora || "").slice(0, 5); // "08:00:00" -> "08:00"
  }

  /* ---------- Validações ---------- */

  // Devolve { ok, papel, mensagem } para o e-mail da escola
  function validarEmail(valor) {
    var email = valor.trim().toLowerCase();
    if (!email) return { ok: false, mensagem: "Enter your school email." };

    var partes = email.split("@");
    if (partes.length !== 2 || !partes[0] || !partes[1]) {
      return { ok: false, mensagem: "Enter a full email, like name.surname@alunos.g12.br." };
    }

    var usuario = partes[0];
    var dominio = partes[1];
    var papel = null;
    if (dominio === DOMINIO_ALUNO) papel = "aluno";
    else if (dominio === DOMINIO_PROFESSOR) papel = "professor";

    if (!papel) {
      return {
        ok: false,
        mensagem: PROFESSORES_ATIVOS
          ? "Use your school email: name.surname@alunos.g12.br (students) or ending in @santanna.g12.br (teachers)."
          : "For now the site is for students only. Use your name.surname@alunos.g12.br email."
      };
    }
    // letras/números separados por ponto, hífen ou sublinhado, sem repetir nem começar/terminar com símbolo
    if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(usuario)) {
      return { ok: false, mensagem: "The email has invalid characters or misplaced dots." };
    }
    if (papel === "aluno" && usuario.indexOf(".") === -1) {
      return { ok: false, mensagem: "For a student email, use the format name.surname@alunos.g12.br." };
    }
    return { ok: true, papel: papel, email: email };
  }

  function validarSenha(valor) {
    if (valor.length < 8) return "The password must have at least 8 characters.";
    if (!/[A-Za-z]/.test(valor) || !/\d/.test(valor)) return "Use letters and numbers in the password.";
    return "";
  }

  /* ---------- Página: cadastro ---------- */

  function iniciarCadastro() {
    var form = porId("form-cadastro");
    var email = porId("email");
    var senha = porId("senha");
    var senha2 = porId("senha2");

    function checarEmail() {
      var r = validarEmail(email.value);
      // PROFESSORES-DESLIGADOS: cadastro novo de professor fica fechado (o login de quem já tem conta continua)
      if (r.ok && r.papel === "professor" && !PROFESSORES_ATIVOS) {
        r = { ok: false, mensagem: "For now the site is for students only. Use your name.surname@alunos.g12.br email." };
      }
      mostrarErro(email, r.ok ? "" : r.mensagem);
      return r;
    }
    function checarSenha() {
      var msg = validarSenha(senha.value);
      mostrarErro(senha, msg);
      return !msg;
    }
    function checarSenha2() {
      var msg = senha2.value && senha2.value !== senha.value ? "The passwords do not match." : "";
      if (!senha2.value) msg = "Repeat the password to confirm.";
      mostrarErro(senha2, msg);
      return !msg;
    }

    email.addEventListener("blur", checarEmail);
    senha.addEventListener("blur", checarSenha);
    senha2.addEventListener("blur", checarSenha2);

    // professor tem mais etapas que aluno: o contador acompanha o e-mail digitado
    email.addEventListener("input", function () {
      var r = validarEmail(email.value);
      definirEtapa("Step 1 of " + (r.ok && r.papel === "professor" && PROFESSORES_ATIVOS ? 4 : 2) + " · Sign up");
    });

    // depois do primeiro erro, a mensagem some assim que a pessoa corrige
    [email, senha, senha2].forEach(function (campo) {
      campo.addEventListener("input", function () {
        if (campo.getAttribute("aria-invalid") === "true") {
          if (campo === email) checarEmail();
          else if (campo === senha) checarSenha();
          else checarSenha2();
        }
      });
    });

    ativarBotoesSenha();

    form.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var r = checarEmail();
      var okSenha = checarSenha();
      var okSenha2 = checarSenha2();

      if (!r.ok) return email.focus();
      if (!okSenha) return senha.focus();
      if (!okSenha2) return senha2.focus();

      var c = obterCliente();
      var aviso = avisoDoFormulario(form);
      aviso.textContent = "";
      if (!c) {
        aviso.textContent = "Couldn't load the server connection. Reload the page.";
        return;
      }

      ocupado(form, true, "Creating account...");
      try {
        // O servidor confere de novo se o e-mail é da escola.
        // Na demonstração o projeto NÃO exige confirmação por e-mail: a sessão já vem aberta.
        var resposta = await c.auth.signUp({ email: r.email, password: senha.value });
        if (resposta.error) {
          aviso.textContent = traduzirErro(resposta.error);
          return;
        }
        if (resposta.data && resposta.data.session) {
          window.location.href = "informacoes.html";
          return;
        }
        // Sem sessão = o projeto ainda está pedindo confirmação por e-mail (opção "Confirm email"
        // ligada no painel do Supabase), e a demonstração não envia e-mails.
        aviso.textContent = "The account was created, but the server is still asking for email confirmation, " +
          "and the demo does not send emails. Let the site developers know.";
      } catch (erro) {
        aviso.textContent = traduzirErro(erro);
      } finally {
        ocupado(form, false);
      }
    });
  }

  /* ---------- Página: informações adicionais ---------- */

  async function iniciarInformacoes() {
    // enquanto a conta carrega, um envio apressado não pode recarregar a página,
    // e o botão fica desligado para o clique não ser ignorado sem aviso
    porId("form-informacoes").addEventListener("submit", function (e) { e.preventDefault(); });
    var botaoEnviar = porId("form-informacoes").querySelector("button[type=submit]");
    botaoEnviar.disabled = true;
    // Só entra aqui quem acabou de se cadastrar (ou fez login): precisa de sessão.
    var conta = await exigirConta();
    if (!conta) return;
    botaoEnviar.disabled = false;
    var perfil = conta.perfil;

    var ehAluno = perfil.papel === "aluno";
    var form = porId("form-informacoes");
    var nome = porId("nome");
    var ano = porId("ano");

    // Professor: não tem programa, ano nem período, mas ainda tem duas etapas
    // (dias e horários). O contador e o botão mostram isso.
    if (!ehAluno) {
      document.querySelectorAll(".somente-aluno").forEach(function (bloco) {
        bloco.hidden = true;
      });
      definirEtapa("Step 2 of 4 · Information");
      form.querySelector("button[type=submit]").textContent = "Continue";
    }
    // se a pessoa já preencheu antes (ou voltou da etapa seguinte), os dados aparecem
    // (o que a pessoa já digitou ou escolheu enquanto a página carregava não é apagado)
    if (perfil.nome && !nome.value) nome.value = perfil.nome;
    if (ehAluno) {
      if (perfil.ano && !ano.value) ano.value = perfil.ano;
      [["programa", perfil.programa], ["periodo", perfil.periodo]].forEach(function (par) {
        if (document.querySelector("input[name='" + par[0] + "']:checked")) return;
        var radio = document.querySelector("input[name='" + par[0] + "'][value='" + par[1] + "']");
        if (radio) radio.checked = true;
      });
    }

    function checarNome() {
      var texto = nome.value.trim().replace(/\s+/g, " ");
      var msg = texto.split(" ").length < 2 || texto.length < 5 ? "Enter your full name (first and last name)." : "";
      mostrarErro(nome, msg);
      return !msg;
    }
    function checarAno() {
      var msg = ano.value ? "" : "Choose your grade.";
      mostrarErro(ano, msg);
      return !msg;
    }
    function programaEscolhido() {
      if (PROGRAMA_UNICO) return PROGRAMA_UNICO;
      var marcado = document.querySelector("input[name='programa']:checked");
      porId("programa-erro").textContent = marcado ? "" : "Choose your program.";
      return marcado ? marcado.value : "";
    }
    function periodoEscolhido() {
      var marcado = document.querySelector("input[name='periodo']:checked");
      porId("periodo-erro").textContent = marcado ? "" : "Choose your shift.";
      return marcado ? marcado.value : "";
    }

    nome.addEventListener("blur", checarNome);
    ano.addEventListener("change", checarAno);
    document.querySelectorAll("input[name='programa']").forEach(function (radio) {
      radio.addEventListener("change", programaEscolhido);
    });
    document.querySelectorAll("input[name='periodo']").forEach(function (radio) {
      radio.addEventListener("change", periodoEscolhido);
    });

    form.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var okNome = checarNome();
      var programa = ehAluno ? programaEscolhido() : "-";
      var okAno = ehAluno ? checarAno() : true;
      var periodo = ehAluno ? periodoEscolhido() : "-";

      if (!okNome) return nome.focus();
      if (!programa) return document.querySelector("input[name='programa']").focus();
      if (!okAno) return ano.focus();
      if (!periodo) return document.querySelector("input[name='periodo']").focus();

      // Salva no perfil de quem está logado (as regras do banco só deixam alterar o próprio)
      var nomeLimpo = nome.value.trim().replace(/\s+/g, " ");
      var campos = ehAluno
        ? { nome: nomeLimpo, programa: programa, ano: ano.value, periodo: periodo }
        : { nome: nomeLimpo };
      var aviso = avisoDoFormulario(form);
      aviso.textContent = "";
      ocupado(form, true, "Saving...");
      try {
        var salvo = await obterCliente().from("perfis")
          .update(campos)
          .eq("id", conta.usuario.id)
          .select("id");
        if (salvo.error || !salvo.data || !salvo.data.length) {
          aviso.textContent = "Couldn't save. Please try again in a moment.";
          return;
        }
      } catch (erro) {
        aviso.textContent = traduzirErro(erro);
        return;
      } finally {
        ocupado(form, false);
      }

      if (!ehAluno) {
        // professor segue para a etapa dos dias na escola
        window.location.href = "professor-dias.html";
        return;
      }

      porId("sucesso-texto").textContent = "Welcome, " + primeiroNome(nomeLimpo) + "!";
      form.hidden = true;
      porId("sucesso").hidden = false;
      document.querySelector(".auth-lead").hidden = true;
      porId("titulo").hidden = true;
      porId("sucesso-titulo").focus();
    });
  }

  /* ---------- Página: professor, dias na escola ---------- */

  async function iniciarProfessorDias() {
    porId("form-dias").addEventListener("submit", function (e) { e.preventDefault(); });
    var botaoEnviar = porId("form-dias").querySelector("button[type=submit]");
    botaoEnviar.disabled = true; // liga de novo só no fim, quando tudo estiver pronto
    var ctx = await exigirProfessor();
    if (!ctx) return;

    // dias já escolhidos nesta visita; se não há, os que o professor salvou antes
    var diasMarcados = diasGuardados();
    if (!diasMarcados.length) {
      diasMarcados = (await horariosSalvos(ctx.usuario.id)).map(function (h) { return h.dia; });
    }

    var form = porId("form-dias");
    var erro = porId("dias-erro");
    var caixas = document.querySelectorAll("input[name='dia']");

    // ao voltar da etapa dos horários, os dias já escolhidos continuam marcados
    // (se a pessoa já clicou em algum dia enquanto a página carregava, o clique dela vale)
    var jaMarcou = Array.prototype.some.call(caixas, function (caixa) { return caixa.checked; });
    caixas.forEach(function (caixa) {
      if (!jaMarcou) caixa.checked = diasMarcados.indexOf(caixa.value) !== -1;
      caixa.addEventListener("change", function () {
        if (selecionados().length) erro.textContent = "";
      });
    });

    function selecionados() {
      return DIAS.filter(function (d) {
        return document.querySelector("input[name='dia'][value='" + d.id + "']").checked;
      }).map(function (d) { return d.id; });
    }

    form.addEventListener("submit", function (evento) {
      evento.preventDefault();
      var dias = selecionados();
      if (!dias.length) {
        erro.textContent = "Choose at least one day of the week.";
        caixas[0].focus();
        return;
      }
      guardarDias(dias);
      window.location.href = "professor-horarios.html";
    });

    botaoEnviar.disabled = false; // agora o clique já tem quem o atenda
  }

  /* ---------- Página: professor, horários na escola ---------- */

  async function iniciarProfessorHorarios() {
    var ctx = await exigirProfessor();
    if (!ctx) return;
    var salvos = await horariosSalvos(ctx.usuario.id);
    var diasEscolhidos = diasGuardados();
    if (!diasEscolhidos.length) {
      diasEscolhidos = salvos.map(function (h) { return h.dia; });
    }
    var dias = DIAS.filter(function (d) { return diasEscolhidos.indexOf(d.id) !== -1; });
    if (!dias.length) {
      // pulou a escolha dos dias: volta para ela
      window.location.replace("professor-dias.html");
      return;
    }

    var form = porId("form-horarios");
    var lista = porId("lista-horarios");
    var status = porId("status");

    // uma linha "das ... às ..." para cada dia escolhido
    function criarCampo(id, rotulo) {
      var campo = document.createElement("div");
      campo.className = "field";
      var label = document.createElement("label");
      label.setAttribute("for", id);
      label.textContent = rotulo;
      var controle = document.createElement("div");
      controle.className = "field__control";
      var input = document.createElement("input");
      input.type = "time";
      input.id = id;
      input.min = HORA_MIN;
      input.max = HORA_MAX;
      input.step = 900;
      input.required = true;
      controle.appendChild(input);
      campo.appendChild(label);
      campo.appendChild(controle);
      return campo;
    }

    dias.forEach(function (d) {
      var bloco = document.createElement("fieldset");
      bloco.className = "horario";
      bloco.dataset.dia = d.id;
      var legenda = document.createElement("legend");
      legenda.textContent = d.nome;
      var linha = document.createElement("div");
      linha.className = "horario__linha";
      linha.appendChild(criarCampo("ini-" + d.id, "From"));
      linha.appendChild(criarCampo("fim-" + d.id, "To"));
      var erro = document.createElement("p");
      erro.className = "field__error";
      erro.id = "erro-" + d.id;
      erro.setAttribute("role", "alert");
      bloco.appendChild(legenda);
      bloco.appendChild(linha);
      bloco.appendChild(erro);
      lista.appendChild(bloco);
    });

    function campos(id) {
      return { ini: porId("ini-" + id), fim: porId("fim-" + id), erro: porId("erro-" + id) };
    }

    // horários que o professor já tinha salvo aparecem preenchidos
    salvos.forEach(function (h) {
      if (!porId("ini-" + h.dia)) return;
      var c = campos(h.dia);
      c.ini.value = horaCurta(h.inicio);
      c.fim.value = horaCurta(h.fim);
    });

    // devolve a mensagem de erro de um dia, ou "" quando está certo
    function conferirDia(id) {
      var c = campos(id);
      var msg = "";
      if (!c.ini.value || !c.fim.value) msg = "Enter the start and end times.";
      else if (c.ini.value < HORA_MIN || c.fim.value > HORA_MAX || c.ini.value > HORA_MAX || c.fim.value < HORA_MIN)
        msg = "Use times between " + HORA_MIN + " and " + HORA_MAX + ".";
      else if (c.fim.value <= c.ini.value) msg = "The end time must be after the start time.";
      c.erro.textContent = msg;
      [c.ini, c.fim].forEach(function (input) {
        input.setAttribute("aria-invalid", msg ? "true" : "false");
        input.closest(".field__control").classList.toggle("is-invalid", Boolean(msg));
      });
      return msg;
    }

    dias.forEach(function (d) {
      var c = campos(d.id);
      [c.ini, c.fim].forEach(function (input) {
        input.addEventListener("change", function () {
          status.textContent = "";
          if (c.erro.textContent) conferirDia(d.id);
        });
      });
    });

    // copia o horário do primeiro dia para todos os outros
    porId("copiar").addEventListener("click", function () {
      var primeiro = campos(dias[0].id);
      if (!primeiro.ini.value || !primeiro.fim.value) {
        status.textContent = "Fill in the first day (" + dias[0].nome + ") to copy.";
        primeiro.ini.focus();
        return;
      }
      dias.forEach(function (d) {
        var c = campos(d.id);
        c.ini.value = primeiro.ini.value;
        c.fim.value = primeiro.fim.value;
        if (c.erro.textContent) conferirDia(d.id);
      });
      status.textContent = "Hours for " + dias[0].nome + " copied to all days.";
    });

    form.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      var primeiroErro = null;
      dias.forEach(function (d) {
        if (conferirDia(d.id) && !primeiroErro) primeiroErro = d.id;
      });
      if (primeiroErro) {
        var c = campos(primeiroErro);
        (c.ini.value ? c.fim : c.ini).focus();
        return;
      }

      // Salva os horários (um por dia) e apaga os dias que o professor tirou da lista
      var linhas = dias.map(function (d) {
        var c = campos(d.id);
        return { professor_id: ctx.usuario.id, dia: d.id, inicio: c.ini.value, fim: c.fim.value };
      });
      var aviso = avisoDoFormulario(form);
      aviso.textContent = "";
      ocupado(form, true, "Saving...");
      try {
        var cl = obterCliente();
        var gravou = await cl.from("horarios_professor").upsert(linhas, { onConflict: "professor_id,dia" });
        if (gravou.error) {
          aviso.textContent = "Couldn't save the hours. Please try again in a moment.";
          return;
        }
        var apagou = await cl.from("horarios_professor").delete()
          .eq("professor_id", ctx.usuario.id)
          .not("dia", "in", "(" + dias.map(function (d) { return d.id; }).join(",") + ")");
        if (apagou.error) {
          aviso.textContent = "Saved the hours, but couldn't remove the old days. Please try again.";
          return;
        }
      } catch (erro) {
        aviso.textContent = traduzirErro(erro);
        return;
      } finally {
        ocupado(form, false);
      }
      guardarDias([]);

      var resumo = porId("resumo");
      resumo.textContent = "";
      dias.forEach(function (d) {
        var c = campos(d.id);
        var item = document.createElement("li");
        var nomeDia = document.createElement("strong");
        nomeDia.textContent = d.nome;
        item.appendChild(nomeDia);
        item.appendChild(document.createTextNode(": from " + c.ini.value + " to " + c.fim.value));
        resumo.appendChild(item);
      });
      porId("sucesso-texto").textContent = "Welcome, " + primeiroNome(ctx.perfil.nome) + "!";
      form.hidden = true;
      porId("acoes-voltar").hidden = true;
      document.querySelector(".auth-lead").hidden = true;
      porId("titulo").hidden = true;
      porId("sucesso").hidden = false;
      porId("sucesso-titulo").focus();
    });
  }

  /* ---------- Página: log in ---------- */

  function iniciarLogin() {
    var form = porId("form-login");
    var email = porId("email");
    var senha = porId("senha");
    function checarEmail() {
      var r = validarEmail(email.value);
      mostrarErro(email, r.ok ? "" : r.mensagem);
      return r.ok;
    }
    function checarSenha() {
      // no login só pedimos que a senha seja digitada: quem confere é o servidor
      var msg = senha.value ? "" : "Enter your password.";
      mostrarErro(senha, msg);
      return !msg;
    }

    email.addEventListener("blur", checarEmail);
    senha.addEventListener("blur", checarSenha);
    [email, senha].forEach(function (campo) {
      campo.addEventListener("input", function () {
        avisoDoFormulario(form).textContent = "";
        if (campo.getAttribute("aria-invalid") === "true") {
          if (campo === email) checarEmail();
          else checarSenha();
        }
      });
    });
    ativarBotoesSenha();

    // Se a pessoa já está logada, NÃO mandamos para a página principal sozinhos (isso confundia: o login
    // aparecia e, 2 segundos depois, sumia). Mostramos o login já preenchido com a conta encontrada, com
    // fundo amarelo claro, e a pessoa escolhe: continuar nessa conta ou usar outra.
    // A senha de verdade nunca fica no navegador, então o campo mostra só bolinhas (de enfeite) e a
    // sessão que já existe é a que vale.
    var contaEncontrada = null;
    var botaoLogin = porId("botao-login");
    var botaoOutra = porId("outra-conta");
    var avisoConta = porId("aviso-conta");
    var leadLogin = porId("login-lead");
    var toggleSenha = document.querySelector(".toggle-senha[data-alvo='senha']");
    var BOLINHAS = "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022";

    function marcarContaEncontrada(ligado) {
      [email, senha].forEach(function (campo) {
        var caixa = campo.closest(".field__control");
        if (caixa) caixa.classList.toggle("is-reconhecida", ligado);
        campo.readOnly = ligado;
      });
    }

    function mostrarContaEncontrada(conta) {
      contaEncontrada = conta;
      var nome = conta.perfil.nome ? primeiroNome(conta.perfil.nome) : "";
      email.value = conta.usuario.email || conta.perfil.email || "";
      senha.type = "password";
      senha.value = BOLINHAS;
      mostrarErro(email, "");
      mostrarErro(senha, "");
      marcarContaEncontrada(true);
      if (toggleSenha) toggleSenha.hidden = true;
      leadLogin.hidden = true;
      avisoConta.textContent = "We found your account" + (nome ? ", " + nome : "") +
        ". Continue with it, or use another account.";
      avisoConta.hidden = false;
      botaoLogin.textContent = "Continue" + (nome ? " as " + nome : "");
      botaoOutra.hidden = false;
      botaoLogin.focus();
    }

    function usarOutraConta() {
      contaEncontrada = null;
      marcarContaEncontrada(false);
      email.value = "";
      senha.value = "";
      if (toggleSenha) toggleSenha.hidden = false;
      avisoConta.hidden = true;
      avisoConta.textContent = "";
      leadLogin.hidden = false;
      botaoLogin.textContent = "Log In";
      botaoOutra.hidden = true;
      avisoDoFormulario(form).textContent = "";
      email.focus();
    }
    botaoOutra.addEventListener("click", usarOutraConta);

    carregarConta().then(function (conta) {
      if (conta) mostrarContaEncontrada(conta);
    });

    form.addEventListener("submit", async function (evento) {
      evento.preventDefault();
      // conta que já estava aberta e a pessoa quis continuar: não pede a senha de novo
      if (contaEncontrada) {
        window.location.href = contaEncontrada.perfil.nome ? "home.html" : "informacoes.html";
        return;
      }
      var okEmail = checarEmail();
      var okSenha = checarSenha();
      if (!okEmail) return email.focus();
      if (!okSenha) return senha.focus();

      var c = obterCliente();
      var erroForm = avisoDoFormulario(form);
      erroForm.textContent = "";
      if (!c) {
        erroForm.textContent = "Couldn't load the server connection. Reload the page.";
        return;
      }

      ocupado(form, true, "Signing in...");
      try {
        var emailLimpo = email.value.trim().toLowerCase();
        var resposta = await c.auth.signInWithPassword({ email: emailLimpo, password: senha.value });
        if (resposta.error) {
          erroForm.textContent = traduzirErro(resposta.error);
          return;
        }
        var conta = await carregarConta();
        if (!conta) {
          erroForm.textContent = "Signed in, but couldn't find your profile. Please try again.";
          return;
        }
        // cadastro pela metade: continua de onde parou
        if (!conta.perfil.nome) {
          window.location.href = "informacoes.html";
          return;
        }
        window.location.href = "home.html";
        return; // não destrava o botão: a página vai mudar
      } catch (erro) {
        erroForm.textContent = traduzirErro(erro);
      } finally {
        ocupado(form, false);
      }
    });
  }

  /* ---------- Começar ---------- */

  var pagina = document.body.dataset.page;
  if (pagina === "cadastro") iniciarCadastro();
  else if (pagina === "informacoes") iniciarInformacoes();
  else if (pagina === "professor-dias") iniciarProfessorDias();
  else if (pagina === "professor-horarios") iniciarProfessorHorarios();
  else if (pagina === "login") iniciarLogin();
})();
