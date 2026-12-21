"""Static glyph specimens, shaped from the release OTFs at publication time."""
from html import unescape
import re

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb


# The same input can represent different glyphs. Check the drawn paths, since
# these fonts can give the same outline different glyph IDs for different uses.
COMMON = {"余": "餘", "余\U000e0100": "余", "弁": "辯"}
EXAMPLES = {
    "asebi": {**COMMON, "真昼": "眞晝", "弁解": "辯解", "弁当": "辨當", "𩅰": "𩅰"},
    "serif-regular": {**COMMON, "北国": "北國", "弁論": "辯論", "弁別": "辨別", "花弁": "花瓣", "静": "靜"},
    "sans-regular": {"静": "靜"},
    "rounded-regular": {"静": "靜"},
}


def outlines(font, data, face):
    shaper = hb.Font(hb.Face(data))
    glyphs = font.getGlyphSet()
    em = font["head"].unitsPerEm

    def draw(text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        buf.language = "ja"
        hb.shape(shaper, buf, {"calt": True})
        # Keep hundredths of a design unit, without trailing decimal zeros.
        pen = SVGPathPen(glyphs, ntos=lambda n: str(round(n, 2)).removesuffix(".0"))
        x = 0
        for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
            if not info.codepoint or pos.x_advance != em:
                raise ValueError(f"{face}: missing or non-square glyph for {text}")
            transform = (1, 0, 0, -1, x + pos.x_offset, font["hhea"].ascent - pos.y_offset)
            glyphs[font.getGlyphName(info.codepoint)].draw(TransformPen(pen, transform))
            x += pos.x_advance
        if not pen.getCommands():
            raise ValueError(f"{face}: empty outline for {text}")
        return pen.getCommands(), x, em

    results = {}
    for text, expected in EXAMPLES[face].items():
        drawing = draw(text)
        if text == "余\U000e0100":
            # The specified pronoun has no separate base character.
            vs = next((t for t in font["cmap"].tables if t.format == 14), None)
            if (not vs or not dict(vs.uvsDict.get(0xE0100, [])).get(ord("余"))
                    or drawing == draw("余")):
                raise ValueError(f"{face}: missing VS form of 余")
        elif text != expected and drawing != draw(expected):
            raise ValueError(f"{face}: {text} does not match {expected}")
        results[face, text] = drawing
    return results


def embed_figures(page, drawings):
    paths = {}

    def insert(match):
        key = match["face"], unescape(match["source"])
        if key not in drawings:
            raise ValueError(f"Unknown specimen {key}")
        label = re.search(r'aria-label="([^"]+)"', match["start"])
        if label and key[1] != "𩅰" and label[1] != EXAMPLES[key[0]][key[1]]:
            raise ValueError(f"Check the accessible label for {key}")
        path, width, em = drawings[key]
        ident = "outline-" + key[0] + "-" + "-".join(f"{ord(c):x}" for c in key[1])
        paths[ident] = f' <path id="{ident}" d="{path}"/>'
        return (match["start"] + f'<svg aria-hidden="true" width="{width // em}em" height="1em" '
                f'viewBox="0 0 {width} {em}" fill="currentColor"><use href="#{ident}"/></svg></samp>')

    page, count = re.subn(r'(?P<start><samp data-outline="(?P<face>[\w-]+)"[^>]*><span>(?P<source>[^<]+)</span>)'
                  r'(?:<svg [^>]+><use [^>]+/></svg>)?</samp>', insert, page)
    if len(paths) != len(drawings) or count != page.count("<samp data-outline="):
        raise ValueError("Check the fixed specimen inputs and outlines")
    result, count = re.subn(r'(?s)<defs id="specimen-paths">.*?</defs>',
                            '<defs id="specimen-paths">\n' + '\n'.join(paths.values()) + '\n</defs>', page)
    if count != 1:
        raise ValueError("Expected one specimen path library")
    return result
