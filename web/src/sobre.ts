// Aba "Sobre" (D59): o que é o site, a data do retrato, de onde vêm os dados, até onde a pesquisa
// foi e como conferir. Os números saem do próprio grafo e dos relatórios de cobertura (build).
import { formatarData, numero as n, type Dados } from "./dados.ts";
import { emIngles, t } from "./i18n.ts";
import { arcos, disco, estrelas, LOSANGO, losango, RAIO } from "./motivos.ts";
import { cabecalho, secao } from "./pecas.ts";

const REPO = "https://github.com/dandesdev/br-grama";

/** As peças da bandeira usadas nos desenhos (D89): o desenho, o nome, a medida em módulos e o inciso do art. 5º. */
function pecasDaBandeira() {
  const grade = Array.from({ length: 19 }, (_, i) => `M${i + 1} 0V14`).join("") + Array.from({ length: 13 }, (_, i) => `M0 ${i + 1}H20`).join("");
  const ceu = estrelas(6, 1.6);
  const pecas: [number, number, string, string, string, string][] = [
    [20, 14, `<path d="${grade}M0 0H20V14H0Z" fill="none" stroke="currentColor" stroke-width=".12"/><path d="M0 13H1V14H0Z"/>`, t("Módulo"), t("1/14 da largura (M)"), "I"],
    [LOSANGO.l, LOSANGO.a, losango(LOSANGO.l / 2, LOSANGO.a / 2), t("Losango"), t("16,6M por 10,6M"), t("I a III")],
    [2 * RAIO, 2 * RAIO, disco(RAIO, RAIO), t("Círculo"), t("raio de 3,5M"), "IV"],
    [2 * LOSANGO.a, LOSANGO.a, arcos(2 * LOSANGO.a, LOSANGO.a, LOSANGO.a / (2 * RAIO)), t("Faixa, repetida"), t("0,5M, entre arcos de 8M e 8,5M"), t("V a VII")],
    [ceu.l, 6, ceu.s, t("Estrelas"), t("cinco tamanhos, de 0,30M a 0,10M"), "IX"],
  ];
  return `<ul class="pecas-bandeira">${pecas
    .map(([l, a, desenho, nome, medida, inciso]) => `<li><svg viewBox="0 0 ${l} ${a}" fill="currentColor" aria-hidden="true">${desenho}</svg><strong>${nome}</strong>${medida} <span class="dispositivo">[${t("art. 5º, {inciso}", { inciso })}]</span></li>`)
    .join("")}</ul>`;
}

