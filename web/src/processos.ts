// Aba Processos (D69 c, D72, D81): a lista pesquisável dos processos, agrupada pelo Poder que mais age
// em cada um, com um filtro por Poder que mostra todo processo em que ele age (um processo pode
// envolver vários). Cada processo é uma linha com a sequência das etapas desenhada. Os ciclos (orçamento, eleições) ficam à parte. Escolher um processo abre as
// etapas: em raias no desktop (D33) e em lista no celular.
import { classeDoPoder } from "./cores.ts";
import { normalizar, type Dados, type Entidade } from "./dados.ts";
import { t } from "./i18n.ts";
import { cabecalho, esc } from "./pecas.ts";

/** Os grupos, na ordem da página; a chave é o Poder do ator (paginas.ts, poderDoAtor). */
const GRUPOS: [string, () => string][] = [
  ["legislativo", () => t("Legislativo")],
  ["executivo", () => t("Executivo")],
  ["judiciario", () => t("Judiciário")],
  ["funcoes-essenciais-a-justica", () => t("Funções essenciais à Justiça")],
  ["povo", () => t("Povo")],
  ["ente", () => t("Entes federativos")],
  ["nao-estatal", () => t("Não estatais")],
];
const nomeDoGrupo = (g: string) => GRUPOS.find(([x]) => x === g)?.[1]() ?? g;

export class ListaProcessos {
  private filtro = "";
  private poder = "";
  private montada = false;
  private poderes = new Map<string, string[]>();
  /** Quantas etapas o processo tem e a sequência delas, uma letra por etapa (paginas.ts, `seq`). */
  private etapas = new Map<string, { total: number; seq: string }>();

  constructor(private el: HTMLElement, private dados: Dados) {
    for (const r of dados.registros)
      if (r.tipo === "processo") {
        this.poderes.set(r.id, (r.poderes as string[] | undefined) ?? []);
        this.etapas.set(r.id, { total: (r.etapas_n as number | undefined) ?? 0, seq: (r.seq as string | undefined) ?? "" });
      }
  }

  private cartao(p: Entidade): string {
    // Uma linha por processo: o número de etapas, o nome e a sequência de quem age, uma casa por etapa
    // na cor do Poder que age nela (riscada quando agem Poderes diferentes). Os nomes dos Poderes vêm
    // escritos abaixo: a cor nunca vai sozinha (D77).
    const poderes = this.poderes.get(p.id) ?? [];
    const { total, seq } = this.etapas.get(p.id) ?? { total: 0, seq: "" };
    const casas = [...seq].map((c) => (c === "m" ? `<i class="varios"></i>` : c === "-" ? `<i class="sem"></i>` : `<i class="${classeDoPoder(poderes[Number(c)])}"></i>`)).join("");
    const quem = poderes.map((g) => `<span class="quem ${classeDoPoder(g)}"><span class="quadrado"></span>${esc(nomeDoGrupo(g))}</span>`).join("");
    const rotulo = total > 1 ? t("{n} etapas", { n: total }) : t("{n} etapa", { n: total });
    return `<li><a class="cartao cartao-processo ${classeDoPoder(poderes[0])}" href="#/p/${p.id}"><span class="lp-n" title="${esc(rotulo)}"><b>${total}</b><span class="so-leitor"> ${esc(total > 1 ? t("etapas") : t("etapa"))}</span></span><span class="lp-nome"><strong>${esc(p.nome)}</strong>${p.resumo ? `<span class="resumo-curto">${esc(p.resumo)}</span>` : ""}</span><span class="lp-quem">${casas ? `<span class="lp-seq" aria-hidden="true">${casas}</span>` : ""}<small class="quem-age">${quem}</small></span></a></li>`;
  }

