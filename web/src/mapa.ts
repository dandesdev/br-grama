// Mapa por níveis (D73). O Cytoscape só guarda um nível de cada vez: o topo (as partes do Estado com
// os mesmos órgãos e cargos do Início), uma região ou o que um órgão contém. Tocar numa caixa que
// contém outras entra nela; o caminho no alto volta. A seleção mostra as relações diretas: as que
// saem do nível vão para uma caixa externa, a parte do Estado onde está a outra ponta, com a contagem.
// Os dados vêm de mapa.json, não do grafo inteiro.
import cytoscape, { type Core, type ElementDefinition, type StylesheetJson } from "cytoscape";
import { Dados, type ArquivoMapa, type Entidade, type Etapa, type NoMapa } from "./dados.ts";
import { t } from "./i18n.ts";

/** O nível de cima; os outros são o id de um nó que contém outros ou "regiao:<nome>". */
export const TOPO = "topo";

const REGIOES = ["povo", "legislativo", "executivo", "judiciario", "funcoes", "entes", "objetos"];
const NOME_REGIAO: Record<string, () => string> = {
  povo: () => t("Povo"),
  legislativo: () => t("Poder Legislativo"),
  executivo: () => t("Poder Executivo"),
  judiciario: () => t("Poder Judiciário"),
  funcoes: () => t("Funções essenciais e outros"),
  entes: () => t("Estados e municípios: estrutura típica e exceções"),
  objetos: () => t("Objetos de competência"),
};

// Caixas e grade. No zoom inicial (≥ 0,85) o texto de 14 px fica com 12 px ou mais (meta da fase E: 11).
const ALTURA = 64;
const VAO_X = 24;
const VAO_Y = 20;
const MARGEM = 40;
const ZOOM_LEITURA = 0.85;
const LARGURA_MIN = 160;
const LARGURA_MAX = 220;
/** Caixas externas de uma seleção (mudança 17 do plano): no máximo 12, e o resto em "outros". */
const MAX_EXTERNAS = 12;
const LARGURA_EXTERNA = 200;
/** Com mais arestas que isto, os nomes das relações saem do mapa (ficam no painel): sobrepostos, não se liam. */
const MAX_ROTULOS = 10;
/** A partir desta largura (px), as caixas externas ficam numa coluna à direita, reservada; abaixo dela, embaixo do nível. */
const LARGURA_COLUNA_EXTERNA = 700;

const cor = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const corDoPoder = (poder: string | undefined) =>
  poder === "executivo" || poder === "legislativo" || poder === "judiciario" ? cor(`--${poder}`) : cor("--neutro");

interface Eventos {
  /** Toque numa caixa: abre a entidade (ou nada) no nível dado; nível nulo é o de costume (o topo, ou o da entidade). */
  ir: (entidade: string | null, nivel: string | null) => void;
}

type Rel = ArquivoMapa["rel"][number];

