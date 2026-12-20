// Aba "Calendário" (D55, D56): os ciclos no tempo (D24 d). Duas linhas do tempo em HTML:
// 1) as etapas datadas dos processos (campo `datas` da etapa), de 1º/1/2026 a 31/12/2027;
// 2) os mandatos de quem ocupa um cargo, do início ao fim (ou ao fim previsto pelo mandato do cargo).
// Uma linha vertical marca a data de referência. Abaixo da primeira, a mesma informação em lista,
// ordenada por data, para quem não enxerga a linha do tempo.
import { classeDoPoder, poderDe } from "./cores.ts";
import { Dados, formatarData, type Entidade, type Etapa } from "./dados.ts";
import { LOCALE, emIngles, t } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const dia = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const MESES = emIngles
  ? ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  : ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "01/02/2026" ou "01/02/2026 a 05/02/2026". */
const periodo = (de: string, ate?: string) => (ate ? t("{de} a {ate}", { de: formatarData(de), ate: formatarData(ate) }) : formatarData(de));

interface Ocorrencia { processo: Entidade; etapa: Etapa; de: string; ate?: string; nota?: string }

/** Eixo de tempo: converte data em porcentagem da largura. */
class Eixo {
  readonly ini: number;
  readonly fim: number;
  constructor(de: string, ate: string) {
    this.ini = dia(de);
    this.fim = dia(ate);
  }
  pct(d: string): number {
    return Math.min(100, Math.max(0, (100 * (dia(d) - this.ini)) / (this.fim - this.ini)));
  }
}

export class Calendario {
  private cargo = "";
  /** O Poder que age em mais etapas de cada processo (vem no núcleo, D72): dá a cor da linha. */
  private poderDoProcesso = new Map<string, string>();

