// Marca cada Tribunal de Justiça de estado como a instância, naquele estado, do órgão típico
// "Tribunal de Justiça" (D86): acrescenta `instancia_de` depois de `ente`. O do Distrito Federal é
// órgão da União e entra pela exceção var:df-tjdft, não por aqui.
// Uso: npx tsx scripts/migracoes/2026-12-21-tj-instancia-de.ts
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ORGAOS = join(import.meta.dirname, "..", "..", "dados", "orgaos");
const TIPICO = "org:arquetipo-estadual-tribunal-de-justica";
let n = 0;
for (const arquivo of readdirSync(ORGAOS)) {
  if (!/^tj-[a-z]{2}\.json$/.test(arquivo) || arquivo === "tj-df.json") continue;
  const e = JSON.parse(readFileSync(join(ORGAOS, arquivo), "utf8")) as Record<string, unknown>;
  if (e.esfera !== "estadual" || !/^ente:[a-z]{2}$/.test(String(e.ente)) || e.arquetipo) throw new Error(`${arquivo}: não é Tribunal de Justiça de um estado`);
  if (e.instancia_de === TIPICO) continue;
  const saida: Record<string, unknown> = {};
  for (const [campo, valor] of Object.entries(e)) {
    saida[campo] = valor;
    if (campo === "ente") saida.instancia_de = TIPICO;
  }
  writeFileSync(join(ORGAOS, arquivo), JSON.stringify(saida, null, 2) + "\n");
  n++;
}
console.log(`${n} Tribunais de Justiça marcados como instância de ${TIPICO}.`);
