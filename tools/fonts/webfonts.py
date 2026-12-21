"""Build and verify the site's WOFF2 files without changing the source OTFs."""
from hashlib import sha256
from html.parser import HTMLParser
from io import BytesIO

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.otBase import USE_HARFBUZZ_REPACKER
from fontTools.ttLib.woff2 import WOFF2FlavorData


VOID_TAGS = set("area base br col embed hr img input link meta param source track wbr".split())


class SpecimenText(HTMLParser):
    """Collect text set in Asebi, including ruby and preset paragraphs."""

    def __init__(self, manuscript):
        super().__init__()
        self.stack = []
        self.text = {"cover": [], "reading": []}
        self.feed(manuscript)
        self.close()

    def handle_starttag(self, tag, attributes):
        if tag in VOID_TAGS:
            return
        group, preset = self.stack[-1][1:] if self.stack else (None, False)
        attributes = dict(attributes)
        classes = attributes.get("class", "").split()
        if "asebi-poem-lines" in classes:
            group = "cover"
        elif "asebi-type" in classes and "asebi-typed" not in classes:
            group = "reading"
        if tag == "template" and "data-asebi-preset" in attributes:
            preset = True
        if preset and tag == "p":
            group = "reading"
        if "asebi-quote-label" in classes:
            group = None
        self.stack.append((tag, group, preset))

    def handle_endtag(self, tag):
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_data(self, data):
        if self.stack:
            group = self.stack[-1][1]
            if group:
                self.text[group].append(data)


def chars_for(parts):
    return "".join(sorted(set("".join(parts)) - {"\t", "\n", "\r"}))


def as_woff2(font, flavor_data):
    font.flavor = "woff2"
    font.flavorData = flavor_data
    result = BytesIO()
    font.save(result)
    return result.getvalue()


def substantively_equal_head(left, right):
    # WOFF2 requires head.flags bit 11. Sfnt checkSumAdjustment is recalculated.
    def normalize(data):
        flags = int.from_bytes(data[16:18], "big") & ~(1 << 11)
        return data[:8] + data[12:16] + flags.to_bytes(2, "big") + data[18:]

    return normalize(left) == normalize(right)


def verify_full(source, web):
    if set(source.reader.keys()) != set(web.reader.keys()):
        raise RuntimeError("The full webfont changed the OTF table set")
    for tag in source.reader.keys():
        left = source.reader[tag]
        right = web.reader[tag]
        matches = substantively_equal_head(left, right) if tag == "head" else left == right
        if not matches:
            raise RuntimeError(f"The full webfont changed the {tag} table")


def subset_font(font, characters):
    options = subset.Options()
    options.layout_features = ["*"]
    options.glyph_names = True
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=characters)
    subsetter.subset(font)


def subset_metadata(filename, source_hash, characters):
    name = "Asebi" if filename.startswith("asebi-") else "Seiji"
    character_hash = sha256(characters.encode("utf-8")).hexdigest()
    return (
        f'<metadata version="1.0"><extension id="{name.lower()}-webfont">'
        f'<name>{name} webfont provenance</name>'
        '<item id="source"><name>Source OTF SHA-256</name>'
        f'<value>{source_hash}</value></item>'
        '<item id="characters"><name>Specimen character set SHA-256</name>'
        f'<value>{character_hash}</value></item>'
        f'<item id="asset"><name>Asset</name><value>{filename}</value></item>'
        '</extension></metadata>'
    ).encode("utf-8")


def verify_subset(source, web, characters):
    cmap = source.getBestCmap()
    web_cmap = web.getBestCmap()
    selectors = {}
    for table in source["cmap"].tables:
        if table.format == 14:
            selectors.update(table.uvsDict)
    web_selectors = {}
    for table in web["cmap"].tables:
        if table.format == 14:
            web_selectors.update(table.uvsDict)
    points = set(map(ord, characters))
    for point in points:
        if point in selectors:
            expected = [(base, glyph) for base, glyph in selectors[point] if base in points]
            if sorted(web_selectors.get(point, [])) != sorted(expected):
                raise RuntimeError(f"The webfont changed the UVS mappings for U+{point:04X}")
        elif point not in cmap:
            raise RuntimeError(f"The specimen uses U+{point:04X}, which the OTF does not cover")
        elif cmap[point] != web_cmap.get(point):
            raise RuntimeError(f"The webfont changed the glyph for U+{point:04X}")


