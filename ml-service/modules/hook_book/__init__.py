"""Hook Book ML module.

A thin, importable facade over :mod:`hookbook_service` plus schema helpers.
Keeping the heavy lifting in ``hookbook_service`` means the Flask app and any
Python consumer share exactly the same prosody analysis.

The canonical persistence shape lives in ``engine/hookbookStore.js`` (Node).
Python supplies the ``prosody``/``craft`` half of that record via
``POST /hookbook/analyze``; the Node store falls back locally when this service
is offline, so hook capture never blocks.

Import from the ``ml-service`` directory (the same place ``app.py`` runs)::

    from modules.hook_book import analyze_lines, build_entry
"""

from hookbook_service import (  # noqa: F401  (re-exported)
    analyze_line_syllables,
    analyze_lines_syllables,
    classify_meter,
    count_syllables_word,
    detect_devices,
    detect_end_rhyme_scheme,
    get_near_rhymes,
    get_rhymes,
    get_stress_pattern,
    grammar_check,
    score_verse_coherence,
    suggest_synonyms,
)

__all__ = [
    "analyze_line",
    "analyze_lines",
    "classify_meter",
    "count_syllables",
    "detect_devices",
    "detect_end_rhyme_scheme",
    "get_near_rhymes",
    "get_rhymes",
    "get_stress_pattern",
    "grammar_check",
    "score_verse_coherence",
    "suggest_synonyms",
    "build_entry",
]


def analyze_line(line):
    """Syllable breakdown for a single lyric line."""
    return analyze_line_syllables(line)


def analyze_lines(lines):
    """Syllable breakdown for a list of lyric lines (blank lines skipped)."""
    return analyze_lines_syllables(lines)


def count_syllables(word):
    """Syllable count for one word, using the CMU dictionary with a pyphen fallback."""
    return count_syllables_word(word)


def build_entry(raw_text, source_type="improvisation", **kwargs):
    """Build a validated :class:`models.hook_entry.HookEntry` from raw text.

    Pydantic is imported lazily so this module (and the Flask app) still import
    cleanly in environments where the schema dependencies are not installed.
    """
    from models.hook_entry import HookEntry

    return HookEntry(raw_text=raw_text, source_type=source_type, **kwargs)
