// Aba Processos (D69 c): a lista pesquisável dos processos, que antes ficava num seletor da barra.
// Escolher um processo abre o fluxo em raias (D33) na mesma aba. A versão agrupada por Poder vem
// na fase D do plano da interface v2 (D67).
import { normalizar, type Dados, type Entidade } from "./dados.ts";
import { t } from "./i18n.ts";

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export class ListaProcessos {
  private filtro = "";
  private montada = false;

  constructor(private el: HTMLElement, private dados: Dados) {}

  private itens(lista: Entidade[]): string {
    const visiveis = lista.filter((p) => !this.filtro || normalizar(`${p.nome} ${p.nome_pt ?? ""} ${p.resumo ?? ""}`).includes(this.filtro));
    if (!visiveis.length) return `<p class="intro">${t("Nada encontrado")}</p>`;
    return `<ul class="lista-processos">${visiveis
      .map((p) => `<li><a class="cartao" href="#/p/${p.id}"><strong>${esc(p.nome)}</strong>${p.resumo ? `<span>${esc(p.resumo)}</span>` : ""}</a></li>`)
      .join("")}</ul>`;
  }

  private desenharListas() {
    const todos = [...this.dados.registrosDo("processo")].sort((a, b) => a.nome.localeCompare(b.nome));
    const linhas = todos.filter((p) => p.forma !== "ciclo");
    const ciclos = todos.filter((p) => p.forma === "ciclo");
    this.el.querySelector(".listas")!.innerHTML = `
      <h3>${t("Processos ({n})", { n: linhas.length })}</h3>${this.itens(linhas)}
      <h3>${t("Ciclos ({n})", { n: ciclos.length })}</h3>${this.itens(ciclos)}`;
  }

  mostrar() {
    if (!this.montada) {
      this.montada = true;
      this.el.innerHTML = `<div class="leitura">
        <h2>${t("Processos")}</h2>
        <p class="intro">${t("Como uma lei é feita, como um tribunal julga, como o orçamento é votado: cada processo, etapa por etapa, com quem age, os prazos e a base legal.")}</p>
        <input id="processos-filtro" class="campo" type="search" placeholder="${t("Filtrar processos…")}" aria-label="${t("Filtrar processos")}" autocomplete="off">
        <div class="listas"></div>
      </div>`;
      this.el.querySelector("#processos-filtro")!.addEventListener("input", (ev) => {
        this.filtro = normalizar((ev.target as HTMLInputElement).value.trim());
        this.desenharListas();
      });
      this.desenharListas();
    }
  }
}
