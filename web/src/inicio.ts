// Início (D70, D80, D84): a primeira tela. No alto, o título e a federação em três andares (cena.ts):
// os municípios, os estados e a União. Depois, os Poderes lado a lado, em colunas (pelo número de
// órgãos e cargos ou pelo dinheiro pago), as perguntas que levam às outras abas e as partes do
// Estado, cada uma numa faixa da sua cor, com os principais órgãos e cargos.
// Não carrega o organograma: abre rápido e funciona no celular. O desenho do Brasil chega depois
// do texto, num arquivo à parte.
// As faixas citam entidades pelo id; o nome vem sempre dos dados (e do inglês, quando é o caso).
import { Dados, numero, reais } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";
import type { Geo } from "./cena.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Bloco {
  titulo: () => string;
  /** Região do organograma (e classe de cor) da parte. */
  classe: string;
  ids: string[];
}

// Os principais órgãos e cargos de cada parte; o resto se acha pela busca ou dentro de cada página.
export const BLOCOS: Bloco[] = [
  { titulo: () => t("Povo"), classe: "povo", ids: ["org:eleitorado-nacional", "org:partidos-politicos"] },
  { titulo: () => t("Poder Legislativo"), classe: "legislativo", ids: ["org:congresso-nacional", "org:camara-dos-deputados", "org:senado-federal", "cargo:deputado-federal", "cargo:senador", "org:tcu"] },
  { titulo: () => t("Poder Executivo"), classe: "executivo", ids: ["cargo:presidente-da-republica", "cargo:vice-presidente-da-republica", "org:presidencia-da-republica", "org:poder-executivo-federal", "org:cgu", "org:banco-central", "org:agencias-reguladoras-federais", "org:empresas-estatais-federais"] },
  { titulo: () => t("Poder Judiciário"), classe: "judiciario", ids: ["org:stf", "org:stj", "org:cnj", "org:justica-federal", "org:justica-estadual", "org:justica-do-trabalho", "org:justica-eleitoral", "org:justica-militar-da-uniao"] },
  { titulo: () => t("Funções essenciais à Justiça"), classe: "funcoes", ids: ["org:ministerio-publico-da-uniao", "org:cnmp", "org:agu", "org:dpu", "org:oab"] },
  { titulo: () => t("Federação"), classe: "entes", ids: ["ente:uniao", "ente:arquetipo-estadual", "ente:arquetipo-municipal", "ente:df"] },
];

/** As colunas do gráfico dos Poderes, na ordem do organograma; no dinheiro, a quarta é o Ministério Público com a Defensoria (D48). */
const COLUNAS: { classe: string; nome: () => string; nomeNoDinheiro?: () => string }[] = [
  { classe: "legislativo", nome: () => t("Legislativo") },
  { classe: "executivo", nome: () => t("Executivo") },
  { classe: "judiciario", nome: () => t("Judiciário") },
  { classe: "funcoes", nome: () => t("Funções essenciais à Justiça"), nomeNoDinheiro: () => t("Ministério Público e Defensoria") },
];
type Modo = "orgaos" | "dinheiro";
/** Abaixo desta fração da altura, o texto não cabe dentro da coluna e vai em cima dela. */
const COLUNA_CURTA = 0.38;

const PERGUNTAS: { pergunta: () => string; href: string }[] = [
  { pergunta: () => t("Como uma lei é feita?"), href: "#/p/proc:lei-ordinaria" },
  { pergunta: () => t("Quem cuida de quê?"), href: "#/competencias" },
  { pergunta: () => t("Para onde vai o dinheiro?"), href: "#/dinheiro" },
  { pergunta: () => t("O que acontece em cada época do ano?"), href: "#/calendario" },
  { pergunta: () => t("Como tudo se liga?"), href: "#/mapa" },
];

export class Inicio {
  private cena: Promise<void> | null = null;
  private modo: Modo = "orgaos";

  constructor(private el: HTMLElement, private dados: Dados) {}

