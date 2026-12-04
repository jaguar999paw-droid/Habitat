# Habitat pitch — presenter runbook

**Presentation:** 4 December 2026  
**Suggested talk:** 7–9 minutes, then a 4-minute live demo  
**Audience framing:** creative-product pitch, with an honest engineering snapshot

## Opening (30 seconds)

“Most AI songwriting tools start with a topic. Habitat starts with the songwriter’s own fragments—what they wrote, what they want to repeat, and how they want a song to move. It turns those choices into a structured draft the writer can revise.”

## Slide-by-slide speaking cues

1. **Title:** “This is a creative workflow, not an oracle.”
2. **The gap:** Contrast a generic topic prompt with identity-informed inputs. Sell the workflow and authorial control, not a claim that generated lyrics are uniquely or objectively “you.”
3. **The name:** Present “habitat” as the environment for creative work. Say plainly that I found no authoritative origin story for the name in the code or reviewed docs.
4. **Journey:** Walk the audience through journal → cockpit → analysis → streaming draft → revision.
5. **Services:** React/Vite UI, Express orchestration and persistence, optional local Flask ML, then a provider API for LLM generation. Render blueprint exists; do not imply deployment is live.
6. **Data lifecycle:** Explain that the user supplies text and settings; the engine derives suggestions; the user decides. Provider-backed generation sends prompt content to the selected provider.
7. **AI/ML:** JavaScript rules structure the reasoning; ML can add semantic signals; Claude/OpenAI write sections. The local fallback is template-based and is not equivalent to a hosted model.
8. **Accountability:** Emphasize that the identity scores are heuristics, not validated psychometrics. No audit/consent/delete/encryption system was verified.
9. **README gap:** Separate working checkout capabilities from roadmap claims. Duality/studio engines in PR #4 are unmerged and their named modules are absent from this checkout.
10. **Repo and tests:** Local Node tests pass 23/23; frontend builds. GitHub main’s latest Dec 3 CI run passed. ML was unavailable in the local test environment.
11. **Demo:** Show one fictional entry and a short analysis-to-song path. Avoid exposing API keys or personal journal content.
12. **Close:** “The product promise is structured creative agency, not automated self-knowledge.” Ask for feedback on the creative workflow and trust model.

## Live demo: quick setup

The usual port 3000 is occupied on this machine by an unrelated DB-TOWN process. Use ports 3100/3101, and isolate demo persistence under `/tmp` so no existing session data is read or changed.

### Terminal A — backend

```bash
cd ~/Habitat
HABITAT_DATA_DIR=/tmp/habitat-demo PORT=3101 HOST=127.0.0.1 \
  node backend/server.js
```

In another terminal, confirm:

```bash
curl -sS http://127.0.0.1:3101/api/health
```

Expected: JSON with `status:"ok"`. ML may report unavailable; core rules and fallback still work.

### Terminal B — frontend

```bash
cd ~/Habitat
VITE_PORT=3100 \
VITE_API_TARGET=http://127.0.0.1:3101 \
VITE_BACKEND_URL=http://127.0.0.1:3101 \
  npm run dev --prefix frontend -- --host 127.0.0.1
```

Open <http://127.0.0.1:3100>. **No API key is required** — the Landing screen never blocks keyless entry; the backend produces a no-key template fallback. For the best live demonstration you *may* add a test/demo key you are authorized to use (kept hidden); it is used **only at the final songwriting step**. Or seed fictional data: `node scripts/seed-demo.js`.

### Four-minute audience route

| Time | Show | Say |
|---|---|---|
| 0:00–0:35 | Landing | **No key required.** Provider choice + optional key; keyless mode uses the built-in engine; any key stays in browser storage, is sent to the local backend, then the provider for the final generation step only. |
| 0:35–1:15 | Journal | Enter fictional text only: “I learned to sound certain when I was scared. I want to ask for help without losing my voice.” |
| 1:15–2:05 | CockpitV5 | Select emotion(s), adjust one slider, show hook suggestions/profile as heuristic. |
| 2:05–2:35 | Preview | Treat persona and structure as editable suggestions, not facts. |
| 2:35–3:35 | Generator | Show one streamed section; explain that following sections receive prior section context. Keyless mode streams the built-in engine fallback. |
| 3:35–4:00 | Song display | Regenerate a section or save to the isolated demo directory. Close with the writer making the final call. |

### No-key alternative (AI optional — keyless is first-class)

AI is **optional**. The `/api/generate` route uses `engine/fallbackGenerator.js` when no `apiKey` is sent, and `/api/section/stream` has a keyless fallback stream. The browser **Landing page no longer blocks entry without a key** — you can proceed with no AI key; any provider key is used **only at the final songwriting step**. A keyless click-through works end-to-end. For pitching, seed fictional data with `node scripts/seed-demo.js` (see `mock/`); no API key is required. For a terminal-only fallback demonstration, post analysis results to `/api/generate` from a local script or use the prepared non-sensitive sample in `mock/expected-output.json`.

## Technical facts to keep straight

- Local test suite: **23 passing**; no failures.
- Frontend production build: **passed**, with a Vite warning about a 635 KB JavaScript bundle.
- The ML service was **offline** during this audit; semantic ML results were not demoed.
- Local checkout: branch `fix/identity-pipeline`, HEAD `f485007`; local tracking refs are stale relative to GitHub main.
- GitHub main latest commit: `dfa86bd` on 3 Dec 2026, adding four research PDFs; workflow run #41 succeeded.
- Pull request #4 remains open/unmerged. Its duality/studio feature claims must be framed as proposed, not shipped.
- README inaccuracies include the absent `dualityEngine.js`/`studioEngine.js`/`defaultPersonaData.js`, absent CockpitHub UI, nonexistent claimed studio API endpoints, and inaccurate “never leaves your machine” language.
- Local saved sessions and journal data are flat JSON under `~/.habitat-sessions/` by default. Local storage does not itself imply encryption, consent controls, or deletion UX.

## Likely questions

**Does Habitat diagnose or measure identity?**  
No. It applies heuristics and optional semantic models to creative text, then presents a provisional creative interpretation. Scores are not validated psychological measures.

**Is user text private?**  
Local analysis and JSON storage happen on the machine, but Claude/OpenAI generation sends prompt content to that provider. Users should not enter confidential material unless the deployment and provider terms meet their needs.

**What if the ML service is down?**  
The JavaScript rules path continues. The service health endpoint reports ML separately. The current audit ran with ML unavailable.

**Can it generate without an API key?**  
Backend generation has a template fallback. The present browser Landing screen requires an API key before proceeding, so that end-to-end UI path is not yet demonstrated.

**What is the next responsible milestone?**  
Make the README match the shipped tree; add explicit consent, retention/delete and provenance controls; test multilingual behavior and bias with users; keep user edits and interpretation authoritative.
