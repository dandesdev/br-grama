// Início (D70, D80): a primeira tela. No alto, o título e a federação em três andares (cena.ts):
// os municípios, os estados e a União com os Poderes. Depois, as perguntas que levam às outras abas
// e as partes do Estado, cada uma numa faixa da sua cor, com os principais órgãos e cargos.
// Não carrega o organograma: abre rápido e funciona no celular. O desenho do Brasil chega depois
// do texto, num arquivo à parte.
// As faixas citam entidades pelo id; o nome vem sempre dos dados (e do inglês, quando é o caso).
import { Dados, formatarData, numero } from "./dados.ts";
import { t } from "./i18n.ts";
import type { Geo, Torre } from "./cena.ts";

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

/** As colunas da União na cena: os três Poderes e as funções essenciais, na ordem do organograma. */
const TORRES = ["legislativo", "executivo", "judiciario", "funcoes"];

const PERGUNTAS: { pergunta: () => string; texto: () => string; href: string }[] = [
  { pergunta: () => t("Como uma lei é feita?"), texto: () => t("Os processos, etapa por etapa: quem age, os prazos e a base legal."), href: "#/p/proc:lei-ordinaria" },
  { pergunta: () => t("Quem cuida de quê?"), texto: () => t("O que a Constituição dá à União, aos estados e aos municípios."), href: "#/competencias" },
  { pergunta: () => t("Para onde vai o dinheiro?"), texto: () => t("O que cada parte do Estado federal pagou e o que a União repassou."), href: "#/dinheiro" },
  { pergunta: () => t("O que acontece em cada época do ano?"), texto: () => t("Prazos dos ciclos do orçamento, das eleições e dos mandatos."), href: "#/calendario" },
  { pergunta: () => t("Como tudo se liga?"), texto: () => t("O organograma: abra uma parte de cada vez e veja quem age sobre quem."), href: "#/mapa" },
];

export class Inicio {
  private cena: Promise<void> | null = null;

  constructor(private el: HTMLElement, private dados: Dados) {}

  /** Busca o desenho do Brasil e o código da cena, e põe a cena na capa. Se falhar, a capa fica só com o texto. */
  private montarCena(torres: Torre[]) {
    const figura = this.el.querySelector<HTMLElement>(".cena")!;
    this.cena ??= Promise.all([import("./cena.ts"), fetch(new URL("./geo/brasil.json", import.meta.url)).then((r) => (r.ok ? (r.json() as Promise<Geo>) : Promise.reject(new Error(String(r.status)))))]).then(
      ([m, geo]) => {
        const d = this.dados;
        const municipios = geo.ufs.reduce((s, u) => s + u.n, 0);
        const estados = geo.ufs.filter((u) => u.n > 0).length;
        const andares = figura.querySelectorAll<HTMLElement>(".cena-andares strong");
        andares[1].textContent = t("{n} estados e o Distrito Federal", { n: estados });
        andares[2].textContent = t("{n} municípios", { n: numero(municipios) });
        if (geo.sem_ponto.length)
          figura.querySelector(".cena-falta")!.textContent = t("Sem ponto, por ainda não estar na malha do IBGE: {lista}.", { lista: geo.sem_ponto.map((m) => `${m.nome} (${m.uf})`).join(", ") });
        new m.Cena(
          figura,
          geo,
          torres,
          (id) => d.get(id)?.nome ?? id,
          {
            estado: (nome, n) => (n ? t("{nome}: {n} municípios", { nome, n: numero(n) }) : t("{nome}: não se divide em municípios", { nome })),
            torre: (nome, n) => t("{nome}: {n} órgãos e cargos", { nome, n: numero(n) }),
          },
          {
            abrirEstado: (id) => (location.hash = `#/inicio/e/${id}`),
            abrirTorre: (href) => (location.hash = href),
          },
        );
        figura.dataset.pronta = "";
      },
      () => {
        figura.hidden = true;
      },
    );
  }

  mostrar() {
    if (this.el.childElementCount) return;
    const d = this.dados;
    const torres: Torre[] = TORRES.map((classe) => ({ parte: classe, nome: BLOCOS.find((b) => b.classe === classe)!.titulo(), n: d.partes[classe] ?? 0, href: `#/mapa?n=regiao:${classe}` }));
    const tiras = BLOCOS.map((b) => {
      const itens = b.ids
        .map((id) => [id, d.get(id)] as const)
        .filter(([, e]) => !!e)
        .map(([id, e]) => `<li><a href="#/inicio/e/${esc(id)}">${esc(e!.nome)}</a></li>`)
        .join("");
      const n = d.partes[b.classe];
      return `<section class="tira p-${b.classe}">
        <a class="tira-topo" href="#/mapa?n=regiao:${b.classe}" title="${esc(t("Ver no organograma"))}">
          <h3>${esc(b.titulo())}</h3>
          ${n ? `<span class="tira-n">${n > 1 ? t("{n} órgãos e cargos", { n: numero(n) }) : t("{n} órgão", { n })}</span>` : ""}
        </a>
        <ul>${itens}</ul>
      </section>`;
    }).join("");
    this.el.innerHTML = `
      <div class="inicio">
        <header class="capa">
          <div class="capa-texto">
            <h1>${t("Como funciona o Estado brasileiro")}</h1>
            <p class="capa-nota">${t("Órgãos, cargos, processos, competências e dinheiro, cada um com a base legal.")} ${t("Retrato de {data}", { data: formatarData(d.data) })}.</p>
          </div>
          <figure class="cena">
            <div class="cena-palco">
              <canvas tabindex="0" role="img" aria-label="${esc(t("A federação em três andares: os municípios, os estados e a União com os Poderes. Os mesmos números estão nas faixas abaixo."))}"></canvas>
              <ol class="cena-andares">
                <li><strong>${t("União")}</strong><span>${t("Cada coluna é um Poder.")}</span></li>
                <li><strong></strong><span>${t("A altura é o número de municípios.")}</span></li>
                <li><strong></strong><span>${t("Um ponto para cada um.")}</span></li>
              </ol>
              <p class="cena-dica" hidden></p>
            </div>
            <ul class="cena-poderes">${torres.map((x) => `<li class="p-${x.parte}"><a href="${x.href}"><span class="quadrado" aria-hidden="true"></span>${esc(x.nome)} <b>${numero(x.n)}</b></a></li>`).join("")}</ul>
            <figcaption>${t("Arraste para girar. A altura de cada coluna da União é o número de órgãos e cargos do retrato. Toque num estado para abrir a página dele.")} <span class="cena-falta"></span></figcaption>
          </figure>
        </header>
        <ol class="perguntas">${PERGUNTAS.map((p, i) => `<li><a class="pergunta" href="${p.href}"><span class="pergunta-n" aria-hidden="true">${i + 1}</span><strong>${esc(p.pergunta())}</strong><span class="pergunta-texto">${esc(p.texto())}</span></a></li>`).join("")}</ol>
        <div class="tiras">${tiras}</div>
        <p class="rodape">${t("Versão 1.0, retrato de 01/10/2026.")} ${t("Não use como referência oficial: confira a fonte citada.")} <a class="link" href="https://github.com/dandesdev/br-grama" target="_blank" rel="noopener">${t("Código e dados")}</a></p>
      </div>`;
    // A cena entra depois de o texto estar na tela.
    if (window.requestIdleCallback) window.requestIdleCallback(() => this.montarCena(torres), { timeout: 500 });
    else setTimeout(() => this.montarCena(torres), 60);
  }
}