  /** Busca o desenho do Brasil e o código da cena, e põe a cena na capa. Se falhar, a capa fica só com o texto. */
  private montarCena() {
    const figura = this.el.querySelector<HTMLElement>(".cena")!;
    this.cena ??= Promise.all([import("./cena.ts"), fetch(new URL("./geo/brasil.json", import.meta.url)).then((r) => (r.ok ? (r.json() as Promise<Geo>) : Promise.reject(new Error(String(r.status)))))]).then(
      ([m, geo]) => {
        const d = this.dados;
        const municipios = geo.ufs.reduce((s, u) => s + u.n, 0);
        const estados = geo.ufs.filter((u) => u.n > 0).length;
        const andares = figura.querySelectorAll<HTMLElement>(".cena-andares strong");
        andares[1].textContent = t("{n} estados e o Distrito Federal", { n: estados });
        andares[2].textContent = t("{n} municípios", { n: numero(municipios) });
        const nome = (id: string) => d.get(id)?.nome ?? id;
        // Nos dados, uns estados se chamam "Estado do Pará" e outros só "Amazonas": na dica vai o nome curto.
        const curto = (id: string) => nome(id).replace(/^((Estado|Município) d[eoa]s? |(State|Municipality) of )/, "");
        const cena = new m.Cena(
          figura,
          geo,
          {
            estado: (id, n) => (n ? t("{nome}: {n} municípios", { nome: curto(id), n: numero(n) }) : t("{nome}: não se divide em municípios", { nome: curto(id) })),
            // No Distrito Federal, a capital é a federal (CF, art. 18, § 1º).
            capital: (id) => (id === "ente:df" ? t("Brasília, capital federal") : t("Capital: {nome}", { nome: curto(id) })),
            uniao: nome("ente:uniao"),
          },
          { abrir: (id) => (location.hash = `#/inicio/e/${id}`) },
        );
        figura.dataset.pronta = "";
        // As divisas dos municípios pesam mais que todo o resto do desenho: chegam depois, quando o
        // navegador estiver livre, e a cena as risca aos poucos. Se não chegarem, o mapa fica sem elas.
        const buscarDivisas = () =>
          fetch(new URL("./geo/divisas.json", import.meta.url))
            .then((r) => (r.ok ? (r.json() as Promise<{ divisas: number[][] }>) : Promise.reject(new Error(String(r.status)))))
            .then(
              (j) => cena.porDivisas(j.divisas),
              () => undefined,
            );
        if ("requestIdleCallback" in window) requestIdleCallback(buscarDivisas, { timeout: 3000 });
        else setTimeout(buscarDivisas, 1200);
      },
      () => {
        figura.hidden = true;
      },
    );
  }

  /** Os valores das colunas no modo dado: o número de órgãos e cargos do organograma ou o que cada Poder pagou. */
  private valores(modo: Modo): number[] {
    const d = this.dados;
    return COLUNAS.map((c) => (modo === "orgaos" ? d.partes[c.classe] : d.pago?.partes[c.classe]) ?? 0);
  }

