<p align="center">
  <img src="https://raw.githubusercontent.com/jaguar999paw-droid/Habitat/main/assets/habitat-ui.png" alt="Habitat UI" width="100%" />
</p>

<h1 align="center">Habitat</h1>
<p align="center"><em>Identity-mapped AI songwriting. Not generation — excavation.</em></p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-20%2B-green?style=flat-square&logo=node.js" />
  <img src="https://img.shields.io/badge/Python-3.10-blue?style=flat-square&logo=python" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react" />
  <img src="https://img.shields.io/badge/Claude%20%7C%20GPT--4o-supported-ff00aa?style=flat-square" />
  <img src="https://img.shields.io/badge/tests-node%20--test-brightgreen?style=flat-square" />
  <img src="https://img.shields.io/badge/License-MIT-00ff88?style=flat-square" />
</p>

---

> *"A song is not written. It is excavated — from the sediment of who you are, what you carry, and what you refuse to become."*

**Habitat** is a full-stack AI songwriting engine that doesn't ask you what you want to write. It asks who you are, listens to the contradiction between your truth and your shadow, and reasons its way into a song that could only ever belong to you.

This is not a lyric generator. It is a **structured identity reasoning pipeline** — a deterministic pure-JavaScript engine (**21 modules**), a shared `runAnalysis` pipeline, a Python ML microservice, and a React cockpit, working in concert to turn personal identity into music that earns its existence.

---

## Status & Testing

**All checks green.** The engine and API are covered by an offline `node --test` suite; nothing in CI needs network access or API keys.

```bash
npm test            # node --test — unit + integration + contract tests
npm run test:unit   # engine tests only
npm run check:secrets
npm run build       # frontend production build
```

What the suite verifies (and guards against regressions in):

- **6-angle identity frame reaches every mapped section**; blueprint `key` on every planned section; deep-merged identity defaults (not shallow overwrite)
- **Emotion weighting** applied in `planStructure`; `buildPersona` emits `emotions` + numeric `energyValue`; cockpit energy override drives flow style
- **Alter-ego** modifies craft *and* appears once in the prompt; `'none'` is a no-op
- **One analysis path** (`engine/pipeline.js` `runAnalysis`) shared by `/api/analyze`, `/api/debug/prompt`, streaming, and tests
- **Canonical section shape** `{ type, goal, index, key, content, lyrics, source }` (`lyrics` alias kept for older UI); `normalizeSection`
- **ML robustness:** `/ml/health` warmup, longer first-call timeout, **circuit breaker**, unified `ML_URL`, **truthful `mlUsed`**, graceful rule-based fallback when ML is offline
- **Retry** on transient `429 / 5xx / 529` with backoff (Claude **and** OpenAI); **per-section template fallback** — one bad section never aborts the song
- **Streaming:** SSE token stream, chunk-safe line buffering, **heartbeat**, **client-abort**, keyless fallback stream; `/api/section/stream` object+positional prompt calls
- **Quality loop:** regenerate-low-coherence pass is offline-safe and never breaks output
- **Persistence:** atomic JSON writes; per-user session-keyed identity; **session-id validation `^\d{1,16}$`** (no path traversal, incl. `/api/delta` and `/api/identity/drift`)
- **Security:** restricted CORS allow-list, loopback bind, no body logging, no secrets in tree (`scripts/check-secrets.sh`), server-side key env (Claude-only), per-request key precedence
- **Reliability:** truthful `/api/health`, no hardcoded version, per-section retry/fallback, `node --check`, CI syntax + tests + secret scan + frontend build

CI (`.github/workflows/ci.yml`) runs syntax checks, `npm test`, secret scan, and a frontend build on every push/PR. There is also a `protect-main.sh` + `.githooks/` workflow (`npm run setup`).

---

## Why Habitat Is Different