function estilo(): StylesheetJson {
  const tinta = cor("--tinta");
  const tinta2 = cor("--tinta-2");
  const tinta3 = cor("--tinta-3");
  const superficie = cor("--superficie");
  const plano = cor("--plano");
  const destaque = cor("--destaque");
  const alerta = cor("--alerta");
  const fonte = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  return [
    {
      selector: "node",
      style: {
        label: "data(rotulo)",
        "font-family": fonte,
        "font-size": 14,
        color: tinta,
        "text-wrap": "wrap",
        "text-max-width": "data(texto)",
        "text-valign": "center",
        "text-halign": "center",
        shape: "round-rectangle",
        width: "data(w)",
        height: "data(h)",
        "background-color": superficie,
        "border-width": 2,
        "border-color": "data(cor)",
      },
    },
    { selector: "node.cargo", style: { "corner-radius": "999" } },
    { selector: "node.judiciario-tribunal, node.tribunal-de-contas", style: { shape: "cut-rectangle" } },
    { selector: "node.objeto", style: { shape: "round-tag", "border-width": 0, "background-color": tinta3, "background-opacity": 0.18, "font-style": "italic" } },
    // Caixa que contém outras: fundo leve da cor do Poder; o "▸ N" do rótulo diz que dá para entrar.
    { selector: "node.tem-filhos", style: { "background-color": "data(cor)", "background-opacity": 0.1, "font-weight": 600 } },
    { selector: "node.ver-tudo", style: { "border-style": "dashed", "border-color": tinta3, "font-weight": 600, color: tinta2 } },
    // O quadro do nível (o órgão aberto ou a região) e as partes do topo.
    {
      selector: "node.quadro",
      style: {
        shape: "round-rectangle",
        "text-valign": "top",
        "text-halign": "center",
        "text-margin-y": -8,
        "font-size": 18,
        "font-weight": 650,
        "text-max-width": "900px",
        "background-color": "data(cor)",
        "background-opacity": 0.04,
        "border-width": 1.5,
        padding: "24px",
      },
    },
    { selector: "node.externo", style: { "border-style": "dashed", "background-color": plano, color: tinta2 } },
    {
      selector: "edge",
      style: {
        width: 1.5,
        "line-color": tinta3,
        "target-arrow-color": tinta3,
        "target-arrow-shape": "triangle",
        "curve-style": "bezier",
        "arrow-scale": 0.9,
        label: "data(verbo)",
        "font-family": fonte,
        "font-size": 12,
        color: tinta,
        "text-background-color": superficie,
        "text-background-opacity": 1,
        "text-background-padding": "2px",
        // Rótulos na horizontal (plano, E2): inclinados, ficavam difíceis de ler.
        "text-rotation": "none",
      },
    },
    { selector: "edge.externa", style: { "line-style": "dashed" } },
    { selector: "edge.sem-rotulo", style: { label: "" } },
    { selector: "node.vizinho", style: { "border-width": 3 } },
    { selector: "node:selected", style: { "border-width": 4, "border-color": destaque } },
    { selector: "node.quadro:selected", style: { "border-width": 3 } },
    { selector: ".apagado", style: { opacity: 0.25 } },
    { selector: "node.com-aviso", style: { "border-color": alerta, "border-width": 3.5 } },
    { selector: "node.estacao", style: { "border-color": destaque, "border-width": 3, opacity: 1 } },
    { selector: "node.estacao-ativa", style: { "border-width": 6 } },
  ];
}

/** Números de etapa em faixas ("1, 7–10, 12"); com muitas faixas, só quantas etapas são. */
function listaDeEtapas(numeros: number[]): string {
  const ord = [...numeros].sort((a, b) => a - b);
  const faixas: string[] = [];
  for (let i = 0; i < ord.length; ) {
    let j = i;
    while (j + 1 < ord.length && ord[j + 1] === ord[j] + 1) j++;
    faixas.push(j > i ? `${ord[i]}–${ord[j]}` : String(ord[i]));
    i = j + 1;
  }
  return faixas.length > 4 ? t("{n} etapas", { n: ord.length }) : faixas.join(", ");
}

export class Mapa {
  readonly cy: Core;
  /** Nível mostrado agora e a largura com que a grade dele foi montada. */
  nivel = "";
  private larguraDoNivel = 0;
  private filhos = new Map<string, string[]>();
  private relacoesDe = new Map<string, Rel[]>();
  private topo = new Set<string>();
  private avisos: Set<string>;
  private comAvisos = false;
  private gruposOcultos = new Set<string>();
  private processo: Entidade | null = null;
  private selecionado: string | null = null;

