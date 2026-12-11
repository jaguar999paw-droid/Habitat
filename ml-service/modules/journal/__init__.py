"""Journal ML module.

Turns raw journal entries into an identity synthesis: dominant emotion,
conflict, language mix and candidate hooks. This mirrors the backend's
``/api/journal/synthesize`` rule-based path so Python callers and the API agree.

Import from the ``ml-service`` directory::

    from modules.journal import synthesize, build_entry
"""

import re

from conflict_model import classify_conflicts
from emotion_model import detect_emotions
from language_model import detect_language
from trait_model import score_traits

__all__ = [
    "synthesize",
    "extract_hooks",
    "build_entry",
]

_STOPWORDS = {
    "the", "and", "but", "for", "with", "that", "this", "you", "your", "are",
    "was", "were", "have", "has", "had", "not", "from", "they", "them", "what",
    "when", "where", "why", "how", "all", "can", "will", "just", "like",
}


def _first(scored, key, default="unknown"):
    if isinstance(scored, dict):
        return next(iter(scored), default)
    return scored[0].get(key, default) if scored else default


def extract_hooks(text, limit=5):
    """Pull short, punchy candidate lines out of free writing.

    Heuristic: keep clauses that end in ``?``/``!``, are short (4–14 words) and
    contain at least one non-stopword. Order is preserved.
    """
    clauses = re.split(r"[.!?\n]+", text or "")
    hooks = []
    for clause in clauses:
        clause = clause.strip(" ,;:-—\"'")
        if not clause:
            continue
        words = clause.split()
        if not (4 <= len(words) <= 14):
            continue
        if not any(w.lower().strip(".,") not in _STOPWORDS for w in words):
            continue
        hooks.append(clause)
        if len(hooks) >= limit:
            break
    return hooks


def synthesize(entries):
    """Synthesize a list of journal entry dicts into an identity summary.

    ``entries`` items may be ``{"text": ..}`` (the UI shape) or
    ``{"body": ..}`` (the schema shape).
    """
    texts = []
    for entry in entries or []:
        body = entry.get("text") or entry.get("body") if isinstance(entry, dict) else str(entry)
        if body and body.strip():
            texts.append(body.strip())

    joined = "\n".join(texts)
    if not joined:
        return {
            "entryCount": 0,
            "archetype": "Unwritten",
            "dominantEmotion": "neutral",
            "dominantConflict": "unknown",
            "language": {"base": "en", "sheng": False},
            "hookSuggestion": "",
            "subThemes": [],
            "method": "rule-based",
        }

    emotions = detect_emotions(joined)
    conflicts = classify_conflicts(joined)
    traits = score_traits(joined)
    language = detect_language(joined)
    hooks = extract_hooks(joined)

    return {
        "entryCount": len(texts),
        "archetype": _first(traits, "label").title(),
        "dominantEmotion": _first(emotions, "emotion"),
        "dominantConflict": _first(conflicts, "label").replace("_", " "),
        "language": language,
        "hookSuggestion": hooks[0] if hooks else "",
        "subThemes": hooks[1:4],
        "method": "rule-based",
    }


def build_entry(body, title=None, **kwargs):
    """Build a validated :class:`models.journal_entry.JournalEntry`."""
    from models.journal_entry import JournalEntry

    payload = {"body": body, **kwargs}
    if title is not None:
        payload["title"] = title
    return JournalEntry(**payload)