Most AI songwriting tools accept a prompt and return generic verses. Habitat does the opposite: it **interrogates your identity first**, builds a structured persona from the answers, derives a core message with emotional sub-themes, plans a conflict-aware song structure, and only then generates — section by section, with every prompt anchored to who you said you are.

The output isn't a song that sounds like you. It is a song that **is** you.

---

## The Pipeline

```
You (raw, unfiltered) ──► Identity Interrogation (answers + cockpit overrides)
                                    │
                    ┌───────────────▼───────────────┐
                    │  engine/pipeline.js            │
                    │  runAnalysis() — ONE path      │
                    │  validateOverrides             │
                    │  parseIdentity [rules + ML]    │
                    │  buildPersona                  │
                    │  extractMessage                │
                    │  planStructure (PIRE + tension)│
                    │  applyEmotionWeighting         │
                    │  detectPropertyTensions        │
                    │  applyAlterEgo                 │
                    │  mapStyle (craft + identity)   │
                    │  6-angle identityConfig merge  │
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │   ai/promptBuilder.js          │
                    │   section-by-section prompts   │
                    │   IDENTITY FRAME + CRAFT +     │
                    │   temporal + alter-ego + prev  │
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │   ai/generator.js              │
                    │   Claude or OpenAI, retry +    │
                    │   per-section template fallback│
                    │   OR keyless fallbackGenerator │
                    └───────────────┬───────────────┘
                                    │
                    ┌───────────────▼───────────────┐
                    │   P2-14 quality loop (optional)│
                    │   ML coherence + scheme,       │
                    │   regen low scorers once       │
                    └───────────────┬───────────────┘
                                    │
                              Your Song ✓
```

---

## Feature Map

### Identity Excavation

| Feature | What It Does |
|---|---|
| **CockpitV5** | Non-sequential 4-zone cockpit (Journal · Hook Strategy · Identity Config · Visual Feedback); fill in any order |
| **WH-Question Framework** | Who, What, When, Where, Why, How — identity categories mapped to music |
| **Duality Mode** | Enter your truth AND your shadow (`whoAreYouNot`, `dualityMode`) — engine reasons on both simultaneously |
| **Square of Opposition** | Classical logic: CONTRADICTION / CONTRARY / SUBCONTRARY / SUBALTERNATION — tension type drives structure |
| **6-Angle Identity Framework** | Past/Present/Future × Actual/Alternative; `IDENTITY_SECTION_MAP` injects the right angle per section |
| **Identity Radar** | Hexagonal 6-angle profile (`/api/identity/6angle-profile`, `IdentityRadar.jsx`) |
| **Live Persona Bar** | Persistent `PersonaLiveBar` showing archetype, emotion, language — live updates |
| **Journal** | Structured identity extraction; `/api/journal/*`; synthesis → Cockpit pre-fill; contradiction detection |

### Persona Intelligence

| Feature | What It Does |
|---|---|
| **8 Conflict Archetypes** | The Defiant, The Misunderstood, The Transformer, The Seeker, The Bridge Walker, The Lone Voice, The Heir, The Grounded |
| **ML Emotion Detection** | sentence-transformers `paraphrase-MiniLM-L6-v2` semantic emotion vs anchors; rule-based fallback |
| **Trait Scoring** | Poetic / Streetwise / Spiritual / Wounded feed voice register |
| **PIRE Temporal Layer** | `temporalParser.js`: PIRE temporal-tension architecture — temporal dominance (past/present/future), per-section tension weight, Past→Intermediate→Resolution→Emergence arc, Square-of-Opposition logical relation |
| **Cross-Property Tension** | 7 named tensions (e.g. `CERTAIN_AND_DIVIDED`, `RAW_AND_POLISHED`, `RIGHTEOUS_GREY`, `ABSOLUTION_DEFIANT`) → craft + structure |
| **Alter Ego Engine** | 6 built-in masks (Confessor, Witness, Trickster, Preacher, Ghost, Street Philosopher); `applyAlterEgo()` amplifies craft, never replaces identity; up to 3 layered |
| **6-Angle Identity Config** | `past/present/future × actual/alternative`, controls, `activeAlterEgo`, persisted per `userId` |

