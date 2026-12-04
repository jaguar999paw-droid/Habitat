#!/usr/bin/env python3
"""
add_pptx_slide.py — append a title+content slide to a .pptx using ONLY the stdlib.

PPTX = OPC zip. We add:
  ppt/slides/slideN.xml  +  ppt/slides/_rels/slideN.xml.rels
  register rId -> slides/slideN.xml in ppt/_rels/presentation.xml.rels
  add <p:sldId> in ppt/presentation.xml
  add <Override> in [Content_Types].xml

Usage:
  python3 add_pptx_slide.py IN.pptx OUT.pptx --title "..." --subtitle "..." --bullet "..." --bullet "..." [--section NAME]

Nothing else in the package is modified. A backup is NOT made here; caller keeps originals.
"""
import re, shutil, sys, zipfile
from xml.sax.saxutils import escape

NS = {
    "a": "http://schemas.openxmlformats.org/drawingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "p": "http://schemas.openxmlformats.org/presentationml/2006/main",
}
SLIDE_CT = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml"
LAYOUT_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout"
SLIDE_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"

def arg(flag, default=None):
    return sys.argv[sys.argv.index(flag) + 1] if flag in sys.argv else default

def many(flag):
    out, i = [], 0
    while i < len(sys.argv):
        if sys.argv[i] == flag and i + 1 < len(sys.argv):
            out.append(sys.argv[i + 1]); i += 2
        else:
            i += 1
    return out

def slide_xml(title, subtitle, bullets):
    def para(text, sz, bold=False, color="tx1", marL=0, bu=None):
        b = '<a:buChar char="•"/>' if bu == "char" else '<a:buNone/>'
        return (f'<a:p><a:pPr marL="{marL}" indent="0" algn="l">{b}</a:pPr>'
                f'<a:r><a:rPr lang="en-US" sz="{sz}" b="{1 if bold else 0}" dirty="0">'
                f'<a:solidFill><a:schemeClr val="{color}"/></a:solidFill></a:rPr>'
                f'<a:t>{escape(text)}</a:t></a:r><a:endParaRPr lang="en-US" sz="{sz}" dirty="0"/></a:p>')

    def shape(spid, name, x, y, cx, cy, inner):
        return (f'<p:sp><p:nvSpPr><p:cNvPr id="{spid}" name="{escape(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>'
                f'<p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
                f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln/></p:spPr>'
                f'<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="t"/>'
                f'<a:lstStyle/>{inner}</p:txBody></p:sp>')

    title_shape = shape(2, "Title", 822960, 457200, 10515600, 914400,
                        para(title, 3200, bold=True, color="accent1"))
    sub_shape = (shape(3, "Subtitle", 822960, 1371600, 10515600, 548640,
                       para(subtitle, 1500, color="tx1")) if subtitle else "")
    bullet_paras = "".join(para(b, 1500, marL=228600, bu="char") for b in bullets) or para("", 1500)
    body_shape = shape(4, "Body", 822960, 2057400, 10515600, 4206240, bullet_paras)

    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            f'<p:sld xmlns:a="{NS["a"]}" xmlns:r="{NS["r"]}" xmlns:p="{NS["p"]}">'
            f'<p:cSld name="{escape(title)}"><p:spTree>'
            '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>'
            '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/>'
            '<a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>'
            f'{title_shape}{sub_shape}{body_shape}'
            '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>')

def slide_rels():
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            f'<Relationship Id="rId1" Type="{LAYOUT_REL}" Target="../slideLayouts/slideLayout2.xml"/>'
            '</Relationships>')

def main():
    src, dst = sys.argv[1], sys.argv[2]
    title = arg("--title", "Habitat — update")
    subtitle = arg("--subtitle", "")
    bullets = many("--bullet")
    section = arg("--section")  # optional: append slide id into named p14 section

    with zipfile.ZipFile(src) as zin:
        names = zin.namelist()
        data = {n: zin.read(n) for n in names}

    # next slide number + next rId + next sldId
    existing = [int(m.group(1)) for n in names if (m := re.match(r"ppt/slides/slide(\d+)\.xml$", n))]
    n = (max(existing) + 1) if existing else 1
    slide_name = f"ppt/slides/slide{n}.xml"
    rels_name = f"ppt/slides/_rels/slide{n}.xml.rels"

    pres = data["ppt/presentation.xml"].decode("utf-8")
    used_rids = set(re.findall(r'(?:r:id|Id)="(rId\d+)"', pres + data["ppt/_rels/presentation.xml.rels"].decode("utf-8")))
    rid_num = max([int(r[3:]) for r in used_rids] + [0]) + 1
    rid = f"rId{rid_num}"
    sldids = [int(x) for x in re.findall(r'<p:sldId id="(\d+)"', pres)]
    sldid = (max(sldids) + 1) if sldids else 256

    # presentation.xml.rels — add slide rel
    prels_name = "ppt/_rels/presentation.xml.rels"
    prels = data[prels_name].decode("utf-8")
    rel_entry = f'<Relationship Id="{rid}" Type="{SLIDE_REL}" Target="slides/slide{n}.xml"/>'
    prels = prels.replace("</Relationships>", rel_entry + "</Relationships>")
    data[prels_name] = prels.encode("utf-8")

    # presentation.xml — append sldId
    new_sldid = f'<p:sldId id="{sldid}" r:id="{rid}"/>'
    pres = pres.replace("</p:sldIdLst>", new_sldid + "</p:sldIdLst>")
    if section:
        pres = re.sub(
            r'(<p14:section name="' + re.escape(section) + r'"[^>]*>.*?<p14:sldIdLst>)(.*?)(</p14:sldIdLst>)',
            lambda m: m.group(1) + m.group(2) + f'<p14:sldId id="{sldid}"/>' + m.group(3),
            pres, flags=re.S)
    data["ppt/presentation.xml"] = pres.encode("utf-8")

    # [Content_Types].xml — override for new slide
    ct_name = "[Content_Types].xml"
    ct = data[ct_name].decode("utf-8")
    override = f'<Override PartName="/{slide_name}" ContentType="{SLIDE_CT}"/>'
    ct = ct.replace("</Types>", override + "</Types>")
    data[ct_name] = ct.encode("utf-8")

    # write package (deflate), preserving everything else
    data[slide_name] = slide_xml(title, subtitle, bullets).encode("utf-8")
    data[rels_name] = slide_rels().encode("utf-8")

    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for name, blob in data.items():
            zout.writestr(name, blob)

    print(f"appended slide {n} ({slide_name}) rid={rid} sldId={sldid} section={section or '-'}")
    print(f"out={dst}")

if __name__ == "__main__":
    main()
