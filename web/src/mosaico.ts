// O mosaico do Dinheiro (D79, D94): um retângulo repartido em blocos com a área proporcional ao valor.
// Serve aos órgãos da União, aos estados, aos municípios e às áreas de gasto de um ente.
import { reais } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";
import { tarja } from "./motivos.ts";
import { esc } from "./pecas.ts";

export interface ItemMosaico {
  id: string;
  nome: string;
  /** O nome para bloco pequeno (a sigla). */
  curto?: string;
  valor: number;
  /** O que a dica diz além do nome e da parte. */
  titulo: string;
  classe: string;
}
interface Caixa { x: number; y: number; w: number; h: number }

/**
 * Mosaico "quadriculado" (Bruls, Huizing e van Wijk): reparte o retângulo em faixas, pondo em cada
 * faixa os itens que deixam os blocos mais próximos de um quadrado. As áreas ficam proporcionais
 * aos valores, que chegam em ordem decrescente.
 */
function quadricular(valores: number[], largura: number, altura: number): Caixa[] {
  const total = valores.reduce((s, v) => s + v, 0);
  if (!total || largura <= 0 || altura <= 0) return valores.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));
  const areas = valores.map((v) => (v * largura * altura) / total);
  const caixas: Caixa[] = [];
  let [x, y, w, h] = [0, 0, largura, altura];
  let faixa: number[] = [];
  const soma = (l: number[]) => l.reduce((s, v) => s + v, 0);
  // A pior proporção (lado maior sobre o menor) entre os blocos de uma faixa encostada no lado dado.
  const pior = (l: number[], lado: number) => {
    const s = soma(l);
    return Math.max((lado * lado * Math.max(...l)) / (s * s), (s * s) / (lado * lado * Math.min(...l)));
  };
  const fechar = () => {
    const s = soma(faixa);
    if (w >= h) {
      const lf = s / h;
      let yy = y;
      for (const a of faixa) {
        caixas.push({ x, y: yy, w: lf, h: a / lf });
        yy += a / lf;
      }
      x += lf;
      w -= lf;
    } else {
      const af = s / w;
      let xx = x;
      for (const a of faixa) {
        caixas.push({ x: xx, y, w: a / af, h: af });
        xx += a / af;
      }
      y += af;
      h -= af;
    }
    faixa = [];
  };
  for (let i = 0; i < areas.length; ) {
    const lado = Math.min(w, h);
    if (!faixa.length || pior([...faixa, areas[i]], lado) <= pior(faixa, lado)) faixa.push(areas[i++]);
    else fechar();
  }
  if (faixa.length) fechar();
  return caixas;
}

/** Quantos blocos o mosaico mostra de uma vez; os menores se juntam em "Outros". */
const MAX_BLOCOS = 14;
/** Um bloco menor que esta parte do que está à vista vai para "Outros". */
const PARTE_MINIMA = 0.008;

/** Uma lista curta (os 26 estados e o DF) aparece inteira se até o menor bloco tiver área para a sigla. */
const MAX_SEM_OUTROS = 27;
const AREA_LEGIVEL = 1500;

/** Separa os blocos que aparecem sozinhos dos pequenos, que vão juntos em "Outros". */
function repartir<T extends ItemMosaico>(lista: T[], areaTotal: number): { grandes: T[]; pequenos: T[] } {
  const total = lista.reduce((s, b) => s + b.valor, 0);
  if (lista.length <= MAX_SEM_OUTROS && lista.every((b) => (b.valor / total) * areaTotal >= AREA_LEGIVEL)) return { grandes: lista, pequenos: [] };
  let corte = lista.findIndex((b, i) => i >= MAX_BLOCOS - 1 || b.valor / total < PARTE_MINIMA);
  if (corte < 0 || lista.length - corte < 2) corte = lista.length;
  return { grandes: lista.slice(0, corte), pequenos: lista.slice(corte) };
}

/** "12%" ou "3,4%". */
export function parte(valor: number, total: number): string {
  const p = (100 * valor) / total;
  return `${p >= 10 ? p.toFixed(0) : p.toLocaleString(LOCALE, { maximumFractionDigits: 1 })}%`;
}

/**
 * Desenha os blocos (em ordem decrescente de valor) depois de descer `descidas` vezes em "Outros".
 * Cada bloco leva `data-id`; o de "Outros", `data-outros`. Devolve o que ficou à vista.
 */
