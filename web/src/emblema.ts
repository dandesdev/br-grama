// Emblema de uma entidade (D80): um painel de ladrilhos gerado a partir do id dela. O mesmo id dá
// sempre o mesmo desenho; ids diferentes dão desenhos diferentes. É só um sinal para reconhecer a
// página de relance: não traz dado nenhum e não é símbolo oficial de órgão algum.
// Sai como texto SVG, sem DOM, porque o build também desenha as páginas (scripts/paginas.ts).

/** Um ladrilho de lado 10, com o canto em (0,0). Todos usam a cor do texto (currentColor). */
const LADRILHOS = [
  // Quarto de círculo num canto.
  `<path d="M0 0H10A10 10 0 0 1 0 10Z"/>`,
  // Meio ladrilho, em triângulo.
  `<path d="M0 0H10L0 10Z"/>`,
  // Meio ladrilho, em faixa.
  `<path d="M0 0H10V5H0Z"/>`,
  // Arco: o quarto de círculo vazado.
  `<path d="M0 0H10A10 10 0 0 1 0 10V5A5 5 0 0 0 5 0Z"/>`,
  // Cheio.
  `<path d="M0 0H10V10H0Z"/>`,
  // Círculo.
  `<circle cx="5" cy="5" r="5"/>`,
  // Vazio.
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
 * O emblema de um id, em `colunas` × `linhas` ladrilhos. Cada ladrilho escolhe um desenho, uma das
 * quatro rotações e um de dois tons, pela sequência de números que sai do id. Onde a caixa tem outra
 * proporção (a tira do alto das páginas), o desenho enche a caixa e o que sobra fica de fora.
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
  const pecas: string[] = [];
  for (let y = 0; y < linhas; y++)
    for (let x = 0; x < colunas; x++) {
      const r = prox();
      const desenho = LADRILHOS[r % LADRILHOS.length];
      if (!desenho) continue;
      const giro = ((r >>> 8) % 4) * 90;
      const tom = (r >>> 12) % 3 === 0 ? ` opacity=".45"` : "";
      pecas.push(`<g transform="translate(${x * 10} ${y * 10}) rotate(${giro} 5 5)"${tom}>${desenho}</g>`);
    }
  return `<svg class="emblema" viewBox="0 0 ${colunas * 10} ${linhas * 10}" preserveAspectRatio="xMinYMin slice" aria-hidden="true" fill="currentColor">${pecas.join("")}</svg>`;
}
