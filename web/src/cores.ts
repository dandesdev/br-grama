// Cor de cada parte do Estado (D77). Seis partes têm cor própria: o povo, os três Poderes, as funções
// essenciais à Justiça e os entes federativos; o que não é estatal e os objetos ficam neutros.
// A cor nunca vai sozinha: o nome está sempre ao lado. As classes p-* estão em estilo.css.
import type { Entidade } from "./dados.ts";

const CLASSE: Record<string, string> = {
  povo: "p-povo",
  legislativo: "p-legislativo",
  executivo: "p-executivo",
  judiciario: "p-judiciario",
  "funcoes-essenciais-a-justica": "p-funcoes",
  funcoes: "p-funcoes",
  ente: "p-entes",
  entes: "p-entes",
};

/** Classe de cor de um Poder (ou de uma região do organograma). */
export const classeDoPoder = (poder: string | null | undefined) => (poder && CLASSE[poder]) || "p-neutro";

/**
 * Poder de uma entidade: o do órgão; num cargo, o do órgão dele; sobe por quem o contém até achar.
 * Um ente federativo conta como "ente". Pessoas, normas e processos não têm Poder.
 */
export function poderDe(dados: { get(id: string): Entidade | undefined }, id: string): string | undefined {
  let e = dados.get(id);
  if (!e) return undefined;
  if (e.tipo === "ente") return "ente";
  if (e.tipo === "cargo") e = dados.get(e.orgao as string);
  else if (e.tipo !== "orgao") return undefined;
  const vistos = new Set<string>();
  for (; e && !vistos.has(e.id); e = e.contido_em ? dados.get(e.contido_em as string) : undefined) {
    vistos.add(e.id);
    if (e.poder) return e.poder as string;
  }
  return undefined;
}