### Hook Book (Lyric Intelligence)

| Endpoint | Intelligence |
|---|---|
| `POST /api/hookbook/syllables` | Word-by-word syllable count (CMU Pronunciation Dictionary) |
| `POST /api/hookbook/rhymes` | Perfect rhymes + near/slant rhymes from phoneme analysis |
| `POST /api/hookbook/stress` | Stress pattern per line |
| `POST /api/hookbook/scheme` | Auto-detect end rhyme scheme (AABB / ABAB / ABCB …) |
| `POST /api/hookbook/devices` | Alliteration, assonance, anaphora, epistrophe … |
| `POST /api/hookbook/grammar` | Artistic-mode grammar — intentional vernacular vs actual errors |
| `POST /api/hookbook/synonyms` | Singability-tuned synonyms |
| `POST /api/hookbook/coherence` | 0–100 verse coherence score + improvement notes |
| `POST /api/hookbook/analyze` | Full analysis in one call |
| `POST /api/hookbook/suggest` | Real-time suggestive-writing feedback |
| `POST /api/hookbook/strategy` · `/reference-analysis` · `/coherence-batch` | Hook architecture; style-DNA; per-section scoring (`hookbookRoutes`) |
| `GET /api/hookbook/hooks` · `/profile` · `POST /hooks/:id/lock` | Hook reservoir + identity fingerprint (`hookbookStore`) |

### Craft Layer

| Control | Options (verified in `lyricsStyleEngine.js`) |
|---|---|
| **Rhyme Type** | 7: perfect / slant / eye / feminine / mosaic / internal / compound |
| **Rhetorical Devices** | 11: anaphora, epistrophe, anadiplosis, antimetabole, polyptoton, synecdoche, tautology, alliteration, assonance, chiasmus, parallelism |
| **Humor Type** | 8: none / wit / sarcasm / irony / self_deprecation / wordplay / absurdism / dark_humor |
| **Meter** | 5: iambic / trochaic / anapestic / syllabic / free |
| **Diction Level** | elevated / natural / street / mixed / poetic |
| **Grammar Intentionality** | standard / intentional breaks / vernacular |
| **Momentum** | build / sustain / release / peak / valley (per section) |
| **Resolution** | resolved / unresolved / ambiguous / deferred |
| **Narrator Morality** | righteous / morally_grey / repentant / amoral / witnessing |
| **Restraint · Stance · Theme sensitivity** | + alter-ego `toneMods` / `rhetoricalBias` |

### Multilingual

Habitat treats language as identity — it code-switches **authentically** based on who you said you are:
- English
- Kiswahili
- Sheng (44-word lexicon, ≥3-word detection threshold)
- Mixed blends with culturally grounded instructions per register (EN/SW/Sheng)

---

## Architecture

### 3-Tier Stack

```
┌─────────────────────────────────────────────────────────────┐
│  FRONTEND — React 18 + Vite (port 3000)                     │
│  Pages: Landing · Questionnaire · CockpitV5 · Cockpit ·     │
│         CockpitPreview · PersonaReview · Generator ·        │
│         SongDisplay · JournalPage · HookWorksheet           │
│  e.g. HookBookPanel · IdentityRadar · KnobSlider ·          │
│       PersonaLiveBar · EmotionTimeline · IdentitySliders    │
└─────────────────────────────────────────────────────────────┘
                              │ /api proxy (VITE_API_TARGET)
┌─────────────────────────────────────────────────────────────┐
│  BACKEND — Node.js 20+ + Express (port 3001, loopback)      │
│  ~30 API endpoints · session persistence · ML proxy         │
│  engine/ — 21 pure-JS modules (no AI dependency)            │
│  ai/    — promptBuilder + generator (Claude / OpenAI)       │
└─────────────────────────────────────────────────────────────┘
                              │ localhost:3002
┌─────────────────────────────────────────────────────────────┐
│  ML MICROSERVICE — Python 3.10 + Flask (port 3002, optional)│
│  paraphrase-MiniLM-L6-v2 (80MB, CPU-safe)                   │
│  13 endpoints · emotion/conflict/trait/language + Hook Book │
│  Graceful fallback — engine works without ML                │
└─────────────────────────────────────────────────────────────┘
```

