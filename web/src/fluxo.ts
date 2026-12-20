// Vista de processo em raias (D33, D78): uma faixa por ator, etapas da esquerda para a direita.
// Raia: atores do Legislativo ficam na raia da sua Casa (ou do parlamento, nas sessões
// conjuntas); os demais, na raia do seu Poder. Etapas com atores de raias diferentes vão para
// a raia "Vários atores", no topo.
// É HTML com fios em SVG, sem biblioteca de grafos: as etapas são botões, o texto tem o tamanho do
// resto do site e a área rola como qualquer outra. Os fios correm pelos vãos entre as colunas e
// pelas margens das raias, e por isso nunca passam por cima de uma etapa.
import { classeDoPoder } from "./cores.ts";
import { Dados, type ArquivoMapa, type Entidade, type Etapa, type Regime } from "./dados.ts";
import { t } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Raia { chave: string; nome: string; poder: string }

function raiaDe(dados: Dados, arq: ArquivoMapa, atorId: string): Raia {
  // Atores que são nós do mapa: a cadeia vem de mapa.json (D73), sem precisar do grafo inteiro.
  const no = arq.nos[atorId];
  if (no) {
    const cadeia: { id: string; n: string; f?: string; p?: string }[] = [];
    for (let id: string | undefined = no.t === "cargo" ? no.pai : atorId; id && arq.nos[id] && !cadeia.some((c) => c.id === id); id = arq.nos[id].pai)
      cadeia.push({ id, ...arq.nos[id] });
    const poder = no.p ?? cadeia.find((o) => o.p)?.p ?? "";
    const casa = cadeia.find((o) => o.f === "legislativo-casa") ?? cadeia.find((o) => o.f === "legislativo-parlamento");
    if (casa) return { chave: casa.id, nome: casa.n, poder };
    return { chave: `poder:${poder}`, nome: poder === "povo" ? t("Povo") : `${dados.nomeDe("poder", poder)}`, poder };
  }
  const ator = dados.get(atorId);
  if (!ator) return { chave: atorId, nome: atorId, poder: "" };
  // Sobe a cadeia cargo → órgão → órgão que o contém.
  const cadeia: Entidade[] = [];
  let atual: Entidade | undefined = ator.tipo === "cargo" ? dados.get(ator.orgao as string) : ator;
  while (atual && !cadeia.includes(atual)) {
    cadeia.push(atual);
    atual = atual.contido_em ? dados.get(atual.contido_em as string) : undefined;
  }
  const poder = (cadeia.find((o) => o.poder)?.poder as string) ?? "";
  const casa = cadeia.find((o) => o.tipo_orgao === "legislativo-casa") ?? cadeia.find((o) => o.tipo_orgao === "legislativo-parlamento");
  if (casa) return { chave: casa.id, nome: casa.nome, poder };
  return { chave: `poder:${poder}`, nome: poder === "povo" ? t("Povo") : `${dados.nomeDe("poder", poder)}`, poder };
}

interface Eventos {
  /** O leitor escolheu uma etapa. */
  etapa: (etapaId: string) => void;
  /** Toque fora das etapas: tira a seleção. */
  fundo: () => void;
}

interface Ligacao { de: string; para: string; volta: boolean; quando: string }

/** Caminho em ângulos retos; com raio maior que zero, os cantos saem arredondados (o site usa cantos vivos, D80). */
function caminho(pontos: [number, number][], raio = 0): string {
  const p = pontos.filter((q, i) => i === 0 || q[0] !== pontos[i - 1][0] || q[1] !== pontos[i - 1][1]);
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(p[0][0])},${f(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [x0, y0] = p[i - 1];
    const [x1, y1] = p[i];
    const [x2, y2] = p[i + 1];
    const d1 = Math.hypot(x1 - x0, y1 - y0);
    const d2 = Math.hypot(x2 - x1, y2 - y1);
    const r = Math.min(raio, d1 / 2, d2 / 2);
    if (r < 0.5) {
      d += ` L${f(x1)},${f(y1)}`;
      continue;
    }
    d += ` L${f(x1 - ((x1 - x0) / d1) * r)},${f(y1 - ((y1 - y0) / d1) * r)} Q${f(x1)},${f(y1)} ${f(x1 + ((x2 - x1) / d2) * r)},${f(y1 + ((y2 - y1) / d2) * r)}`;
  }
  const u = p[p.length - 1];
  return `${d} L${f(u[0])},${f(u[1])}`;
}

