// Competências (D38, D82). No alto, um desenho de três planos de cor sobrepostos (União, estados e
// municípios): cada matéria é uma casa posta na região de quem a tem, e onde dois planos se cruzam
// a cor é outra tinta da paleta. Abaixo, a matriz: matérias nas linhas, os três entes nas colunas e,
// em cada célula, o tipo de competência e se ela é para legislar ou para executar.
// É HTML, não um grafo: assim continua legível com centenas de matérias.
import { Dados, normalizar, type Entidade } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";
import { cabecalho, esc } from "./pecas.ts";

const COLUNAS = [
  { ente: "ente:uniao", nome: t("União"), letra: "u" },
  { ente: "ente:arquetipo-estadual", nome: t("Estados"), letra: "e" },
  { ente: "ente:arquetipo-municipal", nome: t("Municípios"), letra: "m" },
];

/** As sete regiões do desenho: quem tem a matéria (as letras dos entes, na ordem das colunas). */
const REGIOES: { quem: string; nome: () => string }[] = [
  { quem: "u", nome: () => t("Só a União") },
  { quem: "ue", nome: () => t("União e estados") },
  { quem: "e", nome: () => t("Só os estados") },
  { quem: "um", nome: () => t("União e municípios") },
  { quem: "uem", nome: () => t("Os três") },
  { quem: "em", nome: () => t("Estados e municípios") },
  { quem: "m", nome: () => t("Só os municípios") },
];
type Caixa = [number, number, number, number];
/**
 * Onde ficam os planos e as regiões, em porcentagem da área (esquerda, topo, largura, altura).
 * A União ocupa o canto de cima à esquerda, os estados o de cima à direita e os municípios a parte
 * de baixo. Os planos se cruzam na coluna do meio (de a até a + b) e na faixa do meio (de t1 a t2);
 * o dos municípios vai de m0 a m1. Em tela estreita a coluna do meio alarga e o plano dos
 * municípios toma a largura toda, para os nomes das regiões caberem.
 */
function desenho(estreito: boolean): { planos: Record<string, Caixa>; regioes: Record<string, Caixa> } {
  const [a, b, m0, m1, t1, t2] = estreito ? [34, 32, 0, 100, 42, 68] : [40, 20, 20, 80, 38, 62];
  return {
    planos: { u: [0, 0, a + b, t2], e: [a, 0, 100 - a, t2], m: [m0, t1, m1 - m0, 100 - t1] },
    regioes: {
      u: [0, 0, a, t1],
      ue: [a, 0, b, t1],
      e: [a + b, 0, 100 - a - b, t1],
      um: [m0, t1, a - m0, t2 - t1],
      uem: [a, t1, b, t2 - t1],
      em: [a + b, t1, m1 - a - b, t2 - t1],
      m: [m0, t2, m1 - m0, 100 - t2],
    },
  };
}
const posicao = ([x, y, w, h]: Caixa) => `left:${x}%;top:${y}%;width:${w}%;height:${h}%`;
/** Com até este número de matérias, a região escreve os nomes em vez de pôr casas. */
const NOMES_ATE = 5;

