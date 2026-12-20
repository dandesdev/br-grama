// Aba "Sobre" (D59): o que é o site, a data do retrato, de onde vêm os dados, até onde a pesquisa
// foi e como conferir. Os números saem do próprio grafo e dos relatórios de cobertura (build).
import { formatarData, numero as n, type Dados } from "./dados.ts";
import { emIngles, t } from "./i18n.ts";
import { cabecalho, secao } from "./pecas.ts";

const REPO = "https://github.com/dandesdev/br-grama";

/** Porcentagens dos relatórios vêm com vírgula ("97,3%"); em inglês, ponto. */
const pctTexto = (s: string) => (emIngles ? s.replace(",", ".") : s);

export function mostrarSobre(el: HTMLElement, dados: Dados) {
  // Contagens e cobertura vêm prontas no núcleo (D70).
  const conta = (tipo: string) => dados.contagens[tipo] ?? 0;
  const cob = dados.cobertura;
  // A contagem vem pronta do build: o pacote do site não leva a verificação de cada entidade (D69 f).
  const verificadas = cob?.verificadas ?? 0;
  const pct = cob?.total_entidades ? pctTexto(((100 * verificadas) / cob.total_entidades).toFixed(1).replace(".", ",")) : "0";
  // Porcentagem em número, para o comprimento da barra ("97,6%" → 97.6).
  const valor = (txt: string | null | undefined) => Number(String(txt ?? "").replace("%", "").replace(",", ".")) || 0;
  const medida = (rotulo: string, txt: string, nota: string) =>
    `<div class="cobertura"><div class="cobertura-topo"><span>${rotulo}</span><strong>${txt}</strong></div><span class="medida-trilho"><span class="medida-barra" style="width:${Math.min(100, valor(txt))}%"></span></span><p class="dispositivo">${nota}</p></div>`;
  const conta2 = (tipo: string, rotulo: string) => `<li><b>${n(conta(tipo))}</b> ${rotulo}</li>`;
  el.innerHTML = `<div class="pagina">
    ${cabecalho(t("Sobre"), t("Um mapa de como funciona o Estado brasileiro: órgãos, cargos, relações e processos, cada um com a base legal. O retrato é de <strong>{data}</strong>: o que vale nessa data, com quem ocupava os cargos de cúpula nesse dia.", { data: formatarData(dados.data) }))}
    <ul class="contagem" aria-label="${t("O que o retrato traz")}">
      ${conta2("orgao", t("Órgãos"))}${conta2("cargo", t("Cargos"))}${conta2("relacao", t("Relações"))}${conta2("processo", t("Processos"))}${conta2("norma", t("Normas citadas"))}
    </ul>
    ${secao(
      t("Até onde a pesquisa foi"),
      t("Orçamento executado da União de 2023 a 2025, pela base \"Despesas e Transferências Totais da União\" do Tesouro Nacional."),
      `<div class="coberturas">
        ${cob?.cf ? medida(t("Constituição"), pctTexto(cob.cf), t("dos artigos cobertos ou fora do escopo de estrutura do Estado")) : ""}
        ${cob?.adct ? medida(t("ADCT"), pctTexto(cob.adct), t("dos artigos cobertos ou fora do escopo de estrutura do Estado")) : ""}
        ${cob?.leis_pct ? medida(t("Leis estruturantes e regimentos"), pctTexto(cob.leis_pct), t("{leis} normas, {artigos} artigos classificados um a um", { leis: cob.leis, artigos: n(cob.artigos_leis ?? 0) })) : ""}
        ${medida(t("Conferência"), `${pct}%`, t("das {total} entidades conferidas por um segundo agente contra a fonte primária; o resto aparece com a etiqueta de coletado", { total: n(cob?.total_entidades ?? 0) }))}
      </div>`,
    )}
    ${secao(
      t("Como ler"),
      "",
      `<p>${t("Cada informação traz a fonte e o dispositivo ao lado: toque na etiqueta para ver. A cor diz a parte do Estado e a forma diz o tipo: órgão, cargo, tribunal ou objeto. Onde as fontes faltam ou se contradizem, a camada \"Avisos\" do organograma mostra o que procuramos e não achamos.")}</p>
      <ul class="legenda legenda-sobre" aria-label="${t("Legenda")}">
        <li class="p-povo"><span class="forma m-orgao" aria-hidden="true"></span>${t("Povo")}</li>
        <li class="p-legislativo"><span class="forma m-orgao" aria-hidden="true"></span>${t("Legislativo")}</li>
        <li class="p-executivo"><span class="forma m-orgao" aria-hidden="true"></span>${t("Executivo")}</li>
        <li class="p-judiciario"><span class="forma m-orgao" aria-hidden="true"></span>${t("Judiciário")}</li>
        <li class="p-funcoes"><span class="forma m-orgao" aria-hidden="true"></span>${t("Funções essenciais à Justiça")}</li>
        <li class="p-entes"><span class="forma m-orgao" aria-hidden="true"></span>${t("Entes federativos")}</li>
        <li class="p-neutro"><span class="forma m-orgao" aria-hidden="true"></span>${t("Outros")}</li>
      </ul>
      <p>${t("O desenho de ladrilhos no alto de cada página é gerado pelo site a partir do nome interno dela, só para reconhecer a página de relance: não é símbolo oficial de órgão algum.")}</p>
      ${emIngles ? `<p>${t("Os detalhes, as notas, as fontes, os nomes das normas, as pessoas e os avisos ficam em português; foram traduzidos a interface, os vocabulários e o nome e o resumo dos órgãos, cargos, processos e objetos.")}</p>` : ""}`,
    )}
    ${secao(
      t("De onde vêm os dados"),
      "",
      `<p>${t("Constituição, leis e decretos no Planalto; regimentos nos sites da Câmara, do Senado, do Congresso e dos tribunais; ocupantes no Diário Oficial e nas páginas oficiais; números no Tesouro Nacional. Os textos são escritos por nós, curtos, sem copiar obras protegidas.")}</p>
      <p>${t("O mapa do Início usa a malha de estados e municípios do IBGE, com as linhas simplificadas; o ponto de cada capital é o centro do contorno do município, calculado por nós. A malha ainda não traz Boa Esperança do Norte (MT), instalado em 2025: o território dele aparece dentro dos municípios de que saiu.")}</p>`,
    )}
    ${secao(
      t("Método e código"),
      "",
      `<p>${t("A pesquisa foi feita por agentes de IA em tarefas com diário, cada uma revista por outro agente, e coordenada por um agente que registra as decisões de escopo. Dados, decisões, diários e código estão abertos em {repo} (código MIT, dados CC-BY 4.0). Não use como referência oficial: confira sempre a fonte citada.", { repo: `<a class="link" href="${REPO}">${REPO.replace("https://", "")}</a>` })}</p>
      <p>${t("A letra é a Archivo, da Omnibus-Type, com licença SIL Open Font.")}</p>`,
    )}
  </div>`;
}
