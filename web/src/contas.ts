// A aba "Dinheiro" por nível da federação (D94). A barra no alto escolhe União, estados ou municípios
// (e, neles, um estado, um município e uma área de gasto). A União é a página de dinheiro.ts; aqui
// ficam as contas que cada estado e município declara ao Tesouro Nacional:
//   · a lista: um mosaico e barras com todos os estados, ou os municípios de um estado, em tudo o que
//     pagaram ou numa área só (Educação, Transporte…);
//   · um ente: para onde foi o dinheiro, por área, e de onde veio, por fonte.
// Clicar num ente abre as contas dele; clicar numa área compara todos os entes nela.
import { type Carga, type Conta, type ContasEstados, type ContasMunicipios, type Dados, type Municipios, normalizar, numero, reais } from "./dados.ts";
import { LOCALE, t } from "./i18n.ts";
import { desenharBlocos, parte, type ItemMosaico } from "./mosaico.ts";
import { sinalDoNivel } from "./niveis.ts";
import { cabecalho, esc, secao } from "./pecas.ts";

export type NivelDasContas = "uniao" | "estados" | "municipios";
export interface EscolhaDasContas {
  nivel: NivelDasContas;
  /** Um estado ("ente:sp") ou um município ("ente:sp-campinas"). */
  ente?: string;
  /** Uma função de governo ("26"). */
  area?: string;
}
const NIVEIS: [NivelDasContas, () => string][] = [
  ["uniao", () => t("União")],
  ["estados", () => t("Estados")],
  ["municipios", () => t("Municípios")],
];
/** Quantas barras a lista mostra antes de "Ver todos". */
const LINHAS = 30;

/** De onde vem a receita: o nome de cada parte e, quando ajuda, o que ela é. */
const RECEITAS: Record<string, () => [string, string?]> = {
  icms: () => ["ICMS", t("Imposto sobre a circulação de mercadorias, transportes e comunicações")],
  iss: () => ["ISS", t("Imposto sobre serviços")],
  ipva: () => ["IPVA", t("Imposto sobre veículos")],
  iptu: () => ["IPTU", t("Imposto sobre imóveis urbanos")],
  itcmd: () => ["ITCMD", t("Imposto sobre heranças e doações")],
  itbi: () => ["ITBI", t("Imposto sobre a venda de imóveis")],
  irrf: () => [t("Imposto de renda retido"), t("Descontado do que o próprio governo paga; fica com ele")],
  taxas: () => [t("Taxas e outros tributos")],
  contribuicoes: () => [t("Contribuições"), t("Previdência dos servidores e iluminação pública, entre outras")],
  fundo_participacao: () => [t("Fundo de participação"), t("Parte do imposto de renda e do IPI que a União reparte (FPE e FPM)")],
  uniao: () => [t("Outros repasses da União")],
  estado: () => [t("Repasses do estado"), t("Parte do ICMS e do IPVA, entre outros")],
  fundeb: () => ["Fundeb", t("Fundo da educação básica, com a complementação da União")],
  outras_transferencias: () => [t("Outros repasses")],
  emprestimos: () => [t("Empréstimos")],
  outras: () => [t("Outras receitas"), t("Patrimônio, serviços, multas e venda de bens")],
};

/** Valor por habitante e valores abaixo de um milhão: em reais inteiros. */
const dinheiro = (v: number, curto = false) => (Math.abs(v) < 1e6 ? `R$ ${numero(Math.round(v))}` : reais(v, curto));

interface Ente { id: string; nome: string; curto?: string; conta: Conta; n?: number }

export class ContasPorNivel {
  private escolha: EscolhaDasContas = { nivel: "uniao" };
  private municipios: Municipios | null = null;
  private estados: ContasEstados | null = null;
  private doEstado: ContasMunicipios | null = null;
  private barra!: HTMLElement;
  private elUniao!: HTMLElement;
  private corpo!: HTMLElement;
  /** O que o mosaico mostra agora, para redesenhar quando a área muda de tamanho. */
  private itens: ItemMosaico[] = [];
  private outros: (n: number) => string = () => "";
  private descidas = 0;
  private passos: [string, string][] = [];
  private lista: Ente[] = [];
  private porHabitante = false;
  private busca = "";
  private inteira = false;