  constructor(
    container: HTMLElement,
    private trilha: HTMLElement,
    private dados: Dados,
    private arq: ArquivoMapa,
    private eventos: Eventos,
    /** Os blocos do Início: os órgãos e cargos que aparecem no topo (vêm de main.ts, que já tem o Início). */
    blocos: { ids: string[] }[],
  ) {
    for (const [id, no] of Object.entries(arq.nos)) {
      const pai = no.pai ?? `regiao:${no.r}`;
      this.filhos.set(pai, [...(this.filhos.get(pai) ?? []), id]);
    }
    for (const r of arq.rel)
      for (const ponta of [r[1], r[2]]) this.relacoesDe.set(ponta, [...(this.relacoesDe.get(ponta) ?? []), r]);
    for (const b of blocos) for (const id of b.ids) if (arq.nos[id]) this.topo.add(id);
    this.avisos = new Set(arq.avisos);
    this.cy = cytoscape({ container, style: estilo(), minZoom: 0.2, maxZoom: 2.5, autoungrabify: true, boxSelectionEnabled: false });
    this.cy.on("tap", "node", (ev) => this.tocar(ev.target.id()));
    // Ao mudar bastante de largura (girar o celular, abrir a aba), a grade se refaz.
    let espera = 0;
    this.cy.on("resize", () => {
      clearTimeout(espera);
      espera = window.setTimeout(() => {
        if (!this.nivel || !this.cy.width() || Math.abs(this.cy.width() - this.larguraDoNivel) < 40) return;
        const [nivel, selecionado] = [this.nivel, this.selecionado];
        this.nivel = "";
        this.mostrar(nivel, selecionado);
      }, 150);
    });
    this.cy.on("tap", (ev) => {
      if (ev.target === this.cy) this.ir(null, this.nivel);
    });
  }

  // ---------- Hierarquia ----------

  ehNo(id: string): boolean {
    return id in this.arq.nos;
  }

  private nomeDoNivel(nivel: string): string {
    if (nivel === TOPO) return t("Estado brasileiro");
    if (nivel.startsWith("regiao:")) return NOME_REGIAO[nivel.slice(7)]?.() ?? nivel;
    const no = this.arq.nos[nivel];
    return no ? (no.s && no.n.length > 40 ? no.s : no.n) : nivel;
  }

  /** O nível onde um nó aparece: o dele, se ele contém outros; senão, o de quem o contém. */
  nivelDe(id: string): string {
    const no = this.arq.nos[id];
    if (!no) return TOPO;
    if (this.filhos.get(id)?.length) return id;
    return no.pai ?? this.nivelDaRegiao(no.r);
  }

  /** Uma região com uma só raiz que contém outras (ex.: Poder Judiciário) abre direto nessa raiz. */
  private nivelDaRegiao(regiao: string): string {
    const raizes = this.filhos.get(`regiao:${regiao}`) ?? [];
    return raizes.length === 1 && this.filhos.get(raizes[0])?.length ? raizes[0] : `regiao:${regiao}`;
  }

  /** Caminho do topo até o nível: [topo, região, ..., nível]. */
  private caminho(nivel: string): string[] {
    if (nivel === TOPO) return [TOPO];
    if (nivel.startsWith("regiao:")) return [TOPO, nivel];
    const acima: string[] = [];
    for (let id: string | undefined = nivel; id; id = this.arq.nos[id]?.pai) acima.unshift(id);
    const regiao = `regiao:${this.arq.nos[nivel]?.r}`;
    // A região só entra no caminho quando tem nível próprio (não abre direto na raiz).
    return this.nivelDaRegiao(this.arq.nos[nivel]?.r) === regiao ? [TOPO, regiao, ...acima] : [TOPO, ...acima];
  }

  /**
   * A caixa que representa um nó que não está à vista: o primeiro dos seus ancestrais que está no
   * nível; senão, o primeiro que está no topo; senão, a região dele.
   */
  private representante(id: string): string {
    for (let x: string | undefined = id; x; x = this.arq.nos[x]?.pai) {
      const el = this.cy.getElementById(x);
      if (el.nonempty() && !el.hasClass("quadro")) return x;
    }
    for (let x: string | undefined = id; x; x = this.arq.nos[x]?.pai) if (this.topo.has(x)) return x;
    return `regiao:${this.arq.nos[id]?.r}`;
  }

  // ---------- Desenho de um nível ----------

  private rotulo(id: string, no: NoMapa): string {
    let nome = no.n;
    if (no.q && no.q > 1) nome += ` × ${no.q}`;
    if (no.o) nome += `\n${no.o}`;
    const n = this.filhos.get(id)?.length;
    if (n) nome += `\n▸ ${t("{n} dentro", { n })}`;
    return `${this.avisos.has(id) && this.comAvisos ? "⚠ " : ""}${nome}`;
  }

