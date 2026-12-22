# Modelo de dados (esquema v1)

O esquema formal está em `esquema/` (JSON Schema). Os vocabulários controlados estão em `esquema/vocabularios/`. Este documento explica o modelo para quem vai ler ou editar os dados. `npm run validar` confere tudo o que está descrito aqui.

Histórico: o v0 foi testado no piloto (out/2026). O v1 incorpora os problemas apontados pelos agentes de pesquisa; a migração está em `scripts/migracoes/2026-10-17-esquema-v1.ts`.

## Princípios

1. **Uma entidade por arquivo** JSON em `dados/<pasta>/<slug>.json`.
2. **IDs legíveis e estáveis**: `<prefixo>:<slug>`, ex.: `org:stf`. O slug não codifica hierarquia, porque órgãos mudam de lugar.
3. **Toda afirmação tem fonte.** `fontes` vale para a entidade inteira. Um campo com fonte ou confiança diferente usa `campos.<campo>`.
4. **Tudo tem vigência.** `vigencia.de: null` significa início desconhecido; `vigencia.ate: null` significa em vigor. Datas aproximadas levam `incerta: true` e uma `nota`.
5. **Vocabulários controlados.** Cada termo tem `nome` (exibido no site) e `definicao` (exibida no "i"). Não invente termos: proponha no diário da tarefa.
6. **Texto em português** nos próprios arquivos. As traduções futuras sobrepõem por id + campo em `i18n/<idioma>/`.

## Tipos de entidade

| Tipo | Prefixo | Pasta | O que é |
|---|---|---|---|
| ente | `ente:` | `entes/` | Ente federativo: União, estados, DF, municípios. Município tem `contido_em` apontando para o estado |
| órgão | `org:` | `orgaos/` | Unidade organizacional, de um Poder a uma coordenação; inclui tribunais, colegiados, partidos e conjuntos (ex.: "comissões da Câmara") |
| cargo | `cargo:` | `cargos/` | Posição ocupada por pessoas |
| pessoa | `pessoa:` | `pessoas/` | Só cúpula (D11): nome de uso, nome civil e filiações |
| objeto | `obj:` | `objetos/` | **Objeto de competência**: o ato, a norma, as contas ou a ação sobre os quais órgãos e cargos agem (D32) |
| norma | `norma:` | `normas/` | Ato normativo usado como fonte |
| fonte | `fonte:` | `fontes/` | Fonte não normativa: dataset, página, relatório, doutrina |
| relação | `rel:` | `relacoes/` | Aresta tipada entre duas entidades |
| processo | `proc:` | `processos/` | Sequência de etapas, com regimes (variantes) |
| aviso | `aviso:` | `avisos/` | Lacuna, contradição, sigilo ou baixa transparência |
| variação | `var:` | `variacoes/` | Atipicidade de um ente em relação ao arquétipo |
| métrica | `met:` | `metricas/` | Número medido de um órgão ou ente num exercício, como o orçamento executado (D45) |
| fluxo | `fluxo:` | `fluxos/` | Dinheiro pago num exercício por uma relação `repassa-recursos` (D45) |
| estrutura | `est:` | `estruturas/` | Árvore de unidades internas de um órgão no SIORG (gerada por script) |
| contas | `contas:` | `contas/` | Contas anuais que um estado e os municípios dele declararam ao Tesouro, um arquivo por estado e exercício (gerada por script, D94) |

## Campos comuns

| Campo | Descrição |
|---|---|
| `id`, `tipo`, `nome` | Obrigatórios |
| `sigla`, `resumo` (até 200 caracteres), `detalhes` | `resumo` é o que aparece no mapa; `detalhes`, no "i" |
| `vigencia` | `{ de, ate, incerta?, nota? }` |
| `fontes` | `[{ ref: "norma:…" \| "fonte:…", dispositivo, nota? }]` |
| `campos` | `{ "<campo>": { fontes?, confianca?, nota? } }`: quando um campo tem fonte ou confiança próprias. Ex.: um cargo oficial cujo número de vagas é inferido |
| `confianca` | `oficial` · `oficial-contraditorio` · `secundario` · `inferido` · `indisponivel` |
| `verificacao` | `{ status: "coletado" \| "verificado", em, tarefa, notas? }` |
| `mais_informacoes` | Links externos |
| `notas` | Notas internas; não aparecem no site |

## Regras por tipo

**Órgão.** `contido_em` diz onde o órgão aparece no organograma. A fonte que justifica essa posição vai em `campos.contido_em.fontes`. **Não crie uma relação `integra` que repita o `contido_em`.** Use `integra` só quando a pertença não é hierárquica (ex.: um Poder integra a União) e `exerce` quando a norma diz "o Poder X é exercido por Y".

