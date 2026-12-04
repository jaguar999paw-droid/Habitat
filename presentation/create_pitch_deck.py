#!/usr/bin/env python3
"""Generate the editable Habitat pitch deck using only Python's standard library."""

from html import escape
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


OUT = Path(__file__).with_name("Habitat_Pitch_2026-12-04.pptx")
EMU = 914400
WIDTH = 13.333
HEIGHT = 7.5
BG = "080A0F"
PANEL = "11151D"
PANEL2 = "171D27"
GREEN = "00F5A0"
MAGENTA = "FF3CB4"
WHITE = "F4F7FA"
MUTED = "A8B3C2"
YELLOW = "F4C95D"
BLUE = "62B6FF"


def emu(value):
    return str(round(value * EMU))


def shape(shape_id, name, x, y, w, h, fill, text=None, size=16, color=WHITE,
          bold=False, font="Aptos", align="l", valign="ctr", margin=0.12,
          geometry="rect"):
    """Return one editable PowerPoint shape or text box."""
    sp = [
        '<p:sp><p:nvSpPr><p:cNvPr id="%d" name="%s"/><p:cNvSpPr txBox="%s"/>'
        '<p:nvPr/></p:nvSpPr>' % (shape_id, escape(name), "1" if text is not None else "0"),
        '<p:spPr><a:xfrm><a:off x="%s" y="%s"/><a:ext cx="%s" cy="%s"/></a:xfrm>'
        '<a:prstGeom prst="%s"><a:avLst/></a:prstGeom>' % (emu(x), emu(y), emu(w), emu(h), geometry),
    ]
    if fill:
        sp.append('<a:solidFill><a:srgbClr val="%s"/></a:solidFill>' % fill)
    else:
        sp.append('<a:noFill/>')
    sp.append('<a:ln w="0"><a:noFill/></a:ln></p:spPr>')
    if text is not None:
        sp.append(
            '<p:txBody><a:bodyPr wrap="square" lIns="%s" rIns="%s" tIns="%s" bIns="%s" '
            'anchor="%s"/><a:lstStyle/>' % (
                emu(margin), emu(margin), emu(margin), emu(margin),
                {"ctr": "ctr", "t": "t", "b": "b"}.get(valign, "ctr"))
        )
        for line in text.split("\n"):
            sp.append(
                '<a:p><a:pPr algn="%s"/><a:r><a:rPr lang="en-US" sz="%d" b="%d">'
                '<a:solidFill><a:srgbClr val="%s"/></a:solidFill>'
                '<a:latin typeface="%s"/></a:rPr><a:t xml:space="preserve">%s</a:t>'
                '</a:r><a:endParaRPr lang="en-US" sz="%d"/></a:p>' % (
                    {"l": "l", "c": "ctr", "r": "r"}.get(align, "l"),
                    size * 100, int(bold), color, escape(font), escape(line), size * 100)
            )
        sp.append("</p:txBody>")
    sp.append("</p:sp>")
    return "".join(sp)


