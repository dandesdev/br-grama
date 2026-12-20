// Aba "Dinheiro" (D48, D79): quanto a União pagou no último ano fechado. No alto, o total e um
// mosaico em que a área de cada bloco é o que um órgão orçamentário pagou; escolher um Poder (ou o
// bloco "Outros") aproxima o mosaico dessa parte, e o caminho no alto volta. Abaixo, as mesmas
// contas em barras, com o valor escrito ao lado: por Poder, os repasses a estados, municípios e
// outros (D24 c), os órgãos com orçamento próprio, os fundos e os recursos sob supervisão.
import { classeDoPoder } from "./cores.ts";
import { Dados, normalizar, reais, type Entidade, type ValoresOrcamento } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const PODERES = [
  { id: "org:poder-executivo-federal", nome: t("Executivo"), poder: "executivo" },
  { id: "org:poder-judiciario", nome: t("Judiciário"), poder: "judiciario" },
  { id: "org:poder-legislativo-federal", nome: t("Legislativo"), poder: "legislativo" },
  { id: "org:ministerio-publico-da-uniao", nome: t("Ministério Público da União"), poder: "funcoes" },
  { id: "org:dpu", nome: t("Defensoria Pública da União"), poder: "funcoes" },
  { id: "org:cnmp", nome: t("Conselho Nacional do Ministério Público"), poder: "funcoes" },
];
const AGREGADOS = new Set(["ente:uniao", ...PODERES.slice(0, 3).map((p) => p.id), "org:justica-federal", "org:justica-do-trabalho", "org:justica-eleitoral", "org:ministerio-publico-da-uniao"]);

/** Grupos do mosaico: os três Poderes e, juntos, o Ministério Público e a Defensoria. */
const GRUPOS: [string, () => string][] = [
  ["executivo", () => t("Executivo")],
  ["judiciario", () => t("Judiciário")],
  ["legislativo", () => t("Legislativo")],
  ["funcoes", () => t("Ministério Público e Defensoria")],
];

/** Destinos dos repasses, na ordem em que aparecem. */
const DESTINOS: [string, string, string][] = [
  ["estados", t("Estados e DF"), "ente"],
  ["municipios", t("Municípios"), "ente"],
  ["outros", t("Fundos, bancos e partidos"), ""],
];

interface Barra { id: string; rotulo: string; valor: number; titulo: string; sub?: string; anterior?: number; poder?: string }

/** Um órgão orçamentário no mosaico: nenhum está dentro de outro. */
interface Bloco { id: string; nome: string; sigla?: string; valor: number; grupo: string; poder: string; titulo: string }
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

export class Dinheiro {
  private filtroPoder = "";
  private busca = "";
  private blocos: Bloco[] = [];
  private total = 0;
  /** O mosaico mostra um grupo (ou tudo) e pode ter descido uma ou mais vezes no bloco "Outros". */
  private grupo = "";
  private descidas = 0;