/** Legislar são linhas escritas; executar, uma seta. */
const SINAL_NATUREZA: Record<string, string> = {
  legislativa: '<svg class="sinal-natureza" viewBox="0 0 12 12" aria-hidden="true"><path d="M0 1h12v2.2H0zM0 5h12v2.2H0zM0 9h7v2.2H0z" fill="currentColor"/></svg>',
  material: '<svg class="sinal-natureza" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 0l10 6-10 6z" fill="currentColor"/></svg>',
};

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
      // Só a Constituição dá a ordem: o art. 2º de uma lei não passa na frente do art. 21 dela.
      if (f.ref !== "norma:cf-1988") continue;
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
    intro: t("O que cabe à União, aos estados e aos municípios. A Constituição lista o que é da União e dos municípios; aos estados cabe também tudo o que ela não deu a outro (art. 25, § 1º), como o transporte entre cidades. O Distrito Federal legisla sobre o que cabe a estados e municípios (art. 32, § 1º) e aparece ao lado dos estados nas competências comuns e concorrentes (arts. 23 e 24)."),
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
  /** Região do desenho escolhida ("ue", por exemplo): a matriz mostra só as matérias dela. */
  private filtroRegiao = "";

  constructor(private el: HTMLElement, private dados: Dados, private aoSelecionar: (id: string) => void) {
    el.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-id],[data-regiao]");
      if (!alvo) return;
      if (alvo.dataset.id) return this.aoSelecionar(alvo.dataset.id);
      this.filtroRegiao = this.filtroRegiao === alvo.dataset.regiao ? "" : alvo.dataset.regiao!;
      this.desenharLinhas();
    });
    el.addEventListener("input", (ev) => {
      const alvo = ev.target as HTMLInputElement | HTMLSelectElement;
      if (alvo.name === "busca-materia") this.filtroTexto = normalizar(alvo.value.trim());
      if (alvo.name === "natureza") this.filtroNatureza = alvo.value;
      if (alvo.name === "vista") [this.vista, this.filtroRegiao] = [alvo.value as Vista, ""];
      this.desenharLinhas();
    });
    // As casas do desenho mudam de tamanho com a área.
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.desenharLinhas()).observe(el);
  }

  mostrar() {
    // Monta uma vez: voltar à aba mantém os filtros na tela e no estado (antes o campo voltava vazio
    // com o filtro ainda aplicado).
    if (this.el.querySelector(".matriz")) return;
    this.el.innerHTML = `<div class="pagina">
      ${cabecalho("losangos", t("Competências"), `<span class="matriz-intro"></span>`, "matriz-topo")}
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
      <figure class="sobreposto">
        <div class="sobreposto-area" role="group" aria-label="${t("Quem tem cada competência")}"></div>
        <figcaption>${t("Cada casa é uma linha da matriz abaixo, na região de quem tem a competência; onde os planos se cruzam, a matéria é de mais de um ente. Toque numa casa para abrir a matéria ou no nome de uma região para ver só as dela na matriz.")}</figcaption>
      </figure>
      <ul class="legenda-matriz" aria-label="${t("Legenda")}">
        <li>${SINAL_NATUREZA.legislativa}${t("legislar")}</li>
        <li>${SINAL_NATUREZA.material}${t("executar")}</li>
        <li class="sep"><span class="competencia amostra so"></span>${t("só deste ente")}</li>
        <li><span class="competencia amostra dividida"></span>${t("dividida com outros entes")}</li>
        <li><span class="competencia amostra"></span>${t("dada ao ente, sem dizer se é só dele")}</li>
      </ul>
      <table class="matriz">
        <thead><tr><th scope="col" class="coluna-objeto"></th>${COLUNAS.map((c) => `<th scope="col" class="col-${c.letra}">${c.nome}</th>`).join("")}</tr></thead>
        <tbody></tbody>
      </table>
    </div>`;
    this.desenharLinhas();
  }

  private desenharLinhas() {
    const corpo = this.el.querySelector("tbody");
    if (!corpo) return;
    const intro = this.el.querySelector(".matriz-intro");
    if (intro) intro.textContent = `${VISTAS[this.vista].intro} ${t("Clique numa linha para ver os detalhes e a base legal.")}`;
    const cabecalho = this.el.querySelector(".coluna-objeto");
    if (cabecalho) cabecalho.textContent = VISTAS[this.vista].singular;
    this.el.querySelector<HTMLInputElement>("[name=busca-materia]")!.placeholder = t("Filtrar {o_que}…", { o_que: VISTAS[this.vista].rotulo.toLowerCase() });
    const materias = this.dados.todas("objeto").filter((o) => o.tipo_objeto === this.vista);
    if (!materias.length) {
      corpo.innerHTML = `<tr><td colspan="${COLUNAS.length + 1}" class="intro">${t("Esta parte não está disponível nesta versão do site.")}</td></tr>`;
      return;
    }
    const todas = materias
      .map((m) => {
        const rels = this.dados.relacoesChegando(m.id).filter((r) => r.relacao === "tem-competencia");
        // Quem tem a matéria, com o filtro de natureza: as letras dos entes, na ordem das colunas.
        const quem = COLUNAS.filter(({ ente }) => rels.some((r) => r.de === ente && (!this.filtroNatureza || (r.competencia as Competencia).natureza === this.filtroNatureza))).map((c) => c.letra).join("");
        // A ordem vem das fontes da própria matéria; se nenhuma é da Constituição, das relações.
        const daMateria = chaveDispositivo([m]);
        return { m, rels, quem, chave: daMateria[0] < 999 ? daMateria : chaveDispositivo(rels) };
      })
      .filter(({ m, quem }) => {
        if (this.filtroTexto && !normalizar(`${m.nome} ${m.resumo ?? ""}${m.nome_pt ? ` ${m.nome_pt}` : ""}`).includes(this.filtroTexto)) return false;
        return !!quem;
      })
      .sort((a, b) => a.chave[0] - b.chave[0] || a.chave[1] - b.chave[1] || a.m.nome.localeCompare(b.m.nome, LOCALE));
    if (this.filtroRegiao && !todas.some((l) => l.quem === this.filtroRegiao)) this.filtroRegiao = "";
    const linhas = this.filtroRegiao ? todas.filter((l) => l.quem === this.filtroRegiao) : todas;

    // O desenho: os três planos e, em cada região, as matérias de quem a região representa.
    const area = this.el.querySelector<HTMLElement>(".sobreposto-area");
    if (area) {
      const [W, H] = [area.clientWidth, area.clientHeight];
      const estreito = W < 560;
      const d = desenho(estreito);
      area.classList.toggle("estreito", estreito);
      const planos = COLUNAS.map((c) => `<div class="plano plano-${c.letra}" style="${posicao(d.planos[c.letra])}" aria-hidden="true"><span>${c.nome}</span></div>`).join("");
      const regioes = REGIOES.map((r) => {
        const dela = todas.filter((l) => l.quem === r.quem);
        const [, , w, h] = d.regioes[r.quem];
        // O lado da casa sai da área livre da região e de quantas casas ela leva.
        const livre = Math.max(0, ((w * W) / 100 - 20) * ((h * H) / 100 - 46));
        const lado = Math.max(7, Math.min(22, Math.floor(Math.sqrt((livre * 0.72) / Math.max(1, dela.length))) - 3));
        const conteudo =
          dela.length <= NOMES_ATE
            ? `<ul class="regiao-nomes">${dela.map((l) => `<li><button type="button" class="link" data-id="${esc(l.m.id)}">${esc(l.m.nome)}</button></li>`).join("")}</ul>`
            : `<div class="casas" style="--lado:${lado}px">${dela.map((l) => `<button type="button" class="casa" data-id="${esc(l.m.id)}" title="${esc(l.m.nome)}" aria-label="${esc(l.m.nome)}"></button>`).join("")}</div>`;
        return `<div class="regiao r-${r.quem}${dela.length ? "" : " vazia"}" style="${posicao(d.regioes[r.quem])}"><button type="button" class="regiao-nome" data-regiao="${r.quem}" aria-pressed="${this.filtroRegiao === r.quem}"${dela.length ? "" : " disabled"}><b>${dela.length}</b> ${esc(r.nome())}</button>${conteudo}</div>`;
      }).join("");
      area.innerHTML = planos + regioes;
    }

    corpo.innerHTML = linhas
      .map(({ m, rels }) => {
        const celulas = COLUNAS.map(({ ente, nome, letra }) => {
          const doEnte = rels.filter((r) => r.de === ente && (!this.filtroNatureza || (r.competencia as Competencia).natureza === this.filtroNatureza));
          return `<td data-rotulo="${esc(nome)}" class="col-${letra}${doEnte.length ? "" : " vazia"}">${doEnte
            .map((r) => {
              const c = r.competencia as Competencia;
              const dispositivo = (r.fontes ?? []).map((f) => f.dispositivo).filter(Boolean).join("; ");
              return `<span class="competencia ${esc(c.natureza)} ${PARTILHA[c.tipo] ?? ""}" title="${esc([this.dados.definicao("tipo_competencia", c.tipo), dispositivo].filter(Boolean).join("\n"))}">${SINAL_NATUREZA[c.natureza] ?? ""}${esc(this.dados.nomeDe("tipo_competencia", c.tipo))} · ${esc(this.dados.nomeDe("natureza_competencia", c.natureza).toLowerCase())}</span>`;
            })
            .join("")}</td>`;
        }).join("");
        return `<tr data-id="${esc(m.id)}"><th scope="row">${esc(m.nome)}</th>${celulas}</tr>`;
      })
      .join("");
  }
}