class Slide:
    def __init__(self, number, kicker, title, subtitle=None):
        self.number = number
        self.items = []
        self.sid = 2
        self.items.append(shape(self.sid, "Background", 0, 0, WIDTH, HEIGHT, BG))
        self.sid += 1
        self.items.append(shape(self.sid, "Top accent", 0.0, 0.0, WIDTH, 0.045, GREEN))
        self.sid += 1
        self.items.append(shape(self.sid, "Section label", 0.52, 0.32, 7.3, 0.28, None,
                                kicker.upper(), 10, GREEN, True, "Aptos Mono"))
        self.sid += 1
        self.items.append(shape(self.sid, "Slide title", 0.52, 0.72, 12.2, 0.64, None,
                                title, 30, WHITE, True, "Aptos Display"))
        self.sid += 1
        if subtitle:
            self.items.append(shape(self.sid, "Subtitle", 0.55, 1.38, 12.0, 0.38, None,
                                    subtitle, 13, MUTED))
            self.sid += 1
        self.items.append(shape(self.sid, "Bottom rule", 0.52, 7.05, 12.25, 0.012, PANEL2))
        self.sid += 1
        self.items.append(shape(self.sid, "Footer", 0.54, 7.12, 9.0, 0.22, None,
                                "HABITAT  /  PITCH • 04 DEC 2026", 8, MUTED, False, "Aptos Mono"))
        self.sid += 1
        self.items.append(shape(self.sid, "Slide number", 12.1, 7.09, 0.65, 0.26, None,
                                "%02d" % number, 9, GREEN, True, "Aptos Mono", "r"))
        self.sid += 1

    def card(self, x, y, w, h, title, body, accent=GREEN, body_size=15):
        self.items.append(shape(self.sid, "Card " + title, x, y, w, h, PANEL, geometry="roundRect"))
        self.sid += 1
        self.items.append(shape(self.sid, "Card accent " + title, x, y, 0.055, h, accent))
        self.sid += 1
        self.items.append(shape(self.sid, "Card title " + title, x + 0.18, y + 0.15, w - 0.34, 0.36,
                                None, title, 17, accent, True, "Aptos Display"))
        self.sid += 1
        self.items.append(shape(self.sid, "Card body " + title, x + 0.18, y + 0.58, w - 0.34, h - 0.7,
                                None, body, body_size, WHITE, False, "Aptos", "l", "t"))
        self.sid += 1

    def text(self, x, y, w, h, content, size=16, color=WHITE, bold=False, font="Aptos",
             align="l", valign="ctr"):
        self.items.append(shape(self.sid, "Text", x, y, w, h, None, content, size, color, bold,
                                font, align, valign))
        self.sid += 1

    def box(self, x, y, w, h, fill, label=None, size=13, color=WHITE, bold=True):
        self.items.append(shape(self.sid, "Diagram box", x, y, w, h, fill, geometry="roundRect"))
        self.sid += 1
        if label:
            self.items.append(shape(self.sid, "Diagram label", x + 0.04, y + 0.03, w - 0.08, h - 0.06,
                                    None, label, size, color, bold, "Aptos", "c"))
            self.sid += 1

    def xml(self):
        return (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
            'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
            '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/>'
            '<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>'
            '<a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'
            '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
            + "".join(self.items)
            + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
        )