  /** Altura de uma caixa para o rótulo caber: linhas estimadas pela largura, com uma de folga para o número das etapas. */
  private altura(id: string, w: number): number {
    const porLinha = Math.max(8, Math.floor((w - 16) / (14 * 0.5)));
    const linhas = this.rotulo(id, this.arq.nos[id]).split("\n").reduce((s, l) => s + Math.max(1, Math.ceil(l.length / porLinha)), 0);
    return Math.max(ALTURA, (linhas + 1) * 17 + 12);
  }

  private caixa(id: string, x: number, y: number, w: number, pai?: string, h = ALTURA): ElementDefinition {
    const no = this.arq.nos[id];
    return {
      group: "nodes",
      data: { id, parent: pai, rotulo: this.rotulo(id, no), base: this.rotulo(id, no), cor: corDoPoder(no.p), w, h, texto: `${w - 16}px` },
      position: { x, y },
      classes: [no.t, no.f ?? "", this.filhos.get(id)?.length ? "tem-filhos" : "", this.comAvisos && this.avisos.has(id) ? "com-aviso" : ""].join(" "),
    };
  }

  private get colunaExterna(): boolean {
    return this.cy.width() >= LARGURA_COLUNA_EXTERNA;
  }

  /**
   * Quantas colunas cabem e a largura de cada caixa, no zoom de leitura; extra é o que cada coluna tem
   * além da caixa (a margem do quadro). Em tela larga, sobra à direita a coluna das caixas externas.
   */
  private grade(n: number, extra = 0, reservar = true): { colunas: number; w: number } {
    let largura = Math.max(320, this.cy.width()) / ZOOM_LEITURA - 2 * MARGEM;
    if (reservar && this.colunaExterna) largura -= LARGURA_EXTERNA + 80;
    const colunas = Math.max(1, Math.min(n, Math.floor((largura + VAO_X) / (LARGURA_MIN + extra + VAO_X)), 6));
    const w = Math.min(LARGURA_MAX, Math.floor((largura - VAO_X * (colunas - 1)) / colunas) - extra);
    return { colunas, w: Math.max(LARGURA_MIN, w) };
  }

  /** Ordem dentro de um nível: quem contém outros, depois órgãos, cargos e objetos; por nome. */
  private ordenar(ids: string[]): string[] {
    const peso = (id: string) => {
      const no = this.arq.nos[id];
      return this.filhos.get(id)?.length ? 0 : no.t === "orgao" || no.t === "ente" ? 1 : no.t === "cargo" ? 2 : 3;
    };
    return [...ids].sort((a, b) => peso(a) - peso(b) || this.arq.nos[a].n.localeCompare(this.arq.nos[b].n));
  }