export class Fluxo {
  private processo: Entidade | null = null;
  private foco: string | null = null;
  private regime: Regime | null = null;
  private ligacoes: Ligacao[] = [];
  private coluna = new Map<string, number>();
  private raiaDaEtapa = new Map<string, string>();
  private quadro = 0;
  /** O arrasto com o mouse rola a área; o clique que o termina não conta como toque no fundo. */
  private arrastou = false;

  constructor(private el: HTMLElement, private dados: Dados, private arq: ArquivoMapa, private eventos: Eventos) {
    el.dataset.rola = "";
    el.addEventListener("click", (ev) => {
      const botao = (ev.target as HTMLElement).closest<HTMLElement>("[data-etapa]");
      if (botao) this.eventos.etapa(botao.dataset.etapa!);
      else if (!this.arrastou) this.eventos.fundo();
      this.arrastou = false;
    });
    this.arrastar();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.pedirFios()).observe(el);
  }

  /** Com o mouse, segurar e arrastar o fundo rola as raias (o toque e a roda já rolam sozinhos). */
  private arrastar() {
    let inicio: { x: number; y: number; esq: number; topo: number } | null = null;
    this.el.addEventListener("pointerdown", (ev) => {
      if (ev.pointerType !== "mouse" || ev.button !== 0 || (ev.target as HTMLElement).closest("button")) return;
      inicio = { x: ev.clientX, y: ev.clientY, esq: this.el.scrollLeft, topo: this.el.scrollTop };
      this.arrastou = false;
    });
    this.el.addEventListener("pointermove", (ev) => {
      if (!inicio) return;
      const [dx, dy] = [ev.clientX - inicio.x, ev.clientY - inicio.y];
      if (!this.arrastou && Math.hypot(dx, dy) < 5) return;
      this.arrastou = true;
      this.el.classList.add("arrastando");
      this.el.scrollTo(inicio.esq - dx, inicio.topo - dy);
    });
    const soltar = () => {
      inicio = null;
      this.el.classList.remove("arrastando");
    };
    this.el.addEventListener("pointerup", soltar);
    this.el.addEventListener("pointerleave", soltar);
  }

  mostrar(processo: Entidade) {
    this.processo = processo;
    this.foco = null;
    const etapas = processo.etapas as Etapa[];
    const indice = new Map(etapas.map((e, i) => [e.id, i]));

    // Raias, na ordem em que aparecem; "Vários atores" sempre no topo.
    const VARIOS: Raia = { chave: "varios", nome: t("Vários atores"), poder: "" };
    const raias: Raia[] = [];
    const raiaDaEtapa = etapas.map((e) => {
      const rs = [...new Map(e.atores.map((a) => raiaDe(this.dados, this.arq, a)).map((r) => [r.chave, r])).values()];
      const r = rs.length === 1 ? rs[0] : rs.length === 0 ? raias[raias.length - 1] ?? VARIOS : VARIOS;
      if (!raias.some((x) => x.chave === r.chave)) raias.push(r);
      return r;
    });
    raias.sort((a, b) => (a === VARIOS ? -1 : b === VARIOS ? 1 : 0));

    // Coluna: maior caminho desde o início, considerando só ligações para etapas posteriores. Duas etapas
    // da mesma raia não dividem a coluna: a de número maior vai para a próxima livre, e as que vêm depois
    // dela andam junto. Assim cada raia tem uma linha só e a altura dela é a de uma caixa.
    const coluna = etapas.map(() => 0);
    const ocupadas = new Set<string>();
    etapas.forEach((e, i) => {
      while (ocupadas.has(`${raiaDaEtapa[i].chave}|${coluna[i]}`)) coluna[i]++;
      ocupadas.add(`${raiaDaEtapa[i].chave}|${coluna[i]}`);
      for (const s of e.seguintes) {
        const j = indice.get(s.para)!;
        if (j > i) coluna[j] = Math.max(coluna[j], coluna[i] + 1);
      }
    });

    this.coluna = new Map(etapas.map((e, i) => [e.id, coluna[i]]));
    this.raiaDaEtapa = new Map(etapas.map((e, i) => [e.id, raiaDaEtapa[i].chave]));
    this.ligacoes = etapas.flatMap((e, i) => e.seguintes.map((s) => ({ de: e.id, para: s.para, volta: coluna[indice.get(s.para)!] <= coluna[i], quando: s.quando ?? "" })));

    const nomeCurto = (id: string) => {
      const a = this.dados.get(id);
      return a?.sigla ?? a?.nome ?? id;
    };
    const cartao = (e: Etapa, i: number) => {
      const poderes = e.atores.map((a) => raiaDe(this.dados, this.arq, a).poder);
      const cor = classeDoPoder(poderes.length && poderes.every((c) => c === poderes[0]) ? poderes[0] : "");
      const tipo = e.tipo_etapa && e.tipo_etapa !== "acao" ? e.tipo_etapa : "";
      const marca = tipo === "fim" ? t("Fim") : tipo ? this.dados.nomeDe("tipo_etapa", tipo) : "";
      const atores = e.atores.length > 2 ? `${e.atores.slice(0, 2).map(nomeCurto).join(", ")} +${e.atores.length - 2}` : e.atores.map(nomeCurto).join(", ");
      return `<button type="button" class="etapa ${cor}${tipo ? ` etapa-${esc(tipo)}` : ""}" data-etapa="${esc(e.id)}" aria-pressed="false">
        <span class="etapa-n">${i + 1}</span>
        <span class="etapa-txt">
          <span class="etapa-quando" hidden></span>
          ${marca ? `<span class="etapa-tipo">${esc(marca)}</span>` : ""}
          <span class="etapa-acao-txt">${esc(e.acao)}</span>
          ${atores ? `<span class="etapa-atores">${esc(atores)}</span>` : ""}
          <span class="etapa-regime" hidden></span>
        </span>
      </button>`;
    };
    const colunas = Math.max(...coluna) + 1;
    const linhas = raias
      .map((r) => {
        const celulas: string[] = [];
        for (let c = 0; c < colunas; c++) {
          const daqui = etapas.map((e, i) => [e, i] as const).filter(([, i]) => raiaDaEtapa[i].chave === r.chave && coluna[i] === c);
          if (daqui.length) celulas.push(`<div class="raia-celula" style="grid-column:${c + 1}">${daqui.map(([e, i]) => cartao(e, i)).join("")}</div>`);
        }
        return `<div class="raia ${classeDoPoder(r.poder)}" data-raia="${esc(r.chave)}"><div class="raia-nome"><span class="quadrado" aria-hidden="true"></span><span>${esc(r.nome)}</span></div><div class="raia-trilho">${celulas.join("")}</div></div>`;
      })
      .join("");
    this.el.innerHTML = `<div class="raias" style="--colunas:${colunas}">${linhas}<svg class="raias-fios" aria-hidden="true"></svg></div>`;
    this.aplicarRegime();
    this.el.scrollTo(0, 0);
    this.pedirFios();
  }

  private pedirFios() {
    cancelAnimationFrame(this.quadro);
    this.quadro = requestAnimationFrame(() => this.fios());
  }

  /** Desenha as setas entre as etapas, a partir de onde as caixas ficaram na tela. */
  private fios() {
    const quadro = this.el.querySelector<HTMLElement>(".raias");
    const svg = this.el.querySelector<SVGSVGElement>(".raias-fios");
    if (!quadro || !svg || !quadro.offsetWidth) return;
    const base = quadro.getBoundingClientRect();
    const caixas = new Map<string, { esq: number; dir: number; y: number }>();
    for (const b of quadro.querySelectorAll<HTMLElement>(".etapa")) {
      const r = b.getBoundingClientRect();
      caixas.set(b.dataset.etapa!, { esq: r.left - base.left, dir: r.right - base.left, y: r.top - base.top + Math.min(r.height / 2, 26) });
    }
    const raias = new Map<string, { topo: number; base: number; ordem: number }>();
    [...quadro.querySelectorAll<HTMLElement>(".raia")].forEach((el, ordem) => {
      const r = el.getBoundingClientRect();
      raias.set(el.dataset.raia!, { topo: r.top - base.top, base: r.bottom - base.top, ordem });
    });
    // Os vãos entre as colunas: por eles sobem e descem os fios.
    const estilo = getComputedStyle(quadro);
    const larg = parseFloat(estilo.getPropertyValue("--larg-etapa")) || 220;
    const vao = parseFloat(estilo.getPropertyValue("--vao-etapa")) || 64;
    const trilho = quadro.querySelector<HTMLElement>(".raia-trilho")!;
    const inicio = trilho.getBoundingClientRect().left - base.left + parseFloat(getComputedStyle(trilho).paddingLeft);
    const vaoDepois = (c: number) => inicio + c * (larg + vao) + larg + vao / 2;
    const vaoAntes = (c: number) => inicio + c * (larg + vao) - vao / 2;

    svg.setAttribute("width", String(quadro.scrollWidth));
    svg.setAttribute("height", String(quadro.scrollHeight));
    const partes: string[] = [
      `<defs><marker id="seta-fio" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0.5 L9.5,5 L0,9.5 z"/></marker><marker id="seta-fio-viva" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0.5 L9.5,5 L0,9.5 z"/></marker></defs>`,
    ];
    const vivas: string[] = [];
    this.ligacoes.forEach((l, k) => {
      const a = caixas.get(l.de);
      const b = caixas.get(l.para);
      if (!a || !b) return;
      const [ca, cb] = [this.coluna.get(l.de)!, this.coluna.get(l.para)!];
      // Fios que dividem o mesmo vão ficam lado a lado, não um sobre o outro.
      const desvio = ((k % 7) - 3) * 4;
      let pontos: [number, number][];
      if (cb === ca + 1) {
        const x = vaoDepois(ca) + desvio;
        pontos = [[a.dir, a.y], [x, a.y], [x, b.y], [b.esq, b.y]];
      } else {
        // Pula colunas ou volta: sai pelo vão, corre pela margem de uma raia e entra pelo vão antes do destino.
        const ra = raias.get(this.raiaDaEtapa.get(l.de)!)!;
        const rb = raias.get(this.raiaDaEtapa.get(l.para)!)!;
        const margem = ra.ordem < rb.ordem ? rb.topo : ra.ordem > rb.ordem ? rb.base : l.volta ? rb.base - 9 : rb.topo + 9;
        const [x1, x2, y] = [vaoDepois(ca) + desvio, vaoAntes(cb) - desvio, margem + desvio / 2];
        pontos = [[a.dir, a.y], [x1, a.y], [x1, y], [x2, y], [x2, b.y], [b.esq, b.y]];
      }
      const viva = this.foco === l.de;
      const classe = `${l.volta ? "volta" : ""}${viva ? " viva" : ""}`.trim();
      const tag = `<path d="${caminho(pontos)}"${classe ? ` class="${classe}"` : ""} marker-end="url(#seta-fio${viva ? "-viva" : ""})"/>`;
      (viva ? vivas : partes).push(tag);
    });
    // As que saem da etapa escolhida ficam por cima.
    svg.innerHTML = partes.join("") + vivas.join("");
  }

  /** O fluxo volta ao começo (ao abrir a aba ou trocar de processo), a menos que haja uma etapa escolhida. */
  enquadrar() {
    if (!this.foco) this.el.scrollTo(0, 0);
    this.pedirFios();
  }

  focarEtapa(etapaId: string | null) {
    this.foco = etapaId;
    const quadro = this.el.querySelector<HTMLElement>(".raias");
    if (!quadro) return;
    const saidas = new Map<string, string[]>();
    const vizinhas = new Set<string>();
    if (etapaId)
      for (const l of this.ligacoes) {
        if (l.de === etapaId) {
          vizinhas.add(l.para);
          saidas.set(l.para, [...(saidas.get(l.para) ?? []), l.quando].filter(Boolean));
        } else if (l.para === etapaId) vizinhas.add(l.de);
      }
    quadro.classList.toggle("com-foco", !!etapaId);
    for (const b of quadro.querySelectorAll<HTMLElement>(".etapa")) {
      const id = b.dataset.etapa!;
      b.setAttribute("aria-pressed", String(id === etapaId));
      b.classList.toggle("viva", id === etapaId || vizinhas.has(id));
      // A condição de cada saída aparece na etapa de destino, enquanto a de origem está escolhida.
      const quando = b.querySelector<HTMLElement>(".etapa-quando")!;
      const condicoes = saidas.get(id) ?? [];
      quando.hidden = !condicoes.length;
      quando.textContent = condicoes.map((c) => t("se {condicao}", { condicao: c })).join(" · ");
    }
    this.fios();
    if (etapaId) {
      const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
      quadro.querySelector<HTMLElement>(`[data-etapa="${CSS.escape(etapaId)}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: calmo ? "auto" : "smooth" });
    }
  }

  /** Destaca as etapas afetadas por um regime (ex.: urgência). */
  destacarRegime(regime: Regime | null) {
    this.regime = regime;
    this.aplicarRegime();
    this.pedirFios();
  }

  private aplicarRegime() {
    const efeitos = new Map((this.regime?.efeitos ?? []).map((ef) => [ef.etapa, ef]));
    for (const b of this.el.querySelectorAll<HTMLElement>(".etapa")) {
      const ef = efeitos.get(b.dataset.etapa!);
      b.classList.toggle("com-regime", !!ef);
      const marca = b.querySelector<HTMLElement>(".etapa-regime")!;
      marca.hidden = !ef;
      marca.textContent = ef ? `⏱ ${ef.prazo?.texto ?? ef.nota ?? this.regime!.nome}` : "";
    }
  }

  /** Quantas etapas e setas estão desenhadas (para as medições). */
  contar(): { etapas: number; setas: number } {
    return { etapas: this.el.querySelectorAll(".etapa").length, setas: this.el.querySelectorAll(".raias-fios path:not(marker path)").length };
  }
}