def render(data, filename, characters=None):
    flavor = WOFF2FlavorData(transformedTables=set())
    with TTFont(BytesIO(data), recalcBBoxes=False, recalcTimestamp=False) as font:
        # Adding HarfBuzz for SVG shaping must not change WOFF2 serialization.
        font.cfg[USE_HARFBUZZ_REPACKER] = False
        if characters is not None:
            if not characters.strip():
                raise ValueError(f"No specimen text for {filename}")
            flavor.metaData = subset_metadata(filename, sha256(data).hexdigest(), characters)
            subset_font(font, characters)
        result = as_woff2(font, flavor)
    with TTFont(BytesIO(data)) as source, TTFont(BytesIO(result)) as web:
        if characters is None:
            verify_full(source, web)
        else:
            if web.flavorData.metaData != flavor.metaData:
                raise ValueError(f"Wrong metadata in {filename}")
            verify_subset(source, web, characters)
    return result


class SeijiText(HTMLParser):
    """Read the same passages (including ruby) that the page actually displays."""

    def __init__(self, page):
        super().__init__()
        self.stack = []
        self.presets = []
        # Retain the existing measurement and comparison glyphs.
        self.text = {"serif-regular-sample": ["走餘花"], "rounded-regular-sample": ["走"],
                     "rounded-bold-sample": ["朝あさの音おと"], "sans-bold-cover": [],
                     "sans-regular-setting": [], "sans-bold-setting": []}
        self.feed(page)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag in VOID_TAGS:
            return
        group = self.stack[-1][1] if self.stack else None
        classes = dict(attrs).get("class", "").split()
        if tag == "template" and "data-seiji-preset" in dict(attrs):
            group = "trial"
        for cls, key in (("seiji-reading-text", "rounded-regular-sample"),
                         ("seiji-gothic-bold", "sans-bold-cover"),
                         ("seiji-mincho", "serif-regular-sample"),
                         ("seiji-gothic", "sans-regular-setting"),
                         ("seiji-rounded", "rounded-regular-sample"),
                         ("seiji-setting--prose", "sans-regular-setting")):
            if cls in classes:
                group = key
        if group == "sans-regular-setting" and tag == "strong":
            group = "sans-bold-setting"
        if tag == "figcaption":
            group = None
        self.stack.append((tag, group))

    def handle_endtag(self, tag):
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_data(self, data):
        if self.stack and self.stack[-1][1] == "trial":
            self.presets.append(data)
        elif self.stack and self.stack[-1][1] and data.strip():
            self.text[self.stack[-1][1]].append(data)


class NagameText(HTMLParser):
    """Collect the fixed quotations on the introduction page, never the theme."""

    faces = ("serif-regular", "serif-bold", "sans-regular")

    def __init__(self, page):
        super().__init__()
        self.stack = []
        self.text = {key: [] for key in self.faces}
        self.feed(page)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag in VOID_TAGS:
            return
        group, switchable = self.stack[-1][1:] if self.stack else (None, False)
        if tag == "blockquote":
            group = "serif-regular"
            switchable = dict(attrs).get("id") == "washi"
        elif group and tag == "strong":
            group = "serif-bold"
        self.stack.append((tag, group, switchable))
        if group and tag == "em":
            # nagame.css draws filled sesame emphasis marks outside the HTML text.
            self.handle_data("\ufe45")

    def handle_endtag(self, tag):
        if self.stack and self.stack[-1][0] == tag:
            self.stack.pop()

    def handle_data(self, data):
        if not self.stack or not data.strip(" \t\r\n"):
            return
        _, group, switchable = self.stack[-1]
        if group:
            self.text[group].append(data)
            if switchable:
                self.text["sans-regular"].append(data)

    def characters(self, key, cmap):
        # 「和紙の美」 uses the system fallback for these two until Seiji covers them.
        # Leave any other missing character for verify_subset to report.
        text = "".join(c for c in chars_for(self.text[key]) if c not in "穢滲" or ord(c) in cmap)
        if not text.strip():
            raise ValueError(f"長雨の見本を確認してください {key}")
        # Without U+0030 Chromium shifts some glyphs in the vertical Gothic sample.
        return chars_for([text, "0"]) if key == "sans-regular" else text
