// Idioma da interface (D27, D66, D91). O português do Brasil ("br") é o texto original; o inglês ("en")
// vem das sobreposições em i18n/en/, que o build junta em web/public/dados/en.json.
//
// Só vão ao ar os idiomas da lista "idiomas" de br-grama.config.json; pedido de outro idioma cai no português.
// Escolha do idioma: ?lang=en ou ?lang=br na URL > escolha guardada no navegador > português.
// t(textoEmPortugues, { variavel }) devolve a tradução de interface.json, ou o próprio texto
// quando não há tradução (ou quando o idioma é o português). Variáveis vão entre chaves: {nome}.
// As chamadas de t precisam de texto literal entre aspas duplas: scripts/i18n-chaves.ts procura essas chamadas
// e lista as chaves que faltam em i18n/en/interface.json.

import config from "../../br-grama.config.json";

export type Idioma = "br" | "en";

/** Idiomas no ar (D91). Com um só, o botão de troca não aparece. */
export const IDIOMAS = config.idiomas as Idioma[];

interface Termo { nome?: string; definicao?: string }

export interface PacoteIdioma {
  interface: Record<string, string>;
  vocabularios: {
    relacoes?: Record<string, Termo>;
    tipos_orgao?: Record<string, Termo>;
    gerais?: Record<string, Record<string, Termo>>;
  };
  entidades: Record<string, { nome?: string; resumo?: string; etapas?: Record<string, string> }>;
}

const CHAVE_GUARDADA = "br-grama:idioma";
const ehIdioma = (x: unknown): x is Idioma => (IDIOMAS as unknown[]).includes(x);

function escolherIdioma(): Idioma {
  const daUrl = new URLSearchParams(location.search).get("lang");
  if (ehIdioma(daUrl)) return daUrl;
  try {
    const guardado = localStorage.getItem(CHAVE_GUARDADA);
    if (ehIdioma(guardado)) return guardado;
  } catch {
    // Navegador sem armazenamento (janela privada, bloqueio): fica o português.
  }
  return "br";
}

/**
 * Textos da interface e vocabulários em inglês (en-interface.json, pequeno: as traduções das entidades
 * vêm no núcleo e nos arquivos de página, D70). index.html já começa o pedido antes do JavaScript chegar.
 */
async function carregarPacote(pedido: Idioma): Promise<PacoteIdioma | null> {
  if (pedido === "br") return null;
  const url = `./dados/${pedido}-interface.json`;
  const antecipados = (globalThis as { brGramaPedidos?: Record<string, Promise<Response>> }).brGramaPedidos ?? {};
  try {
    const resp = await (antecipados[url] ?? fetch(url, { cache: "no-cache" }));
    delete antecipados[url];
    return resp.ok ? ((await resp.json()) as PacoteIdioma) : null;
  } catch {
    return null;
  }
}

/**
 * Traduções do idioma escolhido; null em português. Se o arquivo não carregar, o site fica todo em português.
 * Fora do navegador (o build grava as páginas em Node, D70), o pacote vem pronto em globalThis.brGramaPacote.
 */
const injetado = (globalThis as { brGramaPacote?: PacoteIdioma | null }).brGramaPacote;
export const pacote = injetado !== undefined ? injetado : await carregarPacote(escolherIdioma());
export const idioma: Idioma = pacote ? "en" : "br";
export const emIngles = idioma === "en";
/** Localidade para números e datas. */
export const LOCALE = emIngles ? "en-GB" : "pt-BR";
if (emIngles && typeof document !== "undefined") document.documentElement.lang = "en";

export function t(texto: string, variaveis?: Record<string, string | number>): string {
  const traduzido = pacote?.interface?.[texto] || texto;
  if (!variaveis) return traduzido;
  return traduzido.replace(/\{(\w+)\}/g, (marca, nome: string) => (nome in variaveis ? String(variaveis[nome]) : marca));
}

/** Guarda o outro idioma e recarrega a página com ?lang=. */
export function trocarIdioma() {
  const novo: Idioma = idioma === "en" ? "br" : "en";
  try {
    localStorage.setItem(CHAVE_GUARDADA, novo);
  } catch {
    // A URL basta para esta visita.
  }
  const url = new URL(location.href);
  url.searchParams.set("lang", novo);
  location.assign(url.toString());
}

/** Traduz os textos fixos de index.html: [data-t] troca o texto do elemento; [data-t-attr="title aria-label"] troca esses atributos. */
export function traduzirHtml(raiz: ParentNode = document) {
  if (!pacote) return;
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-t]")) el.textContent = t((el.textContent ?? "").trim());
  for (const el of raiz.querySelectorAll<HTMLElement>("[data-t-attr]")) {
    for (const atributo of el.dataset.tAttr!.split(" ")) {
      const valor = el.getAttribute(atributo);
      if (valor) el.setAttribute(atributo, t(valor));
    }
  }
}