**Contas de um estado (D94).** `contas` tem uma entrada por ente que declarou (o estado e cada município), com `populacao`, `pago`, `funcoes` (código da função → valor), `subfuncoes` (só no estado), `receita` e `receitas` (partes que não se sobrepõem). As funções somam o `pago` e as partes somam a `receita`; o validador confere. Quem não declarou vai em `sem_declaracao`, e quem declarou contas incompletas ou que não fecham, em `nao_confere`. `repasse_aos_municipios` aparece nos estados que declaram como gasto a parte do ICMS e do IPVA dos municípios. Os nomes das funções estão em `esquema/vocabularios/funcoes-de-governo.json`. Não edite à mão: rode `scripts/importar/siconfi-dca.ts` (`baixar`, depois `gerar`).

**Órgão de um estado ou município específico (D83).** `ente` diz de quem ele é e `esfera`, se é estadual ou municipal; não leva `arquetipo`. O órgão de topo aponta, em `contido_em`, para o órgão **típico** em que se encaixa (ex.: `org:arquetipo-estadual-poder-executivo`), com a fonte da posição em `campos.contido_em.fontes`; as unidades internas apontam para a unidade de cima, do mesmo ente. `instancia_de` (opcional) diz que órgão típico ele é naquele ente (ex.: o TCE-SP é `instancia_de: "org:arquetipo-estadual-tce"`): no organograma do ente, ele aparece no lugar do típico. Os 26 Tribunais de Justiça dos estados levam `instancia_de: "org:arquetipo-estadual-tribunal-de-justica"` (D86); o TJDFT, que é órgão da União, entra pela exceção registrada. Só entra unidade criada por lei ou decreto; o que continua abaixo vai em `estrutura_continua`.

**Ente.** Num estado, `capital` aponta para o município que é a capital (gravado por `scripts/importar/ibge-capitais.ts`, com a fonte em `campos.capital`).

**Cargo.**
- `vagas`: número de cadeiras (null se variável, com `vagas_nota`).
- `vacancias`: cadeiras vagas num período, com fonte (ex.: a vaga no STF desde out/2025).
- `provimento`: termo do vocabulário. Se depender de uma condição, use `"variavel"` e liste `provimento_casos: [{ quando, provimento, fontes, confianca? }]` (`confianca` só quando o caso difere do cargo, D58).
- `provimento_nota`: o passo a passo da escolha.
- `mandato`: `{ anos, vitalicio, limite, inicio, reconducao, nota }`.
- `requisitos`: `[{ texto, fontes }]`; `fontes: []` remete às fontes do cargo.

**Pessoa.** `nome` é o nome de uso; `nome_civil`, o completo. Cada período **contínuo** de exercício de um cargo é **uma** relação `ocupa`. Substituição curta, como a do governador pelo vice durante viagem, não interrompe o período; afastamento, licença ou suspensão interrompem. O `vigencia.de` é o início desse período (posse ou volta ao exercício depois de licença, ministério ou suspensão); a posse original, se for outra, vai na nota (D56). Num cargo agregado exercido em órgãos diferentes (ex.: Ministro de Estado), `orgao_exercicio` diz onde (a pasta). O mesmo campo vale nas outras relações do cargo agregado, para dizer de qual titular se trata (ex.: o Ministro da Fazenda preside o CMN). Quem exerce o cargo sem ser titular (suplente em exercício, presidente da Assembleia no governo) tem `interino: true` na relação `ocupa` (D40). Cada filiação tem vigência e pode ter `confianca` própria.

**Objeto.** `tipo_objeto` (ato normativo, contas, ação judicial, decisão, documento), `esfera` e `relativo_a` (de quem é: as contas do Presidente são `relativo_a: ["cargo:presidente-da-republica"]`). Relações como `sanciona`, `promulga`, `julga` (contas) e `controla-constitucionalidade` apontam para objetos.

**Relação.** `relacao`, `de`, `para`, `condicao`, mais:
- `ordem`: posição numa sequência de relações do mesmo tipo e alvo (ex.: a linha de substituição do Presidente: Vice = 1, Presidente da Câmara = 2…);
- `quorum`: `{ regra, votacao?, nota? }`, com `regra` do vocabulário `quorum` (maioria simples, absoluta, 2/3…);
- `depende_de`: relações que precisam acontecer antes;
- `restrita_a`: entes onde a relação vale, quando liga órgãos de arquétipo.

**Processo.** `forma`, `produz` (objeto), `etapas` e `regimes`.
- **Etapa:** `id`, `tipo_etapa` (`acao` por padrão, `decisao`, `decurso-de-prazo`, `fim`), `atores` (pode ser vazio só em decurso de prazo e fim; cada ator é um id ou, para cargo agregado, `{ ator, orgao_exercicio }`, D42), `acao` (até 120 caracteres), `detalhes`, `prazo`, `quorum`, `fontes`, `remete_a` (opcional: id do processo cujo rito a etapa segue, ex.: a votação da lei complementar segue `proc:lei-ordinaria`), `datas` (opcional, D55: ocorrências da etapa em 2026 e 2027, `[{ de, ate?, nota?, fontes? }]`, só quando a norma fixa a data ou uma regra que a determina), `seguintes: [{ para, quando }]`.
- **Quórum:** `{ regra, votacao?, presenca?, nota? }`; `presenca` é o quórum para a sessão deliberar, quando a norma o separa do de votação (D58).
- **Prazo:** `{ texto, valor?, unidade?, conta_de?, efeito? }`. `texto` sempre presente; os demais quando a norma permitir estruturar.
- **Regime:** variante que muda várias etapas, como a urgência constitucional: `{ id, nome, resumo, detalhes?, quem_aciona, fontes, efeitos: [{ etapa, prazo?, nota? }] }`.

