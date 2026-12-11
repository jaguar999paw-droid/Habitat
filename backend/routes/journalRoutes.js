/**
 * journalRoutes.js — Habitat Journal API
 * 
 * Endpoints for journal entry management and synthesis.
 * Part of Layer 5 (API & Persistence) in Architecture v4.
 * 
 * Routes:
 *   POST /api/journal/entries         — Save a journal entry
 *   GET  /api/journal/entries         — List entries with pagination
 *   POST /api/journal/synthesize      — Synthesize entries → Cockpit prefill
 *   POST /api/journal/contradiction   — Detect logical contradictions
 */

const express = require('express');
const router = express.Router();
const { extractHooks }  = require('../../engine/hookExtractor');
const hookbookStore     = require('../../engine/hookbookStore');
const { synthesizeJournal } = require('../../engine/journalSynthesizer');
const { detectLanguageMix } = require('../../engine/identityParser');


const fs   = require('fs');
const path = require('path');
const os   = require('os');

const JOURNAL_FILE = path.join(require('../config').DATA_DIR, 'journal.json');

function loadJournalStore() {
  try {
    if (fs.existsSync(JOURNAL_FILE)) {
      return JSON.parse(fs.readFileSync(JOURNAL_FILE, 'utf8'));
    }
  } catch (e) { console.error('Journal load error:', e.message); }
  return {};
}

function saveJournalStore() {
  try {
    fs.mkdirSync(path.dirname(JOURNAL_FILE), { recursive: true });
    fs.writeFileSync(JOURNAL_FILE, JSON.stringify(journalStore, null, 2));
  } catch (e) { console.error('Journal persist error:', e.message); }
}


/**
 * Storage: Entries stored in memory + filesystem
 * (Extends ~/.habitat-sessions/ schema)
 */
let journalStore = loadJournalStore();  // persisted to ~/.habitat-sessions/journal.json

// ──────────────────────────────────────────────────────────────────────────────
// Validation
// ──────────────────────────────────────────────────────────────────────────────

const VALID_EMOTIONS = ['rage', 'sadness', 'defiance', 'peace', 'confusion', 'hope', 'shame', 'longing'];
const VALID_PROMPTS = [
  'Who are you NOT?',
  'What are you carrying?',
  'When did you become this?',
  'Where does it hurt?',
  'Why is this yours to carry?',
  'How do you defend yourself?',
  'What would you say if no one could hear?',
];

function validateEntry(entry) {
  const errors = [];
  
  if (!entry.text || typeof entry.text !== 'string' || entry.text.trim().length < 10) {
    errors.push('Text must be at least 10 characters');
  }
  
  if (!Array.isArray(entry.emotions) || entry.emotions.length === 0) {
    errors.push('At least one emotion is required');
  } else {
    const invalid = entry.emotions.filter(e => !VALID_EMOTIONS.includes(e));
    if (invalid.length > 0) {
      errors.push(`Invalid emotions: ${invalid.join(', ')}`);
    }
  }
  
  if (entry.promptIdx !== undefined && (entry.promptIdx < 0 || entry.promptIdx > VALID_PROMPTS.length - 1)) {
    errors.push('Invalid prompt index');
  }
  
  return { valid: errors.length === 0, errors };
}

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

function generateUUID() {
  return 'entry_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
}

function detectTemporalMarkers(text) {
  const lowerText = text.toLowerCase();
  
  // Simple heuristics for past/present/future
  const pastWords = /(was|were|had|did|used to|back then|before|when i was|years ago|childhood)/gi;
  const presentWords = /(am|is|are|do|does|right now|today|currently|now|these days)/gi;
  const futureWords = /(will|shall|going to|want to|hope to|dream of|imagine|someday)/gi;
  
  const pastMatches = (text.match(pastWords) || []).length;
  const presentMatches = (text.match(presentWords) || []).length;
  const futureMatches = (text.match(futureWords) || []).length;
  
  const total = pastMatches + presentMatches + futureMatches || 1;
  
  return {
    past: pastMatches / total,
    present: presentMatches / total,
    future: futureMatches / total,
  };
}