  /** Põe nas colunas os valores do modo escolhido: a altura muda devagar (CSS) e o texto troca. */
  private pintarColunas() {
    const d = this.dados;
    const modo = this.modo;
    const valores = this.valores(modo);
    const maior = Math.max(1, ...valores);
    const total = valores.reduce((s, v) => s + v, 0) || 1;
    this.el.querySelectorAll<HTMLButtonElement>(".poderes-modos button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.modo === modo)));
    this.el.querySelectorAll<HTMLElement>(".poderes-colunas > li").forEach((li, i) => {
      const c = COLUNAS[i];
      const v = valores[i];
      li.style.setProperty("--v", String(v / maior));
      li.classList.toggle("curta", v / maior < COLUNA_CURTA);
      const a = li.querySelector<HTMLAnchorElement>("a")!;
      a.href = modo === "orgaos" ? `#/mapa?n=regiao:${c.classe}` : "#/dinheiro";
      li.querySelector("strong")!.textContent = modo === "dinheiro" && c.nomeNoDinheiro ? c.nomeNoDinheiro() : c.nome();
      li.querySelector("b")!.textContent = modo === "orgaos" ? numero(v) : reais(v, true);
      li.querySelector(".poderes-unidade")!.textContent =
        modo === "orgaos" ? t("órgãos e cargos") : t("pagos em {ano}: {pct} do total", { ano: d.pago!.ano, pct: `${((100 * v) / total).toLocaleString(LOCALE, { maximumFractionDigits: 1 })}%` });
    });
  }

  mostrar() {
    if (this.el.childElementCount) return;
    const d = this.dados;
    const tiras = BLOCOS.map((b) => {
      const itens = b.ids
        .map((id) => [id, d.get(id)] as const)
        .filter(([, e]) => !!e)
        .map(([id, e]) => `<li><a href="#/inicio/e/${esc(id)}">${esc(e!.nome)}</a></li>`)
        .join("");
      return `<section class="tira p-${b.classe}">
        <a class="tira-topo" href="#/mapa?${b.classe === "entes" ? "nivel=estados" : `n=regiao:${b.classe}`}" title="${esc(t("Ver no organograma"))}">
          <h3>${esc(b.titulo())}</h3>
        </a>
        <ul>${itens}</ul>
      </section>`;
    }).join("");
    const modos: [Modo, string][] = [["orgaos", t("Órgãos e cargos")]];
    if (d.pago) modos.push(["dinheiro", t("Dinheiro")]);
    this.el.innerHTML = `
      <div class="inicio">
        <header class="capa">
          <h1>${t("Como funciona o Estado brasileiro")}</h1>
          <figure class="cena">
            <div class="cena-palco">
              <canvas tabindex="0" role="img" aria-label="${esc(t("A federação em três andares, girando: o mapa dos municípios com as capitais, os estados e a União."))}"></canvas>
              <ol class="cena-andares">
                <li><strong>${t("União")}</strong></li>
                <li><strong></strong></li>
                <li><strong></strong></li>
              </ol>
              <p class="cena-dica" hidden></p>
            </div>
          </figure>
        </header>
        <section class="poderes" aria-label="${esc(t("Os Poderes lado a lado"))}">
          <div class="poderes-modos" role="group">${modos.map(([modo, nome]) => `<button type="button" data-modo="${modo}" aria-pressed="${modo === this.modo}">${esc(nome)}</button>`).join("")}</div>
          <ol class="poderes-colunas">${COLUNAS.map((c) => `<li class="p-${c.classe}"><a><span class="poderes-barra" aria-hidden="true"></span><span class="poderes-legenda"><strong></strong><b></b><span class="poderes-unidade"></span></span></a></li>`).join("")}</ol>
        </section>
        <ol class="perguntas">${PERGUNTAS.map((p, i) => `<li><a class="pergunta" href="${p.href}"><span class="pergunta-n" aria-hidden="true">${i + 1}</span><strong>${esc(p.pergunta())}</strong></a></li>`).join("")}</ol>
        <div class="tiras">${tiras}</div>
        <p class="rodape">${t("Versão 1.0, retrato de 01/10/2026.")} ${t("Não use como referência oficial: confira a fonte citada.")} <a class="link" href="https://github.com/dandesdev/br-grama" target="_blank" rel="noopener">${t("Código e dados")}</a></p>
      </div>`;
    this.pintarColunas();
    this.el.querySelector(".poderes-modos")!.addEventListener("click", (ev) => {
      const modo = (ev.target as HTMLElement).closest<HTMLButtonElement>("button")?.dataset.modo as Modo | undefined;
      if (!modo || modo === this.modo) return;
      this.modo = modo;
      this.pintarColunas();
    });
    // A cena entra depois de o texto estar na tela.
    if (window.requestIdleCallback) window.requestIdleCallback(() => this.montarCena(), { timeout: 500 });
    else setTimeout(() => this.montarCena(), 60);
  }
}
