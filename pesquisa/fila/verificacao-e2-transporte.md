---
id: verificacao-e2-transporte
escopo: "Revisão independente de e2-transporte (D38, D93)"
status: verificada
depende_de: [e2-transporte]
iniciada_em: 2026-12-22
concluida_em: 2026-12-22
---

Siga `pesquisa/instrucoes-verificacao.md`. Revise tudo o que e2-transporte gravou: as matérias Transporte e Trânsito, as 10 relações `tem-competencia` delas, 4 normas e 22 fontes. Confira cada dispositivo e, para cada sistema de metrô, trem urbano e VLT, quem é o titular e quem opera em 1º/10/2026.

## Diário
- 2026-12-22: iniciada; lidos CLAUDE.md, modelo de dados, protocolo, instruções de verificação, D93 e o diário de e2-transporte; 38 entidades no escopo. Lidas as cópias do Planalto (CF, CTB, Leis 12.587, 15.432, 8.693 e 12.379) e as 22 páginas e PDFs de pesquisa/brutos/transporte-trilhos/2026-12-22/
- 2026-12-22: lista de sistemas comparada com o balanço da ANPTrilhos de 30/6/2026 (12 unidades da Federação): nenhum sistema da tabela faltava. Faltavam os bondes de Santa Teresa, que a tabela também não traz e que a Central, empresa pública do estado do Rio, opera (Carta de Serviços de 2026)
- 2026-12-22: obj:materia-transito-e-transporte, detalhes refeitos: (1) começa respondendo pelo metrô de São Paulo; (2) "quase todos são estaduais" saiu, porque são 13 de 20 sistemas; (3) "até o metrô do Rio, que só atende a capital" virou "como os de São Paulo e do Rio", porque o de São Paulo também só atende a capital; (4) a causa "pensados para a região metropolitana" saiu, sem fonte; (5) entraram os bondes de Santa Teresa e a operadora de Teresina (CFLP, empresa pública do Piauí); (6) as exceções agora citam também o DF e a prefeitura do Rio
- 2026-12-22: obj:materia-transito corrigido: o texto dava a entender que lei complementar pode autorizar municípios a criar regras de trânsito; a CF, art. 22, parágrafo único, só fala dos estados
- 2026-12-22: rel:estados-competencia-transito ganhou o CTB, art. 22, § 2º, e rel:municipios-competencia-transito, o art. 24, § 4º (infrações privativas de cada um, citadas na matéria); rel:estados-competencia-transito-e-transporte-executar: "em regra" virou "na maioria dos casos"; rel:municipios-competencia-transito-e-transporte-legislar: a regra do transporte por aplicativo segue a lei federal (Lei 12.587, art. 11-A, parágrafo único). As outras 6 relações, sem correção no texto
- 2026-12-22: norma:lei-12587-2012: as notas diziam que o art. 41 da Lei 15.432 altera os arts. 16 a 18; é o art. 38. As outras 3 normas, conferidas
- 2026-12-22: fonte:agencia-sp-trivia-reassume-linhas-2026, resumo corrigido: a atuação conjunta desde 6/10 foi só na linha 13; nas linhas 11 e 12 começou em 26/10. Em 1º/10 a CPTM operava as três, como a coleta dizia
- 2026-12-22: 5 fontes novas: central-rj-carta-de-servicos-2026, agetransp-metrorio (resolve a pendência do metrô do Rio em fonte do estado), pi-gov-cflp, ccpar-vlt-carioca (o documento da SMTR só dizia "responsabilidade municipal", sem falar em concessão) e anptrilhos-balanco-1-semestre-2026 (secundária)
- 2026-12-22: EC 142 é de 3/12/2026 (Planalto e Senado), depois da data de referência: as redações usadas da CF, art. 144, são as anteriores
- 2026-12-22: a proposta de termo "repartida-por-lei" perde o objeto: a definição de "própria" já aceita lei nacional (D93)
- 2026-12-22: cópias do Wayback abertas uma a uma: 13 das 14 apontadas valem; a de fonte:cptm-situacao-das-linhas (2/10/2026) é página de bloqueio do site e saiu. Achadas cópias válidas para 5 fontes que estavam sem (Artesp, Fundação Antares, Metrô de São Paulo, Metrofor, Trensurb). Oito fontes seguem sem cópia além da CPTM; não pedi cópias novas
- 2026-12-22: pontos que ficam: (1) no Recife, a última fonte oficial da operação pela CBTU é de jul/2026 (Plano de Negócios); a consulta pública de fev/2026 (Ministério das Cidades) ainda tratava a passagem ao estado como projeto, e a busca não achou assinatura; (2) o acórdão da ADI 2.349 não foi lido, só a notícia do STF; (3) o site do governo gaúcho diz que o serviço da Trensurb é do estado, embora a empresa seja da União: o texto diz só que a União opera; (4) nenhum dispositivo explica por que o estado cuida de metrô que só atende a capital, e a frase está marcada como síntese nossa
- 2026-12-22: npm run -s validar: nenhum erro. 43 entidades verificadas (38 da coleta e 5 fontes novas). Tarefa verificada