  private desenharListas() {
    const todos = [...this.dados.registrosDo("processo")]
      .filter((p) => !this.filtro || normalizar(`${p.nome} ${p.nome_pt ?? ""} ${p.resumo ?? ""}`).includes(this.filtro))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    const linhas = todos.filter((p) => p.forma !== "ciclo");
    const ciclos = todos.filter((p) => p.forma === "ciclo");
    const ul = (lista: Entidade[]) => `<ul class="lista-processos">${lista.map((p) => this.cartao(p)).join("")}</ul>`;
    const titulo = (nome: string, n: number, grupo = "") => `<h3 class="titulo-grupo ${classeDoPoder(grupo)}"><span>${esc(nome)}</span> <span class="sub">${n}</span></h3>`;
    let html = "";
    if (this.poder) {
      // Um Poder escolhido: todo processo em que ele age, numa lista só.
      const dele = (l: Entidade[]) => l.filter((p) => this.poderes.get(p.id)?.includes(this.poder));
      const [l, c] = [dele(linhas), dele(ciclos)];
      if (l.length) html += `${titulo(t("Processos em que age: {poder}", { poder: nomeDoGrupo(this.poder) }), l.length, this.poder)}${ul(l)}`;
      if (c.length) html += `${titulo(t("Ciclos"), c.length)}${ul(c)}`;
    } else {
      // Todos: cada processo uma vez, no grupo do Poder que age em mais etapas.
      for (const [g, nome] of GRUPOS) {
        const doGrupo = linhas.filter((p) => this.poderes.get(p.id)?.[0] === g);
        if (doGrupo.length) html += `${titulo(nome(), doGrupo.length, g)}${ul(doGrupo)}`;
      }
      const sem = linhas.filter((p) => !GRUPOS.some(([g]) => g === this.poderes.get(p.id)?.[0]));
      if (sem.length) html += `${titulo(t("Outros"), sem.length)}${ul(sem)}`;
      if (ciclos.length) html += `${titulo(t("Ciclos"), ciclos.length)}${ul(ciclos)}`;
    }
    this.el.querySelector(".listas")!.innerHTML = html || `<p class="intro">${t("Nada encontrado")}</p>`;
  }

  mostrar() {
    if (this.montada) return;
    this.montada = true;
    const usados = new Set([...this.poderes.values()].flat());
    const opcoes: [string, string][] = [["", t("Todos")], ...GRUPOS.filter(([g]) => usados.has(g)).map(([g, n]): [string, string] => [g, n()])];
    const chips = opcoes
      .map(([g, n]) => `<button type="button" class="chip-filtro ${classeDoPoder(g)}" data-poder="${g}" aria-pressed="${g === this.poder}">${esc(n)}</button>`)
      .join("");
    this.el.innerHTML = `<div class="pagina">
      ${cabecalho("arcos", t("Processos"), t("Como uma lei é feita, como um tribunal julga, como o orçamento é votado: cada processo, etapa por etapa, com quem age, os prazos e a base legal.") + " " + t("Em cada linha, uma casa por etapa, na cor do Poder que age nela; a casa riscada é uma etapa em que agem Poderes diferentes, e a vazia, uma etapa sem ator, como um desfecho."))}
      <div class="filtros">
        <input id="processos-filtro" class="campo" type="search" placeholder="${t("Filtrar processos…")}" aria-label="${t("Filtrar processos")}" autocomplete="off">
        <div class="filtros-poder" role="group" aria-label="${t("Quem age")}">${chips}</div>
      </div>
      <div class="listas"></div>
    </div>`;
    this.el.querySelector("#processos-filtro")!.addEventListener("input", (ev) => {
      this.filtro = normalizar((ev.target as HTMLInputElement).value.trim());
      this.desenharListas();
    });
    this.el.querySelector(".filtros-poder")!.addEventListener("click", (ev) => {
      const b = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-poder]");
      if (!b) return;
      this.poder = b.dataset.poder!;
      for (const x of this.el.querySelectorAll<HTMLButtonElement>("[data-poder]")) x.setAttribute("aria-pressed", String(x === b));
      this.desenharListas();
    });
    this.desenharListas();
  }
}