**Competência (D38).** Cada matéria (trânsito, saúde, direito civil) é um `obj:` com `tipo_objeto: "materia"`. A competência é uma relação `tem-competencia` do ente para a matéria, com `competencia: { tipo, natureza, nota? }`: `tipo` vem do vocabulário `tipo_competencia` (exclusiva, privativa, comum, concorrente, suplementar, interesse local, residual), e `natureza` é `legislativa` (legislar) ou `material` (executar). "Os estados" e "os municípios" como categoria são entes típicos (`ente:arquetipo-estadual`, `ente:arquetipo-municipal`, com `arquetipo`). As matérias não aparecem no mapa, só na matriz de competências.

**Aviso.** `tipo_aviso`, `afeta`, `gravidade` e `onde_procuramos` (lista dos lugares onde a informação foi buscada sem sucesso). Um fato com fonte (ex.: uma cadeira vaga) **não** é aviso: registre no próprio cargo. Aviso resolvido não se apaga: ganha `vigencia.ate` com a data da fonte que resolveu a lacuna e sai do retrato (D43).

**Variação.** `entes`, `abrangencia` (`ente` ou `municipios-do-estado`), `difere_de` (órgão do arquétipo), `instancia` (órgão real), `substitui_relacoes` e `porque`.

**Métrica (D45 a D47).** `de` (órgão ou ente), `medida` (vocabulário; hoje só `orcamento-executado`), `exercicio`, `moeda` (`BRL`), `valores` e `recorte`. `valores` traz `pagamentos_totais` (despesas do ano pagas mais restos a pagar pagos, o número principal), as duas parcelas, `pagamentos_primarios`, as dotações inicial e atualizada, o empenhado e o liquidado. `recorte` diz como refazer a conta na fonte: `poderes`, `orgao_orcamentario`, `unidades_orcamentarias`, `acoes`, `modalidades`, `tambem` (recortes somados), `exceto` (linhas tiradas) e uma `nota`. No ministério, os recursos sob supervisão (unidades 71xxx a 75xxx) ficam em `sob_supervisao`, fora do número principal. `vigencia` é o ano medido; o site mostra o último ano fechado antes da data de referência (D26). Métricas e fluxos são gerados por `scripts/importar/tesouro-despesas.ts`; não edite à mão, mude o script e gere de novo.

**Estrutura (D62).** `de` (órgão do mapa), `siorg` (código da unidade raiz), `consulta` (data em que a base do SIORG foi baixada), `unidades` (`[{ codigo, nome, sigla?, pai, colegiada?, mapa? }]`, só as criadas por lei ou decreto; `so_ato_interno: true` quando o órgão não tem nenhuma e a árvore traz os dois primeiros níveis de ato interno), `vinculadas` (entidades da administração indireta ligadas ao órgão no SIORG) e `ato_interno` (quantas unidades de ato interno ficam abaixo, só contadas). Gerada por `scripts/importar/siorg.ts`; não edite à mão. O painel mostra a árvore; as unidades não viram nós do mapa.

**Fluxo (D45).** `repasse` (a relação `repassa-recursos` que dá a base legal), `exercicio`, `moeda`, `valores` e `recorte`, com os mesmos campos da métrica.

**Norma.** `tipo_norma`, `numero`, `data`, `publicacao`, `url`, `acesso_em`, `arquivo` (Wayback), `compilacao_ate` (última alteração incorporada no texto consultado) e `redacao_conferida_em`.

## Exemplo: cargo

```json
{
  "id": "cargo:ministro-do-stf",
  "tipo": "cargo",
  "nome": "Ministro do Supremo Tribunal Federal",
  "orgao": "org:stf",
  "provimento": "nomeacao-com-aprovacao-do-senado",
  "vagas": 11,
  "vacancias": [{ "vagas": 1, "vigencia": { "de": "2025-10-18", "ate": null, "incerta": true }, "fontes": ["…"] }],
  "mandato": { "anos": null, "vitalicio": true, "limite": "aposentadoria compulsória aos 75 anos" },
  "requisitos": [{ "texto": "brasileiro nato", "fontes": [{ "ref": "norma:cf-1988", "dispositivo": "art. 12, § 3º, IV" }] }],
  "…": "campos comuns"
}
```

## Exemplo: relação com objeto e quórum

```json
{
  "id": "rel:congresso-julga-contas-presidente",
  "tipo": "relacao",
  "relacao": "julga",
  "de": "org:congresso-nacional",
  "para": "obj:contas-anuais-do-presidente-da-republica",
  "depende_de": ["rel:tcu-emite-parecer-contas-presidente"],
  "fontes": [{ "ref": "norma:cf-1988", "dispositivo": "art. 49, IX" }],
  "…": "campos comuns"
}
```
