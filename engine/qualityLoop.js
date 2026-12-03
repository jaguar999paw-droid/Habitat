/**
 * qualityLoop.js — post-generation quality pass (P2).
 *
 * Score each generated section with ML (/hookbook/coherence + /scheme, proxied
 * by the backend); regenerate any section scoring below `threshold` ONCE and
 * keep whichever version scores better. Pure orchestration: `check` and
 * `regenerate` are injected. Any failure leaves the original section intact —
 * the quality loop must never break generation, and ML is optional.
 *
 * applyQualityLoop(sections, { check, regenerate, threshold })
 *   check(section) -> { score?: number, scheme?: any, notes?: any[] } | null
 *   regenerate(section, previousSections) -> section | null
 *   -> { sections, quality: [{ key, type, score, scheme, regenerated }] }
 */
async function applyQualityLoop(sections, { check, regenerate, threshold = 60 } = {}) {
  const out = [];
  const quality = [];

  for (const original of sections || []) {
    let section = original;
    let info = null;

    if (typeof check === 'function') {
      try { info = await check(section); } catch { info = null; }
    }
    const score = typeof info?.score === 'number' ? info.score : null;

    let regenerated = false;
    if (score !== null && score < threshold && typeof regenerate === 'function') {
      let candidate = null;
      try { candidate = await regenerate(section, out); } catch { candidate = null; }
      if (candidate) {
        let candidateInfo = null;
        try { candidateInfo = await check(candidate); } catch { candidateInfo = null; }
        const candidateScore = typeof candidateInfo?.score === 'number' ? candidateInfo.score : null;
        // keep the regenerated section if we can't compare, or if it's not worse
        if (candidateScore === null || candidateScore >= score) {
          section = candidate;
          info = candidateInfo || info;
          regenerated = true;
        }
      }
    }

    out.push(section);
    quality.push({
      key: section.key ?? null,
      type: section.type ?? null,
      score: typeof info?.score === 'number' ? info.score : null,
      scheme: info?.scheme ?? null,
      regenerated,
    });
  }

  return { sections: out, quality };
}

module.exports = { applyQualityLoop };