### Engine Modules (`engine/`, pure JS — no AI dependency)

| Module | Role |
|---|---|
| `identityParser.js` | Async ML + rule-based fallback; emotions/conflicts/traits; 44-word Sheng; PIRE; truthful `mlUsed`; ML warmup + circuit breaker |
| `identitySchema.js` | Canonical 5-layer/25+ property schema; `validateOverrides`; sources `user/inferred/computed`; user always wins |
| `identityConfig.js` | 6-angle identity framework; `IDENTITY_SECTION_MAP`; `buildIdentityFrameBlock`; `deepMerge`; defaults |
| `pipeline.js` | `runAnalysis()` — single shared analysis path; `PipelineError` |
| `personaBuilder.js` | 8 conflict archetypes; emotion→tone; `energyValue`; numeric energy; `applyEmotionWeighting` support |
| `messageExtractor.js` | Core message + sub-themes + temporal profile forwarding |
| `structurePlanner.js` | 14 `SECTION_BLUEPRINTS`; structure templates; emotion weighting; PIRE injection; per-section `key`; blueprint `goal/description` |
| `styleMapper.js` | Rhyme/flow/imagery + `craftConfig` + `identityConfig` passthrough |
| `lyricsStyleEngine.js` | Full craft layer (11 devices / 8 humor / 7 rhyme / 5 meter / …) |
| `altEgoEngine.js` | 6 built-in alter egos; `resolveAlterEgo`; `applyAlterEgo` |
| `propertyTensionEngine.js` | 7 cross-property tensions; `applyTensionsToCraft`; summary |
| `temporalParser.js` | PIRE; temporal dominance; Square-of-Opposition logical relation |
| `referenceAnalyzer.js` | Rhyme scheme, vocabulary, tonal register from pasted lyrics |
| `fallbackGenerator.js` | Rule-based generation, no key; 24 templates; `generateSectionFallback`; canonical shape |
| `qualityLoop.js` | P2-14 post-generation coherence/regen pass; offline-safe |
| `identityDrift.js` | `computeDrift` / `getTrend` / `buildIdentityVector`; longitudinal tracking |
| `hookExtractor.js` | Auto-extract hooks from journal/generation |
| `hookIdentityMapper.js` | Hook→identity fingerprint mapping |
| `hookbookStore.js` | Hook reservoir persistence + profile + lock |
| `metrics.js` | `scoreAuthenticity` / `scoreConsistency` / `scoreDepth` / `scoreNuance` |
| `rhymeGraph.js` | Phonetic-proximity rhyme graph between hooks |

### API Surface

**Core**

```
GET  /api/health              status + ML probe + mlUsed + real version
POST /api/analyze             full identity pipeline → parsed/persona/message/structure/style/tensions
POST /api/debug/prompt        assembled system+user prompt per section (no key; nothing sent to LLM)
POST /api/generate            complete song; per-section fallback; P2-14 qualityLoop; canonical sections
POST /api/section             single section generate/regenerate (with seed); fallback
POST /api/section/stream      SSE token stream + done/error; heartbeat; client-abort; keyless fallback
POST /api/save                persist session (atomic); identity_snapshot; ~/.habitat-sessions/
GET  /api/sessions            list sessions
POST /api/delta               identity drift between saved session & current (session-id validated)
```

**Identity** (`/api/identity`, persisted per `userId`, atomic; deep-merged)

