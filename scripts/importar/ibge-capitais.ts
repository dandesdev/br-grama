// Grava em cada estado de dados/entes a capital dele (campo `capital`), lida da página do IBGE.
// Uso: npx tsx scripts/importar/ibge-capitais.ts <pasta com ac.html, al.html … to.html>
//
// Fonte: https://www.ibge.gov.br/cidades-e-estados/<uf>.html (indicador "Capital" de cada página).
// O script confere que o nome lido é o de exatamente um município daquele estado em dados/entes e
// para com erro se não for. Só acrescenta o campo `capital` e a fonte dele; o resto do arquivo fica
// como está. O Distrito Federal não entra: não tem municípios (CF, art. 32) e é a própria sede da
// capital federal (CF, art. 18, § 1º).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [pasta] = process.argv.slice(2);
if (!pasta) throw new Error("Informe a pasta com as páginas do IBGE");

const ENTES = join(import.meta.dirname, "..", "..", "dados", "entes");
const FONTE = "fonte:ibge-cidades-e-estados";

interface Ente { id: string; nome: string; tipo_ente?: string; uf?: string; capital?: string; campos?: Record<string, unknown>; [campo: string]: unknown }
const arquivos = readdirSync(ENTES).filter((a) => a.endsWith(".json"));
const entes = arquivos.map((arquivo) => ({ arquivo, e: JSON.parse(readFileSync(join(ENTES, arquivo), "utf8")) as Ente }));
const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
const html = (s: string) => s.replace(/&([a-z]+);/gi, (m, n: string) => ({ aacute: "á", eacute: "é", iacute: "í", oacute: "ó", uacute: "ú", atilde: "ã", otilde: "õ", acirc: "â", ecirc: "ê", ocirc: "ô", ccedil: "ç", amp: "&" })[n.toLowerCase()] ?? m);

let gravados = 0;
for (const { arquivo, e } of entes.filter((x) => x.e.tipo_ente === "estado" && x.e.uf && !x.e.arquetipo)) {
  const uf = e.uf!.toLowerCase();
  const pagina = readFileSync(join(pasta, `${uf}.html`), "utf8");
  const m = /<p>Capital<\/p><\/div><p class='ind-value'>([^<]+)</.exec(pagina);
  if (!m) throw new Error(`${e.uf}: indicador "Capital" não encontrado na página`);
  const nome = html(m[1]).trim();
  const candidatos = entes.filter((x) => x.e.tipo_ente === "municipio" && x.e.uf === e.uf && semAcento(x.e.nome.replace(/^Município d[eoa]s? /, "")) === semAcento(nome));
  if (candidatos.length !== 1) throw new Error(`${e.uf}: esperava um município chamado "${nome}" e achei ${candidatos.length}`);
  const capital = candidatos[0].e.id;
  if (e.capital && e.capital !== capital) throw new Error(`${e.uf}: dados/entes diz ${e.capital} e a página do IBGE diz ${capital}`);
  // O campo entra depois do código do IBGE; a fonte, em campos.capital.
  const saida: Record<string, unknown> = {};
  for (const [campo, valor] of Object.entries(e)) {
    if (campo === "capital" || campo === "campos") continue;
    saida[campo] = valor;
    if (campo === "codigo_ibge") {
      saida.capital = capital;
      saida.campos = { ...(e.campos ?? {}), capital: { fontes: [{ ref: FONTE, dispositivo: `cidades-e-estados/${uf}.html, indicador "Capital"` }] } };
    }
  }
  if (!("capital" in saida)) throw new Error(`${e.uf}: ente sem codigo_ibge`);
  writeFileSync(join(ENTES, arquivo), JSON.stringify(saida, null, 2) + "\n");
  gravados++;
}
if (gravados !== 26) throw new Error(`Esperava 26 estados e gravei ${gravados}`);
console.log(`${gravados} estados com capital.`);
