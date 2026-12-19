> Plano da interface v2 (D67), aprovado pelo conselho em 19/12/2026. Fica em inglês, a língua em que foi revisto; as decisões que ele traz estão em `decisoes.md` (D67 em diante). As auditorias e a versão 1 ficaram nos arquivos de trabalho da sessão; o diagnóstico está resumido na D67.

# br-grama: interface v2 plan (version 5, approved by the council after rounds 1–3 (Opus 8.5, Astra 9, Neon 9); changes 12–19 override the phase text where they differ)

Round 1: Claude Opus 5.5 7.5/10, GPT Astra 6.3 8/10, Gemini Neon 4 7.5/10, all "approve with changes". The diagnosis is summarised in D67. **What changed is listed first**, then the full phase plan.

## Changes from round 1

| # | Council request | Change |
|---|---|---|
| 1 | Harness before the gates that need it (all three) | New phase **A0**: harness, baseline of today's `main`, and a table of expected search results, committed before any UI change. |
| 2 | Regional shards break pages; pages need data from the whole graph (all three) | Data split **by page and by view**, with the reverse lookups computed at build time. See B1. |
| 3 | Core budget does not add up; `busca.json` duplicates the core (all three) | The core holds only what can be a link or a search hit (orgao, cargo, objeto, processo, ente: 1,241 records, about 46 KB gzip measured by Opus). Search for these is built in the browser from the core. Only SIORG units (about 4,900) are a separate file, fetched on first keystroke. Vocabularies in their own small file. Budget re-stated in B's gate, in both languages. |
| 4 | `t()` at module load and top-level `await` in `i18n.ts`; `painel.ts` imports from `mapa.ts` and drags Cytoscape into the entry chunk (Neon, Opus) | B0: module-level constants become lazy getters; `en` overlay and data requests both start from the HTML (preload); shared map styling constants move out of `mapa.ts`. |
| 5 | Mixed builds through the GitHub Pages cache (Opus, Neon) | Content-hashed shard names listed in a manifest inside the core; a failed shard shows an inline retry. |
| 6 | Batching does not fix the click (Fable measured 425 ms batched); the 200 ms map gate in A is not reachable (all three) | A stops dimming the whole graph: selection styles only the node, its direct edges and their ends. The map-click gate stays in E; A's gate covers the panel and search. Long lists (513 deputies) render on demand already in A. |
| 7 | Removing the process `<select>` in A hides 78 processes until D (Neon) | A ships a basic Processos tab with a plain searchable list; D improves it. |
| 8 | Phone process view must keep branches (Astra: 61 of 71 linear processes branch) and a process may belong to several Powers | D2: the phone view lists steps with their conditional next steps and alternative endings, and the regime switch; a process appears under every Power its actors belong to. |
| 9 | Collapsing the map is not native to Cytoscape, and hiding nodes keeps the 20 s constructor (Neon) | E is redefined: the map instance only ever holds one level. The build precomputes a layout for the top level and one per container; opening a container swaps to its own sub-view (breadcrumb back), and a search hit opens the level that contains it. E2 (levels) is tried before re-packing the full layout. |
| 10 | D01 ("visually, with minimal text") is also revised (Opus) | Added to the decision list. |
| 11 | Expected search results need tie-breakers (Astra: "Saúde" the competence object vs Ministério da Saúde; many offices start with "Presidente") | Score = match class (exact acronym or name > name prefix > word prefix > substring) then kind (orgao > cargo > processo > ente > objeto > SIORG unit) then depth (top-level bodies first) then length. A0 commits the expected top result for each test query, including English and a SIORG unit; the ranking is tuned until the table passes. |

## Changes from round 2 (Opus 8, Astra 8.5, Neon 8.5; all "approve with changes")