  private elementos(nivel: string): ElementDefinition[] {
    const els: ElementDefinition[] = [];
    if (nivel === TOPO) {
      // As partes do Estado lado a lado, cada uma com os órgãos e cargos do Início e um "Ver tudo".
      // Cada parte é um quadro com 24 px de margem de cada lado, e mais 24 entre quadros.
      // No topo não há caixas externas: toda ponta cai numa caixa ou numa parte à vista.
      const { colunas, w } = this.grade(REGIOES.length, 72, false);
      let coluna = 0;
      let yLinha = 0;
      let alturaLinha = 0;
      for (const regiao of REGIOES) {
        const ids = [...this.topo].filter((id) => this.arq.nos[id].r === regiao);
        const total = Object.values(this.arq.nos).filter((no) => no.r === regiao).length;
        if (!total) continue;
        const quadro = `regiao:${regiao}`;
        els.push({ group: "nodes", data: { id: quadro, rotulo: NOME_REGIAO[regiao](), cor: corDoPoder(regiao), w, h: ALTURA, texto: `${w}px` }, classes: "quadro" });
        const x = MARGEM + coluna * (w + VAO_X + 72) + w / 2;
        let topo = yLinha + 40 - ALTURA / 2;
        for (const id of ids) {
          const h = this.altura(id, w);
          els.push(this.caixa(id, x, topo + h / 2, w, quadro, h));
          topo += h + VAO_Y;
        }
        // "Ver tudo" só quando a parte tem mais do que o topo já mostra.
        if (total > ids.length) {
          els.push({
            group: "nodes",
            data: { id: `vertudo:${regiao}`, parent: quadro, rotulo: t("Ver tudo ({n})", { n: total }), cor: corDoPoder(regiao), w, h: ALTURA, texto: `${w - 16}px`, nivel: this.nivelDaRegiao(regiao) },
            position: { x, y: topo + ALTURA / 2 },
            classes: "ver-tudo",
          });
          topo += ALTURA + VAO_Y;
        }
        alturaLinha = Math.max(alturaLinha, topo - yLinha + 100);
        if (++coluna >= colunas) {
          coluna = 0;
          yLinha += alturaLinha;
          alturaLinha = 0;
        }
      }
      return els;
    }
    // Um órgão aberto ou uma região: o quadro e o que ele contém, em grade.
    const ids = this.ordenar(this.filhos.get(nivel) ?? []);
    const no = this.arq.nos[nivel];
    const quadro = nivel;
    els.push({
      group: "nodes",
      data: { id: quadro, rotulo: this.nomeDoNivel(nivel), base: this.nomeDoNivel(nivel), cor: corDoPoder(no?.p ?? nivel.slice(7)), w: 100, h: ALTURA, texto: "900px" },
      classes: `quadro ${no ? `${no.t} ${no.f ?? ""}` : ""}`,
    });
    // Linha a linha: todas as caixas de uma linha com a altura da mais alta.
    const { colunas, w } = this.grade(ids.length);
    let topo = 40 - ALTURA / 2;
    for (let i = 0; i < ids.length; i += colunas) {
      const linha = ids.slice(i, i + colunas);
      const h = Math.max(...linha.map((id) => this.altura(id, w)));
      linha.forEach((id, j) => els.push(this.caixa(id, MARGEM + j * (w + VAO_X) + w / 2, topo + h / 2, w, quadro, h)));
      topo += h + VAO_Y;
    }
    return els;
  }

  /** Mostra um nível (se mudou) e a seleção nele. Sem nível, o da seleção, ou o topo. */
  mostrar(nivelPedido: string | null, selecionado: string | null, centralizar = false) {
    const cy = this.cy;
    let nivel = nivelPedido ?? (selecionado ? this.nivelDe(selecionado) : TOPO);
    if (nivel !== TOPO && !nivel.startsWith("regiao:") && !this.filhos.get(nivel)?.length) nivel = TOPO;
    if (nivel !== this.nivel) {
      cy.resize(); // a grade depende da largura (o mapa pode ter sido criado escondido, em outra aba)
      this.larguraDoNivel = cy.width();
      this.nivel = nivel;
      this.selecionado = null;
      cy.batch(() => {
        cy.elements().remove();
        cy.add(this.elementos(nivel));
      });
      this.desenharTrilha();
      this.enquadrar();
      this.marcarProcesso();
    }
    this.selecionar(selecionado, centralizar);
  }

  /** O quadro inteiro se couber legível; senão, o canto de cima, no zoom de leitura. */
  private enquadrar() {
    const cy = this.cy;
    cy.resize();
    // Em tela larga, a área inclui a coluna reservada às caixas externas de uma seleção.
    const bb = { ...cy.elements().boundingBox() };
    if (this.nivel !== TOPO && this.colunaExterna) bb.x2 += LARGURA_EXTERNA + 80;
    const [w, h] = [bb.x2 - bb.x1, bb.y2 - bb.y1];
    const zoom = Math.min(1.2, (cy.width() - 48) / w, (cy.height() - 48) / h);
    if (zoom < ZOOM_LEITURA) {
      cy.zoom(ZOOM_LEITURA);
      cy.pan({ x: 16 - bb.x1 * ZOOM_LEITURA, y: 16 - bb.y1 * ZOOM_LEITURA });
    } else {
      cy.zoom(zoom);
      cy.pan({ x: (cy.width() - w * zoom) / 2 - bb.x1 * zoom, y: (cy.height() - h * zoom) / 2 - bb.y1 * zoom });
    }
  }

