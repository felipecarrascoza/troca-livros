// Troca-Livros: consulta um ISBN em várias fontes e devolve os dados do livro já juntos.
//
// - Só quem está logado pode chamar. O portão do Supabase (verify_jwt) sozinho NÃO basta: ele aceita
//   a chave pública do site, que todo mundo vê. Por isso a função pergunta ao servidor de login se o
//   token é de uma pessoa de verdade (usuarioLogado).
// - Não grava nada no banco: quem grava é o site, depois que a pessoa confere os dados.
// - Fontes, UMA DE CADA VEZ, nesta ordem: BrasilAPI, Open Library, Google Books.
//   Depois de cada fonte a função confere se TODOS os dados estão preenchidos (título, autor,
//   editora, ano, páginas, capa e descrição). Se estiverem, para e devolve. Se faltar algum, pergunta à próxima
//   fonte e usa dela só o que ainda falta (o que já veio de uma fonte anterior não é trocado).
//   Um livro sem autor nunca fica "completo", então nesse caso as 3 fontes são consultadas.
// - Reserva para a CAPA: se nenhuma fonte trouxe capa, a função pergunta direto ao serviço de capas da
//   Open Library, pelo ISBN (covers.openlibrary.org). Só devolve o endereço se a imagem existe de verdade.
// - Para testes, a resposta traz também `etapas` (cada fonte consultada, o resultado e o tempo em ms) e
//   `origem` (qual fonte forneceu cada campo). O site só mostra isso para devs.
// - Chave do Google (opcional): guardar em segredo no Supabase com o nome GOOGLE_BOOKS_API_KEY.
//   Sem ela o Google Books ainda tenta, mas pode recusar por excesso de consultas.

// 4 s por fonte: as 3 em fila gastam no máximo ~12 s (o site espera até 15 s)
const TEMPO_MAXIMO_MS = 4000;
const USER_AGENT = "TrocaLivros/1.0 (projeto escolar)";