function buildMetadata(text, emotions, breadcrumbs = []) {
  const wordCount = text.trim().split(/\s+/).length;
  const sentences = text.split(/[.!?]+/).filter(s => s.trim()).length;
  const lang = detectLanguageMix(text);

  return {
    wordCount,
    sentenceCount: sentences,
    emotionCount: emotions.length,
    temporalMarkers: detectTemporalMarkers(text),
    languageDetected: lang.sheng ? 'sheng+en' : lang.kiswahili ? 'sw+en' : 'en',
    languageMix: lang,
    breadcrumbs: Array.isArray(breadcrumbs) ? breadcrumbs.slice(-120) : [],
    timestamp: Date.now(),
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Routes
// ──────────────────────────────────────────────────────────────────────────────

/**
 * POST /api/journal/entries
 * Save a journal entry
 */
router.post('/entries', (req, res) => {
  try {
    const { text, emotions, promptIdx, timestamp, breadcrumbs } = req.body;
    
    const validation = validateEntry({ text, emotions, promptIdx });
    if (!validation.valid) {
      return res.status(400).json({ error: 'Validation failed', errors: validation.errors });
    }
    
    const entryId = generateUUID();
    const metadata = buildMetadata(text, emotions, breadcrumbs);
    
    const entry = {
      entryId,
      text: text.trim(),
      emotions,
      promptIdx: promptIdx !== undefined ? promptIdx : Math.floor(Math.random() * VALID_PROMPTS.length),
      timestamp: timestamp || Date.now(),
      metadata,
    };
    
    journalStore[entryId] = entry;
    saveJournalStore();
    
    res.json({
      entryId,
      stored: true,
      metadata,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save entry', message: err.message });
  }
});

/**
 * GET /api/journal/entries?limit=30&skip=0
 * List entries with pagination
 */
router.get('/entries', (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit) || 30, 100);
    const skip = parseInt(req.query.skip) || 0;
    
    const entries = Object.values(journalStore)
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(skip, skip + limit);
    
    res.json({
      entries: entries.map(e => ({
        entryId: e.entryId,
        text: e.text,
        emotions: e.emotions,
        timestamp: e.timestamp,
        metadata: e.metadata,
      })),
      total: Object.keys(journalStore).length,
      limit,
      skip,
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch entries', message: err.message });
  }
});

/**
 * POST /api/journal/synthesize
 * Synthesize entries into Cockpit prefill
 */
router.post('/synthesize', (req, res) => {
  try {
    const { entryIds, forceRefresh, text, emotions, entries } = req.body;

    // If raw text+emotions sent directly (from CockpitV5 journal zone), auto-save first
    if (text && text.trim().length >= 5) {
      const autoEmotions = (Array.isArray(emotions) && emotions.length > 0) ? emotions : ['sadness'];
      const autoId = 'entry_' + Date.now() + '_auto';
      journalStore[autoId] = {
        entryId: autoId,
        text: text.trim(),
        emotions: autoEmotions,
        promptIdx: 0,
        timestamp: Date.now(),
        metadata: buildMetadata(text, autoEmotions),
      };
      saveJournalStore();
    }

    // Client-held entries (JournalPage keeps entries in localStorage) take
    // precedence. This is the path the UI actually uses: without it the server
    // synthesised an empty store and returned nothing.
    let entriesToSynthesize = [];
    if (Array.isArray(entries) && entries.length) {
      entriesToSynthesize = entries
        .map((e, i) => ({
          entryId: e.entryId || `inline_${i}`,
          text: String(e.text || '').trim(),
          emotions: Array.isArray(e.emotions) ? e.emotions : [],
          promptIdx: Number.isInteger(e.promptIdx) ? e.promptIdx : 0,
          timestamp: e.timestamp || Date.now(),
          metadata: e.metadata && typeof e.metadata === 'object' ? e.metadata : {},
        }))
        .filter(e => e.text)
        .sort((a, b) => a.timestamp - b.timestamp);
    } else if (entryIds && Array.isArray(entryIds)) {
      entriesToSynthesize = entryIds
        .map(id => journalStore[id])
        .filter(Boolean);
    } else {
      // Last 7 entries
      entriesToSynthesize = Object.values(journalStore)
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 7);
    }
    
    if (entriesToSynthesize.length === 0) {
      return res.json({
        cockpitPrefill: {},
        archetypeRecommendation: null,
        temporalProfile: { past: 0.33, present: 0.33, future: 0.33 },
        contradictions: [],
        emotionTrajectory: { last7Days: [], trend: 'stable' },
      });
    }
    
    // Deterministic synthesis (offline-safe). ML is optional.
    const syn = synthesizeJournal(entriesToSynthesize);

    // High-voltage lines feed the Hook Book (3–5 lines).
    let _hooksAdded = 0;
    let _hooksExtracted = [];
    try {
      const allText = entriesToSynthesize.map(e => e.text).join('\n');
      const candidates = extractHooks(allText);
      const byText = new Map(candidates.map(h => [h.text.toLowerCase().trim(), h]));
      _hooksExtracted = syn.highVoltageLines.map(line => {
        const match = byText.get(line.text.toLowerCase().trim());
        return match || {
          text: line.text,
          confidence: line.score,
          features: {
            sentence_type: /\?/.test(line.text) ? 'interrogative' : 'declarative',
            emotional_weight: line.score,
            repetition_score: 0,
            temporal_stance: 'present',
            pronoun_type: 'I',
            word_count: line.text.split(/\s+/).length,
          },
        };
      });
      _hooksAdded = hookbookStore.addHooks(_hooksExtracted, 'journal');
    } catch (hookErr) {
      console.warn('Hook extraction error (non-fatal):', hookErr.message);
    }

    const { duality } = syn;
    const mainIdea = `Theme emerging from your recent entries: ${syn.subThemes.join(', ') || 'Personal growth'}`;
    const emotionalTruth = duality.what || `Your primary emotional landscape: ${syn.primaryEmotion}`;
    const socialConflict = duality.whatNot
      ? `What you refuse: ${duality.whatNot}`
      : `You've been exploring how you relate to ${syn.subThemes.length > 0 ? syn.subThemes[0].toLowerCase() : 'identity'}`;

    res.json({
      // New nested contract (preferred by API consumers)
      cockpitPrefill: {
        mainIdea,
        emotionalTruth,
        socialConflict,
        subThemes: syn.subThemes,
        primaryEmotion: syn.primaryEmotion,
        secondaryEmotions: syn.secondaryEmotions,
        duality,
        pireStage: syn.pireStage,
        languageMix: syn.languageMix,
        recommendedArchetype: syn.recommendedArchetype,
      },
      // Flat compatibility fields (existing JournalPage / Cockpit clients)
      archetype: syn.recommendedArchetype,
      dominantEmotion: syn.primaryEmotion,
      mainIdea,
      emotionalTruth,
      socialConflict,
      hookSuggestion: syn.highVoltageLines[0]?.text || '',
      subThemes: syn.subThemes,
      method: 'rule-based',
      entryCount: entriesToSynthesize.length,

      // Enriched fields
      archetypeRecommendation: syn.recommendedArchetype,
      recommendedArchetype: syn.recommendedArchetype,
      temporalProfile: syn.temporalProfile,
      duality,
      pireStage: syn.pireStage,
      languageMix: syn.languageMix,
      highVoltageLines: syn.highVoltageLines,
      breadcrumbs: syn.breadcrumbs,
      contradictions: syn.contradictions,
      extractedHooks: _hooksExtracted,
      hooksAddedToBook: _hooksAdded,
      emotionTrajectory: syn.emotionTrajectory,
    });
  } catch (err) {
    res.status(500).json({ error: 'Synthesis failed', message: err.message });
  }
});

/**
 * POST /api/journal/contradiction
 * Detect logical contradictions
 */
router.post('/contradiction', (req, res) => {
  try {
    const { entries } = req.body;
    
    if (!Array.isArray(entries)) {
      return res.status(400).json({ error: 'entries must be an array' });
    }
    
    const contradictions = [];
    
    // Simple contradiction detection: conflicting language
    const hasStrength = entries.some(e => /strong|power|tough/.test(e.toLowerCase()));
    const hasWeakness = entries.some(e => /weak|fragile|vulnerable|broken/.test(e.toLowerCase()));
    
    if (hasStrength && hasWeakness) {
      contradictions.push({
        type: 'contradiction',
        claim1: 'Expresses strength and power',
        claim2: 'Expresses vulnerability and fragility',
        resolution: 'These are not mutually exclusive — strength often comes from acknowledging what\'s fragile.',
      });
    }
    
    res.json({ contradictions });
  } catch (err) {
    res.status(500).json({ error: 'Contradiction detection failed', message: err.message });
  }
});

module.exports = router;