export function desenharBlocos(area: HTMLElement, itens: ItemMosaico[], descidas: number, nomeDosOutros: (n: number) => string): { descidas: number; total: number; n: number } {
  const [W, H] = [area.clientWidth, area.clientHeight];
  let lista = itens;
  let desceu = 0;
  for (; desceu < descidas; desceu++) {
    const { pequenos } = repartir(lista, W * H);
    if (!pequenos.length) break;
    lista = pequenos;
  }
  const { grandes, pequenos } = repartir(lista, W * H);
  const total = lista.reduce((s, b) => s + b.valor, 0);
  const somaPequenos = pequenos.reduce((s, b) => s + b.valor, 0);
  const vistos: { bloco?: ItemMosaico; valor: number }[] = grandes.map((b) => ({ bloco: b, valor: b.valor }));
  if (pequenos.length) vistos.push({ valor: somaPequenos });
  vistos.sort((a, b) => b.valor - a.valor);
  const caixas = quadricular(vistos.map((i) => i.valor), W, H);
  area.innerHTML = vistos
    .map((item, i) => {
      const c = caixas[i];
      // O que cabe escrito depende do tamanho do bloco; o resto fica na dica (ao passar o mouse) e nas barras abaixo.
      const tamanho = c.w >= 230 && c.h >= 150 ? "g" : c.w >= 118 && c.h >= 92 ? "m" : c.w >= 62 && c.h >= 38 ? "p" : c.w >= 34 && c.h >= 20 ? "pp" : "";
      const [comValor, comParte] = [["g", "m", "p"].includes(tamanho), ["g", "m"].includes(tamanho)];
      const estilo = `left:${((100 * c.x) / W).toFixed(3)}%;top:${((100 * c.y) / H).toFixed(3)}%;width:${((100 * c.w) / W).toFixed(3)}%;height:${((100 * c.h) / H).toFixed(3)}%`;
      const b = item.bloco;
      if (!b) {
        const nome = nomeDosOutros(pequenos.length);
        return `<button type="button" class="bloco-m bloco-outros t-${tamanho}" data-outros style="${estilo}" title="${esc(`${nome}\n${reais(somaPequenos)} (${parte(somaPequenos, total)})\n${t("Clique para ver cada um")}`)}">${tarja("losangos")}<span class="bm-nome">${tamanho === "pp" ? "+" : esc(nome)}</span>${comValor ? `<span class="bm-valor">${reais(somaPequenos, true)}</span>` : ""}${comParte ? `<span class="bm-parte">${parte(somaPequenos, total)} · ${t("ver cada um")}</span>` : ""}</button>`;
      }
      const nome = comParte ? b.nome : tamanho ? (b.curto ?? b.nome) : "";
      return `<button type="button" class="bloco-m ${b.classe} t-${tamanho}" data-id="${esc(b.id)}" style="${estilo};view-transition-name:m-${b.id.replace(/[^a-z0-9]+/gi, "-")}" title="${esc(`${b.nome}\n${parte(b.valor, total)}\n${b.titulo}`)}" aria-label="${esc(`${b.nome}: ${reais(b.valor)} (${parte(b.valor, total)})`)}">${nome ? `<span class="bm-nome">${esc(nome)}</span>` : ""}${
        comValor ? `<span class="bm-valor">${reais(b.valor, true)}</span>` : ""
      }${comParte ? `<span class="bm-parte">${parte(b.valor, total)}</span>` : ""}</button>`;
    })
    .join("");
  // O que não coube depois de desenhado: o valor cortado some e o nome cortado vira a sigla. Lê tudo antes de mexer.
  const cortados = [...area.querySelectorAll<HTMLElement>(".t-p .bm-valor")].filter((e) => e.scrollWidth > e.clientWidth);
  const curtos = new Map(grandes.map((b) => [b.id, b.curto]));
  const nomes = [...area.querySelectorAll<HTMLElement>(".t-m[data-id] .bm-nome")].filter((e) => e.scrollHeight > e.clientHeight + 2);
  for (const e of cortados) e.remove();
  for (const e of nomes) {
    const curto = curtos.get(e.parentElement!.dataset.id!);
    if (curto) e.textContent = curto;
  }
  return { descidas: desceu, total, n: lista.length };
}