```
GET  /api/identity/config · POST /api/identity/config
POST /api/identity/6angle-profile
POST /api/identity/unbiased-assessment        (authenticity/consistency/depth/nuance 0-100 + bias)
GET  /api/identity/drift                       (sessionA/sessionB; snapshot diff + trends; ids ^\d{1,16}$)
```

**Journal** (`/api/journal`, persisted)

```
POST /api/journal/entries · GET /api/journal/entries
POST /api/journal/synthesize                   (→ Cockpit pre-fill + hook extraction)
POST /api/journal/contradiction
```

**Hook Book ML proxy** (`/api/hookbook/...`, ML-optional)

```
syllables · rhymes · stress · scheme · devices · grammar · synonyms · coherence · analyze · suggest
```

**Hook Book reservoir** (`/api/hookbook/...`)

```
strategy · reference-analysis · coherence-batch · profile · hooks · hooks/:id/lock
```

### Streaming & Quality

- `POST /api/section/stream` — SSE; `data:{token}` … `data:{done,section}`; `: keep-alive` heartbeat (`SSE_HEARTBEAT_MS`); `data:{error}`; aborts upstream on client disconnect; chunk-safe; retry on transient API errors; keyless fallback.
- **P2-14 quality loop** on `/api/generate` (API-key path): score via ML `/hookbook/coherence` + `/hookbook/scheme`, regenerate below `qualityThreshold` (default 60 / `QUALITY_THRESHOLD`) once, keep better; `metadata.quality`; `qualityLoop:false`; no-op when ML offline; never breaks output.
- **Per-section fallback:** one failed section → template for that section only; `source:'fallback'`.

### Reliability & Security

- **No API key required.** Rule-based `fallbackGenerator` always produces output. With a key, Claude/OpenAI; transient `429/5xx/529` retried w/ backoff; per-section fallback.
- **Keys:** per-request `apiKey` wins; optional server-side `ANTHROPIC_API_KEY` / `HABITAT_API_KEY` (**Claude only**); never logged; never committed; `.env.example`.
- **ML optional:** `ML_URL` (or legacy `ML_SERVICE_URL`); `/ml/health` warmup; first-call timeout; circuit breaker; unified base; `mlUsed` truthful; `ML_TIMEOUT_MS` / `ML_FIRST_TIMEOUT_MS` / `ML_BREAKER_*`.
- **Security:** CORS allow-list (`CORS_ORIGINS`); bind `127.0.0.1` (`HOST`); no body logging; no stack traces to clients; session-id `^\d{1,16}$`; atomic writes (tmp+rename); `scripts/check-secrets.sh`; `protect-main.sh`.
- **Persistence:** `~/.habitat-sessions/` flat JSON (`HABITAT_DATA_DIR`); `identity.json` per-user; `journal.json`; `hookbook.json`; `session-*.json` + `identity_snapshot`.
- **Config:** `backend/config.js`; `.env.example`. CommonJS only. No database.

---

## Quick Start

### Prerequisites
- **Node.js** 20+ (CI on 22; verified on 24)
- **Python** 3.10+ (for the optional ML service)
- **API key** — **optional.** Anthropic (`sk-ant-...`) or OpenAI (`sk-...`) for AI generation; **without a key the rule-based fallback still produces songs.**

### One-Command Start
```bash
git clone https://github.com/jaguar999paw-droid/Habitat.git
cd Habitat
chmod +x START.sh && ./START.sh
```

`START.sh` installs dependencies (prefers a `.venv`, no forced `pip --break-system-packages`), starts ML (3002) → backend (3001) → frontend (3000), is **health-gated**, and **picks free ports** automatically; ports are env-configurable. ML failure is non-fatal.

```bash
# ports (defaults shown)
ML_PORT=3002 BACKEND_PORT=3001 VITE_PORT=3000 ./START.sh
# or: npm run install:all && npm run dev
```

