// Matriz de competências (D38): matérias nas linhas; União, estados e municípios nas colunas; em
// cada célula, o tipo de competência e se ela é para legislar ou para executar.
// É uma tabela HTML, não um grafo: assim continua legível com centenas de matérias.
import { Dados, normalizar, type Entidade } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";

const COLUNAS = [
  { ente: "ente:uniao", nome: t("União") },
  { ente: "ente:arquetipo-estadual", nome: t("Estados") },
  { ente: "ente:arquetipo-municipal", nome: t("Municípios") },
];

interface Competencia { tipo: string; natureza: string; nota?: string }

/**
 * Como a cor de cada competência se preenche (D77), pelo que a definição do tipo diz (vocabulário
 * tipo_competencia): cheia quando só aquele ente a exerce; clara quando é dividida com outros entes;
 * só o contorno quando a Constituição dá a matéria ao ente sem dizer se é só dele ("própria").
 */
const PARTILHA: Record<string, "so" | "dividida"> = {
  exclusiva: "so",
  privativa: "so",
  residual: "so",
  "interesse-local": "so",
  comum: "dividida",
  concorrente: "dividida",
  suplementar: "dividida",
  compartilhada: "dividida",
};

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Ordena pelo dispositivo da primeira fonte ("art. 22, XI" → 22, 11), para seguir a ordem da CF. */
function chaveDispositivo(rels: Entidade[]): [number, number] {
  const romano = (r: string) => {
    const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
    let total = 0;
    for (let i = 0; i < r.length; i++) {
      const atual = v[r[i]] ?? 0;
      total += atual < (v[r[i + 1]] ?? 0) ? -atual : atual;
    }
    return total;
  };
  let melhor: [number, number] = [999, 999];
  for (const r of rels) {
    for (const f of r.fontes ?? []) {
      // Depois do artigo: inciso romano ("XI"), parágrafo ("§ 2º") ou "parágrafo único".
      // Parágrafos vêm depois de todos os incisos, como na CF.
      const m = String(f.dispositivo ?? "").match(/art\.\s*(\d+)[^,]*(?:,\s*(?:([IVXLC]+)\b|§\s*(\d+)|(par[aá]grafo [uú]nico)))?/i);
      if (m) {
        const sub = m[2] ? romano(m[2]) : m[3] ? 900 + Number(m[3]) : m[4] ? 900 : 0;
        const k: [number, number] = [Number(m[1]), sub];
        if (k[0] < melhor[0] || (k[0] === melhor[0] && k[1] < melhor[1])) melhor = k;
      }
    }
  }
  return melhor;
}

const VISTAS = {
  materia: {
    rotulo: t("Matérias"),
    singular: t("Matéria"),
    intro: t("Competências que a Constituição dá à União, aos estados e aos municípios. O Distrito Federal legisla sobre o que cabe a estados e municípios (art. 32, § 1º) e aparece ao lado dos estados nas competências comuns e concorrentes (arts. 23 e 24)."),
  },
  tributo: {
    rotulo: t("Tributos"),
    singular: t("Tributo"),
    intro: t("Quem pode instituir cada tributo (arts. 145 a 156-B e 195). O Distrito Federal tem os impostos dos estados e dos municípios (arts. 147 e 155)."),
  },
} as const;
type Vista = keyof typeof VISTAS;

export class Matriz {
  private vista: Vista = "materia";
  private filtroTexto = "";
  private filtroNatureza = "";

  constructor(private el: HTMLElement, private dados: Dados, private aoSelecionar: (id: string) => void) {
    el.addEventListener("click", (ev) => {
      const linha = (ev.target as HTMLElement).closest<HTMLElement>("[data-id]");
      if (linha) this.aoSelecionar(linha.dataset.id!);
    });
    el.addEventListener("input", (ev) => {
      const alvo = ev.target as HTMLInputElement | HTMLSelectElement;
      if (alvo.name === "busca-materia") this.filtroTexto = normalizar(alvo.value.trim());
      if (alvo.name === "natureza") this.filtroNatureza = alvo.value;
      if (alvo.name === "vista") this.vista = alvo.value as Vista;
      this.desenharLinhas();
    });
  }

  mostrar() {
    // Monta uma vez: voltar à aba mantém os filtros na tela e no estado (antes o campo voltava vazio
    // com o filtro ainda aplicado).
    if (this.el.querySelector(".matriz")) return;
    this.el.innerHTML = `<div class="pagina">
      <header class="cabecalho matriz-topo">
        <p class="olho">${t("Competências")}</p>
        <h2>${t("Quem cuida de quê")}</h2>
        <p class="intro"></p>
      </header>
      <div class="matriz-resumo"></div>
      <div class="filtros matriz-filtros">
        <select name="vista" aria-label="${t("O que mostrar")}">
          ${Object.entries(VISTAS).map(([v, { rotulo }]) => `<option value="${v}"${v === this.vista ? " selected" : ""}>${rotulo}</option>`).join("")}
        </select>
        <input type="search" name="busca-materia" aria-label="${t("Filtrar")}" />
        <select name="natureza" aria-label="${t("Natureza da competência")}">
          <option value="">${t("Legislar e executar")}</option>
          <option value="legislativa">${t("Só legislar")}</option>
          <option value="material">${t("Só executar")}</option>
        </select>
      </div>
      <ul class="legenda-matriz" aria-label="${t("Legenda")}">
        <li><span class="competencia legislativa so">${t("legislar")}</span></li>
        <li><span class="competencia material so">${t("executar")}</span></li>
        <li class="sep"><span class="competencia amostra so"></span>${t("só deste ente")}</li>
        <li><span class="competencia amostra dividida"></span>${t("dividida com outros entes")}</li>
        <li><span class="competencia amostra"></span>${t("dada ao ente, sem dizer se é só dele")}</li>
      </ul>
      <table class="matriz">
        <thead><tr><th scope="col" class="coluna-objeto"></th>${COLUNAS.map((c) => `<th scope="col">${c.nome}</th>`).join("")}</tr></thead>
        <tbody></tbody>
      </table>
    </div>`;
    this.desenharLinhas();
  }

