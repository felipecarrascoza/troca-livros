// Troca-Livros: traduz a descrição de um livro para o idioma de quem está usando o site.
//
// - Só quem está logado pode chamar (o portão verify_jwt aceita a chave pública do site, então a função
//   também confere o login de verdade: usuarioLogado).
// - Recebe { texto, para } e devolve o texto traduzido. NÃO grava nada que seja de uma pessoa: só guarda,
//   no cache (tabela traducoes_descricao), o texto traduzido de cada descrição, para cada uma ser
//   traduzida uma vez só.
// - Antes de traduzir descobre o idioma do texto (contando palavras comuns). Se já está no idioma da pessoa,
//   devolve "traduzido: false" e não gasta tradução.
// - Serviço de tradução: MyMemory (gratuito, sem chave). Limite do serviço: cerca de 5000 caracteres por dia
//   por endereço de internet e 500 por pedido, por isso o texto é cortado em pedaços e o cache importa.
//   Quando o limite do dia acaba, a função responde erro "limite" e o site mostra o texto original.
// - O texto que volta é só TEXTO (o site o coloca na tela como texto, nunca como HTML).

const USER_AGENT = "TrocaLivros/1.0 (projeto escolar)";
const MAX_TEXTO = 2000;       // tamanho máximo da descrição
const MAX_PEDACO = 450;       // o MyMemory aceita 500 por pedido
const MAX_PEDACOS = 6;
const TEMPO_POR_PEDIDO_MS = 5000;

const CORS = {
  "Access-Control-Allow-Origin": "*", // quem protege é o login (JWT), não a origem
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Idiomas de destino aceitos (código de 2 letras). "pt" vira pt-BR no serviço de tradução.
const IDIOMAS = new Set([
  "pt", "en", "es", "fr", "it", "de", "nl", "pl", "ru", "uk", "tr", "ar", "he", "hi", "ja", "ko", "zh",
  "sv", "da", "fi", "cs", "el", "ro", "hu", "id", "vi", "th",
]);
const CODIGO_NO_SERVICO: Record<string, string> = { pt: "pt-BR", zh: "zh-CN" };

function responder(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

/* ---------- Login ---------- */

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

/* ---------- Descobrir o idioma do texto ---------- */

const PALAVRAS: Record<string, string[]> = {
  pt: "o a os as um uma de do da dos das em no na nos nas que e é com para por não uma mais como mas se foi ao à seu sua são ser tem há também sobre entre quando muito já só seus suas este esta isso ele ela eles elas".split(" "),
  en: "the of and to in is that it was for on are as with his they be at one have this from or had by not but what all were when we there can an your which their said if do will each about how up out them then she many some so these would other into has more her two like him see time could no make than first been its who now people my made over did down only way find use may water long little very after words called just where most know".split(" "),
  es: "el la los las un una de del en y que es por con para no se su al lo como más pero sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno les ni contra otros ese eso ante ellos e esto mí antes algunos qué unos yo otro otras otra él tanto esa estos mucho quienes nada muchos cual poco ella estar estas algunas algo nosotros".split(" "),
  fr: "le la les un une des du de et en est que qui dans pour pas sur au avec ce il elle ne se son sa ses plus par mais ou où comme nous vous ils elles être avoir fait tout cette aux ont sont leur leurs très aussi bien peut entre sans sous même ces cet ainsi".split(" "),
  it: "il lo la i gli le un una di del della dei delle e è che in per con non si su al come più ma sono ha anche suo sua suoi loro questo questa essere era fra tra molto già solo dopo prima quando dove perché".split(" "),
  de: "der die das den dem des ein eine einer einem und ist nicht zu in mit von für auf es sich auch als an im dass aber wie bei oder nach aus wird sind nur noch wenn dann über durch hat haben war sein ihr ihre sehr diese dieser".split(" "),
};
const CONJUNTOS = Object.fromEntries(Object.entries(PALAVRAS).map(([k, v]) => [k, new Set(v)]));

// Devolve "pt", "en"... ou null se não der para ter certeza (texto curto, misturado ou de outro idioma)
function detectarIdioma(texto: string): string | null {
  const palavras = texto.toLowerCase().match(/[\p{L}]+/gu) ?? [];
  if (palavras.length < 6) return null;
  const pontos: Record<string, number> = {};
  for (const [lang, conjunto] of Object.entries(CONJUNTOS)) {
    pontos[lang] = palavras.reduce((n, p) => n + (conjunto.has(p) ? 1 : 0), 0);
  }
  const ordenado = Object.entries(pontos).sort((a, b) => b[1] - a[1]);
  const [melhor, segundo] = [ordenado[0], ordenado[1]];
  const minimo = Math.max(3, Math.round(palavras.length * 0.12));
  if (melhor[1] >= minimo && melhor[1] >= segundo[1] * 1.4) return melhor[0];
  return null;
}

/* ---------- Pedaços ---------- */

// Corta o texto em pedaços de até MAX_PEDACO caracteres, de preferência no fim das frases
function cortarEmPedacos(texto: string): string[] {
  const frases = texto.split(/(?<=[.!?…])\s+/);
  const pedacos: string[] = [];
  let atual = "";
  const empurrar = () => { if (atual) { pedacos.push(atual); atual = ""; } };
  for (let frase of frases) {
    while (frase.length > MAX_PEDACO) { // frase gigante: corta no último espaço que couber
      let corte = frase.lastIndexOf(" ", MAX_PEDACO);
      if (corte < MAX_PEDACO / 2) corte = MAX_PEDACO;
      empurrar();
      pedacos.push(frase.slice(0, corte).trim());
      frase = frase.slice(corte).trim();
    }
    if (!frase) continue;
    if (atual && atual.length + 1 + frase.length > MAX_PEDACO) empurrar();
    atual = atual ? atual + " " + frase : frase;
  }
  empurrar();
  return pedacos.filter(Boolean);
}

/* ---------- Serviço de tradução (MyMemory) ---------- */

class ErroDeTraducao extends Error {
  constructor(public codigo: "limite" | "falha") { super(codigo); }
}

async function traduzirPedaco(pedaco: string, de: string | null, para: string): Promise<string> {
  const origem = de ? (CODIGO_NO_SERVICO[de] ?? de) : "Autodetect";
  const destino = CODIGO_NO_SERVICO[para] ?? para;
  const url = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(pedaco) +
    "&langpair=" + encodeURIComponent(origem + "|" + destino);
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), TEMPO_POR_PEDIDO_MS);
  try {
    const r = await fetch(url, { signal: controle.signal, headers: { "User-Agent": USER_AGENT, "Accept": "application/json" } });
    if (r.status === 429) throw new ErroDeTraducao("limite");
    if (!r.ok) throw new ErroDeTraducao("falha");
    const j = await r.json();
    const texto = j?.responseData?.translatedText;
    const status = Number(j?.responseStatus);
    if (j?.quotaFinished === true || status === 429 || (typeof texto === "string" && /^MYMEMORY WARNING/i.test(texto))) {
      throw new ErroDeTraducao("limite");
    }
    if (status !== 200 || typeof texto !== "string" || !texto.trim()) throw new ErroDeTraducao("falha");
    return texto;
  } catch (e) {
    if (e instanceof ErroDeTraducao) throw e;
    throw new ErroDeTraducao("falha"); // sem resposta no tempo, erro de rede...
  } finally {
    clearTimeout(relogio);
  }
}