  private desenharTrilha() {
    const passos = this.caminho(this.nivel);
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    this.trilha.innerHTML = passos
      .map((n, i) =>
        i === passos.length - 1
          ? `<span aria-current="page">${esc(this.nomeDoNivel(n))}</span>`
          : `<a class="link" href="#/mapa${n === TOPO ? "" : `?n=${encodeURIComponent(n).replace(/%3A/gi, ":")}`}">${esc(this.nomeDoNivel(n))}</a>`,
      )
      .join(` <span class="sep" aria-hidden="true">›</span> `);
  }

  // ---------- Toque ----------

  /** Abre a rota; o nível só vai para o endereço quando não é o de costume. */
  private ir(entidade: string | null, nivel: string) {
    const costume = entidade ? this.nivelDe(entidade) : TOPO;
    this.eventos.ir(entidade, nivel === costume ? null : nivel);
  }

  private tocar(id: string) {
    const el = this.cy.getElementById(id);
    if (id.startsWith("vertudo:")) return this.ir(null, el.data("nivel"));
    if (el.hasClass("externo")) {
      // Uma relação só: vai à outra ponta; várias: ao nível da parte do Estado onde elas estão.
      const alvo = el.data("alvo") as string;
      return alvo ? this.ir(alvo, this.nivelDe(alvo)) : this.ir(null, el.data("nivel"));
    }
    if (id.startsWith("regiao:")) return this.ir(null, this.nivel === TOPO ? this.nivelDaRegiao(id.slice(7)) : this.nivel);
    // Uma caixa que contém outras entra nela; as demais só se selecionam.
    if (id !== this.nivel && this.filhos.get(id)?.length) return this.ir(id, id);
    this.ir(id, this.nivel);
  }

  // ---------- Seleção ----------

  private externos: cytoscape.NodeCollection | null = null;