def make_slides():
    slides = []

    # 1 — Cover
    s = Slide(1, "A creative system, not a lyric vending machine", "HABITAT")
    s.text(0.75, 1.9, 8.8, 0.65, "STRUCTURED CREATIVE INTELLIGENCE", 29, GREEN, True, "Aptos Display")
    s.text(0.78, 2.8, 9.7, 0.85, "From lived material to a song draft—with the writer in control.", 24)
    s.text(0.8, 4.1, 8.8, 0.55, "IDENTITY  →  PERSONA  →  MESSAGE  →  STRUCTURE  →  SONG", 15, MAGENTA, True, "Aptos Mono")
    s.text(0.8, 6.05, 8.5, 0.45, "Pitch + verified implementation snapshot  •  4 December 2026", 12, MUTED)
    s.box(10.3, 1.9, 1.45, 1.45, PANEL2, "◈", 40, GREEN)
    slides.append(s)

    # 2 — Problem / value proposition
    s = Slide(2, "The creative gap", "Most tools start with a prompt. Habitat starts with the person.")
    s.card(0.65, 2.0, 3.8, 3.6, "GENERIC INPUT", "“Write a song about heartbreak.”\n\nTopic is clear. Point of view, tension, and voice are not.", MAGENTA, 16)
    s.card(4.78, 2.0, 3.8, 3.6, "HABITAT INPUT", "A journal line, a hook fragment, emotional tags, language choice, and craft controls.", GREEN, 16)
    s.card(8.9, 2.0, 3.8, 3.6, "WRITER VALUE", "A structured draft with visible choices—then edit, regenerate a section, or keep the raw idea.", BLUE, 16)
    s.text(0.85, 6.0, 11.6, 0.46, "The differentiation is process and authorship—not a claim that software can certify someone’s identity.", 15, YELLOW, True)
    slides.append(s)

    # 3 — Meaning
    s = Slide(3, "Why “Habitat”", "A habitat is the environment that lets something live and grow.")
    s.card(0.72, 1.95, 5.75, 3.65, "THE METAPHOR", "Journal = lived material\nHook Book = captured sparks\nIdentity controls = chosen conditions\nStructure + craft = the working environment\n\nThe song is made by the artist within it.", GREEN, 17)
    s.card(6.83, 1.95, 5.75, 3.65, "BE HONEST ABOUT THE ORIGIN", "The code and reviewed project documents explain the product metaphor, but don’t record a definitive naming story.\n\nUse “Habitat” as a useful interpretation—not a verified historical explanation.", YELLOW, 16)
    s.text(0.9, 6.04, 11.8, 0.42, "A creative ecosystem: inputs are held, shaped, tested, and returned to their maker.", 16, MAGENTA, True)
    slides.append(s)

    # 4 — User journey
    s = Slide(4, "Product experience", "A guided path from raw words to a revisable draft")
    steps = [
        ("01  CAPTURE", "Journal text\n+ emotions"),
        ("02  SHAPE", "Hooks, identity\nsliders, language"),
        ("03  ANALYZE", "Persona, message,\ntension, structure"),
        ("04  DRAFT", "Section-by-section\nAI or fallback"),
        ("05  REVISE", "Regenerate, save,\ncopy or export"),
    ]
    x_positions = [0.65, 3.14, 5.63, 8.12, 10.61]
    for i, (head, body) in enumerate(steps):
        s.box(x_positions[i], 2.45, 2.0, 1.25, PANEL2, head + "\n\n" + body, 12, GREEN if i < 3 else WHITE)
        if i < 4:
            s.text(x_positions[i] + 2.02, 2.83, 0.43, 0.35, "→", 22, MAGENTA, True, "Aptos Display", "c")
    s.card(1.0, 4.35, 5.25, 1.45, "AUTHORSHIP", "The user supplies raw material, can correct inferred signals, and decides what survives.", BLUE, 14)
    s.card(7.05, 4.35, 5.25, 1.45, "IMPORTANT CAVEAT", "The live flow currently makes an API key mandatory at the Landing screen—even though the backend has a no-key fallback.", YELLOW, 14)
    slides.append(s)

    # 5 — Services
    s = Slide(5, "What runs behind it", "Three local services; one optional external generation hop")
    s.card(0.72, 1.95, 3.75, 2.55, "FRONTEND  •  :3000", "React 18 + Vite\nCockpit, journal, preview, streaming generator, song display.", GREEN, 15)
    s.card(4.8, 1.95, 3.75, 2.55, "BACKEND  •  :3001", "Node 24 + Express\nAnalysis pipeline, route orchestration, session APIs, disk persistence.", BLUE, 15)
    s.card(8.88, 1.95, 3.75, 2.55, "ML SERVICE  •  :3002", "Python 3.10 + Flask\nSentence-transformer analysis + Hook Book NLP proxies. Optional; offline here.", MAGENTA, 15)
    s.text(1.12, 4.88, 10.9, 0.47, "Browser  →  Express  →  local rules / optional Flask  →  Claude or OpenAI (when enabled)", 16, WHITE, True, "Aptos Mono", "c")
    s.text(1.05, 5.72, 11.1, 0.65, "Persistence: flat JSON under ~/.habitat-sessions/ (configurable). A hosted Render blueprint exists; deployment was not verified in this audit.", 14, MUTED, False, "Aptos", "c")
    slides.append(s)

    # 6 — Data lifecycle
    s = Slide(6, "Data: collect → analyze → interpret → act", "Data is input to a creative process—not ground truth about a person.")
    cols = [
        ("COLLECT", "User-authored journal text\nEmotion selections\nHook fragments / references\nExplicit sliders + language"),
        ("ANALYZE", "Lexical rules → emotions,\nconflicts, traits, time cues\nOptional local ML scores\nHook extraction heuristics"),
        ("INTERPRET", "Persona + core message\nTension + section plan\nStyle/craft prompt context\nUser can inspect and edit"),
        ("ACT + KEEP", "Provider generates sections\nUser revises / regenerates\nJSON sessions on local disk\nExternal provider sees prompts"),
    ]
    for i, (head, body) in enumerate(cols):
        s.card(0.58 + i * 3.16, 2.0, 2.92, 3.4, head, body, [GREEN, BLUE, MAGENTA, YELLOW][i], 14)
    s.text(0.85, 5.88, 11.7, 0.52, "Local-first is not the same as private-by-default: model calls send supplied content to the selected provider.", 15, YELLOW, True, align="c")
    slides.append(s)

    # 7 — AI/ML role
    s = Slide(7, "AI and ML", "A layered toolchain—not one all-knowing model")
    s.card(0.72, 1.95, 3.75, 3.7, "1  DETERMINISTIC JS", "Identity rules, temporal cues, persona mapping, tension logic, structure planning, prompt composition.\n\nFast, inspectable, and testable—yet heuristic.", GREEN, 15)
    s.card(4.8, 1.95, 3.75, 3.7, "2  OPTIONAL LOCAL ML", "Sentence-transformers in Flask for semantic emotion/conflict/trait features; lightweight lexical language signals.\n\nNot required for rule-based analysis.", BLUE, 15)
    s.card(8.88, 1.95, 3.75, 3.7, "3  EXTERNAL GENERATION", "Claude or OpenAI writes section drafts from structured prompts.\n\nNo-key backend fallback substitutes template-based lyrics; quality differs and is not an LLM.", MAGENTA, 15)
    s.text(0.98, 6.03, 11.4, 0.46, "AI proposes language. It does not own the lived experience, the interpretation, or the final song.", 16, WHITE, True, align="c")
    slides.append(s)

    # 8 — Governance
    s = Slide(8, "Accountability", "Be precise about what the scores mean—and what they do not.")
    s.card(0.72, 1.9, 5.75, 3.8, "WHAT EXISTS", "• User overrides and confidence flags in the parse\n• Explainable-ish rule and prompt path\n• Local JSON sessions; configurable data directory\n• CORS allow-list and loopback backend defaults\n• Human authorship remains in the loop", GREEN, 15)
    s.card(6.82, 1.9, 5.75, 3.8, "WHAT IS NOT ESTABLISHED", "• “Authenticity” / “nuance” scores are lexical proxies—not validated psychology\n• No audit trail, consent workflow, encryption, or delete UX verified\n• Journal language may be sensitive; local files need OS-level protection\n• External AI requests transmit user text\n• Bias/accuracy evaluation is not evidenced", YELLOW, 15)
    s.text(0.9, 6.02, 11.5, 0.43, "Promise: make interpretations visible, provisional, and correctable—not objective or “unbiased.”", 15, MAGENTA, True, align="c")
    slides.append(s)

    # 9 — README accuracy
    s = Slide(9, "Reality check", "The README sells more than this checkout and GitHub main prove.")
    s.card(0.7, 1.9, 5.8, 3.95, "VERIFIED IN THE LOCAL CHECKOUT", "✓ CockpitV5, journal, hook capture, identity analysis\n✓ Pure-JS pipeline + temporal / 6-angle prompt logic\n✓ SSE section streaming; no-key template fallback\n✓ Journal / identity / Hook Book API routes\n✓ 23 Node tests passed; Vite production build passed", GREEN, 14)
    s.card(6.82, 1.9, 5.8, 3.95, "README CLAIMS TO LABEL AS ROADMAP", "! `dualityEngine.js`, `studioEngine.js`, and `defaultPersonaData.js` absent\n! CockpitHub / DualityInput absent; current UI is CockpitV5\n! README says 23 endpoints and studio/duality routes not present\n! “Always works with no key” conflicts with key-required UI\n! “never leaves your machine” is false when provider API is used", YELLOW, 14)
    s.text(0.9, 6.14, 11.5, 0.36, "Say “implemented in this checkout” only where verified; call the rest proposed or unmerged.", 14, WHITE, True, align="c")
    slides.append(s)

    # 10 — Repo activity
    s = Slide(10, "Repository and delivery", "A healthy signal: the latest GitHub main CI run is green.")
    s.card(0.72, 1.9, 3.75, 3.65, "GITHUB MAIN", "Latest commit (Dec 3): adds four research PDFs.\n\nCI run #41: success.\n\nOpen PR #4 is still unmerged; its v3 duality/studio features are proposals.", GREEN, 15)
    s.card(4.8, 1.9, 3.75, 3.65, "LOCAL SNAPSHOT", "Tested checkout: `fix/identity-pipeline`, HEAD `f485007`.\n\nStale origin/main tracking ref; GitHub main is newer.\n\nWorking tree contains user changes—left untouched.", BLUE, 14)
    s.card(8.88, 1.9, 3.75, 3.65, "TEST EVIDENCE", "Node suite: 23 / 23 passed.\n\nVite build: passed; 635 KB JS chunk warning.\n\nML offline; backend/frontend not running at start.", MAGENTA, 15)
    s.text(0.98, 6.05, 11.4, 0.45, "Do not present the old STATUS.md sync count as current; GitHub’s Dec 3 commit is newer than local refs.", 14, YELLOW, True, align="c")
    slides.append(s)

    # 11 — demo
    s = Slide(11, "Live demo • 4 minutes", "Show the system’s decisions, then show one song section.")
    s.card(0.7, 1.82, 5.8, 4.3, "RUN BEFORE THE ROOM", "Terminal A — backend:\n`cd ~/Habitat`\n`HABITAT_DATA_DIR=/tmp/habitat-demo PORT=3101 HOST=127.0.0.1 node backend/server.js`\n\nTerminal B — frontend:\n`cd ~/Habitat`\n`VITE_PORT=3100 VITE_API_TARGET=http://127.0.0.1:3101 VITE_BACKEND_URL=http://127.0.0.1:3101 npm run dev --prefix frontend -- --host 127.0.0.1`\n\nOpen http://127.0.0.1:3100", GREEN, 11)
    s.card(6.82, 1.82, 5.8, 4.3, "TALK WHILE YOU CLICK", "0:00  Landing — explain provider key vs fallback\n0:35  Journal — enter a short, fictional sample\n1:15  CockpitV5 — emotion + sliders + Hook Book\n2:05  Preview — read persona/structure as suggestions\n2:35  Generate — show streamed section arriving\n3:35  Close — regenerate or save; name the limits\n\nNo internet/API key? Show analysis, then clearly label template output.", MAGENTA, 13)
    s.text(0.92, 6.36, 11.45, 0.34, "Use fictional sample text; never expose a real journal, API key, or saved session on the projector.", 13, YELLOW, True, align="c")
    slides.append(s)

    # 12 — close
    s = Slide(12, "The pitch", "A habitat for creative work—not an authority on identity.")
    s.text(1.0, 2.0, 11.3, 0.9, "Habitat turns personal fragments into structured, revisable song drafts.", 26, WHITE, True, "Aptos Display", "c")
    s.text(1.05, 3.2, 11.2, 0.7, "It combines a local creative workspace, inspectable rules, optional ML, and provider-based generation.", 19, GREEN, False, "Aptos", "c")
    s.text(1.05, 4.2, 11.2, 0.95, "The next product promise should be stronger consent, clearer provenance, honest confidence, and a user-controlled delete path.", 17, MUTED, False, "Aptos", "c")
    s.box(4.55, 5.65, 4.2, 0.65, GREEN, "LET THE WRITER KEEP THE LAST WORD", 14, BG)
    slides.append(s)

    return slides


