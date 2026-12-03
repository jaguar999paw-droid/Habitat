/**
 * pipeline.js — the single analysis path: answers + cockpit overrides -> persona/structure/style.
 * Used by /api/analyze and by tests, so behaviour can never drift between them.
 */
const { parseIdentity }    = require('./identityParser');
const { buildPersona, energyFromValue } = require('./personaBuilder');
const { extractMessage }   = require('./messageExtractor');
const { planStructure }    = require('./structurePlanner');
const { mapStyle }         = require('./styleMapper');
const { analyzeReference } = require('./referenceAnalyzer');
const { validateOverrides } = require('./identitySchema');
const { detectPropertyTensions, applyTensionsToCraft, buildTensionSummary } = require('./propertyTensionEngine');
const { resolveAlterEgo, applyAlterEgo } = require('./altEgoEngine');

const PERSPECTIVE_MAP = { '1st': 'first', '2nd': 'second', '3rd': 'third' };
const LANG_LABELS     = { en: 'English', sw: 'Kiswahili', sheng: 'Sheng' };

class PipelineError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}

async function runAnalysis({ answers, overrides = {}, inferenceOverrides = {} } = {}) {
  if (!answers || Object.keys(answers).length === 0) throw new PipelineError('No answers provided.');

  let ov = { ...overrides };
  if (ov.perspective && PERSPECTIVE_MAP[ov.perspective]) ov.perspective = PERSPECTIVE_MAP[ov.perspective];

  const schemaCheck = validateOverrides(ov);
  if (!schemaCheck.valid) throw new PipelineError('Schema validation failed', 400, { schemaErrors: schemaCheck.errors });

  const referenceProfile = answers.referenceText ? analyzeReference(answers.referenceText) : { hasReference: false };

  const parsed     = await parseIdentity(answers, inferenceOverrides);
  parsed.overrides = ov;

  const persona = buildPersona(parsed);
  if (ov.energyValue !== undefined) {           // numeric cockpit value drives BOTH number and label
    persona.energyValue = ov.energyValue;
    persona.energy      = energyFromValue(ov.energyValue);
  }
  if (ov.archetype && ov.archetype !== null)         persona.archetype = ov.archetype;
  if (ov.perspective !== undefined)                  persona.perspective = ov.perspective;
  if (ov.primaryEmotion)                             persona.primaryEmotion = ov.primaryEmotion;
  if (Array.isArray(ov.languageMix))                 persona.languageMix = ov.languageMix.map(l => LANG_LABELS[l] || l).join(' + ');

  // Resolve alter ego once ('the_ghost' | object | 'none') so every consumer sees the same full object.
  // identityConfig is always present (defaults are deep-merged at prompt time) so the
  // 6-angle identity frame reaches every mapped section even with no user overrides.
  let identityConfig = { ...(ov.identityConfig || {}) };
  const alterEgo = resolveAlterEgo(identityConfig.activeAlterEgo);
  identityConfig.activeAlterEgo = alterEgo;

  const message = extractMessage(parsed);
  message.identityConfig = identityConfig;

  const structure = planStructure(persona, message);

  // Craft = user craft -> property tensions -> alter-ego modifications (the mask amplifies, never replaces)
  const propertyTensions = detectPropertyTensions(ov, parsed);
  let craft = applyTensionsToCraft(ov.craft || {}, propertyTensions);
  craft = applyAlterEgo(craft, alterEgo);

  const style = mapStyle(persona, {
    rawness:     ov.rawness,
    rhymeScheme: ov.rhymeScheme || referenceProfile.rhymeScheme,
    craft,
    identityConfig,
  });

  return {
    success: true, parsed, persona, message, structure, style,
    propertyTensions, tensionSummary: buildTensionSummary(propertyTensions),
    referenceProfile, mlUsed: parsed.mlUsed, mlConfidence: parsed.mlConfidence,
  };
}

module.exports = { runAnalysis, PipelineError };