  constructor(
    private el: HTMLElement,
    private dados: Dados,
    private aoEscolherEtapa: (processoId: string, etapaId: string) => void,
    private aoEscolher: (id: string) => void,
  ) {
    for (const r of dados.registros) if (r.tipo === "processo") this.poderDoProcesso.set(r.id, ((r.poderes as string[] | undefined) ?? [])[0] ?? "");
    el.addEventListener("click", (ev) => {
      const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-etapa], [data-id]");
      if (!alvo) return;
      if (alvo.dataset.etapa) this.aoEscolherEtapa(alvo.dataset.processo!, alvo.dataset.etapa);
      else this.aoEscolher(alvo.dataset.id!);
    });
    el.addEventListener("change", (ev) => {
      const s = ev.target as HTMLSelectElement;
      if (s.id !== "calendario-cargo") return;
      this.cargo = s.value;
      this.el.querySelector("#calendario-mandatos")!.innerHTML = this.mandatos();
    });
  }

  private ocorrencias(): Ocorrencia[] {
    const lista: Ocorrencia[] = [];
    for (const p of this.dados.todas("processo"))
      for (const e of p.etapas as Etapa[]) for (const d of e.datas ?? []) lista.push({ processo: p, etapa: e, ...d });
    return lista.sort((a, b) => a.de.localeCompare(b.de));
  }

  private reguaMeses(eixo: Eixo, de: number, ate: number, passo: number, rotulo: (ano: number, mes: number) => string): string {
    const marcas: string[] = [];
    for (let ano = de; ano <= ate; ano++)
      for (let mes = 0; mes < 12; mes += passo) {
        const d = `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
        marcas.push(`<span class="marca${mes === 0 ? " ano" : ""}" style="left:${eixo.pct(d)}%">${esc(rotulo(ano, mes))}</span>`);
      }
    return `<div class="regua">${marcas.join("")}</div>`;
  }

  private hoje(eixo: Eixo): string {
    return `<span class="hoje" style="left:${eixo.pct(this.dados.data)}%" title="${t("Data do retrato: {data}", { data: formatarData(this.dados.data) })}"></span>`;
  }

  /** Na régua, a data do retrato escrita sobre a linha que a marca. */
  private hojeNaRegua(eixo: Eixo): string {
    return `<span class="hoje-rotulo" style="left:${eixo.pct(this.dados.data)}%">${formatarData(this.dados.data)}</span>`;
  }

  /** Faixas de fundo, um ano sim, um ano não, para o olho achar onde o ano vira. */
  private anos(eixo: Eixo, de: number, ate: number): string {
    const faixas: string[] = [];
    for (let ano = de; ano <= ate; ano++) {
      const [ini, fim] = [eixo.pct(`${ano}-01-01`), eixo.pct(`${ano + 1}-01-01`)];
      if ((ano - de) % 2 === 1) faixas.push(`<span class="faixa-ano" style="left:${ini}%;width:${fim - ini}%"></span>`);
    }
    return faixas.join("");
  }

  private ciclos(): string {
    const eixo = new Eixo("2026-01-01", "2028-01-01");
    const oc = this.ocorrencias();
    if (!oc.length) return `<p class="intro">${t("Ainda não há etapas com data.")}</p>`;
    const porProcesso = new Map<string, Ocorrencia[]>();
    for (const o of oc) porProcesso.set(o.processo.id, [...(porProcesso.get(o.processo.id) ?? []), o]);
    const linhas = [...porProcesso.values()]
      .map((os) => {
        const p = os[0].processo;
        const marcas = os
          .map((o) => {
            const titulo = `${o.etapa.acao}\n${periodo(o.de, o.ate)}${o.nota ? `\n${o.nota}` : ""}`;
            const esquerda = eixo.pct(o.de);
            const largura = o.ate ? Math.max(0.4, eixo.pct(o.ate) - esquerda) : 0;
            const classe = o.ate ? "faixa" : "ponto";
            return `<button class="${classe}" style="left:${esquerda}%;${o.ate ? `width:${largura}%` : ""}" data-processo="${esc(p.id)}" data-etapa="${esc(o.etapa.id)}" title="${esc(titulo)}" aria-label="${esc(`${o.etapa.acao}, ${formatarData(o.de)}`)}"></button>`;
          })
          .join("");
        return `<div class="linha-tempo ${classeDoPoder(this.poderDoProcesso.get(p.id))}"><div class="rotulo"><span class="quadrado" aria-hidden="true"></span><button class="link" data-id="${esc(p.id)}">${esc(p.nome)}</button></div><div class="trilho-tempo">${this.anos(eixo, 2026, 2027)}${marcas}${this.hoje(eixo)}</div></div>`;
      })
      .join("");
    const regua = this.reguaMeses(eixo, 2026, 2027, 1, (ano, mes) => (mes === 0 ? String(ano) : MESES[mes])).replace("</div>", `${this.hojeNaRegua(eixo)}</div>`);
    // Legenda: só os Poderes que aparecem nas linhas.
    const usados = [...new Set([...porProcesso.keys()].map((id) => this.poderDoProcesso.get(id) ?? ""))].filter(Boolean);
    const legenda = `<ul class="legenda-tempo" aria-label="${t("Legenda")}">${usados.map((g) => `<li class="${classeDoPoder(g)}"><span class="quadrado" aria-hidden="true"></span>${esc(g === "ente" ? t("Entes federativos") : g === "povo" ? t("Povo") : this.dados.nomeDe("poder", g))}</li>`).join("")}<li class="sep"><span class="amostra-ponto" aria-hidden="true"></span>${t("data")}</li><li><span class="amostra-faixa" aria-hidden="true"></span>${t("período")}</li><li><span class="amostra-hoje" aria-hidden="true"></span>${t("data do retrato")}</li></ul>`;
    const ref = dia(this.dados.data);
    const perto = oc.filter((o) => Math.abs(dia(o.de) - ref) <= 75 * 864e5 || (o.ate && dia(o.de) <= ref && dia(o.ate) >= ref));
    // Cada ocorrência como um cartão com a data em destaque; as que já passaram ficam mais apagadas.
    const lista = perto
      .map((o) => {
        const situacao = o.ate && dia(o.de) <= ref && dia(o.ate) >= ref ? "agora" : dia(o.de) < ref ? "antes" : "depois";
        const [, mes, d2] = o.de.split("-");
        const marca = situacao === "agora" ? `<span class="etiqueta etiqueta-agora">${t("em curso")}</span>` : "";
        return `<li class="evento ${situacao} ${classeDoPoder(this.poderDoProcesso.get(o.processo.id))}"><span class="evento-data" title="${esc(periodo(o.de, o.ate))}"><strong>${Number(d2)}</strong><span>${MESES[Number(mes) - 1]} ${o.de.slice(0, 4)}</span></span><div class="evento-corpo"><button class="link" data-processo="${esc(o.processo.id)}" data-etapa="${esc(o.etapa.id)}">${esc(o.etapa.acao)}</button><span class="sub">${o.ate ? `${periodo(o.de, o.ate)} · ` : ""}${esc(o.processo.nome)} ${marca}</span></div></li>`;
      })
      .join("");
    return `${legenda}<div class="tempo" data-rola><div class="linha-tempo cabeca"><div class="rotulo"></div>${regua}</div>${linhas}</div>
      <h3>${t("Em volta de {data}", { data: formatarData(this.dados.data) })}</h3>
      <ul class="agenda">${lista || `<li>${t("Nada datado nesse intervalo.")}</li>`}</ul>`;
  }

  /** Cargos com ocupante na data, para o seletor de mandatos. */
  private cargosComOcupante(): Entidade[] {
    const ids = new Set(this.dados.todas("relacao").filter((r) => r.relacao === "ocupa").map((r) => r.para as string));
    return [...ids]
      .map((id) => this.dados.get(id))
      .filter((c): c is Entidade => !!c && c.tipo === "cargo")
      .sort((a, b) => a.nome.localeCompare(b.nome, LOCALE));
  }

  private mandatos(): string {
    const cargo = this.dados.get(this.cargo);
    if (!cargo) return "";
    const anos = (cargo.mandato as { anos?: number } | null | undefined)?.anos;
    const rels = this.dados.relacoesChegando(cargo.id).filter((r) => r.relacao === "ocupa");
    if (!rels.length) return `<p class="intro">${t("Ninguém ocupa esse cargo no retrato.")}</p>`;
    const itens = rels.map((r) => {
      const de = r.vigencia?.de ?? null;
      let fim = r.vigencia?.ate ?? null;
      let previsto = false;
      if (!fim && de && anos) {
        fim = `${Number(de.slice(0, 4)) + anos}${de.slice(4)}`;
        previsto = true;
      }
      return { r, de, fim, previsto, pessoa: this.dados.get(r.de as string) };
    });
    const datas = itens.flatMap((i) => [i.de, i.fim]).filter((d): d is string => !!d);
    const anoIni = Math.min(2026, ...datas.map((d) => Number(d.slice(0, 4))));
    const anoFim = Math.max(2027, ...datas.map((d) => Number(d.slice(0, 4))));
    const eixo = new Eixo(`${anoIni}-01-01`, `${anoFim + 1}-01-01`);
    const passo = anoFim - anoIni > 8 ? 12 : 6;
    const regua = this.reguaMeses(eixo, anoIni, anoFim, passo, (ano, mes) => (mes === 0 ? String(ano) : MESES[mes])).replace("</div>", `${this.hojeNaRegua(eixo)}</div>`);
    const cor = classeDoPoder(poderDe(this.dados, cargo.id));
    const fundo = this.anos(eixo, anoIni, anoFim);
    const linhas = itens
      .sort((a, b) => (a.de ?? "9").localeCompare(b.de ?? "9"))
      .map((i) => {
        const nome = i.pessoa?.nome ?? (i.r.de as string);
        const pasta = i.r.orgao_exercicio ? this.dados.get(i.r.orgao_exercicio as string)?.nome : undefined;
        if (!i.de) return `<div class="linha-tempo ${cor}"><div class="rotulo"><button class="link" data-id="${esc(i.r.de)}">${esc(nome)}</button>${pasta ? `<div class="sub">${esc(pasta)}</div>` : ""}</div><div class="trilho-tempo">${fundo}<span class="sem-data">${t("início não registrado")}</span>${this.hoje(eixo)}</div></div>`;
        const esquerda = eixo.pct(i.de);
        const direita = i.fim ? eixo.pct(i.fim) : 100;
        const desde = { nome, de: formatarData(i.de), fim: formatarData(i.fim) };
        const titulo = `${!i.fim ? t("{nome}: desde {de}, sem fim definido", desde) : i.previsto ? t("{nome}: desde {de}, fim previsto em {fim}", desde) : t("{nome}: desde {de} até {fim}", desde)}${i.r.interino ? ` ${t("(em exercício)")}` : ""}`;
        return `<div class="linha-tempo ${cor}"><div class="rotulo"><button class="link" data-id="${esc(i.r.de)}">${esc(nome)}</button>${pasta ? `<div class="sub">${esc(pasta)}</div>` : ""}</div><div class="trilho-tempo">${fundo}<span class="mandato${i.previsto || !i.fim ? " previsto" : ""}" style="left:${esquerda}%;width:${Math.max(0.4, direita - esquerda)}%" title="${esc(titulo)}"></span>${this.hoje(eixo)}</div></div>`;
      })
      .join("");
    const nota = !anos
      ? t("Cargo sem mandato fixo: a barra vai até o fim do eixo.")
      : anos > 1
        ? t("Mandato de {anos} anos. Barra tracejada: fim previsto pelo mandato, sem data registrada.", { anos })
        : t("Mandato de {anos} ano. Barra tracejada: fim previsto pelo mandato, sem data registrada.", { anos });
    return `<p class="intro">${esc(nota)}</p><div class="tempo" data-rola><div class="linha-tempo cabeca"><div class="rotulo"></div>${regua}</div>${linhas}</div>`;
  }

  mostrar() {
    // Monta uma vez: voltar à aba mantém os filtros e a escolha (D69).
    if (this.el.childElementCount) return;
    const cargos = this.cargosComOcupante();
    if (!this.cargo) this.cargo = cargos.find((c) => c.id === "cargo:presidente-da-republica")?.id ?? cargos[0]?.id ?? "";
    this.el.innerHTML = `<div class="pagina">
      <header class="cabecalho">
        <p class="olho">${t("2026 e 2027")}</p>
        <h2>${t("Calendário")}</h2>
        <p class="intro">${t("O que o Estado faz em datas certas: o ciclo do orçamento, a sessão legislativa, as eleições, os relatórios fiscais. Cada ponto é uma etapa de um processo, na data que a norma fixa para 2026 e 2027; faixas são períodos. A linha vertical marca a data do retrato. Clique numa etapa para ver o processo.")}</p>
      </header>
      <section class="cartao-secao">${this.ciclos()}</section>
      <section class="cartao-secao">
        <h3>${t("Mandatos")}</h3>
        <p class="intro">${t("Quem ocupa o cargo na data do retrato, desde quando e até quando.")}</p>
        <select id="calendario-cargo" aria-label="${t("Escolha o cargo")}">${cargos.map((c) => `<option value="${esc(c.id)}"${c.id === this.cargo ? " selected" : ""}>${esc(c.nome)}</option>`).join("")}</select>
        <div id="calendario-mandatos">${this.mandatos()}</div>
      </section>
    </div>`;
  }
}