def package_xml(slides):
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
        '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>'
        '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>'
        '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
        + "".join(
            '<Override PartName="/ppt/slides/slide%d.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
            % (i + 1) for i in range(len(slides)))
        + '</Types>'
    )
    root_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>'
        '</Relationships>'
    )
    pres = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
        '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>'
        '<p:sldIdLst>'
        + "".join('<p:sldId id="%d" r:id="rId%d"/>' % (256 + i, i + 2) for i in range(len(slides)))
        + '</p:sldIdLst><p:sldSz cx="%s" cy="%s" type="wide"/>'
        '<p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>'
        % (emu(WIDTH), emu(HEIGHT))
    )
    pres_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>'
        + "".join(
            '<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide%d.xml"/>'
            % (i + 2, i + 1) for i in range(len(slides)))
        + '</Relationships>'
    )
    master = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">'
        '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/>'
        '<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>'
        '<a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'
        '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        '</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" '
        'accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" '
        'bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" '
        'tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="1" r:id="rId1"/>'
        '</p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/>'
        '</p:txStyles></p:sldMaster>'
    )
    master_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>'
        '</Relationships>'
    )
    layout = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" '
        'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
        'type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>'
        '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
        '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'
        '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
        '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>'
    )
    layout_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>'
        '</Relationships>'
    )
    theme = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Habitat">'
        '<a:themeElements><a:clrScheme name="Habitat">'
        '<a:dk1><a:srgbClr val="080A0F"/></a:dk1><a:lt1><a:srgbClr val="F4F7FA"/></a:lt1>'
        '<a:dk2><a:srgbClr val="11151D"/></a:dk2><a:lt2><a:srgbClr val="A8B3C2"/></a:lt2>'
        '<a:accent1><a:srgbClr val="00F5A0"/></a:accent1><a:accent2><a:srgbClr val="FF3CB4"/></a:accent2>'
        '<a:accent3><a:srgbClr val="62B6FF"/></a:accent3><a:accent4><a:srgbClr val="F4C95D"/></a:accent4>'
        '<a:accent5><a:srgbClr val="171D27"/></a:accent5><a:accent6><a:srgbClr val="A8B3C2"/></a:accent6>'
        '<a:hlink><a:srgbClr val="62B6FF"/></a:hlink><a:folHlink><a:srgbClr val="FF3CB4"/></a:folHlink>'
        '</a:clrScheme><a:fontScheme name="Habitat"><a:majorFont><a:latin typeface="Aptos Display"/>'
        '</a:majorFont><a:minorFont><a:latin typeface="Aptos"/></a:minorFont></a:fontScheme>'
        '<a:fmtScheme name="Habitat"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/>'
        '</a:solidFill></a:fillStyleLst><a:lnStyleLst/><a:effectStyleLst/><a:bgFillStyleLst/>'
        '</a:fmtScheme></a:themeElements></a:theme>'
    )
    return {
        "[Content_Types].xml": content_types,
        "_rels/.rels": root_rels,
        "ppt/presentation.xml": pres,
        "ppt/_rels/presentation.xml.rels": pres_rels,
        "ppt/slideMasters/slideMaster1.xml": master,
        "ppt/slideMasters/_rels/slideMaster1.xml.rels": master_rels,
        "ppt/slideLayouts/slideLayout1.xml": layout,
        "ppt/slideLayouts/_rels/slideLayout1.xml.rels": layout_rels,
        "ppt/theme/theme1.xml": theme,
    }


def main():
    slides = make_slides()
    files = package_xml(slides)
    for i, slide in enumerate(slides, start=1):
        files["ppt/slides/slide%d.xml" % i] = slide.xml()
        files["ppt/slides/_rels/slide%d.xml.rels" % i] = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>'
            '</Relationships>'
        )
    with ZipFile(OUT, "w", ZIP_DEFLATED) as package:
        for filename, contents in files.items():
            package.writestr(filename, contents)
    print("Created %s (%d slides, editable text and shapes)" % (OUT, len(slides)))


if __name__ == "__main__":
    main()