Open **http://localhost:3000**, enter your API key in the Landing screen (or run keyless), and begin. **No paid API is required.**

### Manual Start (Three Terminals)
```bash
# Terminal 1 — ML Service (optional)
cd ml-service && python3 -m venv .venv && . .venv/bin/activate \
  && pip install -r requirements.txt && python3 app.py        # ML_PORT=3002

# Terminal 2 — Backend
cd backend && npm install && npm start                        # PORT=3001 ML_URL=http://localhost:3002

# Terminal 3 — Frontend
cd frontend && npm install && npm run dev                     # VITE_PORT=3000 VITE_API_TARGET=http://localhost:3001
```

### Configuration (`.env`, copy from `.env.example`; never commit real keys)
```
PORT=3001
HOST=127.0.0.1
CORS_ORIGINS=http://localhost:3000
ML_URL=http://localhost:3002            # or ML_SERVICE_URL
ML_TIMEOUT_MS=1500  ML_FIRST_TIMEOUT_MS=5000
ML_BREAKER_THRESHOLD=3  ML_BREAKER_COOLDOWN_MS=30000
HABITAT_DATA_DIR=                       # default ~/.habitat-sessions
# ANTHROPIC_API_KEY=sk-ant-...          # optional server-side key (Claude only)
# HABITAT_API_KEY=                       # alias
HABITAT_DEFAULT_MODEL=claude-sonnet-5-5
HABITAT_OPENAI_MODEL=gpt-4o
HABITAT_RETRY_BASE_MS=600
QUALITY_THRESHOLD=60
SSE_HEARTBEAT_MS=15000
# ML service: ML_PORT=3002
```

### Recommended Models

| Model | String | Best For |
|---|---|---|
| Claude Haiku 5.5 | `claude-haiku-5-5` | Fast drafts, budget-conscious |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | Best balance — **recommended** (`HABITAT_DEFAULT_MODEL`) |
| Claude Opus 5.5 | `claude-opus-5-5` | Maximum quality |
| GPT-4o | `gpt-4o` | OpenAI alternative (`HABITAT_OPENAI_MODEL`) |

Model/provider are per-request; default `claude-sonnet-5-5`. No key → rule-based `fallbackGenerator`.

---

## Project Structure

```
Habitat/
├── frontend/                    React 18 + Vite (port 3000)
│   └── src/
│       ├── pages/   Landing · Questionnaire · CockpitV5 · Cockpit · CockpitPreview ·
│       │            PersonaReview · Generator · SongDisplay · JournalPage · HookWorksheet
│       ├── components/  HookBookPanel · IdentityRadar · KnobSlider · PersonaLiveBar ·
│       │               EmotionGrid · EmotionTimeline · TraitDistribution · LanguageMixChart ·
│       │               CoherenceScoreMeter · ArchetypeGrid · LanguageToggle · RhymeSwatch ·
│       │               ThemeChips · InferencePreview · SuggestiveEditor · HookField · ...
│       └── styles/  global.css
│
├── backend/
│   ├── server.js                Express API (loopback; restricted CORS)
│   ├── config.js                env-driven config; atomicWriteJson; DATA_DIR; ML_URL
│   └── routes/                  journalRoutes · hookbookRoutes · identityRoutes
│
├── engine/                      21 pure-JS modules — no AI dependency
│   ├── identityParser.js · identitySchema.js · identityConfig.js · pipeline.js
│   ├── personaBuilder.js · messageExtractor.js · structurePlanner.js · styleMapper.js
│   ├── lyricsStyleEngine.js · altEgoEngine.js · propertyTensionEngine.js · temporalParser.js
│   ├── referenceAnalyzer.js · fallbackGenerator.js · qualityLoop.js · identityDrift.js
│   ├── hookExtractor.js · hookIdentityMapper.js · hookbookStore.js · metrics.js · rhymeGraph.js
│   └── templates/  fallbackGenerator templates
│
├── ai/
│   ├── promptBuilder.js         section-level structured prompts; IDENTITY FRAME; craft; alter-ego
│   └── generator.js             Claude/OpenAI; retry+backoff; per-section fallback; SSE; canonical shape
│
├── ml-service/                  Python 3.10 + Flask (optional; port 3002)
│   ├── app.py                   13 endpoints; paraphrase-MiniLM-L6-v2
│   ├── emotion_model.py · conflict_model.py · trait_model.py · language_model.py
│   └── hookbook_service.py      rhyme/syllable/device/grammar NLP
│
├── tests/                       node --test: engine.test.js · server.test.js · helpers.js
├── scripts/                     check-secrets.sh · protect-main.sh · INSTALL.sh
├── .githooks/ · .github/       pre-commit · CI · CODEOWNERS · dependabot · issue/PR templates
├── START.sh                     one-command launcher (env ports · venv · health-gated)
└── .env.example
```