const fora = (href: string, texto: string) => `<a class="link" href="${href}" target="_blank" rel="noopener">${texto}</a>`;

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
    ${cabecalho("todas", t("Sobre"), t("Um mapa de como funciona o Estado brasileiro: órgãos, cargos, relações e processos, cada um com a base legal. O retrato é de <strong>{data}</strong>: o que vale nessa data, com quem ocupava os cargos de cúpula nesse dia.", { data: formatarData(dados.data) }))}
    <ul class="contagem" aria-label="${t("O que o retrato traz")}">
      ${conta2("orgao", t("Órgãos"))}${conta2("cargo", t("Cargos"))}${conta2("relacao", t("Relações"))}${conta2("processo", t("Processos"))}${conta2("norma", t("Normas citadas"))}
    </ul>
    ${secao(
      t("O que o site cobre"),
      `${t("Orçamento executado da União de 2023 a 2025, pela base \"Despesas e Transferências Totais da União\" do Tesouro Nacional.")} ${t("Contas de 2025 dos estados, do Distrito Federal e dos municípios, pela Declaração de Contas Anuais que cada um envia ao Tesouro Nacional (Siconfi).")}`,
      `<div class="coberturas">
        ${cob?.cf ? medida(t("Constituição"), pctTexto(cob.cf), t("dos artigos que tratam da estrutura do Estado aparecem no site; a conta deixa de fora as regras transitórias já esgotadas")) : ""}
        ${cob?.adct ? medida(t("ADCT"), pctTexto(cob.adct), t("dos artigos que tratam da estrutura do Estado aparecem no site; a conta deixa de fora as regras transitórias já esgotadas")) : ""}
        ${cob?.leis_pct ? medida(t("Leis estruturantes e regimentos"), pctTexto(cob.leis_pct), t("dos {artigos} artigos de {leis} normas aparecem no site ou não tratam da estrutura do Estado", { leis: cob.leis, artigos: n(cob.artigos_leis ?? 0) })) : ""}
        ${medida(t("Conferência"), `${pct}%`, t("dos {total} itens do site (órgãos, cargos, relações, normas e outros) conferidos por um segundo agente de IA na fonte primária; os demais passaram só pela primeira pesquisa", { total: n(cob?.total_entidades ?? 0) }))}
      </div>`,
    )}
    ${secao(
      t("Como ler"),
      "",
      `<p>${t("Cada informação traz a fonte e o dispositivo ao lado: toque na etiqueta para ver. A cor diz a parte do Estado e a forma diz o tipo: órgão, cargo, tribunal ou objeto. Onde as fontes faltam ou se contradizem, a camada \"Avisos\" do organograma diz o que se sabe, o que não se sabe e quais fontes foram consultadas.")}</p>
      <ul class="legenda legenda-sobre" aria-label="${t("Legenda")}">
        <li class="p-povo"><span class="forma m-orgao" aria-hidden="true"></span>${t("Povo")}</li>
        <li class="p-legislativo"><span class="forma m-orgao" aria-hidden="true"></span>${t("Legislativo")}</li>
        <li class="p-executivo"><span class="forma m-orgao" aria-hidden="true"></span>${t("Executivo")}</li>
        <li class="p-judiciario"><span class="forma m-orgao" aria-hidden="true"></span>${t("Judiciário")}</li>
        <li class="p-funcoes"><span class="forma m-orgao" aria-hidden="true"></span>${t("Funções essenciais à Justiça")}</li>
        <li class="p-entes"><span class="forma m-orgao" aria-hidden="true"></span>${t("Entes federativos")}</li>
        <li class="p-neutro"><span class="forma m-orgao" aria-hidden="true"></span>${t("Outros")}</li>
      </ul>
      <p>${t("O desenho no alto de cada página é gerado pelo site e é sempre o mesmo naquela página, só para reconhecê-la de relance: não é símbolo oficial de órgão algum.")}</p>
      ${emIngles ? `<p>${t("Os detalhes, as notas, as fontes, os nomes das normas, as pessoas e os avisos ficam em português; foram traduzidos a interface, os vocabulários e o nome e o resumo dos órgãos, cargos, processos e objetos.")}</p>` : ""}`,
    )}
    ${secao(
      t("De onde vêm os dados"),
      "",
      `<p>${t("Constituição, leis e decretos no Planalto; regimentos nos sites da Câmara, do Senado, do Congresso e dos tribunais; ocupantes no Diário Oficial e nas páginas oficiais; números no Tesouro Nacional. Os textos foram escritos para este site, curtos, sem copiar obras protegidas.")}</p>
      <p>${t("O mapa do Início usa a malha de estados e municípios do IBGE, com as linhas simplificadas; o ponto de cada capital é o centro do contorno do município, calculado a partir dessa malha. Ela ainda não traz Boa Esperança do Norte (MT), instalado em 2025: o território dele aparece dentro dos municípios de que saiu.")}</p>`,
    )}
    ${secao(
      t("De onde vêm os desenhos"),
      "",
      `<p>${t("As tiras no alto das páginas e as tarjas das abas usam peças da Bandeira Nacional, nas proporções do art. 5º da {lei}. As peças vão soltas e numa cor só, sem formar a bandeira: a lei proíbe mudar a forma, as cores e as proporções dela (art. 31, II).", { lei: fora("https://www.planalto.gov.br/ccivil_03/leis/l5700.htm", t("Lei 5.700/1971")) })}</p>
      ${pecasDaBandeira()}
      <p>${t("Tudo foi desenhado para este site. O riscado e o tracejado dos gráficos são convenções comuns de gráfico.")}</p>
      <p>${t("O site não usa grafismo indígena. Os Wajãpi descrevem a {kusiwa} como herança de todo o povo e não querem que gente de fora a divulgue ou venda sem autorização deles. Em 2006, a {portaria} incluiu os grafismos nos direitos autorais dos povos indígenas e condicionou o uso à anuência dos titulares (arts. 2º e 3º). Os grafismos da {marajoara}, feita por sociedades que viveram no Marajó entre os séculos V e XIV, já foram tomados pelo Estado como emblema da identidade nacional, um uso que {estudo} critica por tornar invisíveis os povos indígenas.", {
        kusiwa: fora("https://institutoiepe.org.br/wp-content/uploads/2023/11/Kusiwara.pdf", t("arte kusiwa")),
        portaria: fora("https://www.gov.br/funai/pt-br/centrais-de-conteudo/publicacoes/boletim-de-servico/separatas-bs/2006/separata-04-de-17-02-06.pdf", t("Portaria Funai 177/2006")),
        marajoara: fora("https://revistas.ufg.br/hawo/article/view/81134", t("cerâmica marajoara")),
        estudo: fora("https://revistas.ufg.br/hawo/article/view/78545", t("um estudo de 2024")),
      })}</p>`,
    )}
    ${secao(
      t("Método e código"),
      "",
      `<p>${t("A pesquisa foi feita por agentes de IA: cada parte foi revista por outro agente, e um agente coordenador registrou as decisões sobre o que entra no site. Os dados, essas decisões, os diários da pesquisa e o código estão abertos em {repo} (código MIT, dados CC-BY 4.0). Não use como referência oficial: confira sempre a fonte citada.", { repo: `<a class="link" href="${REPO}">${REPO.replace("https://", "")}</a>` })}</p>
      <p>${t("A letra é a Archivo, da Omnibus-Type, com licença SIL Open Font.")}</p>`,
    )}
  </div>`;
}
