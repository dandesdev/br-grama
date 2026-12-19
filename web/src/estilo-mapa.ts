// Constantes de desenho do mapa usadas também fora dele (legenda do painel), num módulo sem Cytoscape,
// para que o painel não puxe o Cytoscape para o primeiro download (D70).

/** Camada "Orçamento" (D48): diâmetro do círculo de R$ 100 bilhões, em pixels do mapa. Área proporcional ao valor. */
export const DIAMETRO_100_BI = 160;
export const diametro = (valor: number) => DIAMETRO_100_BI * Math.sqrt(Math.max(0, valor) / 1e11);

// Estilo de linha por grupo de relação (D23). A cor das linhas é neutra; o grupo se lê pelo traço.
export const TRACO_GRUPO: Record<string, { estilo: "solid" | "dashed" | "dotted"; seta: string; dash?: number[] }> = {
  estrutura: { estilo: "solid", seta: "none" },
  pessoas: { estilo: "solid", seta: "triangle" },
  normas: { estilo: "dashed", seta: "triangle", dash: [6, 4] },
  controle: { estilo: "dotted", seta: "diamond" },
  "poderes-administrativos": { estilo: "dotted", seta: "tee" },
  recursos: { estilo: "dashed", seta: "triangle-backcurve", dash: [2, 6] },
  representacao: { estilo: "dashed", seta: "circle", dash: [10, 4] },
  competencias: { estilo: "solid", seta: "square" },
};
