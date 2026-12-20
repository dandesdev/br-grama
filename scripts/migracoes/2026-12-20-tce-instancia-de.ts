// Marca cada tribunal de contas de estado (e o do Distrito Federal) como a instância, naquele ente,
// do órgão típico "Tribunal de Contas do Estado" (D83): acrescenta `instancia_de` depois de `ente`.
// Uso: npx tsx scripts/migracoes/2026-12-20-tce-instancia-de.ts
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ORGAOS = join(import.meta.dirname, "..", "..", "dados", "orgaos");
const TIPICO = "org:arquetipo-estadual-tce";
let n = 0;
for (const arquivo of readdirSync(ORGAOS)) {
  if (!/^(tce-[a-z]{2}|tc-df)\.json$/.test(arquivo)) continue;
  const e = JSON.parse(readFileSync(join(ORGAOS, arquivo), "utf8")) as Record<string, unknown>;
  if (e.tipo_orgao !== "tribunal-de-contas" || !e.ente || e.arquetipo) throw new Error(`${arquivo}: não é tribunal de contas de um ente`);
  if (e.instancia_de === TIPICO) continue;
  const saida: Record<string, unknown> = {};
  for (const [campo, valor] of Object.entries(e)) {
    saida[campo] = valor;
    if (campo === "ente") saida.instancia_de = TIPICO;
  }
  writeFileSync(join(ORGAOS, arquivo), JSON.stringify(saida, null, 2) + "\n");
  n++;
}
console.log(`${n} tribunais de contas marcados como instância de ${TIPICO}.`);
