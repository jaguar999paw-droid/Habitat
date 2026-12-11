"""Identity ML module.

Bundles the emotion, conflict, trait and language models behind one call, and
provides the drift comparison used by the UI's ``IdentityDelta`` panel.

Import from the ``ml-service`` directory::

    from modules.identity import analyze, identity_delta
"""

from conflict_model import classify_conflicts
from emotion_model import detect_emotions
from language_model import detect_language
from trait_model import score_traits

__all__ = [
    "analyze",
    "analyze_emotions",
    "analyze_conflicts",
    "analyze_traits",
    "detect_language",
    "identity_delta",
    "top",
]


def analyze_emotions(text):
    return detect_emotions(text)


def analyze_conflicts(text):
    return classify_conflicts(text)


def analyze_traits(text):
    return score_traits(text)


def analyze(text):
    """Run the full identity read: emotions, conflicts, traits and language."""
    return {
        "emotions": detect_emotions(text),
        "conflicts": classify_conflicts(text),
        "traits": score_traits(text),
        "language": detect_language(text),
    }


def top(scored, key="emotion", n=1):
    """Return the top ``n`` entries from a scored result.

    Accepts either the emotion list shape (``[{"emotion": .., "score": ..}]``)
    or the dict shape used by conflicts/traits.
    """
    if isinstance(scored, dict):
        items = [{"label": k, "score": v} for k, v in scored.items()]
    else:
        items = [{"label": item.get(key, ""), "score": item.get("score", 0)} for item in scored]
    items.sort(key=lambda i: i["score"], reverse=True)
    return items[:n]


def _label(scored, default=None):
    rows = top(scored, n=1)
    return rows[0]["label"] if rows else default


def identity_delta(previous, current):
    """Compare two ``analyze()`` payloads.

    Returns ``{emotion, conflict, trait, language}`` describing what changed,
    each as ``{"from": .., "to": ..}``. Only material changes are included.
    """
    if not previous or not current:
        return {}

    deltas = {}
    for field, key in (("emotion", "emotions"), ("conflict", "conflicts"), ("trait", "traits")):
        before = _label(previous.get(key) or {})
        after = _label(current.get(key) or {})
        if before and after and before != after:
            deltas[field] = {"from": before, "to": after}

    prev_lang = (previous.get("language") or {}).get("base")
    next_lang = (current.get("language") or {}).get("base")
    if prev_lang and next_lang and prev_lang != next_lang:
        deltas["language"] = {"from": prev_lang, "to": next_lang}

    return deltas
