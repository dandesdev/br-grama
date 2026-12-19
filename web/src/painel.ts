// Páginas das entidades (D71): uma só forma de desenhar, em página inteira (fora do Mapa e no celular)
// ou no painel ao lado do mapa. Primeiro o resumo (o que é, quem ocupa, os fatos principais, cada um
// com a fonte ao lado), depois as seções. Definições e fontes abrem num balão ao toque (D25 revista).
import { Dados, GRUPOS_RELACAO, NOMES_TIPO, formatarData, numero, reais, type Entidade, type Etapa, type FonteRef, type Prazo, type Quorum, type Regime, type ValoresOrcamento } from "./dados.ts";
import { TRACO_GRUPO, diametro } from "./estilo-mapa.ts";
import { LOCALE, emIngles, t } from "./i18n.ts";

/** Em inglês, o painel avisa que detalhes e fontes ficam em português (D66). */
const avisoIdioma = () => (emIngles ? `<p class="aviso-idioma">${t("Os detalhes e as fontes legais estão em português.")}</p>` : "");

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Nomes legíveis dos campos que têm fonte própria (`campos`), em vez do nome interno. Funções, para t() traduzir na hora.
const ROTULO_CAMPO: Record<string, () => string> = {
  contido_em: () => t("Parte de"),
  sigla: () => t("Sigla"),
  detalhes: () => t("Detalhes"),
  poder: () => t("Poder"),
  esfera: () => t("Esfera"),
  tipo_orgao: () => t("Tipo"),
  vigencia: () => t("Vigência"),
  resumo: () => t("Resumo"),
  nome: () => t("Nome"),
};

/** Quantos itens de uma lista aparecem antes do botão "Ver mais" (D71); nas relações, menos, porque são muitos verbos. */
const PRIMEIROS = 5;
const PRIMEIROS_RELACAO = 3;

/**
 * Rótulo curto de uma norma sem sigla, no formato das siglas da base ("Decreto 11.123/2022"):
 * "Lei Complementar nº 97, de 9 de junho de 1999" vira "LC 97/1999". Só reescreve o próprio nome.
 */
const ABREVIA: Record<string, string> = { "Lei Complementar": "LC", "Decreto-Lei": "DL", "Emenda Constitucional": "EC", "Medida Provisória": "MP" };
const NORMA = /^(Lei Complementar|Lei Delegada|Lei|Decreto-Lei|Decreto Legislativo|Decreto|Emenda Constitucional|Medida Provisória|Resolução|Portaria)( [^,]*?)? nº ([\d.]+(?:-[\dA-Z]+)?), de \d{1,2}º? de [a-zçã]+ de (\d{4})/;
function nomeCurtoNorma(nome: string): string | null {
  const m = NORMA.exec(nome);
  return m ? `${ABREVIA[m[1]] ?? m[1]}${m[2] ?? ""} ${m[3]}/${m[4]}` : null;
}

/** Amostra SVG do traço de um grupo de relação (também usada na barra de filtros). */
export function amostraTraco(grupo: string): string {
  const t = TRACO_GRUPO[grupo];
  const dash = t.estilo === "dotted" ? "1.5 3" : t.dash ? t.dash.join(" ") : "";
  return `<svg width="28" height="10" aria-hidden="true"><line x1="1" y1="5" x2="27" y2="5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" ${dash ? `stroke-dasharray="${dash}"` : ""}/></svg>`;
}

interface Eventos {
  selecionar: (id: string) => void;
  selecionarEtapa: (processoId: string, etapaId: string) => void;
  alternarRegime: (processoId: string, regimeId: string | null) => void;
  /** O link "← <aba>" no alto da página inteira. */
  voltar?: () => void;
  /** No celular, troca a lista de etapas pelas raias (D72). */
  verRaias?: () => void;
}

interface Secao {
  id: string;
  titulo: string;
  html: string;
}

/**
 * Balão de definição ou de fonte, aberto por um botão (D71). Fecha com Esc, com um toque fora,
 * ao rolar ou quando o foco sai dele. Só existe no navegador (o build desenha as páginas sem DOM).
 */
class Balao {
  private el: HTMLDivElement | null = null;
  private dono: HTMLElement | null = null;