| # | Council request | Change |
|---|---|---|
| 12 | B covers 5 types, but pages open 11: `pessoa` (720, searchable today), `aviso`, `variacao`, `relacao` also have views, links and map edges (all three) | **Every type the panel or a route can open gets a page file**, and the completeness check covers all of them. `pessoa` gets a link-and-search record in the core (720 short names; the 60 KB cap is re-checked, and if it is passed the people's records move to the lazy search file with orgao/cargo first). `aviso`, `variacao` and `relacao` get no core record: their label is in the host page's file, and a cold link to one fetches its own page file directly by id. |
| 13 | Content-hashed names break when a deploy replaces the site while an old core is cached; a retry asks for the same missing URL (Opus); `:` is not valid in Windows file names (Neon) | Files live under a **build folder**: `dados/<build>/e/<id>.json`, with `:` written as `~` in file names. The core (`dados/nucleo.json`, fetched with `no-cache`) names the current build, so the core needs no per-file manifest. On a 404 the client fetches the core again with `no-cache`; if the build changed, it reloads the page, keeping the current route. A0's failed-file scenario tests both cases. |
| 14 | Change 11's ranking still puts the competence objects "Saúde" and "Educação" above the ministries (Astra) | Ranking in **three tiers, then match class**: tier 1 = orgao, cargo, processo, ente, pessoa; tier 2 = objeto; tier 3 = SIORG units. Within a tier: exact acronym > exact name > name prefix > word prefix. Substring-only matches of any tier come last. Ties: more relations first (prominence), then shorter name. A tier-2 or tier-3 result still comes first when it is the only exact acronym match (e.g. "saps"). The expected-results table in A0 is the acceptance test. |
| 15 | One-level map vs. direct relations: 947 of 1,205 relations (79%) cross containers; depth 0 alone has 268 nodes (Astra, Neon) | **E's top level is synthetic**: one node per region (Povo, Legislativo, Executivo, Judiciário, Funções essenciais, Entes, Objetos) plus the main bodies of each Power, about 40 nodes; regions without a Power container get one. **Cross-level relations on selection:** an edge whose other end is not in the current view goes to the visible container that holds it, grouped with a count ("12 ligações com o Judiciário"); the panel lists every relation by name. Opening a container replaces the view with its children (breadcrumb back). Node cap stays at about 150 per view; containers with more children page them in a grid. |

## Changes from round 3 (Astra 9, Neon 9; both "approve with changes", same two items)

| # | Council request | Change |
|---|---|---|
| 16 | Item 14's prominence by relation count fails the table (SUS over Ministério da Saúde, Câmara Municipal over Câmara dos Deputados, Senador over Senado Federal) | **Prototyped against the graph: 21/21 cases pass.** Sort key: (1) a unique exact acronym match goes first in any tier; (2) substring-only matches last; (3) tier (orgao, cargo, processo, ente, pessoa > objeto > SIORG unit); (4) **prominence**: a body within two levels of a Power container (not an archetype), or an office of such a body; (5) match class (exact acronym > exact name > name prefix > word prefix); (6) archetypes of states and municipalities after federal; (7) depth (parentless bodies and processes count as depth 3, not 0); (8) kind; (9) relations, excluding `ocupa`; (10) shorter name. Extra checks: "padilha", "alckmin", "fachin" open the people; "receita federal", "policia federal", "inss", "anvisa" open the bodies. Script: `scripts/medir/` (protótipo da ordem). |
| 17 | Sub-views lose the endpoints of cross-level edges (136 of 162 edges in Presidência leave it); 29 executivo roots sit outside the Poder Executivo container | **Selection inside any view injects temporary external nodes**: for each relation whose other end is outside the view, the other end's top-level ancestor (a region or main body from the top level) appears at the edge of the view, with the count of relations it stands for; these count toward the ~150 cap (at most 12; beyond that, the rest are grouped as "outros"). The panel lists every relation by name. In the top level, the 29 executivo roots outside `org:poder-executivo-federal` go under the Executivo region node. |
| 18 | The 45 `nao-estatal` bodies have no region in item 15's top level (Opus) | The top level gets a **"Não estatais"** region node for them; their relation groups point to it. |
| 19 | Item 13 can reload forever if the CDN serves stale HTML or JS, or the entity no longer exists (Opus) | The client **reloads at most once per build id** (recorded in `sessionStorage`); after that, or when the build is unchanged and the file is still 404, the page shows "não encontrado" with an inline retry and a link to search. A0's failed-file scenario covers both. |

**Cut, as the council asked:** background prefetch of every shard (load on demand only); separate non-SIORG `busca.json`; result counts and "ver todos" in A (they come with C if still needed); replacing native checkboxes; zoom and "go to Power" buttons; any interim restyle of map parts that E removes; Phase F as its own phase (each view's phone fixes land in the phase that touches it; F's checks become a gate on every phase).

## Phases

Branch `interface-v2`; each phase merges to `main` (which publishes) only after its gate passes and the owner has seen screenshots. Every commit runs `npm run validar`, `npm run tipos` and `npm run i18n:chaves`. Decisions recorded as D67+ in `docs/decisoes.md` (Portuguese) when each phase starts. Each merge note says how to roll back (the previous `main` commit).

### A0. Measurement (S)
`scripts/medir/`: the headless Chrome harness, the phone profile (390×844, 4× CPU, ~10 Mbps, 150 ms RTT) and desktop 1440×900, median of 5 runs, screenshots. Scenarios: home ready, search queries, open an entity (incl. a high-density one: Presidente, Deputado Federal), Back, shared link to an entity, a SIORG unit, a process step with a regime, each tab, both themes, `?lang=en`, a failed shard (from B on). Expected search results committed as a table, e.g. "senado" → Senado Federal, "stf" → Supremo Tribunal Federal, "saude" → Ministério da Saúde, "presidente" → Presidente da República, "sus" → Sistema Único de Saúde, "camara" → Câmara dos Deputados, "educacao" → Ministério da Educação, plus English and SIORG cases. Baseline recorded from today's `main`.

### A. Quick wins (S–M). Gate: expected search table passes; panel render ≤ 100 ms on desktop for Presidente (map work excluded); Dinheiro open and keystroke ≤ 100 ms; no horizontal overflow at 390 px on touched views.
1. Ranked search (rule in change 11), arrow keys, `aria-activedescendant`, stale results cleared, bilingual matching kept.
2. Hash routes for entity, tab, process, step and regime; `popstate` restores them; close and Back in the panel.
3. Map selection without global dimming (change 6); O(n) parent test; indexes in `Dados` (by type, budget series by owner, flows, offices by body, warnings by target).
4. Long lists in the panel render on demand.
5. Ship less: drop `verificacao` and non-SIORG `notas`; the build writes the verified count.
6. Chrome: notice to one line; map controls and legend move into the Mapa tab; the process `<select>` leaves the bar for a basic Processos tab; the panel belongs to the tab that opened it.
7. Design tokens: base 16 px, 1.25 scale, minimum 13 px, 8 px grid, Power accents, a warning colour distinct from Legislativo, visible focus. Fix `.dispositivo`, `.i`, `ato_interno` number format, "A estrutura continua" hidden when a SIORG tree exists (D62), the Competências filter that keeps stale state.
8. A loading state.

### B. Fast start (L). Gate on the phone profile, both languages: home with working search ≤ 2.5 s; critical path (HTML + CSS + entry JS + core + vocabularies, + `en` core in English) ≤ 150 KB gzip; no task over 200 ms before the home is usable. Desktop home ≤ 1 s. Completeness check passes.
0. Prerequisites: lazy `t()` constants; HTML preloads for data and `en`; map styling constants out of `mapa.ts`.
1. Build output: `nucleo.<hash>.json` (link and search records for the 1,241 entities, overview, counts, manifest); `vocab.<hash>.json`; one detail file per page (`e/<id>.<hash>.json` for each orgao, cargo, objeto, processo, ente) holding the entity and everything its page shows, precomputed: relations in and out with their sources, people in its offices, processes and steps it acts in, budget series and flows, warnings, SIORG tree, and the norms and sources it cites (copied, so a page needs one file); view files for Dinheiro, Calendário, Competências and the map levels; `siorg-busca.<hash>.json`. `en` split the same way.
2. Completeness check in the build: for every page, the records its detail file holds equal what the current renderer pulls from the full graph. Run before merging B.
3. `Dados` keeps its synchronous API over what is loaded, plus `garantir(id)`; pages show a short skeleton; links render from the core. A failed request shows a retry in place.
4. `mapa.ts`, `fluxo.ts` and Cytoscape behind dynamic `import()`. Build fails when the entry chunk passes 60 KB gzip or the core passes 60 KB gzip.
5. `inicio.ts`: the home (search, overview blocks, question cards). Tabs: Início, Mapa, Processos, Competências, Dinheiro, Calendário, Sobre; the strip shows it scrolls on phones.

### C. Reading pages (M–L). Gate: entity open on the phone ≤ 300 ms with its file cached, ≤ 1 s cold; Presidente and STF pages reviewed against the reading rules.
1. One renderer for pages (full page; side panel on the Mapa tab): summary block, in-page nav, sections.
2. Long lists: first slice plus "ver todas (N)".
3. Source chips first for the summary block and relations; the entity-level sources block moves up and is named for what it holds.
4. Definitions and budget breakdowns as tap popovers that work by keyboard; nothing left only in `title`.

### D. Processos (M). Gate: any process reachable in ≤ 2 interactions from the home; ADI readable on a phone without zooming, with all three admissibility outcomes visible.
1. Processos tab: searchable, grouped by every Power whose actors take part, cycles apart.
2. Phone: step list with conditional next steps, alternative endings and the regime switch; lanes (D33) on desktop and one tap away on phones.

### E. Mapa (M–L). Gate: map ready on open ≤ 5 s on the phone, ≤ 1.2 s on desktop; selection ≤ 150 ms on desktop; at the starting zoom every label renders at ≥ 11 px; at most about 150 nodes in the instance at once.
1. Levels (change 9): top level of Powers and main bodies; one precomputed sub-view per container with breadcrumb back; search hits open the level that contains them.
2. Selection shows the node, its parents and direct relations, with vocabulary names as labels, not rotated.
3. Remove from the map: "Todas" (D35), budget circles (D48), confidence as border style (stays as a tag on the page), the dash-pattern legend.
4. Re-pack the layout only if E1 does not meet the label-size gate.

## Results

Measured with `node scripts/medir/medir.mjs` (reports in `.medicoes/`, not committed). The machine had another heavy process running, so absolute load times swing by 2× or more between runs; comparisons below were run back to back.

**Baseline, `main` 412dd97e (19/12/2026):** search 7/21; shared link and Back broken; Dinheiro opens in 1.4 s (desktop) and 3.7 s (phone); Competências overflows at 390 px (338 elements); Presidente panel 13,831 px tall; STF and Ministério da Saúde never matched as "opened" because their heading carries the acronym (harness fixed).

**Phase A (branch `interface-v2`):** search 21/21 at ~35 ms; shared link opens and Back works; Presidente panel 34–66 ms (gate ≤ 100); Dinheiro keystroke 25–45 ms (gate ≤ 100); Dinheiro first open 47–94 ms, down from 1,404 ms (gate ≤ 100; up to ~200 ms while the other process peaked). Three causes removed: `toLocaleString` built an `Intl.NumberFormat` on every call (the formatters are now cached and warmed while the browser is idle); the tab waited for `hashchange`, which arrives a task later behind the map's drawing (`ir()` now shows the route at once and the `hashchange` it causes is skipped); and every section was laid out at once (`content-visibility: auto`). No horizontal overflow at 390 px on any tab (Competências became one card per matter on phones). Grafo shipped 8.84 MB → 6.66 MB. Load time is unchanged (A/B back to back on desktop: median 7.4 s `main`, 7.0 s A): it is dominated by Cytoscape restyling compound nodes (`dirtyStyleCache` walks descendants, parents and their edges for every element), which is what B removes from the start path by making the map lazy and E shrinks with levels.

**Phase B (branch `interface-v2`, D70):** the home is HTML and the map, flow and full-graph views load only when opened. The start path is the HTML, CSS, a 21.6 KB entry script and a 54.9 KB core (56.2 KB in English); each entity page has its own file (3,539 pages, average 0.8 KB, largest `cargo:deputado-federal` 22.3 KB). Every page is re-rendered at build time from the core plus its own file and must match the full-graph rendering: 3,539/3,539 in both languages. Critical path transferred: 89 KB in Portuguese, 100 KB in English (gate ≤ 150 KB). Desktop home: 0.2–0.4 s on quiet runs, 1.0–1.2 s with the other process at its peak (gate ≤ 1 s). Phone home: 1.1–1.4 s on the quieter runs, up to 6.8 s with CPU load at 67% from the other process. On the 4×-throttled phone profile the longest tasks are the first layout and paint of the home page (0.4–1.4 s); its JavaScript runs in about 0.5 s. So the "no task over 200 ms" part of the gate is not met on this machine. It needs a run on a quiet machine before it can be judged. Entity pages opened cold on the phone: Presidente 2.1 s, STF 0.77 s, Deputado federal 0.5 s, Ministério da Saúde 0.3 s (phase C goal: ≤ 1 s). Search 21/21; a missing id shows "Não encontrado"; a failed page request offers "Tentar de novo", and retrying works. The map takes about 9 s to open on desktop, which is still Cytoscape (phase E).

## Decisions revised (recorded as D67+)
D01 (visual, minimal text → an HTML home and text-first pages, with the map as a view), D20 (phone is the reference for speed), D22 and D29 (implemented), D23 (colour = Power, shape = kind only), D25 (source chips beside facts, the general block kept), D35 ("Todas" removed), D48 (budget circles leave the map), D65 (full screens on phones; the sheet only on the Mapa tab).

## Not doing
No framework, no big-bang rewrite, no WASM/SQLite (D28), no new data or research, no change to any fact or source, no Cytoscape tuning as the main fix. Every source stays one tap away; literal `t("...")` with English for every new string; GitHub Pages with hash routes.

## Appendix: diagnosis and target experience (from version 1, unchanged)

### What is wrong (agreed by all three)

- **Slow.** Everything waits for one 8.8 MB `grafo.json` (1.39 MB gzip) and a 497 KB bundle, 85% of it Cytoscape. On the throttled phone profile the map is ready after 30–44 s, with a single 26 s task, mostly the Cytoscape constructor with 5-level compound nesting. 2.3 MB of the data is never shown (`verificacao` 1.7 MB, which feeds one count; non-SIORG `notas` 0.6 MB). A click takes 0.8–2.2 s to paint, because selection restyles about 1,900 elements. Dinheiro scans all entities for every row and every keystroke (455–900 ms). An O(n²) loop runs at map start-up.
- **Ugly.** The home screen is a 77,000 × 7,300 canvas clamped at zoom 0.08, so labels are under 1 px. Four stacked bars of chrome take about 25% of the screen, and a 502 px process `<select>` wraps the toolbar. Selecting a node sprays hundreds of hairlines across the screen. The first panel is a 21-item legend that also stays on tabs where it means nothing. The type is grey 10–14 px system text with native checkboxes, and reads like a debug tool.
- **Hard to find.** Search is an unranked substring match cut to 10 results. "senado" puts the Senado Federal 28th, "saude" puts the Ministério da Saúde 13th, "stf" puts the STF 9th. There are no arrow keys, and Enter can open a result the list no longer shows. The 78 processes sit in one native `<select>`, and the Fluxo tab stays disabled until one is chosen. Nothing is in the URL: no Back, no link to share. There is nothing to browse, only the unreadable canvas.
- **Hard to read.** The panel is a dump: Presidente scrolls 13,831 px in a 380 px column, the STF on a phone is 14.5 screens. Sources are buried at the bottom behind a generic "i". Definitions are hover-only `title` tooltips, so they don't exist on touch. Some secondary text is unstyled (`.dispositivo`). "A estrutura continua" and the SIORG tree show together. Competências, Calendário and Dinheiro break on phones.

### Target experience

- **Home ("Início"), desktop and phone:** one slim bar (brand, a large ranked search, EN/PT, theme). Below it, an HTML overview of the state in about 25 labelled blocks: Povo, the three Powers with their top bodies, funções essenciais, União/estados/municípios, fronteira. Then entry cards phrased as questions: "Como uma lei é feita?" (Processos), "Quem cuida de quê?" (Competências), "Para onde vai o dinheiro?" (Dinheiro), "O que acontece este mês?" (Calendário), and "Abrir o mapa completo". The "Versão 1.0 / não use como referência oficial" notice shrinks to one line under the bar. No Cytoscape on this screen.
- **Finding:** ranked search (exact acronym or name, then prefix, then word prefix, then substring; map bodies and offices before SIORG units) with kind badges, keyboard navigation, a result count and "ver todos"; or one click down from the overview blocks.
- **Reading:** every body, office, process and relation has an address (`#/e/<id>`), so Back works and links can be shared. Pages put the summary first: name, kind, one-line summary, who heads it, key facts. Then sections with a short in-page nav: what it does, people, structure, relations (grouped, first items plus "ver todas"), money, processes, warnings. Each fact's source sits beside it as a chip that opens the provision and link. Term definitions open on tap. Body text 16–17 px, 60–70 characters per line. On a phone, and on tabs other than Mapa, it is a full page; on the Mapa tab it is the side panel next to the map.
- **Mapa** stays as the project's signature view (D01), loaded only when opened. Its own toolbar holds the map controls and the legend. It is laid out to roughly fit a screen, starts at the level of Powers and main bodies (D22), and shows only direct relations of the selection.

