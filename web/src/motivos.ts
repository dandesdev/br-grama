// Motivos do site (D89): as peças da Bandeira Nacional, separadas, nas proporções do art. 5º da Lei
// 5.700/1971. A lei divide a largura da bandeira em 14 partes; cada uma é um módulo (M), e todas as
// medidas daqui estão em módulos. As peças nunca se encaixam na ordem da bandeira (o círculo não vai
// dentro do losango) nem levam as cores dela juntas: isto não é a bandeira nem uma versão dela.
// Sai tudo como texto SVG, sem DOM, porque o build também desenha as páginas (scripts/paginas.ts).

/** O losango: a bandeira tem 20M × 14M, e os vértices ficam a 1,7M do quadro (art. 5º, I a III). */
export const LOSANGO = { l: 20 - 2 * 1.7, a: 14 - 2 * 1.7 };
/** O raio do círculo (art. 5º, IV). */
export const RAIO = 3.5;
/** O centro dos arcos da faixa, visto do centro do círculo: 2M à esquerda, na base do quadro (art. 5º, V). */
const ARCOS = { x: -2, y: 7 };
/** Os raios dos dois arcos (art. 5º, VI). A faixa tem 0,5M (art. 5º, VII). */
const [R1, R2] = [8, 8.5];
/** Os diâmetros das cinco grandezas de estrela (art. 5º, IX). A lei dá 0,14M para "um sétimo". */
const GRANDEZAS = [0.3, 0.25, 0.2, 0.14, 0.1];

const n = (x: number) => String(Math.round(x * 100) / 100);

/** Losango de centro (x, y), em tamanho natural vezes `e`. */
export const losango = (x: number, y: number, e = 1) => {
  const [l, a] = [(LOSANGO.l * e) / 2, (LOSANGO.a * e) / 2];
  return `<path d="M${n(x - l)} ${n(y)}L${n(x)} ${n(y - a)}L${n(x + l)} ${n(y)}L${n(x)} ${n(y + a)}Z"/>`;
};

/** Estrela de cinco pontas inscrita num círculo de raio r. */
export const estrela = (x: number, y: number, r: number) => {
  const p: string[] = [];
  for (let i = 0; i < 10; i++) {
    const [ang, raio] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? r * 0.382 : r];
    p.push(`${n(x + raio * Math.cos(ang))} ${n(y + raio * Math.sin(ang))}`);
  }
  return `<path d="M${p.join("L")}Z"/>`;
};

/** Onde o círculo da bandeira cruza o arco de raio R: o ponto da esquerda e o da direita. */
function cruzamentos(R: number) {
  const d = Math.hypot(ARCOS.x, ARCOS.y);
  const k = (RAIO * RAIO - R * R + d * d) / (2 * d);
  const h = Math.sqrt(RAIO * RAIO - k * k);
  const [ux, uy] = [ARCOS.x / d, ARCOS.y / d];
  const pts = [1, -1].map((s) => ({ x: k * ux - s * h * uy, y: k * uy + s * h * ux }));
  return pts.sort((a, b) => a.x - b.x);
}

/** O círculo com a faixa em branco: dois pedaços, acima e abaixo dela. Centro (x, y), vezes `e`. */
export const disco = (x: number, y: number, e = 1) => {
  const p = (q: { x: number; y: number }) => `${n(x + q.x * e)} ${n(y + q.y * e)}`;
  const [ce, cd] = cruzamentos(R2);
  const [be, bd] = cruzamentos(R1);
  const [r, r1, r2] = [n(RAIO * e), n(R1 * e), n(R2 * e)];
  return `<path d="M${p(ce)}A${r} ${r} 0 0 1 ${p(cd)}A${r2} ${r2} 0 0 0 ${p(ce)}ZM${p(be)}A${r1} ${r1} 0 0 1 ${p(bd)}A${r} ${r} 0 1 1 ${p(be)}Z"/>`;
};

/**
 * A faixa repetida: arcos de 0,5M com 0,5M de intervalo, recortados num quadro l × a. O centro deles fica
 * onde a lei o põe em relação ao círculo, com o círculo no meio do quadro; `e` amplia tudo.
 */
export const arcos = (l: number, a: number, e = 1) => {
  const [cx, cy] = [l / 2 + ARCOS.x * e, a / 2 + ARCOS.y * e];
  const [perto, longe] = [Math.max(0, cy - a), Math.hypot(Math.max(cx, l - cx), cy)];
  let c = "";
  for (let r = Math.floor(perto / e); r * e < longe; r++) c += `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n((r + (R2 - R1) / 2) * e)}"/>`;
  return `<svg width="${n(l)}" height="${n(a)}" viewBox="0 0 ${n(l)} ${n(a)}" fill="none" stroke="currentColor" stroke-width="${n((R2 - R1) * e)}">${c}</svg>`;
};

/** As cinco grandezas de estrela, da maior à menor, com a maior do tamanho de `a`. Devolve o desenho e a largura. */
export const estrelas = (a: number, vao: number) => {
  let [x, s] = [0, ""];
  for (const g of GRANDEZAS) {
    const d = (g / GRANDEZAS[0]) * a;
    s += estrela(x + d / 2, a / 2, d / 2);
    x += d + vao;
  }
  return { s, l: Math.round(x * 100) / 100 };
};

/** Um motivo que se repete de lado: o desenho de uma volta, com a altura e a largura dela em módulos. */
interface Volta {
  l: number;
  a: number;
  s: string;
}
const ceu = estrelas(7, 2.4);
export const VOLTAS = {
  losangos: { l: LOSANGO.l, a: LOSANGO.a, s: losango(LOSANGO.l / 2, LOSANGO.a / 2) },
  discos: { l: 8, a: 7, s: disco(4, RAIO) },
  arcos: { l: 2 * RAIO, a: RAIO, s: arcos(2 * RAIO, RAIO) },
  estrelas: { l: ceu.l, a: 7, s: ceu.s },
  // Uma de cada, na aba que conta de onde elas vêm.
  todas: {
    l: 2 * (LOSANGO.l + LOSANGO.a) + 4,
    a: LOSANGO.a,
    s: `${losango(LOSANGO.l / 2, LOSANGO.a / 2)}<g transform="translate(${LOSANGO.l + 1})">${disco(LOSANGO.a / 2, LOSANGO.a / 2, LOSANGO.a / (2 * RAIO))}</g><g transform="translate(${LOSANGO.l + LOSANGO.a + 2})">${arcos(LOSANGO.l, LOSANGO.a, LOSANGO.a / (2 * RAIO))}</g><g transform="translate(${2 * LOSANGO.l + LOSANGO.a + 3})">${estrela(LOSANGO.a / 2, LOSANGO.a / 2 + 0.4, LOSANGO.a / 2)}</g>`,
  },
} satisfies Record<string, Volta>;
export type Motivo = keyof typeof VOLTAS;

/** O motivo como url() de CSS, para servir de máscara: a cor vem de quem usa. */
export const urlDoMotivo = (m: Motivo) => {
  const v = VOLTAS[m];
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(v.l)} ${n(v.a)}" width="${n(v.l * 10)}" height="${n(v.a * 10)}">${v.s}</svg>`)}")`;
};

/** Uma tarja: o motivo repetido de lado a lado, na cor do texto. Só desenho. */
export const tarja = (m: Motivo) => `<span class="tarja" aria-hidden="true" style='--motivo:${urlDoMotivo(m)}'></span>`;