  private criar(): HTMLDivElement {
    const el = document.createElement("div");
    el.className = "balao";
    el.setAttribute("role", "dialog");
    el.tabIndex = -1;
    el.hidden = true;
    document.body.append(el);
    el.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") this.fechar(true);
    });
    el.addEventListener("focusout", (ev) => {
      const para = ev.relatedTarget as Node | null;
      if (para && !el.contains(para) && para !== this.dono) this.fechar();
    });
    document.addEventListener(
      "pointerdown",
      (ev) => {
        const alvo = ev.target as Node;
        if (this.dono && !el.contains(alvo) && !this.dono.contains(alvo)) this.fechar();
      },
      true,
    );
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.dono) this.fechar(true);
    });
    document.addEventListener("scroll", (ev) => !el.contains(ev.target as Node) && this.fechar(), true);
    addEventListener("resize", () => this.fechar());
    return el;
  }

  abrir(dono: HTMLElement, html: string) {
    if (this.dono === dono) return this.fechar(true);
    this.fechar();
    const el = (this.el ??= this.criar());
    el.innerHTML = html;
    el.setAttribute("aria-label", dono.textContent?.trim() ?? "");
    el.hidden = false;
    this.dono = dono;
    dono.setAttribute("aria-expanded", "true");
    // Abaixo do botão; acima, se não couber. Nunca sai da tela.
    const r = dono.getBoundingClientRect();
    const largura = Math.min(360, innerWidth - 16);
    el.style.width = `${largura}px`;
    el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - largura - 8))}px`;
    const altura = el.offsetHeight;
    el.style.top = `${r.bottom + 6 + altura > innerHeight - 8 ? Math.max(8, r.top - 6 - altura) : r.bottom + 6}px`;
    el.focus({ preventScroll: true });
  }

  fechar(devolverFoco = false) {
    if (!this.dono || !this.el) return;
    this.el.hidden = true;
    this.dono.setAttribute("aria-expanded", "false");
    if (devolverFoco) this.dono.focus();
    this.dono = null;
  }
}

export class Painel {
  private aberto = new Set<string>(); // blocos "i" expandidos
  private realce: string | null = null; // unidade do SIORG achada pela busca (D63)
  /**
   * Partes que só viram HTML quando o leitor pede: listas longas (os 513 deputados, o resto de uma
   * lista depois dos primeiros itens). O build (scripts/paginas.ts) desenha todas para conferir a página.
   */
  private adiadas = new Map<string, () => string>();
  /** Conteúdo dos balões da tela atual (definições e fontes), pelo índice em data-pop. */
  private pops: string[] = [];
  private balao = new Balao();
  /** O que o botão "Tentar de novo" refaz, quando um arquivo não chegou (D70). */
  private tentar: (() => void) | null = null;
  /** Na página inteira, o nome da aba para onde o link "←" volta; no painel ao lado do mapa, null. */
  voltarPara: string | null = null;
  /** O processo aparece só como lista de etapas (celular, D72): a página oferece as raias. */
  soLista = false;

  constructor(private el: HTMLElement, private dados: Dados, private eventos: Eventos) {
    el.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-pop],[data-id],[data-mais],[data-ver-mais],[data-secao],[data-voltar],[data-raias],[data-etapa],[data-regime],[data-tentar]");
      if (!alvo) return;
      const d = alvo.dataset;
      if (d.pop !== undefined) return this.balao.abrir(alvo, this.pops[Number(d.pop)] ?? "");
      if (d.tentar !== undefined) return this.tentar?.();
      if (d.voltar !== undefined) return this.eventos.voltar?.();
      if (d.raias !== undefined) return this.eventos.verRaias?.();
      if (d.secao) return el.querySelector(`#${CSS.escape(d.secao)}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
      if (d.verMais) {
        // O resto da lista entra no lugar do botão; o foco vai para o primeiro item novo.
        const html = this.adiadas.get(d.verMais)?.() ?? "";
        this.adiadas.delete(d.verMais);
        const lista = alvo.previousElementSibling;
        const n = lista?.children.length ?? 0;
        lista?.insertAdjacentHTML("beforeend", html);
        alvo.remove();
        lista?.children[n]?.querySelector<HTMLElement>("button, a")?.focus();
        return;
      }
      if (d.mais) {
        if (this.aberto.has(d.mais)) this.aberto.delete(d.mais);
        else this.aberto.add(d.mais);
        alvo.setAttribute("aria-expanded", String(this.aberto.has(d.mais)));
        alvo.nextElementSibling?.toggleAttribute("hidden");
      } else if (d.etapa) this.eventos.selecionarEtapa(d.processo!, d.etapa);
      else if (d.regime !== undefined) this.eventos.alternarRegime(d.processo!, alvo.getAttribute("aria-pressed") === "true" ? null : d.regime);
      else if (d.id) this.eventos.selecionar(d.id);
    });
    // "toggle" não sobe pela árvore: escuta na captura para preencher a lista adiada na primeira abertura.
    el.addEventListener(
      "toggle",
      (ev) => {
        const det = ev.target as HTMLDetailsElement;
        const chave = det.dataset?.adiada;
        if (!det.open || !chave || !this.adiadas.has(chave)) return;
        det.insertAdjacentHTML("beforeend", this.adiadas.get(chave)!());
        this.adiadas.delete(chave);
      },
      true,
    );
  }

  /** Cada tela começa sem balão aberto, sem listas adiadas e sem conteúdo de balões da anterior. */
  private novaTela() {
    this.balao.fechar();
    this.adiadas.clear();
    this.pops = [];
  }

  // ---------- Peças reutilizadas ----------

  private link(id: string): string {
    const e = this.dados.get(id);
    return e ? `<button class="link" data-id="${esc(id)}">${esc(e.nome)}</button>` : esc(id);
  }

  private nomeCurto(id: string): string {
    const e = this.dados.get(id);
    return esc(e?.sigla ?? e?.nome ?? id);
  }

  /** Botão que abre um balão com o HTML dado. */
  private gatilho(classe: string, rotulo: string, conteudo: string): string {
    const k = this.pops.push(conteudo) - 1;
    return `<button type="button" class="${classe}" data-pop="${k}" aria-haspopup="dialog" aria-expanded="false">${rotulo}</button>`;
  }

  /** Termo de vocabulário; a definição abre ao toque (D71: nada fica só no `title`). */
  private termo(vocab: string, valor: string, caixa?: "maiuscula" | "minuscula"): string {
    let nome = this.dados.nomeDe(vocab, valor);
    if (caixa === "minuscula") nome = nome.toLocaleLowerCase(LOCALE);
    else if (caixa === "maiuscula") nome = nome.charAt(0).toLocaleUpperCase(LOCALE) + nome.slice(1);
    const def = this.dados.definicao(vocab, valor);
    if (!def) return esc(nome);
    return this.gatilho("termo", esc(nome), `<p class="balao-titulo">${esc(this.dados.nomeDe(vocab, valor))}</p><p>${esc(def)}</p>`);
  }

  /** Uma fonte como etiqueta ao lado do fato; o toque abre o dispositivo, a nota e o link (D71). */
  private chip(f: FonteRef): string {
    const e = this.dados.get(f.ref);
    const curto = e?.sigla ?? (e?.nome && nomeCurtoNorma(e.nome)) ?? e?.nome ?? f.ref;
    const url = (e?.url as string | null | undefined) ?? null;
    const naoOficial = e?.tipo === "fonte" && e.oficial === false;
    const conteudo = `<p class="balao-titulo">${esc(e?.nome ?? f.ref)}</p>${f.dispositivo ? `<p>${esc(f.dispositivo)}</p>` : ""}${f.nota ? `<p class="dispositivo">${esc(f.nota)}</p>` : ""}${
      naoOficial ? `<p><span class="etiqueta">${t("não oficial")}</span></p>` : ""
    }${url ? `<p><a class="link" href="${esc(url)}" target="_blank" rel="noopener">${t("Abrir a fonte")} ↗</a></p>` : ""}`;
    return this.gatilho("chip", `${esc(curto)}${f.dispositivo ? ` <span class="chip-dispositivo">${esc(f.dispositivo)}</span>` : ""}`, conteudo);
  }

  private chips(fontes: FonteRef[] | undefined): string {
    return fontes?.length ? `<span class="chips">${fontes.map((f) => this.chip(f)).join("")}</span>` : "";
  }

  /** Fontes de um campo da entidade (`campos`), como etiquetas ao lado do fato. */
  private chipsCampo(e: Entidade, campo: string): string {
    return this.chips(e.campos?.[campo]?.fontes);
  }

  /** Lista que mostra os primeiros itens e um botão para o resto (D71). */
  private lista(itens: string[], classe = "", primeiros = PRIMEIROS): string {
    if (!itens.length) return "";
    const ul = `<ul${classe ? ` class="${classe}"` : ""}>`;
    // Mostrar 1 escondido não vale o botão.
    if (itens.length <= primeiros + 1) return `${ul}${itens.join("")}</ul>`;
    const chave = `l${this.adiadas.size}`;
    const resto = itens.slice(primeiros);
    this.adiadas.set(chave, () => resto.join(""));
    return `${ul}${itens.slice(0, primeiros).join("")}</ul><button type="button" class="ver-mais" data-ver-mais="${chave}">${t("Ver mais {n}", { n: resto.length })}</button>`;
  }

  private fontes(fontes: FonteRef[] | undefined): string {
    if (!fontes?.length) return "";
    return `<ul class="fontes">${fontes
      .map((f) => {
        const e = this.dados.get(f.ref);
        const url = (e?.url as string | null | undefined) ?? null;
        const nome = this.nomeCurto(f.ref);
        const naoOficial = e?.tipo === "fonte" && e.oficial === false ? ` <span class="etiqueta">${t("não oficial")}</span>` : "";
        return `<li class="fonte">${url ? `<a class="link" href="${esc(url)}" target="_blank" rel="noopener">${nome}</a>` : nome}${
          f.dispositivo ? ` <span class="dispositivo">${esc(f.dispositivo)}</span>` : ""
        }${naoOficial}${f.nota ? `<br><span class="dispositivo">${esc(f.nota)}</span>` : ""}</li>`;
      })
      .join("")}</ul>`;
  }

  private quorum(q: Quorum | undefined): string {
    if (!q) return "";
    const votacao = q.votacao ? `, ${t("votação {tipo}", { tipo: this.termo("votacao", q.votacao, "minuscula") })}` : "";
    return `<span class="quorum">${t("Quórum: {regra}", { regra: this.termo("quorum", q.regra) })}${votacao}${q.nota ? `. ${esc(q.nota)}` : ""}</span>`;
  }

  private prazo(p: Prazo | undefined): string {
    if (!p) return "";
    const efeito = p.efeito ? ` <span class="dispositivo">${t("Se acabar: {efeito}.", { efeito: esc(p.efeito) })}</span>` : "";
    return `<span class="prazo">${t("Prazo: {texto}", { texto: esc(p.texto) })}${efeito}</span>`;
  }

  private etiquetas(e: Entidade): string {
    const tipo =
      e.tipo === "orgao" ? this.dados.nomeDe("tipo_orgao", e.tipo_orgao as string)
      : e.tipo === "objeto" ? this.dados.nomeDe("tipo_objeto", e.tipo_objeto as string)
      : NOMES_TIPO[e.tipo];
    const conf = e.confianca !== "oficial" ? `<span class="etiqueta">${this.termo("confianca", e.confianca)}</span>` : "";
    // Campos com confiança própria, diferente da entidade (ex.: um número inferido).
    const campos = Object.entries(e.campos ?? {})
      .filter(([, c]) => c.confianca && c.confianca !== e.confianca)
      .map(([campo, c]) => `<span class="etiqueta">${esc(ROTULO_CAMPO[campo]?.() ?? campo)}: ${this.termo("confianca", c.confianca!, "minuscula")}</span>`)
      .join("");
    return `<div class="etiquetas"><span class="etiqueta">${esc(tipo)}</span>${conf}${campos}</div>`;
  }

  /** Cabeça da página: tipo, nome, resumo e o texto de detalhe (D71: o texto vem antes das listas). */
  private cabeca(e: Entidade, nome = e.nome): string {
    const voltar = this.voltarPara ? `<button class="link voltar" data-voltar>← ${esc(this.voltarPara)}</button>` : "";
    return `${voltar}${this.etiquetas(e)}<h2>${esc(nome)}${e.sigla ? ` <span class="sub">(${esc(e.sigla)})</span>` : ""}</h2>${
      e.resumo ? `<p class="resumo">${esc(e.resumo)}</p>` : ""
    }${avisoIdioma()}${e.detalhes ? `<p class="detalhe">${esc(e.detalhes)}</p>` : ""}`;
  }

  /** O que é fato e o que é fonte: linhas "rótulo: valor [fonte]" do resumo. */
  private fato(rotulo: string, valor: string, chips = ""): string {
    return valor ? `<dt>${rotulo}</dt><dd>${valor}${chips}</dd>` : "";
  }

  /** Base legal da entidade (as fontes gerais), logo no resumo (D25 revista: o bloco geral fica, mas no alto). */
  private baseLegal(e: Entidade): string {
    if (!e.fontes?.length) return "";
    // Só é "base legal" quando há norma entre as fontes; notícias e páginas oficiais são "fontes".
    const temNorma = e.fontes.some((f) => this.dados.get(f.ref)?.tipo === "norma");
    return this.fato(temNorma ? t("Base legal") : t("Fontes"), this.chips(e.fontes));
  }

  /**
   * Fim da página, recolhido: fontes de campos que não aparecem no resumo, notas dos campos,
   * vigência e links externos.
   */
  private rodape(e: Entidade, mostrados: string[] = []): string {
    const aberto = this.aberto.has(e.id);
    const porCampo = Object.entries(e.campos ?? {})
      .filter(([campo, c]) => (c.fontes?.length && !mostrados.includes(campo)) || c.nota)
      .map(([campo, c]) => `<h3>${t("Fonte do campo “{campo}”", { campo: esc(ROTULO_CAMPO[campo]?.() ?? campo) })}</h3>${mostrados.includes(campo) ? "" : this.fontes(c.fontes)}${c.nota ? `<p class="dispositivo">${esc(c.nota)}</p>` : ""}`)
      .join("");
    const mais = e.mais_informacoes?.length
      ? `<h3>${t("Mais informações")}</h3><ul>${e.mais_informacoes
          .map((l) => `<li><a class="link" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.titulo)}</a></li>`)
          .join("")}</ul>`
      : "";
    const vig = e.vigencia;
    const emVigor = t("{de} a {ate}", { de: vig.de ? formatarData(vig.de) : t("início desconhecido"), ate: vig.ate ? formatarData(vig.ate) : t("hoje") });
    return `<button class="mais" data-mais="${esc(e.id)}" aria-expanded="${aberto}"><span class="i">i</span> ${t("Vigência e mais fontes")}</button>
      <div class="detalhes" ${aberto ? "" : "hidden"}>
        <dl class="ficha"><dt>${t("Em vigor")}</dt><dd>${emVigor}${vig.incerta ? ` ${t("(datas aproximadas)")}` : ""}${vig.nota ? `<br>${esc(vig.nota)}` : ""}</dd></dl>
        ${e.fontes?.length ? `<h3>${t("Fontes")}</h3>${this.fontes(e.fontes)}` : ""}
        ${porCampo}
        ${mais}
      </div>`;
  }

  /** Seções com um índice no alto, quando há mais de uma (D71). */
  private secoes(secoes: Secao[]): string {
    const cheias = secoes.filter((s) => s.html);
    const indice =
      cheias.length >= 2
        ? `<nav class="secoes" aria-label="${t("Nesta página")}">${cheias.map((s) => `<button type="button" data-secao="secao-${s.id}">${esc(s.titulo)}</button>`).join("")}</nav>`
        : "";
    return `${indice}${cheias.map((s) => `<section class="secao" id="secao-${s.id}"><h3>${esc(s.titulo)}</h3>${s.html}</section>`).join("")}`;
  }

  /**
   * Relações em grupos e, dentro de cada grupo, por verbo: "Nomeia" seguido dos cargos, "Quem julga"
   * seguido de quem julga (D71). Cada item traz as fontes ao lado.
   */
  private relacoes(id: string): { html: string; n: number } {
    const item = (r: Entidade, outro: string) => {
      const ordem = r.ordem ? `<span class="ordem">${r.ordem}${emIngles ? "." : "º"}</span> ` : "";
      const comp = r.competencia as { tipo: string; natureza: string } | undefined;
      // O tipo de competência abre a definição ao toque (a matriz só a mostra no `title`).
      const competencia = comp ? t("{tipo}, para {natureza}", { tipo: this.termo("tipo_competencia", comp.tipo), natureza: this.termo("natureza_competencia", comp.natureza, "minuscula") }) : "";
      const pasta = r.orgao_exercicio ? t("No órgão: {orgao}", { orgao: this.link(r.orgao_exercicio as string) }) : "";
      const f = this.dados.fluxoDe(r.id);
      const valor = f ? t("Pagamentos em {ano}: <strong>{valor}</strong>", { ano: f.exercicio as number, valor: reais((f.valores as ValoresOrcamento).pagamentos_totais) }) : "";
      const extra = [valor, competencia, pasta, r.condicao ? esc(r.condicao) : "", this.quorum(r.quorum as Quorum | undefined)].filter(Boolean).join("<br>");
      return `<li>${ordem}${this.link(outro)}${this.chips(r.fontes)}${extra ? `<div class="dispositivo">${extra}</div>` : ""}</li>`;
    };
    const saindo = this.dados.relacoesSaindo(id).filter((r) => r.relacao !== "ocupa");
    const chegando = this.dados.relacoesChegando(id).filter((r) => r.relacao !== "ocupa");
    const porOrdem = (a: Entidade, b: Entidade) => ((a.ordem as number) ?? 0) - ((b.ordem as number) ?? 0);
    const blocos: string[] = [];
    for (const [grupo, nome] of Object.entries(GRUPOS_RELACAO)) {
      const verbos = new Map<string, { saindo: boolean; relacao: string; itens: string[] }>();
      const juntar = (lista: Entidade[], ehSaida: boolean) => {
        for (const r of lista.filter((r) => this.dados.grupoDe(r.relacao as string) === grupo).sort(porOrdem)) {
          const chave = `${ehSaida ? ">" : "<"}${r.relacao}`;
          if (!verbos.has(chave)) verbos.set(chave, { saindo: ehSaida, relacao: r.relacao as string, itens: [] });
          verbos.get(chave)!.itens.push(item(r, (ehSaida ? r.para : r.de) as string));
        }
      };
      juntar(saindo, true);
      juntar(chegando, false);
      if (!verbos.size) continue;
      blocos.push(
        `<div class="grupo-rel"><h4>${esc(nome)}</h4>${[...verbos.values()]
          .map((v) => {
            const titulo = v.saindo ? this.termo("relacao", v.relacao, "maiuscula") : t("Quem {verbo}", { verbo: this.termo("relacao", v.relacao) });
            return `<div class="verbo"><p class="verbo-titulo">${titulo}${v.itens.length > 1 ? ` <span class="n">${v.itens.length}</span>` : ""}</p>${this.lista(v.itens, "relacoes", PRIMEIROS_RELACAO)}</div>`;
          })
          .join("")}</div>`,
      );
    }
    return { html: blocos.join(""), n: saindo.length + chegando.length };
  }

  /** Linhas de detalhe de um valor orçamentário (D26: a dotação fica no "i"). */
  private linhasValores(v: ValoresOrcamento): string {
    const linha = (rotulo: string, x: number | undefined) => (x === undefined ? "" : `<dt>${rotulo}</dt><dd>${reais(x)}</dd>`);
    return `<dl class="ficha">
      ${linha(t("Despesas do ano pagas"), v.despesas_pagas)}
      ${linha(t("Restos a pagar pagos"), v.restos_a_pagar_pagos)}
      ${linha(t("Dotação inicial"), v.dotacao_inicial)}
      ${linha(t("Dotação atualizada"), v.dotacao_atualizada)}
      ${v.pagamentos_financeiros !== undefined && v.pagamentos_financeiros > 1e6 ? linha(t("Dos quais, despesa financeira"), v.pagamentos_financeiros) : ""}
    </dl>`;
  }

  /** Unidades internas do órgão no SIORG, em árvore recolhível (D62). */
  private estruturaSiorg(id: string): string {
    const est = this.dados.estruturaDe(id);
    if (!est) return "";
    type U = { codigo: string; nome: string; sigla?: string; pai: string; colegiada?: boolean; mapa?: string };
    const unidades = est.unidades as U[];
    const filhos = new Map<string, U[]>();
    for (const u of unidades) filhos.set(u.pai, [...(filhos.get(u.pai) ?? []), u]);
    // Caminho até a unidade achada pela busca: os níveis de cima ficam abertos.
    const caminho = new Set<string>();
    const realce = this.realce;
    this.realce = null;
    if (realce) {
      const porCodigo = new Map(unidades.map((u) => [u.codigo, u]));
      for (let u = porCodigo.get(realce); u; u = porCodigo.get(u.pai)) caminho.add(u.codigo);
    }
    const item = (u: U): string => {
      const sub = filhos.get(u.codigo) ?? [];
      const rotulo = `${u.mapa ? this.link(u.mapa) : esc(u.nome)}${u.sigla ? ` <span class="sub">${esc(u.sigla)}</span>` : ""}${u.colegiada ? ` <span class="etiqueta">${t("colegiado")}</span>` : ""}`;
      const classe = u.codigo === realce ? ` class="realce"` : "";
      return sub.length
        ? `<li${classe}><details${caminho.has(u.codigo) && u.codigo !== realce ? " open" : ""}><summary>${rotulo} <span class="sub">(${sub.length})</span></summary><ul>${sub.map(item).join("")}</ul></details></li>`
        : `<li${classe}>${rotulo}</li>`;
    };
    const raiz = filhos.get(est.siorg as string) ?? [];
    const vinc = (est.vinculadas as { nome: string; sigla?: string; mapa?: string }[] | undefined) ?? [];
    const consulta = formatarData(est.consulta as string);
    const resto = (est.ato_interno as number) > 0 ? ` ${t("Abaixo delas, o SIORG registra mais {n} unidades criadas por ato interno.", { n: numero(est.ato_interno as number) })}` : "";
    const aberto = this.aberto.has(est.id);
    return `<p class="dispositivo">${est.so_ato_interno ? t("{n} unidades: as criadas por lei ou decreto e os dois primeiros níveis criados por ato interno (no SIORG, a estrutura deste órgão está quase toda em ato interno).", { n: unidades.length }) : t("{n} unidades criadas por lei ou decreto.", { n: unidades.length })}${resto} ${t("Fonte: SIORG, consulta em {data}.", { data: consulta })}</p>
      <button class="mais" data-mais="${esc(est.id)}" aria-expanded="${aberto}"><span class="i">i</span> ${t("Ver a árvore")}</button>
      <div class="detalhes arvore" ${aberto ? "" : "hidden"}>
        <ul>${raiz.map(item).join("")}</ul>
        ${vinc.length ? `<h3>${t("Entidades vinculadas no SIORG")}</h3><ul>${vinc.map((v) => `<li>${v.mapa ? this.link(v.mapa) : esc(v.nome)}${v.sigla ? ` <span class="sub">${esc(v.sigla)}</span>` : ""}</li>`).join("")}</ul>` : ""}
        <p class="dispositivo">${esc(est.notas as string)}</p>
        <h3>${t("Fonte")}</h3>${this.fontes(est.fontes as FonteRef[])}
      </div>`;
  }

  /** Pagamentos de cada exercício da série, em barras (D57). */
  private serie(itens: Entidade[]): string {
    if (itens.length < 2) return "";
    const max = Math.max(...itens.map((m) => (m.valores as ValoresOrcamento).pagamentos_totais));
    return `<table class="barras serie"><tbody>${itens
      .map((m) => {
        const x = (m.valores as ValoresOrcamento).pagamentos_totais;
        return `<tr><th scope="row">${m.exercicio}</th><td class="trilho"><span class="barra-valor" style="width:${Math.max(0.3, (100 * x) / max)}%"></span></td><td class="valor">${reais(x, true)}</td></tr>`;
      })
      .join("")}</tbody></table>`;
  }

  /** Orçamento executado no último ano fechado (D26, D46, D47): título e corpo da seção. */
  private orcamento(id: string): Secao {
    const m = this.dados.orcamentoDe(id);
    if (!m) return { id: "orcamento", titulo: "", html: "" };
    const v = m.valores as ValoresOrcamento;
    const sup = m.sob_supervisao as { valores: ValoresOrcamento; unidades_orcamentarias: string[] } | undefined;
    const recorte = m.recorte as { nota?: string };
    const aberto = this.aberto.has(m.id);
    return {
      id: "orcamento",
      titulo: t("Orçamento em {ano}", { ano: m.exercicio as number }),
      html: `<p class="valor-orcamento">${t("Pagamentos: <strong>{valor}</strong>", { valor: reais(v.pagamentos_totais) })}</p>
      ${sup ? `<p class="dispositivo">${t("Mais {valor} em recursos sob sua supervisão (encargos financeiros, aposentadorias e pensões civis, transferências a estados e municípios, operações de crédito e refinanciamento da dívida), que a lei orçamentária trata à parte.", { valor: reais(sup.valores.pagamentos_totais) })}</p>` : ""}
      ${this.serie(this.dados.serieOrcamento(id))}
      <button class="mais" data-mais="${esc(m.id)}" aria-expanded="${aberto}"><span class="i">i</span> ${t("Como se chega a esse número")}</button>
      <div class="detalhes" ${aberto ? "" : "hidden"}>
        ${this.linhasValores(v)}
        ${recorte.nota ? `<p class="dispositivo">${esc(recorte.nota)}</p>` : ""}
        ${sup ? `<h3>${t("Sob supervisão (unidades {lista})", { lista: esc(sup.unidades_orcamentarias.join(", ")) })}</h3>${this.linhasValores(sup.valores)}` : ""}
        <h3>${t("Fonte")}</h3>${this.fontes(m.fontes)}
      </div>`,
    };
  }

  /** Valores pagos por uma relação repassa-recursos no último ano fechado (D24 c, D45). */
  private fluxo(relId: string): string {
    const f = this.dados.fluxoDe(relId);
    if (!f) return "";
    const v = f.valores as ValoresOrcamento;
    const aberto = this.aberto.has(f.id);
    return `<h3>${t("Quanto passou em {ano}", { ano: f.exercicio as number })}</h3>
      <p class="valor-orcamento">${t("Pagamentos: <strong>{valor}</strong>", { valor: reais(v.pagamentos_totais) })}</p>
      ${this.serie(this.dados.serieFluxo(relId))}
      <button class="mais" data-mais="${esc(f.id)}" aria-expanded="${aberto}"><span class="i">i</span> ${t("Como se chega a esse número")}</button>
      <div class="detalhes" ${aberto ? "" : "hidden"}>
        ${this.linhasValores(v)}
        <p class="dispositivo">${esc((f.recorte as { nota?: string }).nota ?? "")}</p>
        <h3>${t("Fonte")}</h3>${this.fontes(f.fontes)}
      </div>`;
  }

  private processosDe(id: string): string {
    const itens: string[] = [];
    for (const p of this.dados.processosCom(id)) {
      const vars = { processo: this.link(p.id), n: p.etapas };
      if (p.etapas) itens.push(`<li>${p.etapas > 1 ? t("{processo}: {n} etapas", vars) : t("{processo}: {n} etapa", vars)}</li>`);
      else if (p.produz) itens.push(`<li>${t("Produzido por {processo}", vars)}</li>`);
    }
    return this.lista(itens);
  }

  // ---------- Resumo e seções por tipo ----------

  /** Cargo: quem ocupa, como se chega, mandato, vagas, requisitos e órgão; ocupantes numerosos numa seção. */
  private cargo(e: Entidade, resumo: string[], secoes: Secao[]) {
    const vagas = e.vagas as number | null;
    const ocup = this.dados.ocupantes(e.id);
    const vacancias = ((e.vacancias as { vagas: number; vigencia: Entidade["vigencia"]; nota?: string }[]) ?? []).filter((v) =>
      this.dados.vigente(v),
    );
    const linhaOcupante = ({ pessoa, partido, interino }: (typeof ocup)[number]) =>
      `<div class="ocupante">${this.link(pessoa.id)}${partido ? ` <span class="partido">${esc(partido.sigla ?? partido.nome)}</span>` : ""}${interino ? ` <span class="etiqueta">${t("em exercício")}</span>` : ""}</div>`;
    const vagasAbertas = vacancias.map((v) => {
      const vaga = { n: v.vagas, data: formatarData(v.vigencia.de) };
      return `<div class="ocupante vaga">${v.vagas > 1 ? t("{n} cadeiras vagas desde {data}", vaga) : t("{n} cadeira vaga desde {data}", vaga)}${v.vigencia.incerta ? ` ${t("(data aproximada)")}` : ""}</div>`;
    });
    const data = formatarData(this.dados.data);
    const porOrgao = ocup.some((o) => o.orgao);
    if (ocup.length + vacancias.length > 0 && ocup.length <= 3 && !porOrgao) {
      // Poucos ocupantes: vão no resumo, logo abaixo do nome.
      const titulo = vagas === 1 ? t("Ocupante") : vagas ? t("Ocupantes registrados ({n} de {vagas})", { n: ocup.length, vagas }) : t("Ocupantes registrados ({n})", { n: ocup.length });
      resumo.push(this.fato(t("{titulo} em {data}", { titulo, data }), ocup.map(linhaOcupante).join("") + vagasAbertas.join("")));
    } else if (ocup.length || vacancias.length) {
      const partes: string[] = [];
      if (porOrgao) {
        // Cargo agregado exercido em órgãos diferentes (ex.: Ministro de Estado): um titular por órgão.
        const ordenados = [...ocup].sort((x, y) => (x.orgao?.nome ?? "~").localeCompare(y.orgao?.nome ?? "~", LOCALE));
        partes.push(`<table class="titulares">${ordenados
          .map((o) => `<tr><th scope="row">${o.orgao ? this.link(o.orgao.id) : "—"}</th><td>${linhaOcupante(o)}</td></tr>`)
          .join("")}</table>`);
      } else if (ocup.length <= 12) partes.push(ocup.map(linhaOcupante).join(""));
      else {
        // Muitos ocupantes (ex.: 513 deputados): composição por partido e a lista recolhida.
        const porPartido = new Map<string, number>();
        for (const o of ocup) {
          const sigla = o.partido?.sigla ?? o.partido?.nome ?? t("sem partido registrado");
          porPartido.set(sigla, (porPartido.get(sigla) ?? 0) + 1);
        }
        const bancadas = [...porPartido].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
        partes.push(`<table class="bancadas"><caption>${t("Por partido")}</caption>${bancadas
          .map(([sigla, n]) => `<tr><th scope="row">${esc(sigla)}</th><td><span class="barra-bancada" style="width:${(100 * n) / bancadas[0][1]}%"></span></td><td>${n}</td></tr>`)
          .join("")}</table>`);
        const ordenados = [...ocup].sort((x, y) => x.pessoa.nome.localeCompare(y.pessoa.nome, LOCALE));
        this.adiadas.set(e.id, () => ordenados.map(linhaOcupante).join(""));
        partes.push(`<details class="lista-ocupantes" data-adiada="${esc(e.id)}"><summary>${t("Ver os {n} nomes", { n: ocup.length })}</summary></details>`);
      }
      partes.push(...vagasAbertas);
      const titulo = vagas ? t("Ocupantes registrados ({n} de {vagas})", { n: ocup.length, vagas }) : t("Ocupantes registrados ({n})", { n: ocup.length });
      secoes.push({ id: "ocupantes", titulo: t("{titulo} em {data}", { titulo, data }), html: partes.join("") });
    }

    const casos = (e.provimento_casos as { quando: string; provimento: string; confianca?: string }[] | undefined) ?? [];
    // Confiança própria de um caso (D58), quando difere da do cargo.
    const confCaso = (c: { confianca?: string }) =>
      c.confianca && c.confianca !== e.confianca ? ` <span class="etiqueta">${this.termo("confianca", c.confianca, "minuscula")}</span>` : "";
    const comoSeChega = casos.length
      ? `<ul>${casos.map((c) => `<li>${esc(c.quando)}: ${this.termo("provimento", c.provimento)}${confCaso(c)}</li>`).join("")}</ul>`
      : this.termo("provimento", e.provimento as string);
    const m = e.mandato as { anos?: number | null; vitalicio?: boolean; limite?: string; inicio?: string; reconducao?: string } | null;
    const mandato = !m ? "" : m.vitalicio
      ? m.limite ? t("Vitalício, até {limite}", { limite: esc(m.limite) }) : t("Vitalício")
      : [m.anos ? (m.anos === 1 ? t("{n} ano", { n: m.anos }) : t("{n} anos", { n: m.anos })) : "", m.inicio ? t("começa em {inicio}", { inicio: esc(m.inicio) }) : "", m.reconducao ? esc(m.reconducao.replaceAll("-", " ")) : ""].filter(Boolean).join("; ");
    const requisitos = (e.requisitos as { texto: string; fontes: FonteRef[] }[] | undefined) ?? [];
    resumo.push(
      this.fato(t("Como se chega"), comoSeChega, this.chipsCampo(e, "provimento") + this.chipsCampo(e, "provimento_casos")),
      this.fato(t("Mandato"), mandato, this.chipsCampo(e, "mandato")),
      this.fato(t("Vagas"), String(vagas ?? t("variável")), this.chipsCampo(e, "vagas")),
      requisitos.length ? this.fato(t("Requisitos"), `<ul>${requisitos.map((r) => `<li>${esc(r.texto)}${this.chips(r.fontes)}</li>`).join("")}</ul>`, this.chipsCampo(e, "requisitos")) : "",
      this.fato(t("Órgão"), this.link(e.orgao as string)),
    );
  }

  /** Órgão: Poder, esfera, de onde faz parte e quem o chefia; cargos e estrutura interna em seções. */
  private orgao(e: Entidade, resumo: string[], secoes: Secao[]) {
    resumo.push(
      this.fato(t("Poder"), this.termo("poder", e.poder as string), this.chipsCampo(e, "poder")),
      this.fato(t("Esfera"), `${this.termo("esfera", e.esfera as string)}${e.arquetipo ? ` ${t("(estrutura típica)")}` : ""}`, this.chipsCampo(e, "esfera")),
      e.contido_em ? this.fato(t("Parte de"), this.link(e.contido_em as string), this.chipsCampo(e, "contido_em")) : "",
    );
    const titulares = this.dados.titularesEm(e.id);
    if (titulares.length) {
      resumo.push(
        this.fato(
          t("Titular em {data}", { data: formatarData(this.dados.data) }),
          titulares.map((x) => `<div class="ocupante">${this.link(x.pessoa.id)} <span class="dispositivo">${esc(x.cargo.nome)}</span></div>`).join(""),
        ),
      );
    }
    const cargos = this.dados.cargosDe(e.id);
    secoes.push({ id: "cargos", titulo: t("Cargos"), html: this.lista(cargos.map((c) => `<li>${this.link(c.id)}</li>`)) });
    // Com a árvore do SIORG, a lista de normas que continuam a estrutura repete o que a árvore mostra (D62).
    if (e.estrutura_continua && !this.dados.estruturaDe(e.id)) secoes.push({ id: "estrutura", titulo: t("A estrutura continua"), html: this.fontes(e.estrutura_continua as FonteRef[]) });
    secoes.push({ id: "estrutura", titulo: t("Estrutura interna"), html: this.estruturaSiorg(e.id) });
  }

  private objeto(e: Entidade, resumo: string[]) {
    const de = (e.relativo_a as string[] | undefined) ?? [];
    resumo.push(
      this.fato(t("Tipo"), this.termo("tipo_objeto", e.tipo_objeto as string), this.chipsCampo(e, "tipo_objeto")),
      e.esfera ? this.fato(t("Esfera"), this.termo("esfera", e.esfera as string), this.chipsCampo(e, "esfera")) : "",
      de.length ? this.fato(t("De quem"), de.map((x) => this.link(x)).join(", "), this.chipsCampo(e, "relativo_a")) : "",
    );
  }

  // ---------- Telas ----------

  /** Abre a árvore do SIORG na próxima exibição do órgão, com a unidade achada pela busca em destaque (D63). */
  destacarUnidade(estId: string, codigo: string) {
    this.aberto.add(estId);
    this.realce = codigo;
  }

  mostrar(id: string) {
    const e = this.dados.get(id);
    if (!e) return;
    this.novaTela();
    const resumo: string[] = [];
    const secoes: Secao[] = [];
    const avisos = this.dados.avisosDe(id).map((a) => `<div class="aviso"><span class="icone" aria-hidden="true">⚠</span><div>${this.link(a.id)}<br>${esc(a.resumo)}</div></div>`);

    if (e.tipo === "cargo") this.cargo(e, resumo, secoes);
    if (e.tipo === "orgao") this.orgao(e, resumo, secoes);
    if (e.tipo === "objeto") this.objeto(e, resumo);
    if (e.tipo === "pessoa") {
      const cargos = this.dados.relacoesSaindo(id).filter((r) => r.relacao === "ocupa");
      resumo.push(
        this.fato(
          t("Cargos em {data}", { data: formatarData(this.dados.data) }),
          `<ul>${cargos.map((r) => `<li>${this.link(r.para as string)}${r.orgao_exercicio ? ` (${this.link(r.orgao_exercicio as string)})` : ""}${r.interino ? ` <span class="etiqueta">${t("em exercício")}</span>` : ""} ${t("desde {data}", { data: formatarData(r.vigencia.de) })}${this.chips(r.fontes)}</li>`).join("")}</ul>`,
        ),
      );
    }
    if (e.tipo === "relacao") {
      resumo.push(
        this.fato(t("Relação"), `${this.link(e.de as string)} ${this.termo("relacao", e.relacao as string)} ${this.link(e.para as string)}`),
        e.orgao_exercicio ? this.fato(t("No órgão"), this.link(e.orgao_exercicio as string), this.chipsCampo(e, "orgao_exercicio")) : "",
        e.condicao ? this.fato(t("Condição"), esc(e.condicao), this.chipsCampo(e, "condicao")) : "",
        e.quorum ? this.fato(t("Quórum"), this.quorum(e.quorum as Quorum), this.chipsCampo(e, "quorum")) : "",
      );
    }
    if (e.tipo === "aviso") {
      resumo.push(
        this.fato(t("Tipo"), this.termo("tipo_aviso", e.tipo_aviso as string)),
        e.gravidade ? this.fato(t("Gravidade"), esc(e.gravidade)) : "",
        this.fato(t("Afeta"), (e.afeta as string[]).map((a) => this.link(a)).join(", ")),
      );
      const onde = (e.onde_procuramos as string[] | undefined) ?? [];
      secoes.push({ id: "onde", titulo: t("Onde procuramos"), html: onde.length ? `<ul class="marcadores">${onde.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>` : "" });
    }
    if (e.tipo === "variacao") {
      resumo.push(
        this.fato(t("Onde"), `${(e.entes as string[]).map((x) => this.link(x)).join(", ")} (${esc(this.dados.nomeDe("abrangencia", e.abrangencia as string).toLowerCase())})`),
        this.fato(t("Exceção a"), this.link(e.difere_de as string)),
        this.fato(t("Por quê"), esc(e.porque)),
      );
    }
    resumo.push(this.baseLegal(e));

    if (["orgao", "cargo", "objeto"].includes(e.tipo)) {
      const rel = this.relacoes(id);
      secoes.push({ id: "relacoes", titulo: t("Relações ({n})", { n: rel.n }), html: rel.html });
    }
    if (e.tipo === "orgao" || e.tipo === "ente" || e.tipo === "objeto") secoes.push(this.orcamento(id));
    if (["orgao", "cargo", "objeto"].includes(e.tipo)) {
      secoes.push({ id: "processos", titulo: t("Processos"), html: this.processosDe(id) });
      const variacoes = this.dados.variacoesDe(id);
      secoes.push({ id: "excecoes", titulo: t("Exceções"), html: this.lista(variacoes.map((v) => `<li>${this.link(v.id)}</li>`)) });
    }

    // Campos cujas fontes já aparecem como etiquetas no resumo não se repetem no rodapé.
    const mostrados = ["provimento", "provimento_casos", "mandato", "vagas", "requisitos", "poder", "esfera", "contido_em", "tipo_objeto", "relativo_a", "orgao_exercicio", "condicao", "quorum"];
    const fato = resumo.filter(Boolean).join("");
    this.el.innerHTML = `${this.cabeca(e)}${avisos.join("")}${fato ? `<dl class="ficha resumo-ficha">${fato}</dl>` : ""}${
      e.tipo === "relacao" ? this.fluxo(id) : ""
    }${this.secoes(secoes)}${this.rodape(e, mostrados)}`;
    this.el.scrollTop = 0;
    this.el.querySelector(".arvore .realce")?.scrollIntoView({ block: "center" });
  }

  /** Eleições: os cargos em disputa saem das relações "elege" do eleitorado que vota nas etapas (D41). */
  private cargosEmDisputa(p: Entidade): string {
    if (p.produz !== "obj:diploma-eleitoral") return "";
    const eleitorados = new Set((p.etapas as Etapa[]).flatMap((et) => et.atores).filter((a) => this.dados.get(a)?.tipo_orgao === "corpo-eleitoral"));
    const cargos = new Set([...eleitorados].flatMap((a) => this.dados.relacoesSaindo(a).filter((r) => r.relacao === "elege").map((r) => r.para as string)));
    return cargos.size ? `<h3>${t("Cargos em disputa")}</h3><ul>${[...cargos].map((c) => `<li>${this.link(c)}</li>`).join("")}</ul>` : "";
  }

  /**
   * Etapas em lista (D72): a ação, quem age, o efeito do regime escolhido e, quando a etapa se
   * divide, cada saída com a condição dela; as etapas finais levam a etiqueta "Fim". Assim os
   * caminhos alternativos aparecem sem as raias, que não cabem na tela do celular.
   */
  private etapas(p: Entidade, regime: Regime | undefined): string {
    const etapas = p.etapas as Etapa[];
    const numero = new Map(etapas.map((e, j) => [e.id, j + 1]));
    const curta = (texto: string) => (texto.length > 70 ? `${texto.slice(0, 70).replace(/\s+\S*$/, "")}…` : texto);
    return `<ol class="etapas">${etapas
      .map((et, i) => {
        const efeito = regime?.efeitos.find((ef) => ef.etapa === et.id);
        const divide = et.seguintes.length > 1 || et.seguintes.some((x) => x.quando);
        const saidas = divide
          ? `<ul class="saidas">${et.seguintes
              .map((x) => {
                const alvo = etapas.find((e) => e.id === x.para);
                return `<li>${x.quando ? `<span class="quando">${esc(x.quando)}</span> ` : ""}<button class="link" data-etapa="${esc(x.para)}" data-processo="${esc(p.id)}">→ ${numero.get(x.para)}. ${esc(curta(alvo?.acao ?? x.para))}</button></li>`;
              })
              .join("")}</ul>`
          : "";
        const fim = et.seguintes.length ? "" : ` <span class="etiqueta">${t("Fim")}</span>`;
        return `<li><span class="n">${i + 1}</span><div><button class="etapa-acao" data-etapa="${esc(et.id)}" data-processo="${esc(p.id)}">${esc(et.acao)}</button>${fim}${
          et.atores.length ? `<div class="atores">${et.atores.map((a) => this.nomeCurto(a)).join(", ")}</div>` : ""
        }${efeito ? `<div class="efeito">⏱ ${esc(regime!.nome)}: ${esc(efeito.prazo?.texto ?? efeito.nota ?? "")}</div>` : ""}${saidas}</div></li>`;
      })
      .join("")}</ol>`;
  }

  mostrarProcesso(p: Entidade, regimeAtivo: string | null = null) {
    this.novaTela();
    const regimes = (p.regimes as Regime[] | undefined) ?? [];
    const regime = regimes.find((r) => r.id === regimeAtivo);
    const resumo = [p.produz ? this.fato(t("Produz"), this.link(p.produz as string)) : "", this.baseLegal(p)].join("");
    const voltar = this.voltarPara ? `<button class="link voltar" data-voltar>← ${esc(this.voltarPara)}</button>` : "";
    this.el.innerHTML = `${voltar}
      ${this.etiquetas(p)}
      <h2>${esc(p.nome)}</h2>
      <p class="resumo">${esc(p.resumo)}</p>${avisoIdioma()}
      ${p.detalhes ? `<p class="detalhe">${esc(p.detalhes)}</p>` : ""}
      ${resumo ? `<dl class="ficha resumo-ficha">${resumo}</dl>` : ""}
      ${this.cargosEmDisputa(p)}
      ${regimes.length ? `<h3>${t("Variantes")}</h3>${regimes
        .map((r) => `<button class="mais" data-regime="${esc(r.id)}" data-processo="${esc(p.id)}" aria-pressed="${regimeAtivo === r.id}">${regimeAtivo === r.id ? "✓ " : ""}${esc(r.nome)}</button>
          ${regimeAtivo === r.id ? `<p class="dispositivo">${esc(r.resumo)}. ${esc(r.detalhes ?? "")}</p>` : ""}`)
        .join("")}` : ""}
      <h3>${t("Etapas")}</h3>
      <p class="intro">${this.soLista ? t("Toque numa etapa para ver quem age, o prazo e a base legal.") : t("Clique numa etapa, aqui ou no fluxo, para ver quem age, o prazo e a base legal.")}</p>
      ${this.soLista ? `<button class="botao-texto ver-raias" data-raias>${t("Ver em raias")}</button>` : ""}
      ${this.etapas(p, regime)}
      ${this.rodape(p)}`;
    this.el.scrollTop = 0;
  }

  mostrarEtapa(p: Entidade, etapaId: string, regimeAtivo: string | null = null) {
    this.novaTela();
    const etapas = p.etapas as Etapa[];
    const i = etapas.findIndex((e) => e.id === etapaId);
    const et = etapas[i];
    const numero = new Map(etapas.map((e, j) => [e.id, j + 1]));
    const regime = ((p.regimes as Regime[] | undefined) ?? []).find((r) => r.id === regimeAtivo);
    const efeito = regime?.efeitos.find((ef) => ef.etapa === etapaId);
    this.el.innerHTML = `
      <button class="link voltar" data-id="${esc(p.id)}">← ${esc(p.nome)}</button>
      <div class="etiquetas"><span class="etiqueta">${t("Etapa {n} de {total}", { n: i + 1, total: etapas.length })}</span>${et.tipo_etapa && et.tipo_etapa !== "acao" ? `<span class="etiqueta">${this.termo("tipo_etapa", et.tipo_etapa)}</span>` : ""}</div>
      <h2>${esc(et.acao)}</h2>${avisoIdioma()}
      ${et.detalhes ? `<p>${esc(et.detalhes)}</p>` : ""}
      ${et.atores.length ? `<h3>${t("Quem age")}</h3><ul>${et.atores.map((a) => `<li>${this.link(a)}${et.atores_exercicio?.[a] ? ` (${this.link(et.atores_exercicio[a])})` : ""}</li>`).join("")}</ul>` : ""}
      ${et.prazo || et.quorum ? `<h3>${t("Regras")}</h3><p>${[this.prazo(et.prazo), this.quorum(et.quorum)].filter(Boolean).join("<br>")}</p>` : ""}
      ${et.remete_a ? `<p>${t("Segue o rito de: {processo}", { processo: this.link(et.remete_a) })}</p>` : ""}
      ${efeito ? `<div class="aviso"><span class="icone" aria-hidden="true">⏱</span><div>${esc(regime!.nome)}: ${esc(efeito.prazo?.texto ?? efeito.nota ?? "")}</div></div>` : ""}
      <h3>${t("Base legal")}</h3>${this.fontes(et.fontes) || "<p>—</p>"}
      ${et.seguintes.length ? `<h3>${t("Depois")}</h3><ul class="seguintes">${et.seguintes
        .map((s) => `<li><button class="link" data-etapa="${esc(s.para)}" data-processo="${esc(p.id)}">→ ${numero.get(s.para)}. ${esc(etapas.find((e) => e.id === s.para)?.acao)}</button>${s.quando ? `<br><span class="dispositivo">${t("se {condicao}", { condicao: esc(s.quando) })}</span>` : ""}</li>`)
        .join("")}</ul>` : `<p class="intro">${t("Fim do processo.")}</p>`}`;
    this.el.scrollTop = 0;
  }

  /** Enquanto o arquivo da página chega (D70). */
  mostrarCarregando() {
    this.novaTela();
    this.el.innerHTML = `<div class="esperando" role="status"><span class="girador" aria-hidden="true"></span>${t("Carregando…")}</div>`;
  }

  /** O endereço aponta para algo que não existe nesta versão do site (D67, mudança 19). */
  mostrarFalta() {
    this.novaTela();
    this.el.innerHTML = `<h2>${t("Não encontrado")}</h2><p>${t("Este endereço não corresponde a nada nesta versão do site. Procure pelo nome na busca, no alto da página.")}</p>`;
  }

  /** Falha de rede: mostra o erro e um botão que tenta de novo. */
  mostrarErro(tentar: () => void) {
    this.novaTela();
    this.tentar = tentar;
    this.el.innerHTML = `<p>${t("Não foi possível carregar esta página. Confira a conexão.")}</p><button class="botao-texto" data-tentar>${t("Tentar de novo")}</button>`;
  }

  mostrarAvisos() {
    this.novaTela();
    const avisos = this.dados.todas("aviso");
    this.el.innerHTML = `
      <h2>${t("Avisos sobre as fontes")}</h2>
      <p class="intro">${t("Onde as fontes oficiais falham: informação que não encontramos, fontes que se contradizem, sigilo e textos desatualizados.")}</p>${avisoIdioma()}
      <ul>${avisos
        .map((a) => `<li class="aviso"><span class="icone" aria-hidden="true">⚠</span><div>${this.link(a.id)}<br>${esc(a.resumo)}</div></li>`)
        .join("") || `<li>${t("Nenhum aviso registrado.")}</li>`}</ul>`;
  }

  /** Legenda da camada "Orçamento": escala dos círculos e o que fica de fora (D47, D48). */
  mostrarLegendaOrcamento() {
    this.novaTela();
    const ano = this.dados.exercicio;
    const circulo = (valor: number) => {
      const d = diametro(valor) * 0.35;
      return `<div class="legenda-item"><span class="circulo" style="width:${d}px;height:${d}px"></span>${reais(valor)}</div>`;
    };
    this.el.innerHTML = `
      <h2>${t("Orçamento em {ano}", { ano: String(ano) })}</h2>
      <p class="intro">${t("O círculo atrás de cada órgão tem área proporcional ao que ele pagou em {ano}, inclusive restos a pagar de anos anteriores. O valor aparece no rótulo; clique no órgão para ver a dotação e como o número foi calculado.", { ano: String(ano) })}</p>
      <h3>${t("Escala (reduzida aqui; no mapa, com o zoom)")}</h3>
      ${circulo(1e12)}${circulo(1e11)}${circulo(1e10)}
      <h3>${t("O que fica de fora")}</h3>
      <p>${t("Órgãos sem unidade orçamentária própria (secretarias, conselhos, a maior parte dos colegiados) ficam sem círculo. Estatais que não dependem do Tesouro, como Caixa, Banco do Brasil e Petrobras, também: elas entram só no orçamento de investimento (CF, art. 165, § 5º, II), que esta base não traz. Encargos financeiros, aposentadorias e pensões civis, transferências a estados e municípios, operações de crédito e a dívida aparecem à parte, na aba Dinheiro.")}</p>
      <p><span class="dispositivo">${t("Fonte: Tesouro Nacional, Despesas e Transferências Totais da União.")}</span></p>`;
  }

  mostrarLegenda() {
    this.novaTela();
    const poderes = [
      ["executivo", t("Executivo")],
      ["legislativo", t("Legislativo")],
      ["judiciario", t("Judiciário")],
      ["neutro", t("Povo, funções essenciais e outros")],
    ];
    this.el.innerHTML = `
      <h2>${t("Como funciona o Estado brasileiro")}</h2>
      <p class="intro">${t("Retrato de {data}. Clique em um órgão ou cargo para ver o que ele faz, com quem se relaciona e a base legal de cada informação.", { data: formatarData(this.dados.data) })}</p>${avisoIdioma()}
      <h3>${t("Cores: Poder")}</h3>
      ${poderes.map(([v, n]) => `<div class="legenda-item"><span class="amostra" style="border-color:var(--${v});background:color-mix(in srgb, var(--${v}) 8%, transparent)"></span>${n}</div>`).join("")}
      <h3>${t("Formas")}</h3>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--tinta-2)"></span>${t("Órgão")}</div>
      <div class="legenda-item"><span class="amostra cargo" style="border-color:var(--tinta-2)"></span>${t("Cargo")}</div>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--tinta-2);clip-path:polygon(25% 0,75% 0,100% 30%,100% 70%,75% 100%,25% 100%,0 70%,0 30%)"></span>${t("Tribunal")}</div>
      <div class="legenda-item"><span class="amostra objeto"></span>${t("Objeto de competência: o ato, a lei ou as contas sobre os quais os órgãos agem")}</div>
      <h3>${t("Linhas: tipo de relação")}</h3>
      ${Object.entries(GRUPOS_RELACAO).map(([g, n]) => `<div class="legenda-item">${amostraTraco(g)}${esc(n)}</div>`).join("")}
      <h3>${t("Borda: confiança da informação")}</h3>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--tinta-2)"></span>${t("Fonte oficial")}</div>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--tinta-2);border-style:dashed"></span>${t("Fonte não oficial ou inferido")}</div>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--tinta-2);border-style:double;border-width:4px"></span>${t("Fontes oficiais divergem")}</div>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--tinta-2);border-style:dotted"></span>${t("Sem fonte disponível")}</div>
      <div class="legenda-item"><span class="amostra" style="border-color:var(--alerta)"></span>⚠ ${t("Aviso: lacuna ou divergência nas fontes (camada \"Avisos\")")}</div>`;
  }
}
