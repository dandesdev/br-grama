// Início (D70): a primeira tela. Busca no topo (na barra), perguntas que levam às outras abas e uma visão
// geral do Estado em blocos. Não usa o Cytoscape: abre rápido e funciona no celular.
// Os blocos citam entidades pelo id; o nome vem sempre dos dados (e do inglês, quando é o caso).
import { Dados, formatarData } from "./dados.ts";
import { t } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Bloco {
  titulo: () => string;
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

const PERGUNTAS: { pergunta: () => string; texto: () => string; href: string }[] = [
  { pergunta: () => t("Como uma lei é feita?"), texto: () => t("Os processos, etapa por etapa: quem age, os prazos e a base legal."), href: "#/p/proc:lei-ordinaria" },
  { pergunta: () => t("Quem cuida de quê?"), texto: () => t("O que a Constituição dá à União, aos estados e aos municípios."), href: "#/competencias" },
  { pergunta: () => t("Para onde vai o dinheiro?"), texto: () => t("O que cada parte do Estado federal pagou e o que a União repassou."), href: "#/dinheiro" },
  { pergunta: () => t("O que acontece em cada época do ano?"), texto: () => t("Prazos dos ciclos do orçamento, das eleições e dos mandatos."), href: "#/calendario" },
  { pergunta: () => t("Como tudo se liga?"), texto: () => t("O organograma: abra uma parte de cada vez e veja quem age sobre quem."), href: "#/mapa" },
];

export class Inicio {
  constructor(private el: HTMLElement, private dados: Dados) {}

  mostrar() {
    if (this.el.childElementCount) return;
    const d = this.dados;
    const blocos = BLOCOS.map((b) => {
      const itens = b.ids
        .map((id) => [id, d.get(id)] as const)
        .filter(([, e]) => !!e)
        .map(([id, e]) => `<li><a class="link" href="#/inicio/e/${esc(id)}">${esc(e!.nome)}</a></li>`)
        .join("");
      return `<section class="bloco bloco-${b.classe}"><h3>${esc(b.titulo())}</h3><ul>${itens}</ul></section>`;
    }).join("");
    this.el.innerHTML = `
      <div class="leitura inicio">
        <h2>${t("Como funciona o Estado brasileiro")}</h2>
        <p class="intro">${t("Órgãos, cargos, processos, competências e dinheiro, cada um com a base legal. Retrato de {data}.", { data: formatarData(d.data) })}</p>
        <ul class="perguntas">${PERGUNTAS.map((p) => `<li><a class="cartao" href="${p.href}"><strong>${esc(p.pergunta())}</strong><span>${esc(p.texto())}</span></a></li>`).join("")}</ul>
        <h3>${t("Visão geral")}</h3>
        <div class="blocos">${blocos}</div>
        <p class="rodape">${t("Versão 1.0, retrato de 01/10/2026.")} ${t("Não use como referência oficial: confira a fonte citada.")} <a class="link" href="https://github.com/dandesdev/br-grama" target="_blank" rel="noopener">${t("Código e dados")}</a></p>
      </div>`;
  }
}