  /**
   * Destaca um nó e as relações diretas dele. A outra ponta, se está no nível, ganha a aresta com o
   * nome da relação; se não está, a aresta vai para uma caixa externa (mudança 17 do plano).
   */
  selecionar(id: string | null, centralizar = false) {
    const cy = this.cy;
    this.selecionado = id;
    cy.batch(() => {
      this.externos?.remove();
      this.externos = null;
      cy.edges().remove();
      cy.nodes(".vizinho").removeClass("vizinho");
      cy.$(":selected").unselect();
      if (!id) return;
      const no = cy.getElementById(id);
      if (no.empty()) return;
      no.select();
      if (this.processo) return; // com um processo aberto, o destaque é dele
      const novos: ElementDefinition[] = [];
      const fora = new Map<string, { rels: Rel[]; outros: Set<string> }>();
      const verbo = (r: Rel) => (r[3] === "variacao" ? t("exceção a") : this.dados.nomeDe("relacao", r[3]));
      for (const r of this.relacoesDe.get(id) ?? []) {
        if (r[3] !== "variacao" && this.gruposOcultos.has(this.dados.grupoDe(r[3]))) continue;
        const outro = r[1] === id ? r[2] : r[1];
        const noOutro = cy.getElementById(outro);
        if (noOutro.nonempty() && !noOutro.hasClass("quadro")) {
          if (cy.getElementById(r[0]).empty() && !novos.some((x) => x.data.id === r[0])) novos.push({ group: "edges", data: { id: r[0], source: r[1], target: r[2], verbo: verbo(r) } });
          continue;
        }
        const rep = this.representante(outro);
        const g = fora.get(rep) ?? { rels: [], outros: new Set<string>() };
        g.rels.push(r);
        g.outros.add(outro);
        fora.set(rep, g);
      }
      // Representantes que estão no nível (no topo, quase todos) recebem a aresta agrupada.
      const externos = [...fora].sort((a, b) => b[1].rels.length - a[1].rels.length);
      const caixas: [string, { rels: Rel[]; outros: Set<string> }][] = [];
      for (const [rep, g] of externos) {
        // No topo, uma parte do Estado está à vista: a ligação vai para o "Ver tudo" dela (ou para o quadro).
        let alvo = rep;
        if (this.nivel === TOPO && rep.startsWith("regiao:") && cy.getElementById(`vertudo:${rep.slice(7)}`).nonempty()) alvo = `vertudo:${rep.slice(7)}`;
        const noAlvo = cy.getElementById(alvo);
        if (alvo !== id && noAlvo.nonempty() && (!noAlvo.hasClass("quadro") || this.nivel === TOPO)) {
          const sai = g.rels.some((r) => r[1] === id);
          novos.push({
            group: "edges",
            data: { id: `agrupada:${rep}`, source: sai ? id : alvo, target: sai ? alvo : id, verbo: g.rels.length > 1 ? t("{n} ligações", { n: g.rels.length }) : verbo(g.rels[0]) },
            classes: "externa",
          });
        } else caixas.push([rep, g]);
      }
      // As outras pontas fora do nível: até 12 caixas à direita do quadro; o resto em "outros".
      const bb = cy.nodes().boundingBox();
      const visiveis = caixas.length > MAX_EXTERNAS ? caixas.slice(0, MAX_EXTERNAS - 1) : caixas;
      const resto = caixas.slice(visiveis.length);
      const w = LARGURA_EXTERNA;
      const aDireita = this.colunaExterna;
      const lista: { chave: string; rotulo: string; alvo?: string; nivel?: string; rels: Rel[] }[] = visiveis.map(([rep, g]) => {
        const unico = g.outros.size === 1 ? [...g.outros][0] : undefined;
        const nome = unico ? this.arq.nos[unico].n : this.nomeDoNivel(rep);
        return { chave: rep, rotulo: g.rels.length > 1 ? `${nome}\n${t("{n} ligações", { n: g.rels.length })}` : nome, alvo: unico, nivel: rep.startsWith("regiao:") ? this.nivelDaRegiao(rep.slice(7)) : this.nivelDe(rep), rels: g.rels };
      });
      if (resto.length) {
        const n = resto.reduce((s, [, g]) => s + g.rels.length, 0);
        lista.push({ chave: "outros", rotulo: t("Outros: {n} ligações", { n }), nivel: TOPO, rels: resto.flatMap(([, g]) => g.rels) });
      }
      lista.forEach((x, i) => {
        const idExt = `externo:${x.chave}`;
        novos.push({
          group: "nodes",
          data: { id: idExt, rotulo: x.rotulo, cor: cor("--tinta-3"), w, h: ALTURA, texto: `${w - 16}px`, alvo: x.alvo, nivel: x.nivel },
          position: aDireita ? { x: bb.x2 + 80 + w / 2, y: bb.y1 + 40 + i * (ALTURA + VAO_Y) } : { x: bb.x1 + 24 + w / 2, y: bb.y2 + 60 + ALTURA / 2 + i * (ALTURA + VAO_Y) },
          classes: "externo",
        });
        const sai = x.rels.some((r) => r[1] === id);
        novos.push({ group: "edges", data: { id: `ext:${x.chave}`, source: sai ? id : idExt, target: sai ? idExt : id, verbo: x.rels.length === 1 ? verbo(x.rels[0]) : "" }, classes: "externa" });
      });
      const adicionados = cy.add(novos);
      if (adicionados.edges().length > MAX_ROTULOS) adicionados.edges().addClass("sem-rotulo");
      this.externos = adicionados.nodes();
      adicionados.edges().connectedNodes().not(no).addClass("vizinho");
    });
    if (!id || !centralizar) return;
    const no = cy.getElementById(id);
    if (no.empty() || no.hasClass("quadro")) return;
    // Só move se o nó não estiver à vista. No celular a folha cobre a metade de baixo.
    const p = no.renderedPosition();
    const alto = cy.height() < 600 && cy.width() < 760 ? cy.height() / 2 : cy.height();
    if (p.x > 40 && p.x < cy.width() - 40 && p.y > 40 && p.y < alto - 40) return;
    const zoom = cy.zoom();
    const pos = no.position();
    cy.animate({ pan: { x: cy.width() / 2 - pos.x * zoom, y: (alto / 2) - pos.y * zoom } }, { duration: 250 });
  }

