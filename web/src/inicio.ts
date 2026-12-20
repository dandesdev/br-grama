// Início (D70, D77): a primeira tela. Uma capa com o que o site traz em números, as perguntas que
// levam às outras abas e as partes do Estado, cada uma com a sua cor e os principais órgãos e cargos.
// Não carrega o organograma: abre rápido e funciona no celular.
// Os blocos citam entidades pelo id; o nome vem sempre dos dados (e do inglês, quando é o caso).
import { Dados, formatarData, numero } from "./dados.ts";
import { t } from "./i18n.ts";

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

// Desenhos das perguntas: figuras simples com as cores das partes; não trazem dado nenhum.
const svg = (corpo: string) => `<svg class="desenho" viewBox="0 0 120 64" aria-hidden="true">${corpo}</svg>`;
const DESENHO = {
  processo: svg(
    `<path d="M16 32H104" class="d-fio"/><circle cx="16" cy="32" r="10" class="d-legislativo"/><circle cx="45" cy="32" r="10" class="d-legislativo"/><path d="M74 20l12 12-12 12-12-12z" class="d-executivo"/><circle cx="104" cy="32" r="10" class="d-judiciario"/>`,
  ),
  competencias: svg(
    `<rect x="8" y="6" width="30" height="14" rx="4" class="d-legislativo"/><rect x="45" y="6" width="30" height="14" rx="4" class="d-executivo"/><rect x="82" y="6" width="30" height="14" rx="4" class="d-fundo"/><rect x="8" y="25" width="30" height="14" rx="4" class="d-executivo"/><rect x="45" y="25" width="30" height="14" rx="4" class="d-fundo"/><rect x="82" y="25" width="30" height="14" rx="4" class="d-legislativo"/><rect x="8" y="44" width="30" height="14" rx="4" class="d-fundo"/><rect x="45" y="44" width="30" height="14" rx="4" class="d-legislativo"/><rect x="82" y="44" width="30" height="14" rx="4" class="d-executivo"/>`,
  ),
  dinheiro: svg(
    `<rect x="8" y="6" width="56" height="52" rx="5" class="d-executivo"/><rect x="67" y="6" width="45" height="30" rx="5" class="d-judiciario"/><rect x="67" y="39" width="26" height="19" rx="5" class="d-legislativo"/><rect x="96" y="39" width="16" height="19" rx="5" class="d-funcoes"/>`,
  ),
  calendario: svg(
    `<path d="M8 20H112M8 44H112" class="d-fio"/><rect x="14" y="15" width="40" height="10" rx="5" class="d-legislativo"/><circle cx="76" cy="20" r="7" class="d-legislativo"/><circle cx="24" cy="44" r="7" class="d-executivo"/><rect x="44" y="39" width="54" height="10" rx="5" class="d-executivo"/><path d="M66 4V60" class="d-hoje"/>`,
  ),
  organograma: svg(
    `<path d="M26 32H44M44 12V52M44 12H62M44 32H62M44 52H62M86 12H96M86 32H96" class="d-fio"/><rect x="6" y="24" width="20" height="16" rx="4" class="d-tinta"/><rect x="62" y="5" width="24" height="14" rx="4" class="d-legislativo"/><rect x="62" y="25" width="24" height="14" rx="4" class="d-executivo"/><rect x="62" y="45" width="24" height="14" rx="4" class="d-judiciario"/><rect x="96" y="6" width="18" height="12" rx="4" class="d-fundo"/><rect x="96" y="26" width="18" height="12" rx="4" class="d-fundo"/>`,
  ),
};

const PERGUNTAS: { pergunta: () => string; texto: () => string; href: string; desenho: string }[] = [
  { pergunta: () => t("Como uma lei é feita?"), texto: () => t("Os processos, etapa por etapa: quem age, os prazos e a base legal."), href: "#/p/proc:lei-ordinaria", desenho: DESENHO.processo },
  { pergunta: () => t("Quem cuida de quê?"), texto: () => t("O que a Constituição dá à União, aos estados e aos municípios."), href: "#/competencias", desenho: DESENHO.competencias },
  { pergunta: () => t("Para onde vai o dinheiro?"), texto: () => t("O que cada parte do Estado federal pagou e o que a União repassou."), href: "#/dinheiro", desenho: DESENHO.dinheiro },
  { pergunta: () => t("O que acontece em cada época do ano?"), texto: () => t("Prazos dos ciclos do orçamento, das eleições e dos mandatos."), href: "#/calendario", desenho: DESENHO.calendario },
  { pergunta: () => t("Como tudo se liga?"), texto: () => t("O organograma: abra uma parte de cada vez e veja quem age sobre quem."), href: "#/mapa", desenho: DESENHO.organograma },
];

export class Inicio {
  constructor(private el: HTMLElement, private dados: Dados) {}

  mostrar() {
    if (this.el.childElementCount) return;
    const d = this.dados;
    const c = d.contagens;
    const cifras: [number, string][] = [
      [c.orgao ?? 0, t("Órgãos")],
      [c.cargo ?? 0, t("Cargos")],
      [c.relacao ?? 0, t("Relações")],
      [c.processo ?? 0, t("Processos")],
      [c.norma ?? 0, t("Normas citadas")],
    ];
    const blocos = BLOCOS.map((b) => {
      const itens = b.ids
        .map((id) => [id, d.get(id)] as const)
        .filter(([, e]) => !!e)
        .map(([id, e]) => `<li><a href="#/inicio/e/${esc(id)}">${esc(e!.nome)}</a></li>`)
        .join("");
      const n = d.partes[b.classe];
      return `<section class="bloco p-${b.classe}">
        <a class="bloco-topo" href="#/mapa?n=regiao:${b.classe}" title="${esc(t("Ver no organograma"))}">
          <h3>${esc(b.titulo())}</h3>
          ${n ? `<p>${n > 1 ? t("{n} órgãos e cargos", { n: numero(n) }) : t("{n} órgão", { n })}</p>` : ""}
          <span class="seta" aria-hidden="true">→</span>
        </a>
        <ul>${itens}</ul>
      </section>`;
    }).join("");
    this.el.innerHTML = `
      <div class="inicio">
        <header class="capa">
          <div class="capa-dentro">
            <p class="olho">${t("Retrato de {data}", { data: formatarData(d.data) })}</p>
            <h1>${t("Como funciona o Estado brasileiro")}</h1>
            <p class="intro">${t("Órgãos, cargos, processos, competências e dinheiro, cada um com a base legal.")}</p>
            <dl class="cifras">${cifras.map(([n, rotulo]) => `<div><dd>${numero(n)}</dd><dt>${esc(rotulo)}</dt></div>`).join("")}</dl>
          </div>
        </header>
        <div class="pagina">
          <h2 class="titulo-secao">${t("Comece por uma pergunta")}</h2>
          <ul class="perguntas">${PERGUNTAS.map((p) => `<li><a class="pergunta" href="${p.href}">${p.desenho}<strong>${esc(p.pergunta())}</strong><span>${esc(p.texto())}</span></a></li>`).join("")}</ul>
          <h2 class="titulo-secao">${t("As partes do Estado")}</h2>
          <div class="blocos">${blocos}</div>
          <p class="rodape">${t("Versão 1.0, retrato de 01/10/2026.")} ${t("Não use como referência oficial: confira a fonte citada.")} <a class="link" href="https://github.com/dandesdev/br-grama" target="_blank" rel="noopener">${t("Código e dados")}</a></p>
        </div>
      </div>`;
  }
}