  constructor(
    private el: HTMLElement,
    private dados: Dados,
    private carga: Carga,
    private eventos: { ir: (e: EscolhaDasContas) => void; abrir: (id: string) => void; uniao: (el: HTMLElement) => void },
  ) {
    el.innerHTML = `<div class="niveis"></div><div class="contas-uniao" id="dinheiro-uniao"></div><div class="contas-corpo" hidden></div>`;
    [this.barra, this.elUniao, this.corpo] = [...el.children] as HTMLElement[];
    this.barra.addEventListener("click", (ev) => {
      const nivel = (ev.target as HTMLElement).closest<HTMLElement>("[data-nivel]")?.dataset.nivel as NivelDasContas | undefined;
      if (!nivel) return;
      // De um nível a outro, o estado escolhido e a área continuam; o município vira o estado dele.
      const uf = this.uf;
      const estado = nivel !== "uniao" && uf && !(nivel === "municipios" && uf === "df") ? `ente:${uf}` : undefined;
      this.eventos.ir({ nivel, ente: estado, area: nivel === "uniao" ? undefined : this.escolha.area });
    });
    this.barra.addEventListener("change", (ev) => {
      const s = ev.target as HTMLSelectElement;
      const e = this.escolha;
      if (s.dataset.escolha === "estado") this.eventos.ir({ ...e, ente: s.value || undefined });
      else if (s.dataset.escolha === "municipio") this.eventos.ir({ ...e, ente: s.value });
      else if (s.dataset.escolha === "area") this.eventos.ir({ ...e, area: s.value || undefined });
    });
    this.corpo.addEventListener("click", (ev) => this.clicar(ev));
    this.corpo.addEventListener("input", (ev) => {
      const alvo = ev.target as HTMLInputElement;
      if (alvo.id !== "contas-busca") return;
      this.busca = normalizar(alvo.value.trim());
      this.desenharLista();
    });
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => this.desenharMosaico()).observe(this.corpo);
  }

  private get uf(): string | undefined {
    return this.escolha.ente?.slice(5, 7);
  }
  private get umMunicipio(): boolean {
    return (this.escolha.ente?.length ?? 0) > 7;
  }
  /** A tela é a de um ente só (e não a lista). */
  private get umEnte(): boolean {
    return this.escolha.nivel === "estados" ? !!this.escolha.ente : this.umMunicipio;
  }

  private clicar(ev: Event) {
    const alvo = (ev.target as HTMLElement).closest<HTMLElement>("[data-id],[data-outros],[data-descidas],[data-medida],[data-todos],[data-ir],[data-pagina]");
    if (!alvo) return;
    const d = alvo.dataset;
    const e = this.escolha;
    if (d.pagina) this.eventos.abrir(d.pagina);
    else if (d.ir) this.eventos.ir(JSON.parse(d.ir) as EscolhaDasContas);
    else if (d.id?.startsWith("ente:")) this.eventos.ir({ nivel: e.nivel, ente: d.id, area: e.nivel === "municipios" && !e.ente ? e.area : undefined });
    // Uma área de um ente: todos os entes como ele, naquela área.
    else if (d.id) this.eventos.ir({ nivel: e.nivel, ente: e.nivel === "municipios" ? `ente:${this.uf}` : undefined, area: d.id });
    else if (d.medida) {
      this.porHabitante = d.medida === "habitante";
      for (const b of this.corpo.querySelectorAll<HTMLElement>("[data-medida]")) b.setAttribute("aria-pressed", String(b === alvo));
      this.desenharLista();
    } else if (d.todos !== undefined) {
      this.inteira = true;
      this.desenharLista();
    } else {
      this.descidas = d.outros !== undefined ? this.descidas + 1 : Number(d.descidas);
      const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (document.startViewTransition && !calmo) document.startViewTransition(() => this.desenharMosaico());
      else this.desenharMosaico();
    }
  }

  mostrar(escolha: EscolhaDasContas) {
    const igual = JSON.stringify(escolha) === JSON.stringify(this.escolha) && this.barra.childElementCount > 0;
    this.escolha = escolha;
    const naUniao = escolha.nivel === "uniao";
    this.elUniao.hidden = !naUniao;
    this.corpo.hidden = naUniao;
    if (naUniao) {
      if (!igual) this.desenharBarra();
      return this.eventos.uniao(this.elUniao);
    }
    if (igual && this.corpo.querySelector(".pagina")) return this.desenharMosaico();
    this.descidas = 0;
    this.busca = "";
    this.inteira = false;
    this.desenharBarra();
    const uf = this.uf;
    const pedidos = Promise.all([this.carga.contasEstados(), this.carga.municipios(), escolha.nivel === "municipios" && uf ? this.carga.contasMunicipios(uf) : null]);
    // O que já chegou resolve em seguida: a espera só aparece se demorar.
    const espera = setTimeout(() => {
      if (this.escolha === escolha) this.corpo.innerHTML = `<div class="esperando" role="status"><span class="girador" aria-hidden="true"></span>${t("Carregando os dados…")}</div>`;
    }, 120);
    pedidos.then(
      ([estados, municipios, doEstado]) => {
        clearTimeout(espera);
        [this.estados, this.municipios] = [estados, municipios];
        if (this.escolha !== escolha) return;
        this.doEstado = doEstado;
        this.desenharBarra();
        this.desenhar();
      },
      () => {
        clearTimeout(espera);
        if (this.escolha !== escolha) return;
        this.corpo.innerHTML = `<div class="pagina"><p>${t("Não foi possível carregar esta página. Confira a conexão.")}</p><button class="botao-texto">${t("Tentar de novo")}</button></div>`;
        this.corpo.querySelector("button")!.addEventListener("click", () => {
          this.corpo.innerHTML = "";
          this.mostrar(escolha);
        });
      },
    );
  }

  // ---------- Nomes ----------

  private nomeDoEstado(uf: string): string {
    return (this.dados.get(`ente:${uf}`)?.nome ?? uf.toUpperCase()).replace(/^Estado d[eoa]s? /, "");
  }
  private nomeDo(id: string): string {
    if (id.length <= 7) return this.nomeDoEstado(id.slice(5));
    const resto = id.slice(8);
    return this.municipios?.[id.slice(5, 7)]?.find(([r]) => r === resto)?.[1] ?? resto;
  }

  // ---------- Barra ----------

  private desenharBarra() {
    const e = this.escolha;
    const ativo = document.activeElement instanceof HTMLElement && this.barra.contains(document.activeElement) ? document.activeElement : null;
    const foco = ativo?.dataset.nivel ? `[data-nivel="${ativo.dataset.nivel}"]` : ativo?.dataset.escolha ? `[data-escolha="${ativo.dataset.escolha}"]` : null;
    const botoes = `<div class="niveis-botoes" role="group" aria-label="${esc(t("Nível da federação"))}">${NIVEIS.map(([n, nome]) => `<button type="button" data-nivel="${n}" aria-pressed="${n === e.nivel}">${sinalDoNivel(n)}${esc(nome())}</button>`).join("")}</div>`;
    let listas = "";
    if (e.nivel !== "uniao") {
      const opcoes = (lista: (readonly [string, string])[], atual: string) => lista.map(([v, nome]) => `<option value="${esc(v)}"${v === atual ? " selected" : ""}>${esc(nome)}</option>`).join("");
      const ufs = this.dados.registros
        .filter((r) => r.tipo === "ente" && /^ente:[a-z]{2}$/.test(r.id) && !(e.nivel === "municipios" && r.id === "ente:df"))
        .map((r) => [r.id, this.nomeDoEstado(r.id.slice(5))] as const)
        .sort((a, b) => a[1].localeCompare(b[1], LOCALE));
      const estado = this.uf ? `ente:${this.uf}` : "";
      listas = `<label><span>${t("Estado")}</span><select data-escolha="estado"><option value="">${t("Todos")}</option>${opcoes(ufs, estado)}</select></label>`;
      if (e.nivel === "municipios" && estado) {
        const deste = this.municipios?.[this.uf!] ?? [];
        listas += `<label><span>${t("Município")}</span><select data-escolha="municipio"${deste.length ? "" : " disabled"}><option value="${estado}">${t("Todos")}</option>${opcoes(deste.map(([r, nome]) => [`${estado}-${r}`, nome] as const), e.ente!)}</select></label>`;
      }
      if (!this.umEnte && this.estados) {
        const areas = Object.entries(this.estados.funcoes).sort((a, b) => a[1].localeCompare(b[1], LOCALE));
        listas += `<label><span>${t("Área")}</span><select data-escolha="area"><option value="">${t("Todas")}</option>${opcoes(areas, e.area ?? "")}</select></label>`;
      }
    }
    this.barra.innerHTML = botoes + listas;
    if (foco) this.barra.querySelector<HTMLElement>(foco)?.focus({ preventScroll: true });
  }

  // ---------- Páginas ----------

  private desenhar() {
    const e = this.escolha;
    this.passos = [[NIVEIS.find(([n]) => n === e.nivel)![1](), JSON.stringify({ nivel: e.nivel, area: e.area })]];
    if (e.nivel === "municipios" && this.uf) this.passos.push([this.nomeDoEstado(this.uf), JSON.stringify({ nivel: e.nivel, ente: `ente:${this.uf}`, area: e.area })]);
    if (this.umEnte) {
      this.passos.push([this.nomeDo(e.ente!), ""]);
      this.desenharEnte();
    } else this.desenharTodos();
    this.el.scrollTop = 0;
    this.desenharMosaico();
  }

  private mosaico(rotulo: string, nota: string): string {
    return `<section class="mosaico-faixa"><div class="mosaico-topo"><nav class="mosaico-trilha trilha" aria-label="${t("Onde você está no mosaico")}"></nav></div><div class="mosaico" role="group" aria-label="${esc(rotulo)}"></div><p class="nota-legenda">${nota}</p></section>`;
  }

  /** Todos os estados, os municípios de cada estado somados, ou os municípios de um estado. */
  private desenharTodos() {
    const { nivel, area } = this.escolha;
    const est = this.estados!;
    const uf = this.uf;
    const nomeArea = area ? est.funcoes[area] : undefined;
    const deMunicipios = nivel === "municipios";
    if (!deMunicipios) this.lista = Object.entries(est.estados).map(([u, conta]) => ({ id: `ente:${u}`, nome: this.nomeDoEstado(u), curto: u.toUpperCase(), conta }));
    else if (!uf) this.lista = Object.entries(est.municipios).map(([u, conta]) => ({ id: `ente:${u}`, nome: this.nomeDoEstado(u), curto: u.toUpperCase(), conta, n: conta.n }));
    else {
      const nomes = new Map(this.municipios?.[uf] ?? []);
      this.lista = Object.entries(this.doEstado!.contas).map(([r, conta]) => ({ id: `ente:${uf}-${r}`, nome: nomes.get(r) ?? r, conta }));
    }
    const classe = deMunicipios ? "c-municipios" : "c-estados";
    this.itens = this.lista
      .map((x) => ({ id: x.id, nome: x.nome, curto: x.curto, valor: this.pago(x.conta), titulo: this.titulo(x), classe }))
      .filter((x) => x.valor > 0)
      .sort((a, b) => b.valor - a.valor);
    this.outros = deMunicipios && uf ? (n) => t("Outros {n} municípios", { n }) : (n) => t("Outros {n} estados", { n });

    const oQue = nomeArea ? t(", em {area}", { area: nomeArea }) : "";
    const abertura = !deMunicipios
      ? t("Quanto cada estado e o Distrito Federal pagaram em {ano}{oque}, nas contas que cada governo declarou ao Tesouro Nacional.", { ano: est.ano, oque: oQue })
      : uf
        ? t("Quanto cada município de {estado} pagou em {ano}{oque}, nas contas que cada prefeitura declarou ao Tesouro Nacional.", { estado: this.nomeDoEstado(uf), ano: est.ano, oque: oQue })
        : t("Quanto os municípios de cada estado pagaram, somados, em {ano}{oque}, nas contas que cada prefeitura declarou ao Tesouro Nacional. Escolha um estado para ver os municípios dele.", { ano: est.ano, oque: oQue });
    const nota = !deMunicipios
      ? t("Cada bloco é um estado e a área é o que ele pagou. Clique para ver para onde foi o dinheiro e de onde veio.")
      : uf
        ? t("Cada bloco é um município e a área é o que ele pagou. Clique para ver para onde foi o dinheiro e de onde veio.")
        : t("Cada bloco soma os municípios de um estado. O Distrito Federal não tem municípios e aparece com os estados.");
    const medida = `<div class="filtros contas-filtros"><div class="segmento" role="group" aria-label="${t("O que as barras medem")}"><button type="button" data-medida="total" aria-pressed="${!this.porHabitante}">${t("Total")}</button><button type="button" data-medida="habitante" aria-pressed="${this.porHabitante}">${t("Por habitante")}</button></div>${uf ? `<input id="contas-busca" type="search" placeholder="${t("Filtrar pelo nome…")}" aria-label="${t("Filtrar municípios pelo nome")}" />` : ""}</div>`;
    const tituloLista = !deMunicipios ? t("Estado por estado") : uf ? t("Município por município") : t("Municípios por estado");
    this.corpo.innerHTML = `<div class="pagina ${classe}">
      ${cabecalho("discos", `${esc(nomeArea ?? t("Dinheiro"))} <span class="vazado">${est.ano}</span>`, abertura, "dinheiro-topo")}
      ${this.mosaico(t("Mosaico dos pagamentos por ente"), nota)}
      ${secao(tituloLista, t("Por habitante, a conta divide o valor pago pela população que acompanha a declaração."), `${medida}<div id="contas-lista"></div>`)}
      ${this.faltantes()}
      ${this.avisos()}
    </div>`;
    this.desenharLista();
  }

  private pago(c: Conta): number {
    return this.escolha.area ? (c.funcoes[this.escolha.area] ?? 0) : c.pago;
  }

  private titulo(x: Ente): string {
    const v = this.pago(x.conta);
    return [
      t("Pago em {ano}: {valor}", { ano: this.estados!.ano, valor: dinheiro(v) }),
      x.conta.populacao ? t("{valor} por habitante", { valor: dinheiro(v / x.conta.populacao) }) : "",
      this.escolha.area && x.conta.pago ? t("{parte} de tudo o que pagou", { parte: parte(v, x.conta.pago) }) : "",
      x.n ? t("Soma de {n} municípios", { n: numero(x.n) }) : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  private desenharLista() {
    const alvo = this.corpo.querySelector("#contas-lista");
    if (!alvo) return;
    const valor = (x: Ente) => (this.porHabitante ? (x.conta.populacao ? this.pago(x.conta) / x.conta.populacao : 0) : this.pago(x.conta));
    const todos = this.lista.filter((x) => !this.busca || normalizar(x.nome).includes(this.busca)).sort((a, b) => valor(b) - valor(a));
    if (!todos.length) {
      alvo.innerHTML = `<p class="intro">${t("Nada a mostrar com esse filtro.")}</p>`;
      return;
    }
    const max = Math.max(1, ...this.lista.map(valor));
    const linhas = this.inteira ? todos : todos.slice(0, LINHAS);
    alvo.innerHTML = `${this.barras(linhas.map((x) => ({ id: x.id, nome: x.nome, sub: x.n ? t("{n} municípios", { n: numero(x.n) }) : "", valor: valor(x), dica: `${x.nome}\n${this.titulo(x)}` })), max)}${todos.length > linhas.length ? `<button type="button" class="botao-texto" data-todos>${t("Ver todos os {n}", { n: numero(todos.length) })}</button>` : ""}`;
  }

  private barras(linhas: { id: string; nome: string; sub?: string; valor: number; dica?: string; parte?: string }[], max: number): string {
    return `<table class="barras"><tbody>${linhas
      .map(
        (l) => `<tr${l.dica ? ` title="${esc(l.dica)}"` : ""}><th scope="row">${l.id ? `<button class="link" data-id="${esc(l.id)}">${esc(l.nome)}</button>` : esc(l.nome)}${l.sub ? `<div class="sub">${esc(l.sub)}</div>` : ""}</th>
          <td class="trilho"><span class="barra-valor" style="width:${Math.max(0.3, (100 * Math.max(0, l.valor)) / max)}%"></span></td>
          <td class="valor">${dinheiro(l.valor, true)}${l.parte ? ` <span class="variacao">${l.parte}</span>` : ""}</td></tr>`,
      )
      .join("")}</tbody></table>`;
  }

  /** Quem ficou de fora, dito pelo nome: não declarou, ou declarou contas que não fecham. */
  private faltantes(): string {
    const uf = this.uf;
    if (this.escolha.nivel !== "municipios" || !uf || !this.doEstado) return "";
    const nomes = (ids: string[]) => ids.map((r) => this.nomeDo(`ente:${uf}-${r}`)).sort((a, b) => a.localeCompare(b, LOCALE)).join(", ");
    const { sem, naoConfere } = this.doEstado;
    if (!sem.length && !naoConfere.length) return "";
    const partes = [
      sem.length ? `<p><strong>${t("Sem declaração completa de {ano}", { ano: this.estados!.ano })} (${numero(sem.length)}):</strong> ${esc(nomes(sem))}.</p>` : "",
      naoConfere.length ? `<p><strong>${t("Com contas incompletas ou que não fecham")} (${numero(naoConfere.length)}):</strong> ${esc(nomes(naoConfere))}.</p>` : "",
    ];
    return secao(t("Quem ficou de fora"), t("Municípios sem contas aqui."), partes.join(""));
  }

  private avisos(): string {
    return secao(
      t("Como ler"),
      "",
      `<ul class="contas-avisos"><li>${t("São os valores que cada governo declarou ao Tesouro Nacional. Um erro de quem declarou aparece aqui também.")}</li><li>${t("Conta o que foi pago do orçamento do ano, sem os restos a pagar de anos anteriores, que na página da União estão incluídos.")}</li><li>${t("Não some os níveis: o que um governo repassa a outro é gasto de quem repassou e, depois, de quem recebeu.")}</li><li>${t("A parte do ICMS e do IPVA que é dos municípios não conta como gasto nem como receita do estado. São Paulo, Amazonas e Acre a declararam como gasto; para comparar com os outros, ela saiu dos dois lados.")}</li><li>${t("Os pagamentos entre órgãos do mesmo governo, como a contribuição do governo para a previdência dos servidores dele, ficam de fora.")}</li><li>${t("\"Dívida, repasses e outros encargos\" é a função que a norma chama de Encargos especiais: dívidas, indenizações e outros gastos que não correspondem a um serviço (Portaria 42/1999, art. 1º, § 2º).")}</li><li>${t("Fonte: Tesouro Nacional, Siconfi, Declaração de Contas Anuais de {ano}, anexos I-C e I-E.", { ano: this.estados!.ano })} <a class="link" href="https://siconfi.tesouro.gov.br/">siconfi.tesouro.gov.br</a></li></ul>`,
    );
  }

  private desenharEnte() {
    const { ente, nivel } = this.escolha;
    const est = this.estados!;
    const nome = this.nomeDo(ente!);
    const classe = nivel === "estados" ? "c-estados" : "c-municipios";
    const conta = nivel === "estados" ? est.estados[this.uf!] : this.doEstado?.contas[ente!.slice(8)];
    const pagina = this.dados.get(ente!) ? `<button type="button" class="botao-texto" data-pagina="${esc(ente!)}">${t("Página do ente")}</button>` : "";
    const municipios = nivel === "estados" && this.uf !== "df" ? `<button type="button" class="botao-texto" data-ir="${esc(JSON.stringify({ nivel: "municipios", ente }))}">${t("Contas dos municípios de {estado}", { estado: nome })}</button>` : "";
    const links = pagina || municipios ? `<div class="contas-links">${municipios}${pagina}</div>` : "";
    if (!conta) {
      this.itens = [];
      const motivo = this.doEstado?.naoConfere.includes(ente!.slice(8)) ? t("As contas de {ano} deste município não entram aqui: a declaração está incompleta ou não fecha.", { ano: est.ano }) : t("Este ente não tem declaração completa de contas de {ano} no Tesouro Nacional.", { ano: est.ano });
      this.corpo.innerHTML = `<div class="pagina ${classe}">${cabecalho("discos", esc(nome), motivo, "dinheiro-topo")}${links}</div>`;
      return;
    }
    const porHab = (v: number) => (conta.populacao ? t("{valor} por habitante", { valor: dinheiro(v / conta.populacao) }) : "");
    // As subfunções de cada área; o que o ente não detalhou é a diferença.
    const detalhe = (f: string) => {
      const subs = Object.entries(conta.subfuncoes ?? {})
        .filter(([k]) => k.startsWith(`${f}.`))
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => [est.subfuncoes[k.slice(3)], v] as [string, number]);
      const resto = (conta.funcoes[f] ?? 0) - subs.reduce((s, [, v]) => s + v, 0);
      if (subs.length && resto > conta.funcoes[f] * 0.01) subs.push([t("Outras, sem detalhe na declaração"), resto]);
      return subs.sort((a, b) => b[1] - a[1]);
    };
    const areas = Object.entries(conta.funcoes)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1]);
    const linhaDeSub = ([n, v]: [string, number]) => `${n}: ${dinheiro(v, true)}`;
    this.itens = areas.map(([f, v]) => ({ id: f, nome: est.funcoes[f], valor: v, classe, titulo: [t("Pago em {ano}: {valor}", { ano: est.ano, valor: dinheiro(v) }), porHab(v), ...detalhe(f).slice(0, 5).map(linhaDeSub)].filter(Boolean).join("\n") }));
    this.outros = (n) => t("Outras {n} áreas", { n });
    const gastos = areas.map(([f, v]) => {
      const subs = detalhe(f);
      return {
        id: f,
        nome: est.funcoes[f],
        sub: subs.slice(0, 3).map(linhaDeSub).join(" · "),
        valor: v,
        parte: parte(v, conta.pago),
        dica: [est.funcoes[f], porHab(v), ...subs.map(linhaDeSub), nivel === "estados" ? t("Clique para comparar os estados nesta área") : t("Clique para comparar os municípios do estado nesta área")].filter(Boolean).join("\n"),
      };
    });
    const receitas = Object.entries(conta.receitas)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => {
        const [n, sub] = k === "estado" && nivel === "estados" ? [t("Repasses de outros estados")] : (RECEITAS[k]?.() ?? [k]);
        return { id: "", nome: n, sub, valor: v, parte: v > 0 ? parte(v, conta.receita) : "", dica: [n, porHab(v)].filter(Boolean).join("\n") };
      });
    const nota = [
      t("Pagou {pago} em {ano} e recebeu {receita}.", { pago: dinheiro(conta.pago), ano: est.ano, receita: dinheiro(conta.receita) }),
      conta.populacao ? t("São {valor} pagos por habitante, para {n} habitantes.", { valor: dinheiro(conta.pago / conta.populacao), n: numero(conta.populacao) }) : "",
      nivel === "estados" && conta.repasse_aos_municipios ? t("O estado declarou como gasto mais {valor}, a parte dos municípios no ICMS e no IPVA; aqui ela saiu do gasto e da receita.", { valor: dinheiro(conta.repasse_aos_municipios.total) }) : "",
      this.uf === "df" ? t("O Distrito Federal faz o que cabe a estado e a município, e as contas dele somam os dois papéis.") : "",
    ].join(" ");
    this.corpo.innerHTML = `<div class="pagina ${classe}">
      ${cabecalho("discos", `${esc(nome)} <span class="vazado">${est.ano}</span>`, nota, "dinheiro-topo")}
      ${this.mosaico(t("Mosaico dos pagamentos por área"), t("Cada bloco é uma área de gasto. Clique numa área para comparar com os outros."))}
      ${links}
      ${secao(t("Para onde foi"), t("As áreas são as funções de governo, iguais para União, estados e municípios."), this.barras(gastos, Math.max(...gastos.map((g) => g.valor))))}
      ${secao(t("De onde veio"), t("Receita do ano, já sem a parte que vai para o Fundeb e, nos estados, sem a parte dos municípios."), this.barras(receitas, Math.max(...receitas.map((r) => r.valor))))}
      ${this.avisos()}
    </div>`;
  }

  private desenharMosaico() {
    const area = this.corpo.querySelector<HTMLElement>(".mosaico");
    if (!area || !area.clientWidth) return;
    const v = desenharBlocos(area, this.itens, this.descidas, this.outros);
    this.descidas = v.descidas;
    const trilha = this.corpo.querySelector<HTMLElement>(".mosaico-trilha")!;
    const passos = this.passos.map(([nome, ir], i) => {
      const ultimo = i === this.passos.length - 1;
      if (ultimo && !v.descidas) return `<span class="atual">${esc(nome)}</span>`;
      return `<button type="button" class="link" ${ultimo ? `data-descidas="0"` : `data-ir="${esc(ir)}"`}>${esc(nome)}</button>`;
    });
    for (let i = 1; i <= v.descidas; i++) passos.push(i === v.descidas ? `<span class="atual">${t("Outros")}</span>` : `<button type="button" class="link" data-descidas="${i}">${t("Outros")}</button>`);
    trilha.innerHTML = `${passos.join(` <span class="sep" aria-hidden="true">›</span> `)} <span class="mosaico-total">${dinheiro(v.total)}</span>`;
  }
}
