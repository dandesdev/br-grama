// O sinal de cada nível da federação (D92): três losangos empilhados, como os andares da cena do Início,
// com o do nível cheio (de cima para baixo: União, estados, municípios). Onde a cor já diz o Poder
// (organograma, Dinheiro da União), o nível se diz por este sinal, e não por outra cor.
export type SinalDeNivel = "tudo" | "uniao" | "estados" | "municipios" | "nacional";

const ANDAR: Partial<Record<SinalDeNivel, number>> = { uniao: 0, estados: 1, municipios: 2 };
const losango = (y: number, cheio: boolean) => `<path d="M1 ${y}L10 ${y - 2.6}L19 ${y}L10 ${y + 2.6}Z"${cheio ? ' fill="currentColor"' : ""}/>`;

export function sinalDoNivel(nivel: SinalDeNivel): string {
  // O nacional fica acima da divisão em níveis: um losango só, do tamanho dos três juntos.
  const corpo = nivel === "nacional" ? `<path d="M1 9L10 1.4L19 9L10 16.6Z" fill="currentColor"/>` : [0, 1, 2].map((i) => losango(3.4 + 5.6 * i, nivel === "tudo" || ANDAR[nivel] === i)).join("");
  return `<svg class="sinal-nivel" viewBox="0 0 20 18" width="20" height="18" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">${corpo}</svg>`;
}