  reaplicarEstilo() {
    this.cy.style(estilo());
    this.cy.nodes().forEach((n) => {
      const no = this.arq.nos[n.id()];
      if (no) n.data("cor", corDoPoder(no.p));
      else if (n.id().startsWith("regiao:")) n.data("cor", corDoPoder(n.id().slice(7)));
    });
  }

  mostrarGrupo(grupo: string, visivel: boolean) {
    if (visivel) this.gruposOcultos.delete(grupo);
    else this.gruposOcultos.add(grupo);
    this.selecionar(this.selecionado);
  }

  /** Camada de avisos: borda de alerta e ⚠ no rótulo dos nós afetados (cor e símbolo, nunca só cor). */
  mostrarAvisos(visivel: boolean) {
    this.comAvisos = visivel;
    this.cy.batch(() =>
      this.cy.nodes().forEach((n) => {
        const no = this.arq.nos[n.id()];
        if (!no || n.hasClass("quadro")) return;
        n.data("rotulo", this.rotulo(n.id(), no));
        n.data("base", n.data("rotulo"));
        n.toggleClass("com-aviso", visivel && this.avisos.has(n.id()));
      }),
    );
    this.marcarProcesso();
  }

  // ---------- Processo ----------

  /** Processo ativo: os atores que estão no nível ganham borda forte e os números das etapas no rótulo. */
  mostrarProcesso(processo: Entidade | null) {
    this.processo = processo;
    this.marcarProcesso();
    this.selecionar(this.selecionado);
  }

  private marcarProcesso() {
    const cy = this.cy;
    cy.batch(() => {
      cy.nodes(".estacao").forEach((n) => {
        n.removeClass("estacao estacao-ativa");
        n.data("rotulo", n.data("base"));
      });
      cy.elements().removeClass("apagado");
      const p = this.processo;
      if (!p?.etapas) return;
      const etapasPorNo = new Map<string, number[]>();
      (p.etapas as Etapa[]).forEach((etapa, i) => {
        for (const ator of etapa.atores) {
          // O ator ou, se ele não está no nível, a caixa que o contém aqui.
          let x: string | undefined = ator in this.arq.nos ? ator : undefined;
          while (x && cy.getElementById(x).empty()) x = this.arq.nos[x]?.pai;
          if (x && !cy.getElementById(x).hasClass("quadro")) etapasPorNo.set(x, [...new Set([...(etapasPorNo.get(x) ?? []), i + 1])]);
        }
      });
      for (const [id, numeros] of etapasPorNo) {
        const n = cy.getElementById(id);
        n.addClass("estacao");
        n.data("rotulo", `(${listaDeEtapas(numeros)}) ${n.data("base")}`);
      }
      cy.nodes().not(".estacao").not(".quadro").addClass("apagado");
    });
  }

  /** Destaca os atores de uma etapa do processo ativo. */
  focarEtapa(etapa: Etapa | null) {
    const cy = this.cy;
    cy.nodes(".estacao-ativa").removeClass("estacao-ativa");
    if (!etapa) return;
    const atores = cy.collection();
    for (const a of etapa.atores) {
      let x: string | undefined = a in this.arq.nos ? a : undefined;
      while (x && cy.getElementById(x).empty()) x = this.arq.nos[x]?.pai;
      if (x) atores.merge(cy.getElementById(x).not(".quadro"));
    }
    atores.addClass("estacao-ativa");
    if (atores.nonempty()) cy.animate({ fit: { eles: atores, padding: 120 }, zoom: { level: Math.max(cy.zoom(), ZOOM_LEITURA) } } as never, { duration: 300 });
  }
}