---

## How to Extend

| Goal | File |
|---|---|
| Add a conflict archetype | `engine/personaBuilder.js` → `ARCHETYPE_MAP` + `engine/structurePlanner.js` templates |
| Add a section type | `engine/structurePlanner.js` → `SECTION_BLUEPRINTS` + `STRUCTURE_TEMPLATES` |
| Add a 6-angle section mapping | `engine/identityConfig.js` → `IDENTITY_SECTION_MAP` |
| Add a craft device | `engine/lyricsStyleEngine.js` → `RHETORICAL_DEVICE_INSTRUCTIONS` |
| Add an alter ego | `engine/altEgoEngine.js` → `BUILT_IN_ALTER_EGO_ARCHETYPES` |
| Add an identity property | `engine/identitySchema.js` → schema + `validateOverrides` |
| Add a language | `engine/styleMapper.js` language instructions + `engine/identityParser.js` word lists |
| Add an AI provider | `ai/generator.js` → provider branch in `generateSection()` |
| Add a pipeline stage | `engine/pipeline.js` → `runAnalysis()` (shared by analyze/stream/tests) |
| Add a quality check | `engine/qualityLoop.js` → `applyQualityLoop` |
| Add an ML endpoint | `ml-service/app.py` + `backend/server.js` proxy |

---

## Adding a Repo Profile Image or UI Screenshot

1. Screenshot `http://localhost:3000`
2. Add `assets/habitat-ui.png` (already referenced at top of this README; `assets/habitat-ui-two.png` also present)
3. **Social preview:** GitHub → repo → **Settings** → **Social preview** → Upload

---

## Philosophy

Habitat is built on the belief that the most powerful songs emerge from the intersection of three forces:

**1. Precision of self-knowledge.** Vague identity produces vague music. Habitat confronts the artist with questions designed to surface emotional specificity — not "I'm sad" but "I am the version of myself that someone else needed me to be, and I'm tired."

**2. Structural intentionality.** Every section exists for a reason. The verse earns the chorus. The bridge earns the shift. The outro earns the silence. 14 `SECTION_BLUEPRINTS` + conflict structure templates ensure nothing is filler; per-section identity + temporal + craft anchoring.

**3. Logical reasoning on contradiction.** The most powerful songs don't resolve tension — they hold it. `temporalParser` (Square of Opposition) + `propertyTensionEngine` + `duality` ensure the AI never flattens a contradiction into a resolution the artist didn't earn. Config drives output; the 6-angle frame is always injected; user input always beats inference (`source:'user'`).

The result is not a song that sounds like you. It is a song that **could only ever be you**.

---

## License

MIT © 2024–2026 — Build freely, credit generously.

---

<p align="center">
  <strong>Habitat</strong> · Identity-mapped AI songwriting<br/>
  <a href="https://github.com/jaguar999paw-droid/Habitat">github.com/jaguar999paw-droid/Habitat</a>
</p>
