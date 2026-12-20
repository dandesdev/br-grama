// Aba Processos (D69 c, D72): a lista pesquisável dos processos, agrupada pelo Poder que mais age
// em cada um, com um filtro por Poder que mostra todo processo em que ele age (um processo pode
// envolver vários). Os ciclos (orçamento, eleições) ficam à parte. Escolher um processo abre as
// etapas: em raias no desktop (D33) e em lista no celular.
import { classeDoPoder } from "./cores.ts";
import { normalizar, type Dados, type Entidade } from "./dados.ts";
import { t } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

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
  /** Em quantas etapas cada Poder age, na ordem de `poderes`, e quantas etapas o processo tem. */
  private etapas = new Map<string, { total: number; por: number[] }>();

  constructor(private el: HTMLElement, private dados: Dados) {
    for (const r of dados.registros)
      if (r.tipo === "processo") {
        this.poderes.set(r.id, (r.poderes as string[] | undefined) ?? []);
        this.etapas.set(r.id, { total: (r.etapas_n as number | undefined) ?? 0, por: (r.poderes_n as number[] | undefined) ?? [] });
      }
  }

  private cartao(p: Entidade): string {
    // Quem age: uma faixa com a parte de cada Poder nas etapas e, abaixo, os nomes (a cor nunca vai sozinha, D77).
    const poderes = this.poderes.get(p.id) ?? [];
    const { total, por } = this.etapas.get(p.id) ?? { total: 0, por: [] };
    const faixa = por.length
      ? `<span class="faixa-poderes" aria-hidden="true">${poderes.map((g, i) => `<span class="${classeDoPoder(g)}" style="flex-grow:${por[i]}"></span>`).join("")}</span>`
      : "";
    const quem = poderes.map((g) => `<span class="quem ${classeDoPoder(g)}"><span class="ponto-poder"></span>${esc(nomeDoGrupo(g))}</span>`).join("");
    return `<li><a class="cartao cartao-processo ${classeDoPoder(poderes[0])}" href="#/p/${p.id}">${faixa}<strong>${esc(p.nome)}</strong>${p.resumo ? `<span class="resumo-curto">${esc(p.resumo)}</span>` : ""}<small class="quem-age">${
      total ? `<span class="n-etapas">${total > 1 ? t("{n} etapas", { n: total }) : t("{n} etapa", { n: total })}</span>` : ""
    }${quem}</small></a></li>`;
  }

  private desenharListas() {
    const todos = [...this.dados.registrosDo("processo")]
      .filter((p) => !this.filtro || normalizar(`${p.nome} ${p.nome_pt ?? ""} ${p.resumo ?? ""}`).includes(this.filtro))
      .sort((a, b) => a.nome.localeCompare(b.nome));
    const linhas = todos.filter((p) => p.forma !== "ciclo");
    const ciclos = todos.filter((p) => p.forma === "ciclo");
    const ul = (lista: Entidade[]) => `<ul class="lista-processos">${lista.map((p) => this.cartao(p)).join("")}</ul>`;
    const titulo = (nome: string, n: number, grupo = "") => `<h3 class="titulo-grupo ${classeDoPoder(grupo)}"><span class="quadrado" aria-hidden="true"></span>${esc(nome)} <span class="sub">${n}</span></h3>`;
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
      .map(([g, n]) => `<button type="button" class="chip-filtro ${classeDoPoder(g)}" data-poder="${g}" aria-pressed="${g === this.poder}">${g ? `<span class="ponto-poder"></span>` : ""}${esc(n)}</button>`)
      .join("");
    const n = [...this.poderes.keys()].length;
    this.el.innerHTML = `<div class="pagina">
      <header class="cabecalho">
        <p class="olho">${t("{n} processos", { n })}</p>
        <h2>${t("Processos")}</h2>
        <p class="intro">${t("Como uma lei é feita, como um tribunal julga, como o orçamento é votado: cada processo, etapa por etapa, com quem age, os prazos e a base legal.")}</p>
      </header>
      <div class="filtros">
        <input id="processos-filtro" class="campo" type="search" placeholder="${t("Filtrar processos…")}" aria-label="${t("Filtrar processos")}" autocomplete="off">
        <div class="filtros-poder" role="group" aria-label="${t("Quem age")}">${chips}</div>
      </div>
      <p class="nota-legenda">${t("A faixa colorida de cada cartão mostra em quantas etapas cada Poder age.")}</p>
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
