// Emblema de uma entidade (D80, D89): uma tira de peças gerada a partir do id dela. O mesmo id dá
// sempre o mesmo desenho; ids diferentes dão desenhos diferentes. É só um sinal para reconhecer a
// página de relance: não traz dado nenhum e não é símbolo oficial de órgão algum.
// As peças são as da geometria da Bandeira Nacional (motivos.ts), soltas e numa cor só.
// Sai como texto SVG, sem DOM, porque o build também desenha as páginas (scripts/paginas.ts).
import { arcos, disco, estrela, LOSANGO, losango, RAIO } from "./motivos.ts";

/** A casa é um quarto do quadro do losango: toda diagonal da tira tem a inclinação da bandeira. */
const [L, A] = [LOSANGO.l / 2, LOSANGO.a / 2];
/** Quanto o círculo cresce para ir de uma beirada à outra da tira; a faixa cresce com ele. */
const ALTURA = A / RAIO;

/** Peças de duas casas por duas. */
const GRANDES = [
  () => losango(L, A),
  // O losango em negativo: os quatro cantos.
  () => `<path d="M0 0H${L}L0 ${A}ZM${2 * L} 0V${A}L${L} 0ZM0 ${2 * A}V${A}L${L} ${2 * A}ZM${2 * L} ${2 * A}H${L}L${2 * L} ${A}Z"/>`,
  // O círculo com a faixa, na altura da tira.
  () => disco(L, A, ALTURA),
  () => arcos(2 * L, 2 * A, ALTURA),
];

/** Peças de uma casa. */
const PEQUENAS = [
  // Um quarto do losango.
  `<path d="M0 0H${L}L0 ${A}Z"/>`,
  `<path d="M0 0H${L}L0 ${A}Z"/>`,
  // Meio círculo.
  `<path d="M0 0H${L}A${L / 2} ${L / 2} 0 0 1 0 0Z"/>`,
  // Cheia.
  `<path d="M0 0H${L}V${A}H0Z"/>`,
  estrela(L / 2, A / 2 + 0.2, A / 2),
  // Vazia.
  ``,
];

/** Número de 32 bits a partir de um texto (FNV-1a). */
function semente(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * O emblema de um id, em `colunas` × `linhas` casas. Onde cabem duas por duas, pode entrar uma peça
 * grande; o resto se enche de peças pequenas, viradas para um dos quatro lados. A sequência de números
 * que sai do id escolhe a peça, o lado e um de dois tons. Onde a caixa tem outra proporção (a tira do
 * alto das páginas), o desenho enche a caixa e o que sobra fica de fora.
 */
export function emblema(id: string, colunas = 4, linhas = colunas): string {
  let s = semente(id) || 1;
  const prox = () => {
    // xorshift32
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s;
  };
  const cheia = Array.from({ length: linhas }, () => new Array<boolean>(colunas).fill(false));
  const pecas: string[] = [];
  let anterior = -1;
  for (let y = 0; y < linhas; y++)
    for (let x = 0; x < colunas; x++) {
      if (cheia[y][x]) continue;
      const r = prox();
      const tom = (r >>> 12) % 3 === 0 ? ` opacity=".45"` : "";
      const lugar = `translate(${+(x * L).toFixed(2)} ${+(y * A).toFixed(2)})`;
      if (x + 1 < colunas && y + 1 < linhas && !cheia[y][x + 1] && r % 5 < 2) {
        cheia[y][x + 1] = cheia[y + 1][x] = cheia[y + 1][x + 1] = true;
        // Duas grandes iguais seguidas viram outra coisa: passa à próxima.
        let g = (r >>> 8) % GRANDES.length;
        if (g === anterior) g = (g + 1) % GRANDES.length;
        anterior = g;
        pecas.push(`<g transform="${lugar}"${tom}>${GRANDES[g]()}</g>`);
        continue;
      }
      const desenho = PEQUENAS[(r >>> 8) % PEQUENAS.length];
      if (!desenho) continue;
      // Virar para os lados e de ponta-cabeça, menos a estrela, que fica sempre em pé.
      const vira = desenho === PEQUENAS[4] ? "" : `${(r >>> 16) & 1 ? ` translate(${L} 0) scale(-1 1)` : ""}${(r >>> 17) & 1 ? ` translate(0 ${A}) scale(1 -1)` : ""}`;
      pecas.push(`<g transform="${lugar}${vira}"${tom}>${desenho}</g>`);
    }
  return `<svg class="emblema" viewBox="0 0 ${+(colunas * L).toFixed(2)} ${+(linhas * A).toFixed(2)}" preserveAspectRatio="xMinYMin slice" aria-hidden="true" fill="currentColor">${pecas.join("")}</svg>`;
}