// O serviço devolve texto com entidades (&quot; &#39;...) e as vezes sinais de controle: limpamos
function limparTraducao(t: string): string {
  return t
    .replace(/&quot;/gi, '"').replace(/&#0?39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&")
    .replace(/<[^>]*>/g, "")
    // deno-lint-ignore no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------- Cache (tabela traducoes_descricao, só com a chave de serviço) ---------- */

async function resumoDoTexto(texto: string): Promise<string> {
  const bytes = new TextEncoder().encode(texto);
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function cabecalhosDoBanco(): { url: string; headers: Record<string, string> } | null {
  const url = Deno.env.get("SUPABASE_URL");
  const chave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !chave) return null;
  return { url, headers: { apikey: chave, Authorization: `Bearer ${chave}`, "Content-Type": "application/json" } };
}

async function lerDoCache(hash: string, idioma: string): Promise<string | null> {
  const b = cabecalhosDoBanco();
  if (!b) return null;
  try {
    const r = await fetch(
      `${b.url}/rest/v1/traducoes_descricao?select=texto&hash_texto=eq.${hash}&idioma=eq.${idioma}&limit=1`,
      { headers: b.headers, signal: AbortSignal.timeout(4000) },
    );
    if (!r.ok) return null;
    const linhas = await r.json();
    return Array.isArray(linhas) && typeof linhas[0]?.texto === "string" ? linhas[0].texto : null;
  } catch {
    return null;
  }
}

async function guardarNoCache(hash: string, idioma: string, origem: string | null, texto: string): Promise<void> {
  const b = cabecalhosDoBanco();
  if (!b) return;
  try {
    await fetch(`${b.url}/rest/v1/traducoes_descricao?on_conflict=hash_texto,idioma`, {
      method: "POST",
      headers: { ...b.headers, Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({ hash_texto: hash, idioma, idioma_origem: origem, texto: texto.slice(0, 4000), motor: "mymemory" }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // o cache é só um extra: se falhar, a tradução continua valendo
  }
}

/* ---------- Servidor ---------- */

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return responder({ ok: false, erro: "metodo_invalido" }, 405);
  if (!(await usuarioLogado(req))) return responder({ ok: false, erro: "login_necessario" }, 401);

  let corpo: { texto?: unknown; para?: unknown } = {};
  try {
    corpo = await req.json();
  } catch {
    return responder({ ok: false, erro: "pedido_invalido" }, 400);
  }

  const para = String(corpo?.para ?? "").toLowerCase().slice(0, 2);
  if (!IDIOMAS.has(para)) return responder({ ok: false, erro: "idioma_invalido" }, 400);
  const texto = typeof corpo?.texto === "string" ? corpo.texto.replace(/\s+/g, " ").trim() : "";
  if (texto.length < 20 || texto.length > MAX_TEXTO) return responder({ ok: false, erro: "texto_invalido" }, 400);

  const de = detectarIdioma(texto);
  if (de === para) return responder({ ok: true, traduzido: false, motivo: "mesmo_idioma", de, para });

  const hash = await resumoDoTexto(texto);
  const guardado = await lerDoCache(hash, para);
  if (guardado) return responder({ ok: true, traduzido: true, texto: guardado, de, para, cache: true });

  const pedacos = cortarEmPedacos(texto);
  if (!pedacos.length || pedacos.length > MAX_PEDACOS) return responder({ ok: false, erro: "texto_invalido" }, 400);

  try {
    const partes: string[] = [];
    for (const pedaco of pedacos) partes.push(limparTraducao(await traduzirPedaco(pedaco, de, para)));
    const traduzido = partes.join(" ").slice(0, 4000);
    if (!traduzido) return responder({ ok: false, erro: "falha" });
    await guardarNoCache(hash, para, de, traduzido);
    return responder({ ok: true, traduzido: true, texto: traduzido, de, para, cache: false });
  } catch (e) {
    return responder({ ok: false, erro: e instanceof ErroDeTraducao ? e.codigo : "falha" });
  }
});
