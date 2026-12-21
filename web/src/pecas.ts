// Peças de página que as abas repetem (D80): o título da aba, com a explicação em letra pequena ao
// lado, e a seção em duas colunas (o nome e a nota à esquerda, o conteúdo à direita).
import { tarja, type Motivo } from "./motivos.ts";

export const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** O alto de uma aba: o título grande e, ao lado, o que a página mostra e de onde vem; embaixo, a tarja da aba. `titulo` e `nota` já são HTML. */
export const cabecalho = (motivo: Motivo, titulo: string, nota = "", classe = "") => `<header class="cabecalho${classe ? ` ${classe}` : ""}"><h2>${titulo}</h2>${nota ? `<p class="nota">${nota}</p>` : ""}${tarja(motivo)}</header>`;

/** Uma seção: o nome e a nota de leitura na coluna estreita, o conteúdo na larga. Tudo já em HTML. */
export const secao = (titulo: string, nota: string, corpo: string, classe = "") =>
  `<section class="secao-faixa${classe ? ` ${classe}` : ""}"><header class="secao-lado"><h3>${titulo}</h3>${nota ? `<p class="nota">${nota}</p>` : ""}</header><div class="secao-corpo">${corpo}</div></section>`;