  private desenharLinhas() {
    const corpo = this.el.querySelector("tbody");
    if (!corpo) return;
    const intro = this.el.querySelector(".matriz-topo .intro");
    if (intro) intro.textContent = `${VISTAS[this.vista].intro} ${t("Clique numa linha para ver os detalhes e a base legal.")}`;
    const cabecalho = this.el.querySelector(".coluna-objeto");
    if (cabecalho) cabecalho.textContent = VISTAS[this.vista].singular;
    this.el.querySelector<HTMLInputElement>("[name=busca-materia]")!.placeholder = t("Filtrar {o_que}…", { o_que: VISTAS[this.vista].rotulo.toLowerCase() });
    const materias = this.dados.todas("objeto").filter((o) => o.tipo_objeto === this.vista);
    if (!materias.length) {
      corpo.innerHTML = `<tr><td colspan="${COLUNAS.length + 1}" class="intro">${t("Ainda em pesquisa.")}</td></tr>`;
      return;
    }
    const linhas = materias
      .map((m) => {
        const rels = this.dados.relacoesChegando(m.id).filter((r) => r.relacao === "tem-competencia");
        return { m, rels, chave: chaveDispositivo(rels) };
      })
      .filter(({ m, rels }) => {
        if (this.filtroTexto && !normalizar(`${m.nome} ${m.resumo ?? ""}${m.nome_pt ? ` ${m.nome_pt}` : ""}`).includes(this.filtroTexto)) return false;
        if (this.filtroNatureza && !rels.some((r) => (r.competencia as Competencia).natureza === this.filtroNatureza)) return false;
        return true;
      })
      .sort((a, b) => a.chave[0] - b.chave[0] || a.chave[1] - b.chave[1] || a.m.nome.localeCompare(b.m.nome, LOCALE));

    // Resumo no alto: em quantas das linhas à vista cada ente legisla e executa.
    const resumo = this.el.querySelector(".matriz-resumo");
    if (resumo)
      resumo.innerHTML = COLUNAS.map(({ ente, nome }) => {
        const conta = (natureza: string) => linhas.filter(({ rels }) => rels.some((r) => r.de === ente && (r.competencia as Competencia).natureza === natureza)).length;
        const [leg, exe] = [this.filtroNatureza === "material" ? 0 : conta("legislativa"), this.filtroNatureza === "legislativa" ? 0 : conta("material")];
        const total = linhas.filter(({ rels }) => rels.some((r) => r.de === ente && (!this.filtroNatureza || (r.competencia as Competencia).natureza === this.filtroNatureza))).length;
        const barra = (n: number, classe: string, rotulo: string) =>
          `<div class="medida"><span class="medida-rotulo">${rotulo}</span><span class="medida-trilho"><span class="medida-barra ${classe}" style="width:${linhas.length ? (100 * n) / linhas.length : 0}%"></span></span><span class="medida-n">${n}</span></div>`;
        return `<div class="cifra-ente"><p class="cifra-nome">${nome}</p><p class="cifra-n"><strong>${total}</strong> ${t("de {n}", { n: linhas.length })}</p>${barra(leg, "legislativa", t("legislar"))}${barra(exe, "material", t("executar"))}</div>`;
      }).join("");

    corpo.innerHTML = linhas
      .map(({ m, rels }) => {
        const celulas = COLUNAS.map(({ ente, nome }) => {
          const doEnte = rels.filter((r) => r.de === ente && (!this.filtroNatureza || (r.competencia as Competencia).natureza === this.filtroNatureza));
          return `<td data-rotulo="${esc(nome)}"${doEnte.length ? "" : ' class="vazia"'}>${doEnte
            .map((r) => {
              const c = r.competencia as Competencia;
              const dispositivo = (r.fontes ?? []).map((f) => f.dispositivo).filter(Boolean).join("; ");
              return `<span class="competencia ${esc(c.natureza)} ${PARTILHA[c.tipo] ?? ""}" title="${esc(this.dados.definicao("tipo_competencia", c.tipo))} ${esc(dispositivo)}">${esc(this.dados.nomeDe("tipo_competencia", c.tipo))} · ${esc(this.dados.nomeDe("natureza_competencia", c.natureza).toLowerCase())}</span>`;
            })
            .join("")}</td>`;
        }).join("");
        return `<tr data-id="${esc(m.id)}"><th scope="row">${esc(m.nome)}</th>${celulas}</tr>`;
      })
      .join("");
  }
}