  constructor(private el: HTMLElement, private dados: Dados, private aoEscolher: (id: string) => void) {
    el.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-id],[data-grupo],[data-outros],[data-descidas]");
      if (!alvo) return;
      const d = alvo.dataset;
      if (d.id) return this.aoEscolher(d.id);
      if (d.grupo !== undefined) [this.grupo, this.descidas] = [d.grupo, 0];
      else if (d.outros !== undefined) this.descidas++;
      else if (d.descidas !== undefined) this.descidas = Number(d.descidas);
      this.desenharMosaico(true);
    });
    el.addEventListener("input", (ev) => {
      const alvo = ev.target as HTMLInputElement | HTMLSelectElement;
      if (alvo.id === "dinheiro-poder") this.filtroPoder = alvo.value;
      else if (alvo.id === "dinheiro-busca") this.busca = normalizar(alvo.value.trim());
      else return;
      this.el.querySelector("#dinheiro-orgaos")!.innerHTML = this.listaOrgaos();
    });
    // O mosaico se ajusta ao tamanho da área (e se desenha quando a aba aparece).
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.desenharMosaico()).observe(el);
  }

  private barras(itens: Barra[], max = Math.max(...itens.map((i) => i.valor))): string {
    if (!itens.length) return `<p class="intro">${t("Nada a mostrar com esse filtro.")}</p>`;
    return `<table class="barras"><tbody>${itens
      .map(
        (i) => `<tr class="${classeDoPoder(i.poder)}" title="${esc(i.titulo)}">
          <th scope="row"><button class="link" data-id="${esc(i.id)}">${esc(i.rotulo)}</button>${i.sub ? `<div class="sub">${esc(i.sub)}</div>` : ""}</th>
          <td class="trilho"><span class="barra-valor" style="width:${Math.max(0.3, (100 * i.valor) / max)}%"></span></td>
          <td class="valor">${reais(i.valor, true)}${this.variacao(i)}</td>
        </tr>`,
      )
      .join("")}</tbody></table>`;
  }

  /** Variação sobre o exercício anterior (D57), quando a série tem os dois anos. */
  private variacao(i: Barra): string {
    if (!i.anterior || i.anterior <= 0) return "";
    const p = (100 * (i.valor - i.anterior)) / i.anterior;
    const txt = `${p >= 0 ? "+" : "−"}${Math.abs(p).toFixed(0)}%`;
    return ` <span class="variacao" title="${t("Sobre {valor} no ano anterior", { valor: reais(i.anterior) })}">${txt}</span>`;
  }

  /** Pagamentos do exercício anterior ao da métrica, se houver. */
  private anterior(m: Entidade, serie: Entidade[]): number | undefined {
    const a = serie.find((x) => (x.exercicio as number) === (m.exercicio as number) - 1);
    return a ? (a.valores as ValoresOrcamento).pagamentos_totais : undefined;
  }

  private titulo(m: Entidade): string {
    const v = m.valores as ValoresOrcamento;
    return [t("Pago em {ano}: {valor}", { ano: m.exercicio as number, valor: reais(v.pagamentos_totais) }), v.dotacao_atualizada !== undefined ? t("Dotação atualizada: {valor}", { valor: reais(v.dotacao_atualizada) }) : "", v.restos_a_pagar_pagos ? t("Inclui {valor} de restos a pagar de anos anteriores", { valor: reais(v.restos_a_pagar_pagos) }) : ""]
      .filter(Boolean)
      .join("\n");
  }

  private poderDe(e: Entidade | undefined): string {
    if (!e) return "";
    if (["ministerio-publico", "defensoria-publica", "ministerio-publico-orgao-de-controle"].includes(e.tipo_orgao as string)) return "funcoes";
    return (e.poder as string) === "funcoes-essenciais-a-justica" ? "funcoes" : ((e.poder as string) ?? "");
  }

  private listaOrgaos(): string {
    const itens = this.dados
      .todosOrcamentos()
      .filter((m) => !AGREGADOS.has(m.de as string) && !(m.de as string).startsWith("obj:"))
      .map((m) => ({ m, e: this.dados.get(m.de as string) }))
      .filter(({ e }) => !this.filtroPoder || this.poderDe(e) === this.filtroPoder)
      .filter(({ e }) => !this.busca || normalizar(`${e?.nome ?? ""} ${e?.sigla ?? ""}`).includes(this.busca))
      .sort((a, b) => (b.m.valores as ValoresOrcamento).pagamentos_totais - (a.m.valores as ValoresOrcamento).pagamentos_totais)
      .map(({ m, e }) => ({
        id: m.de as string,
        rotulo: e?.nome ?? (m.de as string),
        valor: (m.valores as ValoresOrcamento).pagamentos_totais,
        titulo: this.titulo(m),
        sub: e?.contido_em ? this.dados.get(e.contido_em as string)?.nome : undefined,
        anterior: this.anterior(m, this.dados.serieOrcamento(m.de as string)),
        poder: this.poderDe(e),
      }));
    return this.barras(itens);
  }

  // ---------- Mosaico ----------

  /**
   * Os órgãos orçamentários, que não se sobrepõem: no Executivo, cada órgão da lei orçamentária
   * (ministérios, Presidência, AGU, CGU); no Judiciário e no Legislativo, cada ramo ou Casa; e o
   * MPU, a DPU e o CNMP. O recorte de cada métrica diz qual é qual.
   */
  private orgaosOrcamentarios(): Bloco[] {
    const d = this.dados;
    const codigos = (id: string) => (d.orcamentoDe(id)?.recorte as { poderes?: string[] } | undefined)?.poderes ?? [];
    const grupoDoCodigo = new Map<string, string>();
    for (const p of PODERES) for (const c of codigos(p.id)) grupoDoCodigo.set(c, p.poder);
    const blocos: Bloco[] = [];
    for (const m of d.todosOrcamentos()) {
      const id = m.de as string;
      const recorte = (m.recorte ?? {}) as { orgao_orcamentario?: string; poderes?: string[] };
      let grupo = "";
      if (recorte.orgao_orcamentario) grupo = "executivo";
      else if (recorte.poderes?.length === 1 && grupoDoCodigo.has(recorte.poderes[0]) && !PODERES.slice(0, 3).some((p) => p.id === id)) grupo = grupoDoCodigo.get(recorte.poderes[0])!;
      if (!grupo) continue;
      const e = d.get(id);
      blocos.push({ id, nome: e?.nome ?? id, sigla: e?.sigla, valor: (m.valores as ValoresOrcamento).pagamentos_totais, grupo, poder: this.poderDe(e) || grupo, titulo: this.titulo(m) });
    }
    return blocos.sort((a, b) => b.valor - a.valor);
  }

  /** Separa os blocos que aparecem sozinhos dos pequenos, que vão juntos em "Outros". */
  private repartir(lista: Bloco[]): { grandes: Bloco[]; pequenos: Bloco[] } {
    const total = lista.reduce((s, b) => s + b.valor, 0);
    let corte = lista.findIndex((b, i) => i >= MAX_BLOCOS - 1 || b.valor / total < PARTE_MINIMA);
    if (corte < 0 || lista.length - corte < 2) corte = lista.length;
    return { grandes: lista.slice(0, corte), pequenos: lista.slice(corte) };
  }

  private desenharMosaico(focar = false) {
    const area = this.el.querySelector<HTMLElement>(".mosaico");
    if (!area || !area.clientWidth) return;
    let lista = this.grupo ? this.blocos.filter((b) => b.grupo === this.grupo) : this.blocos;
    let descidas = 0;
    for (; descidas < this.descidas; descidas++) {
      const { pequenos } = this.repartir(lista);
      if (!pequenos.length) break;
      lista = pequenos;
    }
    this.descidas = descidas;
    const { grandes, pequenos } = this.repartir(lista);
    const totalVista = lista.reduce((s, b) => s + b.valor, 0);
    const somaPequenos = pequenos.reduce((s, b) => s + b.valor, 0);
    const itens: { bloco?: Bloco; valor: number }[] = grandes.map((b) => ({ bloco: b, valor: b.valor }));
    if (pequenos.length) itens.push({ valor: somaPequenos });
    itens.sort((a, b) => b.valor - a.valor);
    const [W, H] = [area.clientWidth, area.clientHeight];
    const caixas = quadricular(itens.map((i) => i.valor), W, H);
    const pct = (v: number) => {
      const p = (100 * v) / totalVista;
      return `${p >= 10 ? p.toFixed(0) : p.toLocaleString(LOCALE, { maximumFractionDigits: 1 })}%`;
    };
    area.innerHTML = itens
      .map((item, i) => {
        const c = caixas[i];
        // O que cabe escrito depende do tamanho do bloco; o resto fica no título (ao passar o mouse) e nas barras abaixo.
        const tamanho = c.w >= 230 && c.h >= 150 ? "g" : c.w >= 118 && c.h >= 70 ? "m" : c.w >= 62 && c.h >= 38 ? "p" : c.w >= 34 && c.h >= 20 ? "pp" : "";
        const estilo = `left:${((100 * c.x) / W).toFixed(3)}%;top:${((100 * c.y) / H).toFixed(3)}%;width:${((100 * c.w) / W).toFixed(3)}%;height:${((100 * c.h) / H).toFixed(3)}%`;
        const b = item.bloco;
        if (!b) {
          const nome = t("Outros {n} órgãos", { n: pequenos.length });
          return `<button type="button" class="bloco-m bloco-outros t-${tamanho}" data-outros style="${estilo}" title="${esc(`${nome}\n${reais(somaPequenos)} (${pct(somaPequenos)})\n${t("Clique para ver cada um")}`)}"><span class="bm-nome">${tamanho === "pp" ? "+" : esc(nome)}</span>${tamanho === "g" || tamanho === "m" || tamanho === "p" ? `<span class="bm-valor">${reais(somaPequenos, true)}</span>` : ""}${tamanho === "g" || tamanho === "m" ? `<span class="bm-parte">${pct(somaPequenos)} · ${t("ver cada um")}</span>` : ""}</button>`;
        }
        const curto = b.sigla ?? b.nome;
        const nome = tamanho === "g" || tamanho === "m" ? b.nome : tamanho ? curto : "";
        return `<button type="button" class="bloco-m ${classeDoPoder(b.poder)} t-${tamanho}" data-id="${esc(b.id)}" style="${estilo}" title="${esc(`${b.nome}\n${pct(b.valor)}\n${b.titulo}`)}" aria-label="${esc(`${b.nome}: ${reais(b.valor)} (${pct(b.valor)})`)}">${nome ? `<span class="bm-nome">${esc(nome)}</span>` : ""}${
          tamanho === "g" || tamanho === "m" || tamanho === "p" ? `<span class="bm-valor">${reais(b.valor, true)}</span>` : ""
        }${tamanho === "g" || tamanho === "m" ? `<span class="bm-parte">${pct(b.valor)}</span>` : ""}</button>`;
      })
      .join("");

    // O caminho: União › Poder › Outros. Cada passo volta para ali.
    const passos: string[] = [];
    const passo = (rotulo: string, attrs: string, atual: boolean) => (atual ? `<span class="atual">${esc(rotulo)}</span>` : `<button type="button" class="link" ${attrs}>${esc(rotulo)}</button>`);
    const nomeGrupo = GRUPOS.find(([g]) => g === this.grupo)?.[1]();
    passos.push(passo(t("União"), `data-grupo=""`, !this.grupo && !this.descidas));
    if (nomeGrupo) passos.push(passo(nomeGrupo, `data-grupo="${this.grupo}"`, !this.descidas));
    for (let i = 1; i <= this.descidas; i++) passos.push(passo(t("Outros"), `data-descidas="${i}"`, i === this.descidas));
    const trilha = this.el.querySelector<HTMLElement>(".mosaico-trilha")!;
    trilha.innerHTML = `${passos.join(` <span class="sep" aria-hidden="true">›</span> `)} <span class="mosaico-total">${t("{valor} em {n} órgãos", { valor: reais(totalVista), n: lista.length })}</span>`;
    for (const chip of this.el.querySelectorAll<HTMLElement>(".mosaico-grupos [data-grupo]")) chip.setAttribute("aria-pressed", String(chip.dataset.grupo === this.grupo));
    if (focar) trilha.querySelector<HTMLElement>("button:last-of-type")?.focus({ preventScroll: true });
  }

  /** Quantos blocos o mosaico mostra (para as medições). */
  contar(): number {
    return this.el.querySelectorAll(".bloco-m").length;
  }

  mostrar() {
    // Monta uma vez: voltar à aba mantém os filtros e a escolha (D69).
    if (this.el.childElementCount) return this.desenharMosaico();
    const d = this.dados;
    const uniao = d.orcamentoDe("ente:uniao");
    if (!uniao) {
      this.el.innerHTML = `<p class="intro">${t("Ainda não há dados de orçamento.")}</p>`;
      return;
    }
    const ano = uniao.exercicio as number;
    const serieU = d.serieOrcamento("ente:uniao");
    const vu = uniao.valores as ValoresOrcamento;
    const supU = (uniao.sob_supervisao as { valores: ValoresOrcamento } | undefined)?.valores.pagamentos_totais ?? 0;

    const poderes: Barra[] = PODERES.map((p) => ({ p, m: d.orcamentoDe(p.id) }))
      .filter((x): x is { p: (typeof PODERES)[number]; m: Entidade } => !!x.m)
      .map(({ p, m }) => ({ id: p.id, rotulo: p.nome, valor: (m.valores as ValoresOrcamento).pagamentos_totais, titulo: this.titulo(m), anterior: this.anterior(m, d.serieOrcamento(p.id)), poder: p.poder }));

    const supervisao: Barra[] = d
      .todosOrcamentos()
      .filter((m) => m.sob_supervisao && !AGREGADOS.has(m.de as string) && !(m.de as string).startsWith("org:poder"))
      .map((m) => ({ m, s: (m.sob_supervisao as { valores: ValoresOrcamento }).valores }))
      .filter(({ s }) => s.pagamentos_totais > 1e8)
      .sort((a, b) => b.s.pagamentos_totais - a.s.pagamentos_totais)
      .map(({ m, s }) => ({ id: m.de as string, rotulo: d.get(m.de as string)?.nome ?? (m.de as string), valor: s.pagamentos_totais, titulo: t("Pagamentos em {ano} dos recursos sob supervisão: {valor}", { ano, valor: reais(s.pagamentos_totais) }), poder: this.poderDe(d.get(m.de as string)) }));

    const fundos: Barra[] = d
      .todosOrcamentos()
      .filter((m) => (m.de as string).startsWith("obj:"))
      .sort((a, b) => (b.valores as ValoresOrcamento).pagamentos_totais - (a.valores as ValoresOrcamento).pagamentos_totais)
      .map((m) => ({ id: m.de as string, rotulo: d.get(m.de as string)?.nome ?? (m.de as string), valor: (m.valores as ValoresOrcamento).pagamentos_totais, titulo: this.titulo(m) }));

    const destino = (r: Entidade | undefined) => {
      const para = (r?.para as string) ?? "";
      return para === "ente:arquetipo-estadual" ? "estados" : para === "ente:arquetipo-municipal" ? "municipios" : "outros";
    };
    const grupos = new Map<string, Barra[]>();
    for (const f of d.todosFluxos()) {
      const r = d.get(f.repasse as string);
      const g = destino(r);
      grupos.set(g, [
        ...(grupos.get(g) ?? []),
        { id: f.repasse as string, rotulo: (r?.nome as string) ?? (f.repasse as string), valor: (f.valores as ValoresOrcamento).pagamentos_totais, titulo: t("Pagamentos em {ano}: {valor}", { ano, valor: reais((f.valores as ValoresOrcamento).pagamentos_totais) }), anterior: this.anterior(f, d.serieFluxo(f.repasse as string)), poder: DESTINOS.find(([x]) => x === g)?.[2] },
      ]);
    }
    const maxFluxo = Math.max(...[...grupos.values()].flat().map((b) => b.valor));
    const repasses = DESTINOS.filter(([g]) => grupos.has(g))
      .map(([g, nome]) => {
        const itens = grupos.get(g)!.sort((a, b) => b.valor - a.valor);
        const total = itens.reduce((s, b) => s + b.valor, 0);
        return `<h4>${esc(nome)} <span class="sub">${reais(total, true)}</span></h4>${this.barras(itens, maxFluxo)}`;
      })
      .join("");

    this.blocos = this.orgaosOrcamentarios();
    this.total = this.blocos.reduce((s, b) => s + b.valor, 0);
    const maxAno = Math.max(...serieU.map((m) => (m.valores as ValoresOrcamento).pagamentos_totais));
    const colunas = serieU
      .map((m) => {
        const v = (m.valores as ValoresOrcamento).pagamentos_totais;
        return `<div class="coluna-ano${m === uniao ? " atual" : ""}"><span class="coluna-valor">${reais(v, true)}</span><span class="coluna-barra" style="height:${(100 * v) / maxAno}%"></span><span class="coluna-rotulo">${m.exercicio}</span></div>`;
      })
      .join("");
    const chips = [["", t("Tudo")] as [string, string], ...GRUPOS.map(([g, n]): [string, string] => [g, n()])]
      .map(([g, n]) => `<button type="button" class="chip-filtro ${g ? classeDoPoder(g) : ""}" data-grupo="${g}" aria-pressed="${g === this.grupo}">${g ? `<span class="ponto-poder"></span>` : ""}${esc(n)}</button>`)
      .join("");

    this.el.innerHTML = `<div class="pagina">
      <header class="cabecalho dinheiro-topo">
        <div>
          <p class="olho">${t("Dinheiro")}</p>
          <h2>${t("Dinheiro da União em {ano}", { ano })}</h2>
          <p class="intro">${t("Quanto cada parte do Estado federal pagou no último ano fechado e quanto a União repassou a estados, municípios e outros. Valores pagos no ano, inclusive restos a pagar de anos anteriores; a dotação aprovada aparece ao passar o mouse e no painel. Fonte: Tesouro Nacional.")}</p>
        </div>
      </header>
      <div class="cifras-dinheiro">
        <div class="cifra-grande">
          <span class="rotulo">${t("Pago pelos órgãos")}</span>
          <strong>${reais(vu.pagamentos_totais)}</strong>
        </div>
        <div class="cifra-grande segunda">
          <span class="rotulo">${t("Recursos sob supervisão: encargos, aposentadorias civis, transferências, crédito e dívida")}</span>
          <strong>${reais(supU)}</strong>
        </div>
        ${serieU.length > 1 ? `<figure class="colunas-ano" aria-label="${esc(t("Pago pelos órgãos em cada ano"))}"><div class="colunas">${colunas}</div><figcaption>${t("Pago pelos órgãos em cada ano, em valores correntes")}</figcaption></figure>` : ""}
      </div>
      <section class="cartao-secao">
        <h3>${t("Para onde foi")}</h3>
        <p class="intro">${t("Cada bloco é um órgão do orçamento e a área é o que ele pagou em {ano}. A cor é o Poder. Escolha um Poder ou o bloco \"Outros\" para ver de perto; clique num órgão para abrir a página dele.", { ano })}</p>
        <div class="mosaico-grupos filtros-poder" role="group" aria-label="${t("O que o mosaico mostra")}">${chips}</div>
        <nav class="mosaico-trilha trilha" aria-label="${t("Onde você está no mosaico")}"></nav>
        <div class="mosaico" role="group" aria-label="${t("Mosaico dos pagamentos por órgão")}"></div>
        ${this.total > vu.pagamentos_totais ? `<p class="nota-legenda">${t("A soma dos blocos passa do total da União em {diferenca}: o total desconta os pagamentos de um órgão federal a outro, que nos blocos aparecem dos dois lados.", { diferenca: reais(this.total - vu.pagamentos_totais) })}</p>` : ""}
      </section>
      <section class="cartao-secao">
        <h3>${t("Por Poder")}</h3>
        ${serieU.length > 1 ? `<p class="intro">${t("A porcentagem ao lado de cada barra compara com {anterior}, em valores correntes, sem correção pela inflação; num órgão, pode refletir mudança de estrutura e não só de gasto.", { anterior: ano - 1 })}</p>` : ""}
        ${this.barras(poderes)}
      </section>
      <section class="cartao-secao">
        <h3>${t("Repasses pagos em {ano}, pela relação que os prevê", { ano })}</h3>
        <p class="intro">${t("Cada barra é uma relação \"repassa recursos\" do mapa. Os repasses aos estados e municípios saem, em boa parte, dos recursos sob supervisão do Ministério da Fazenda.")}</p>
        ${repasses}
      </section>
      <section class="cartao-secao">
        <h3>${t("Órgãos com orçamento próprio")}</h3>
        <p class="intro">${t("Ministérios incluem as entidades vinculadas a eles (a Anvisa entra no Ministério da Saúde e aparece também sozinha). Órgãos sem unidade orçamentária própria, como as secretarias da Presidência, não aparecem. Estatais que não dependem do Tesouro (Caixa, Banco do Brasil, Petrobras) também não: elas entram só no orçamento de investimento (CF, art. 165, § 5º, II), que esta base não traz.")}</p>
        <div class="filtros matriz-filtros">
          <select id="dinheiro-poder" aria-label="${t("Filtrar por Poder")}">
            <option value="">${t("Todos os Poderes")}</option>
            <option value="executivo">${t("Executivo")}</option>
            <option value="judiciario">${t("Judiciário")}</option>
            <option value="legislativo">${t("Legislativo")}</option>
            <option value="funcoes">${t("Funções essenciais à Justiça")}</option>
          </select>
          <input id="dinheiro-busca" type="search" placeholder="${t("Filtrar pelo nome…")}" aria-label="${t("Filtrar órgãos pelo nome")}" />
        </div>
        <div id="dinheiro-orgaos">${this.listaOrgaos()}</div>
      </section>
      <section class="cartao-secao">
        <h3>${t("Fundos")}</h3>
        <p class="intro">${t("Fundos com unidade orçamentária própria. O que eles pagam já está contado no ministério a que pertencem.")}</p>
        ${this.barras(fundos)}
      </section>
      <section class="cartao-secao">
        <h3>${t("Recursos sob supervisão")}</h3>
        <p class="intro">${t("Na lei orçamentária, encargos financeiros da União (inclusive sentenças judiciais), aposentadorias e pensões civis, transferências a estados, DF e municípios (inclusive o Fundo Constitucional do DF), operações oficiais de crédito e o refinanciamento da dívida são órgãos próprios, supervisionados por um ministério. Ficam fora do valor do ministério para não parecer que o Ministério da Fazenda gasta trilhões consigo mesmo. Só o refinanciamento da dívida (rolagem) passa de R$ 2 trilhões.")}</p>
        ${this.barras(supervisao)}
      </section>
    </div>`;
    this.desenharMosaico();
  }
}
