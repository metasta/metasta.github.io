"""Read the trial renderer's GSUB and cmap data from the release fonts."""
from collections import defaultdict
from itertools import product


def chain_rules(table, glyph_order):
    if table.Format == 1:
        for glyph, rule_set in zip(table.Coverage.glyphs, table.ChainSubRuleSet):
            for rule in rule_set.ChainSubRule:
                yield glyph, rule, rule.Backtrack, rule.LookAhead
        return

    if table.Format != 2:
        raise ValueError("Unsupported calt chain format")

    def members(class_def):
        classes = defaultdict(list)
        for glyph in glyph_order:
            classes[class_def.classDefs.get(glyph, 0)].append(glyph)
        return classes

    backtrack = members(table.BacktrackClassDef)
    look_ahead = members(table.LookAheadClassDef)
    for glyph in table.Coverage.glyphs:
        target_class = table.InputClassDef.classDefs.get(glyph, 0)
        rule_set = table.ChainSubClassSet[target_class]
        if rule_set is None:
            continue
        for rule in rule_set.ChainSubClassRule:
            before_count = len(rule.Backtrack)
            choices = [backtrack[number] for number in rule.Backtrack]
            choices.extend(look_ahead[number] for number in rule.LookAhead)
            for context in product(*choices):
                yield glyph, rule, context[:before_count], context[before_count:]


def get_calt(font, cmap):
    gsub = font["GSUB"].table
    lookups = gsub.LookupList.Lookup
    feature = next(record.Feature for record in gsub.FeatureList.FeatureRecord
                   if record.FeatureTag == "calt")
    needed = set()

    def subtable(index, kind):
        lookup = lookups[index]
        if lookup.LookupFlag or len(lookup.SubTable) != 1:
            raise ValueError("Unsupported calt lookup")
        table, = lookup.SubTable
        if lookup.LookupType == 7:
            if table.ExtensionLookupType != kind:
                raise ValueError("Unsupported calt extension")
            return table.ExtSubTable
        if lookup.LookupType != kind:
            raise ValueError("Unsupported substitution")
        return table

    def glyph_ids(glyphs):
        needed.update(glyphs)
        return [font.getGlyphID(glyph) for glyph in glyphs]

    groups = []
    for index in feature.LookupListIndex:
        table = subtable(index, 6)
        rules = {}
        for glyph, rule, before, after in chain_rules(table, font.getGlyphOrder()):
            substitution, = rule.SubstLookupRecord
            if substitution.SequenceIndex or rule.Input:
                raise ValueError("Unsupported calt input")
            replacement = subtable(substitution.LookupListIndex, 1).mapping[glyph]
            rules.setdefault(glyph_ids([glyph])[0], []).append({
                "before": glyph_ids(before),
                "after": glyph_ids(after),
                "replacement": glyph_ids([replacement])[0],
            })
        groups.append(rules)
    return {
        "glyphs": {point: font.getGlyphID(glyph) for point, glyph in cmap.items() if glyph in needed},
        "lookups": groups,
    }


def coverage(font, *, asebi=False):
    cmap = {point: glyph for table in font["cmap"].tables if table.isUnicode() and table.format != 14
            for point, glyph in table.cmap.items()}
    cmap.update(font.getBestCmap())
    if asebi:
        cmap = font.getBestCmap()
    variations = {}
    for table in font["cmap"].tables:
        if table.format == 14:
            for selector, mappings in table.uvsDict.items():
                for base, glyph in mappings:
                    variations.setdefault(base, {})[selector] = font.getGlyphID(glyph or cmap[base])
    return {"codepoints": sorted(cmap), "variations": variations, "calt": get_calt(font, cmap)}
