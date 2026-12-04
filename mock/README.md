# Habitat demo mock data (for pitching)

**Everything here is fictional.** No real person, no real secrets. Safe to show an audience.

## The point being demonstrated

> **Seeded with an honest, unbiased identity, the Habitat engine maps *who you actually are* to *your* songwriting message — perfectly, and with no AI key.**

- **Unbiased identity in** → `identity-seed.json`
- **Measured unbiased-ness** → `POST /api/identity/unbiased-assessment` (authenticity / consistency / depth / nuance 0–100 + bias flags: `selfFlattery`, `shadowDenial`, `narrativeStability`)
- **Identity → message mapping out** → `POST /api/analyze` → `persona` + `message.coreMessage` + `subThemes` + `structure` + `style` + `propertyTensions`
- **Song out** → `POST /api/generate` with **no `apiKey`** → keyless `engine/fallbackGenerator.js`, or keyed Claude/OpenAI at the **final** songwriting step (AI is optional)

## Files

| File | What it is |
|---|---|
| `identity-seed.json` | Fictional persona "Asha Njeri". `answers` (`whoAreYouNot`, `emotionalTruth`, `socialConflict`, `mainIdea`, `referenceText`) + `overrides` (rawness, energy, perspective, languageMix, 6-angle `identityConfig`, …) + `unbiasedAssessment` inputs + `identityConfigProfile`. |
| `expected-output.json` | **Regenerable artifact.** Real output of `node scripts/seed-demo.js`: measured scorecard + persona + `message` + `structure` + `style` + keyless `song`. **AI not used.** |

## Run it

```bash
# offline, keyless, deterministic — regenerate expected-output.json
node scripts/seed-demo.js

# seed a LIVE backend (start it first: ./START.sh or scripts/upbringing.sh --start)
node scripts/seed-demo.js --post http://127.0.0.1:3001
```

## Manual API version (no AI key anywhere)

```bash
curl -s http://127.0.0.1:3001/api/identity/unbiased-assessment \
  -H 'Content-Type: application/json' \
  --data @<(node -e "console.log(JSON.stringify(require('./identity-seed.json').unbiasedAssessment))")

curl -s http://127.0.0.1:3001/api/analyze \
  -H 'Content-Type: application/json' \
  -d "$(node -e "const s=require('./identity-seed.json');console.log(JSON.stringify({answers:s.answers,overrides:s.overrides}))")"

# keyless song — note: NO apiKey
curl -s http://127.0.0.1:3001/api/generate -H 'Content-Type: application/json' \
  -d "$(node -e "const a=require('./expected-output.json');console.log(JSON.stringify({persona:a.persona,message:a.message,structure:a.structure,style:a.style,qualityLoop:false}))")"
```

## Pitch honesty (aligns with `presentation/presenter_runbook.md`)

- The unbiased scores are **heuristics** (`engine/metrics.js`), **not validated psychometrics**.
- The mapping is faithful **given honest input**; garbage-in still produces structured output, not magic.
- Keyless output is **template-based** and **not equivalent to hosted-AI polish**; AI improves the final draft, it is not what makes identity→message mapping work.
