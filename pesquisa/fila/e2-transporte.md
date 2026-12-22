---
id: e2-transporte
escopo: "Competências (D38, D93): quem cuida do trânsito e do transporte (ônibus, trem, metrô, estradas) em cada nível, inclusive o que cabe aos estados por exclusão (CF, art. 25, § 1º) e o que as leis nacionais repartem"
status: verificada
depende_de: []
iniciada_em: 2026-12-22
concluida_em: 2026-12-22
---

## Entregáveis
- [x] obj:materia-transito-e-transporte vira só "Transporte (ônibus, trem, metrô, estradas)" (mesmo id), com `resumo` e `detalhes` que respondam à pergunta "quem cuida do metrô?"
- [x] obj:materia-transito (nova): regras de trânsito, habilitação, fiscalização, sinalização
- [x] relações `tem-competencia` da União, dos estados e dos municípios para as duas matérias (as que já existem são ajustadas; as do trânsito são novas)
- [x] normas novas que servirem de fonte (ex.: Lei 12.587/2012, conferindo se ainda vale e com que redação em 2026-10-01)
- [x] lista dos sistemas de metrô e trem urbano do país e de que nível é cada um (estado, União por empresa federal, município, concessão), com fonte oficial por sistema, em `detalhes` da matéria de transporte

## Diário
- 2026-12-22: lidos no Planalto CF, Leis 12.587/2012, 15.432/2026, 8.693/1993, 12.379/2011 e CTB (cópias em pesquisa/brutos/planalto-leis/2026-12-22/). A Lei 15.432/2026, que confirma a mesma divisão no art. 8º, só vigora em junho de 2027
- 2026-12-22: gravados norma:lei-12587-2012, norma:lei-15432-2026, norma:lei-8693-1993, norma:lei-12379-2011, obj:materia-transito e as relações de trânsito (união legislar e executar, estados, municípios)
- Proposta de vocabulário (tipo_competencia): "repartida-por-lei", "Repartida por lei", "Uma lei nacional divide a execução entre União, estados, DF e municípios e diz o que cabe a cada um (ex.: Código de Trânsito, arts. 19 a 24)". Por ora usamos "propria", apoiado na CF, art. 144, § 2º (União) e § 10, II (estados, DF e municípios)
- 2026-12-22: gravados obj:materia-transito-e-transporte (nome, resumo, detalhes com a lista dos sistemas), 6 relações de transporte (união exclusiva e privativa, estados executar e legislar, municípios executar e legislar) e 22 fontes. Cópias em pesquisa/brutos/transporte-trilhos/2026-12-22/
- São Paulo, linhas 11, 12 e 13: concedidas à Trivia, que assumiu em julho, foi afastada em 24/7/2026 e só começou a voltar em 6/10; por isso em 1º/10 a operação era da CPTM
- Belo Horizonte: já é do estado (concessão de 2023). Recife: só acordo (dez/2025); o Plano de Negócios da CBTU de jul/2026 ainda o dá como operação dela. Trensurb: segue da União (99,9% das ações)
- Dúvidas: o motivo de o estado cuidar também de metrô que fica numa cidade só (Rio) é síntese nossa, sem dispositivo que o diga; o acórdão da ADI 2.349 não foi lido, só a notícia do STF; a CF, art. 32, § 1º só fala de competência legislativa, então na execução o DF se apoia na Lei 12.587/2012, art. 19 e no CTB, art. 24, § 1º
- Não achado: página oficial do estado do Rio com a concessão do metrô em vigor em 1º/10/2026 (usado documento da prefeitura, de jul/2025); fonte oficial de Recife datada de 1º/10/2026
- i18n/en/entidades/objetos.json ainda traz o nome antigo ("Traffic and transport") e não tem obj:materia-transito; fora do escopo desta tarefa
- A EC 142/2026, posterior à data de referência, mudou o art. 144, § 2º (Polícia Rodoviária Federal); avisar quem cuida das entidades que o citam
- 2026-12-22: verificada em verificacao-e2-transporte; correções no diário de lá
