/* ==========================================================
   Livros dos devs (dev-livros.html): planilha com TODOS os livros do catálogo e edição.
   - Quem decide é o BANCO: dev_livros() e dev_editar_livro() recusam (42501) quem não é dev.
   - Tudo vai para a tela com textContent (nunca innerHTML).
   - Se o livro foi cadastrado por outra pessoa, o banco cria um aviso para ela ao salvar.
   ========================================================== */
(function () {
  "use strict";

  var cfg = window.SUPABASE_CONFIG;
  var cliente = window.supabase && cfg ? window.supabase.createClient(cfg.url, cfg.chavePublica) : null;
  var GENEROS = window.TROCA_GENEROS;
  var IDIOMAS = window.TROCA_IDIOMAS;

  var livros = [];
  var atual = null;           // livro aberto no diálogo de edição
  var salvando = false;

  function porId(id) { return document.getElementById(id); }
  function mostrarSo(id) {
    ["carregando", "precisa-login", "sem-acesso", "erro-geral", "painel"].forEach(function (x) { porId(x).hidden = x !== id; });
  }
  function erroGeral(t) { porId("erro-geral").textContent = t; mostrarSo("erro-geral"); }
  function semAcento(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }

  function celula(tr, texto, classe) {
    var td = document.createElement("td");
    if (classe) td.className = classe;
    td.textContent = texto;
    tr.appendChild(td);
    return td;
  }

  function filtrados() {
    var q = semAcento(porId("busca").value).trim();
    var d = q.replace(/\D/g, "");
    if (!q) return livros;
    return livros.filter(function (l) {
      return semAcento(l.titulo).indexOf(q) !== -1 || semAcento(l.autores).indexOf(q) !== -1 ||
        (d.length >= 4 && l.isbn13.indexOf(d) !== -1);
    });
  }

  function desenhar() {
    var corpo = porId("corpo");
    var itens = filtrados();
    corpo.textContent = "";
    itens.forEach(function (l) {
      var tr = document.createElement("tr");
      tr.dataset.isbn = l.isbn13;
      celula(tr, l.titulo);
      celula(tr, l.autores || (l.sem_autor ? "(no author)" : "—"));
      var tdG = document.createElement("td");
      if (l.generos && l.generos.length) {
        l.generos.forEach(function (g) {
          var s = document.createElement("span");
          s.className = "livros__generos-tag";
          s.textContent = GENEROS.nome(g) || g;
          tdG.appendChild(s);
        });
      } else tdG.textContent = "—";
      tr.appendChild(tdG);
      celula(tr, l.idioma ? (IDIOMAS.nome(l.idioma) || l.idioma) : "—");
      celula(tr, l.paginas == null ? "—" : String(l.paginas), "num");
      celula(tr, String(l.exemplares), "num");
      var tdA = document.createElement("td");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "dev__botao dev__botao--leve";
      b.textContent = "Edit";
      b.setAttribute("aria-label", "Edit " + l.titulo);
      b.addEventListener("click", function () { abrirEdicao(l, b); });
      tdA.appendChild(b);
      tr.appendChild(tdA);
      corpo.appendChild(tr);
    });
    porId("vazio").hidden = itens.length > 0;
    porId("resumo").textContent = itens.length === livros.length
      ? livros.length + (livros.length === 1 ? " book" : " books")
      : itens.length + " of " + livros.length + " books";
  }

  /* ---------- Edição ---------- */
  var dialogo = porId("dialogo-editar");
  var origem = null;

  function montarOpcoes() {
    var sel = porId("e-idioma");
    IDIOMAS.lista.forEach(function (i) {
      var o = document.createElement("option");
      o.value = i.id; o.textContent = i.nome; sel.appendChild(o);
    });
    var caixa = porId("e-generos");
    GENEROS.lista.forEach(function (g) {
      var lab = document.createElement("label");
      lab.className = "livros__chip";
      var inp = document.createElement("input");
      inp.type = "checkbox"; inp.value = g.id; inp.name = "e-genero";
      inp.addEventListener("change", function () {
        var marcados = caixa.querySelectorAll("input:checked");
        if (marcados.length > 2) inp.checked = false;
      });
      lab.appendChild(inp);
      lab.appendChild(document.createTextNode(g.nome));
      caixa.appendChild(lab);
    });
  }

  function abrirEdicao(l, botao) {
    atual = l; origem = botao;
    porId("editar-isbn").textContent = "ISBN " + l.isbn13;
    porId("e-titulo").value = l.titulo || "";
    porId("e-autores").value = l.autores || "";
    porId("e-editora").value = l.editora || "";
    porId("e-ano").value = l.ano == null ? "" : l.ano;
    porId("e-paginas").value = l.paginas == null ? "" : l.paginas;
    porId("e-idioma").value = l.idioma || "";
    porId("e-capa").value = l.capa_url || "";
    porId("e-descricao").value = l.descricao || "";
    Array.prototype.forEach.call(porId("e-generos").querySelectorAll("input"), function (i) {
      i.checked = (l.generos || []).indexOf(i.value) !== -1;
    });
    porId("editar-erro").hidden = true;
    dialogo.showModal();
    porId("e-titulo").focus();
  }

  function fecharEdicao() {
    if (dialogo.open) dialogo.close();
    if (origem) origem.focus();
  }

  function numeroOuVazio(txt, min, max, nome) {
    txt = txt.trim();
    if (txt === "") return "";
    if (!/^\d+$/.test(txt) || +txt < min || +txt > max) throw new Error(nome + " must be a number from " + min + " to " + max + ".");
    return txt;
  }

  async function salvar(ev) {
    ev.preventDefault();
    if (salvando || !atual) return;
    var erro = porId("editar-erro");
    erro.hidden = true;
    var dados;
    try {
      var titulo = porId("e-titulo").value.trim();
      if (!titulo) throw new Error("The title can't be empty.");
      var generos = Array.prototype.map.call(porId("e-generos").querySelectorAll("input:checked"), function (i) { return i.value; });
      var capa = porId("e-capa").value.trim();
      if (capa && !/^https?:\/\//i.test(capa)) throw new Error("The cover address must start with http:// or https://.");
      dados = {
        titulo: titulo,
        autores: porId("e-autores").value,
        editora: porId("e-editora").value,
        ano: numeroOuVazio(porId("e-ano").value, 1400, 2100, "Year"),
        paginas: numeroOuVazio(porId("e-paginas").value, 1, 20000, "Pages"),
        idioma: porId("e-idioma").value,
        generos: generos,
        capa_url: capa,
        descricao: porId("e-descricao").value
      };
    } catch (e) { erro.textContent = e.message; erro.hidden = false; return; }

    salvando = true;
    porId("editar-salvar").disabled = true;
    try {
      var r = await cliente.rpc("dev_editar_livro", { p_isbn: atual.isbn13, p_dados: dados });
      if (r.error) throw r.error;
      var res = r.data || {};
      var nome = atual.titulo;
      var isbn = atual.isbn13;
      if (dialogo.open) dialogo.close();
      await carregar(true);
      // a tabela foi refeita: o botão antigo não existe mais, então o foco volta ao Edit da mesma linha
      var linha = porId("corpo").querySelector('tr[data-isbn="' + isbn + '"] button');
      if (linha) linha.focus();
      var av = porId("aviso-salvo");
      av.textContent = (res.mudou && res.mudou.length ? "Saved “" + dados.titulo + "”." : "Nothing changed in “" + nome + "”.") +
        (res.avisou ? " The person who registered it was notified." : "");
      av.hidden = false;
    } catch (e) {
      erro.textContent = e && e.code === "22P02" ? "Check the numbers and try again." : "Couldn't save. Check your connection and try again.";
      erro.hidden = false;
    } finally {
      salvando = false;
      porId("editar-salvar").disabled = false;
    }
  }

  /* ---------- Carregar ---------- */
  async function carregar(silencioso) {
    var r = await cliente.rpc("dev_livros");
    if (r.error) {
      if (r.error.code === "42501") { mostrarSo("sem-acesso"); return; }
      if (!silencioso) erroGeral("Couldn't load the books. Check your connection and reload."); return;
    }
    livros = r.data || [];
    mostrarSo("painel");
    desenhar();
  }

  async function iniciar() {
    if (!cliente) { erroGeral("The site isn't configured."); return; }
    montarOpcoes();
    var s = await cliente.auth.getSession();
    if (!s.data || !s.data.session) { mostrarSo("precisa-login"); return; }
    porId("busca").addEventListener("input", desenhar);
    porId("form-editar").addEventListener("submit", salvar);
    porId("editar-fechar").addEventListener("click", fecharEdicao);
    porId("editar-cancelar").addEventListener("click", fecharEdicao);
    dialogo.addEventListener("cancel", function (e) { e.preventDefault(); fecharEdicao(); });
    dialogo.addEventListener("click", function (e) { if (e.target === dialogo) fecharEdicao(); });
    await carregar(false);
  }

  iniciar();
})();