const CORS = {
  "Access-Control-Allow-Origin": "*", // quem protege é o login (JWT), não a origem
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Dados = {
  titulo: string | null;
  autores: string | null;
  editora: string | null;
  ano: number | null;
  paginas: number | null;
  capa: string | null;
  descricao: string | null;
  idioma: string | null; // pt, en, es, fr, de, it ou other (não entra na conta de "completo")
};

// Uma etapa da busca, para o quadro de testes dos devs
type Etapa = {
  fonte: string; // brasilapi | open-library | google-books | open-library-capa-isbn
  resultado: "achou" | "sem-novidade" | "sem-resultado" | "pulada";
  ms: number | null; // quanto tempo a consulta levou (null = não foi feita)
  campos: string[]; // campos que ESTA etapa forneceu
  motivo?: string; // só nas puladas
};

function responder(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

/* ---------- Login ---------- */

// Devolve o id da pessoa logada, ou null. A chave pública sozinha (sem pessoa) NÃO passa.
async function usuarioLogado(req: Request): Promise<string | null> {
  const m = (req.headers.get("Authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
  const url = Deno.env.get("SUPABASE_URL");
  const chave = Deno.env.get("SUPABASE_ANON_KEY") ?? req.headers.get("apikey");
  if (!m || !url || !chave) return null;
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), 5000);
  try {
    const r = await fetch(`${url}/auth/v1/user`, {
      signal: controle.signal,
      headers: { apikey: chave, Authorization: `Bearer ${m[1]}` },
    });
    if (!r.ok) return null;
    const u = await r.json();
    return typeof u?.id === "string" ? u.id : null;
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

/* ---------- ISBN ---------- */

function soNumeros(valor: unknown): string {
  return String(valor ?? "").replace(/[\s-]/g, "").toUpperCase();
}

function digitoIsbn13(doze: string): number {
  let soma = 0;
  for (let i = 0; i < 12; i++) soma += Number(doze[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (soma % 10)) % 10;
}

function isbn13Valido(s: string): boolean {
  return /^97[89]\d{10}$/.test(s) && digitoIsbn13(s) === Number(s[12]);
}

function isbn10Valido(s: string): boolean {
  if (!/^\d{9}[\dX]$/.test(s)) return false;
  let soma = 0;
  for (let i = 0; i < 10; i++) soma += (s[i] === "X" ? 10 : Number(s[i])) * (10 - i);
  return soma % 11 === 0;
}

// Devolve o ISBN-13 (converte o de 10 dígitos) ou null se não for válido
function paraIsbn13(valor: unknown): string | null {
  const s = soNumeros(valor);
  if (s.length === 13) return isbn13Valido(s) ? s : null;
  if (s.length === 10 && isbn10Valido(s)) {
    const base = "978" + s.slice(0, 9);
    return base + String(digitoIsbn13(base));
  }
  return null;
}

/* ---------- Limpeza dos dados (nunca confiar no que vem de fora) ---------- */

function texto(valor: unknown, max: number): string | null {
  if (typeof valor !== "string") return null;
  const t = valor.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

function lista(valores: unknown, max: number): string | null {
  if (!Array.isArray(valores)) return null;
  const itens = valores
    .map((v) => texto(typeof v === "string" ? v : (v as { name?: unknown })?.name, 120))
    .filter((v): v is string => Boolean(v));
  return itens.length ? itens.join(", ").slice(0, max) : null;
}

function inteiro(valor: unknown, min: number, max: number): number | null {
  const n = typeof valor === "number" ? valor : parseInt(String(valor ?? ""), 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

function anoDe(valor: unknown): number | null {
  const m = String(valor ?? "").match(/\b(1[4-9]\d{2}|20\d{2})\b/);
  return m ? inteiro(m[1], 1400, 2100) : null;
}

// A descrição vem de fora e pode trazer HTML (<p>, <br>, <b>...). Guardamos só TEXTO simples.
function descricaoLimpa(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const t = valor
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/p>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  return t.length >= 20 ? t.slice(0, 2000) : null; // frases minúsculas não ajudam
}

function capaHttps(valor: unknown): string | null {
  const t = texto(valor, 500);
  if (!t) return null;
  const https = t.replace(/^http:\/\//i, "https://");
  return /^https:\/\/[^\s]+$/.test(https) ? https : null;
}

/* ---------- Capa direto pelo ISBN (reserva) ---------- */

// ISBN-10 que corresponde a um ISBN-13 que começa com 978 (os de 979 não têm versão de 10 dígitos)
function isbn10De13(isbn13: string): string | null {
  if (!isbn13.startsWith("978")) return null;
  const nove = isbn13.slice(3, 12);
  let soma = 0;
  for (let i = 0; i < 9; i++) soma += Number(nove[i]) * (10 - i);
  const resto = (11 - (soma % 11)) % 11;
  return nove + (resto === 10 ? "X" : String(resto));
}

// Pergunta ao serviço de capas da Open Library, pelo ISBN-13 e depois pelo ISBN-10. Com
// "?default=false", capa que não existe dá erro 404 (em vez de uma imagem em branco), então
// só devolvemos o endereço se a imagem existe. O endereço guardado também leva "?default=false":
// se a capa sumir um dia, a tela esconde a imagem e mostra a capa genérica.
async function capaDaOpenLibrary(isbn13: string): Promise<string | null> {
  for (const isbn of [isbn13, isbn10De13(isbn13)]) {
    if (!isbn) continue;
    const url = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`;
    const controle = new AbortController();
    const relogio = setTimeout(() => controle.abort(), 2500);
    try {
      const r = await fetch(url, { signal: controle.signal, headers: { "User-Agent": USER_AGENT } });
      const tipo = r.headers.get("content-type") ?? "";
      r.body?.cancel(); // só queremos saber se a imagem existe, não baixá-la
      if (r.ok && tipo.startsWith("image/")) return url;
    } catch {
      // sem resposta: tenta o próximo
    } finally {
      clearTimeout(relogio);
    }
  }
  return null;
}

/* ---------- Fontes ---------- */

async function buscarJson(url: string): Promise<any | null> {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_MAXIMO_MS);
  try {
    const r = await fetch(url, {
      signal: controle.signal,
      headers: { "User-Agent": USER_AGENT, "Accept": "application/json" },
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  } finally {
    clearTimeout(relogio);
  }
}

async function brasilApi(isbn: string): Promise<Dados | null> {
  const d = await buscarJson(`https://brasilapi.com.br/api/isbn/v1/${isbn}`);
  if (!d || typeof d !== "object") return null;
  return {
    titulo: texto(d.title, 300),
    autores: lista(d.authors, 300),
    editora: texto(d.publisher, 200),
    ano: anoDe(d.year),
    paginas: inteiro(d.page_count, 1, 20000),
    capa: capaHttps(d.cover_url),
    descricao: descricaoLimpa(d.synopsis),
    idioma: null,
  };
}

async function openLibrary(isbn: string): Promise<Dados | null> {
  const r = await buscarJson(
    `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`,
  );
  const d = r?.[`ISBN:${isbn}`];
  if (!d) return null;
  return {
    titulo: texto(d.title, 300),
    autores: lista(d.authors, 300),
    editora: lista(d.publishers, 200),
    ano: anoDe(d.publish_date),
    paginas: inteiro(d.number_of_pages, 1, 20000),
    capa: capaHttps(d.cover?.large ?? d.cover?.medium ?? d.cover?.small),
    descricao: null, // a consulta por ISBN da Open Library quase nunca traz descrição
    idioma: null,
  };
}

// "pt-BR" -> "pt"; idioma fora da lista vira "other"; vazio vira null
const IDIOMAS = ["pt", "en", "es", "fr", "de", "it"];
function idiomaDe(valor: unknown): string | null {
  if (typeof valor !== "string") return null;
  const base = valor.trim().toLowerCase().split(/[-_]/)[0];
  if (!/^[a-z]{2,3}$/.test(base)) return null;
  return IDIOMAS.includes(base) ? base : "other";
}

// Estimativa pelo começo do ISBN-13 (grupo de registro): só usada se nenhuma fonte disse o idioma
function idiomaPeloIsbn(isbn13: string): string | null {
  const g = (prefixos: string[]) => prefixos.some((p) => isbn13.startsWith(p));
  if (g(["97885", "97865", "978972", "978989"])) return "pt";
  if (g(["97884"])) return "es";
  if (g(["97888", "97912"])) return "it";
  if (g(["9782", "97910"])) return "fr";
  if (g(["9783"])) return "de";
  if (g(["9780", "9781", "9798"])) return "en";
  return null;
}

async function googleBooks(isbn: string): Promise<Dados | null> {
  const chave = Deno.env.get("GOOGLE_BOOKS_API_KEY");
  const url = `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1` +
    (chave ? `&key=${encodeURIComponent(chave)}` : "");
  const r = await buscarJson(url);
  const v = r?.items?.[0]?.volumeInfo;
  if (!v) return null;
  return {
    titulo: texto(v.title, 300),
    autores: lista(v.authors, 300),
    editora: texto(v.publisher, 200),
    ano: anoDe(v.publishedDate),
    paginas: inteiro(v.pageCount, 1, 20000),
    capa: capaHttps(v.imageLinks?.thumbnail ?? v.imageLinks?.smallThumbnail),
    descricao: descricaoLimpa(v.description),
    idioma: idiomaDe(v.language),
  };
}

const FONTES: { nome: string; consultar: (isbn: string) => Promise<Dados | null> }[] = [
  { nome: "brasilapi", consultar: brasilApi },
  { nome: "open-library", consultar: openLibrary },
  { nome: "google-books", consultar: googleBooks },
];

/* ---------- Servidor ---------- */

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder({ ok: false, erro: "metodo_invalido" }, 405);
  if (!(await usuarioLogado(req))) return responder({ ok: false, erro: "login_necessario" }, 401);

  let corpo: { isbn?: unknown } = {};
  try {
    corpo = await req.json();
  } catch {
    return responder({ ok: false, erro: "pedido_invalido" }, 400);
  }

  const isbn13 = paraIsbn13(corpo?.isbn);
  if (!isbn13) return responder({ ok: false, erro: "isbn_invalido" }, 400);

  const inicio = Date.now();
  // Uma fonte de cada vez: só pergunta à próxima se ainda faltar alguma informação
  const CAMPOS: (keyof Dados)[] = ["titulo", "autores", "editora", "ano", "paginas", "capa", "descricao"];
  const completo = (d: Dados) => CAMPOS.every((campo) => d[campo] !== null);

  const juntos: Dados = { titulo: null, autores: null, editora: null, ano: null, paginas: null, capa: null, descricao: null, idioma: null };
  const fontesQueAchou: string[] = [];
  const fontesConsultadas: string[] = [];
  const etapas: Etapa[] = [];
  const origem: Record<string, string> = {}; // campo -> fonte que o forneceu
  for (const fonte of FONTES) {
    if (completo(juntos)) { // tudo preenchido: não precisa perguntar aos outros sites
      etapas.push({ fonte: fonte.nome, resultado: "pulada", ms: null, campos: [], motivo: "all details were already filled" });
      continue;
    }
    fontesConsultadas.push(fonte.nome);
    const t0 = Date.now();
    const d = await fonte.consultar(isbn13).catch(() => null);
    const ms = Date.now() - t0;
    if (!d || !d.titulo) { // sem título não consideramos que a fonte achou o livro
      etapas.push({ fonte: fonte.nome, resultado: "sem-resultado", ms, campos: [] });
      continue;
    }
    const deles: string[] = [];
    for (const campo of CAMPOS) {
      if (juntos[campo] === null && d[campo] !== null) {
        (juntos[campo] as unknown) = d[campo];
        origem[campo] = fonte.nome;
        deles.push(campo);
      }
    }
    if (juntos.idioma === null && d.idioma !== null) { // o idioma não conta para "completo", mas é guardado
      juntos.idioma = d.idioma;
      origem.idioma = fonte.nome;
    }
    if (deles.length) fontesQueAchou.push(fonte.nome);
    etapas.push({ fonte: fonte.nome, resultado: deles.length ? "achou" : "sem-novidade", ms, campos: deles });
  }

  // Reserva da capa: só se o livro foi achado, nenhuma fonte trouxe capa e ainda sobra tempo
  // (o site espera até 15 s pela resposta inteira)
  if (juntos.titulo !== null) {
    if (juntos.capa !== null) {
      etapas.push({ fonte: "open-library-capa-isbn", resultado: "pulada", ms: null, campos: [], motivo: "a source already had a cover" });
    } else if (Date.now() - inicio >= 9000) {
      etapas.push({ fonte: "open-library-capa-isbn", resultado: "pulada", ms: null, campos: [], motivo: "not enough time left" });
    } else {
      const t0 = Date.now();
      const capa = await capaDaOpenLibrary(isbn13);
      if (capa) {
        juntos.capa = capa;
        origem.capa = "open-library-capa-isbn";
      }
      etapas.push({ fonte: "open-library-capa-isbn", resultado: capa ? "achou" : "sem-resultado", ms: Date.now() - t0, campos: capa ? ["capa"] : [] });
    }
  }
  if (juntos.titulo !== null && juntos.idioma === null) {
    const estimado = idiomaPeloIsbn(isbn13);
    if (estimado) {
      juntos.idioma = estimado;
      origem.idioma = "isbn-prefix";
    }
  }
  const faltando = CAMPOS.filter((campo) => juntos[campo] === null);

  if (!fontesQueAchou.length) {
    return responder({ ok: true, isbn13, encontrado: false, dados: null, fontes: [], consultadas: fontesConsultadas, etapas, origem });
  }
  return responder({
    ok: true,
    isbn13,
    encontrado: true,
    dados: juntos,
    fontes: fontesQueAchou,
    consultadas: fontesConsultadas,
    completo: faltando.length === 0,
    faltando,
    etapas,
    origem,
  });
});
