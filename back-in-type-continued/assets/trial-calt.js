window.createTrialCaltMatcher = function (update) {
  "use strict";

  // Synthetic probe with different advances for the substituted glyphs.
  // Regenerate the bytes with prepare_trial_calt_probe.py.
  const fontData = "d09GMgABAAAAAAJQAA0AAAAABiwAAAH/AAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHIIeBmAAgQbKgVABNgIkAyDLEgQgBYIsB1YXJBggG0UFQI7DOEb85iAmJR7+f7///Vx7H8P9wmCYShO/iHokkTUxyIxXGqFQLX6VtuLU/TdxLl7RaDTO8wFuNNEWqf7Q6ds3N42/gV/4tQL9hSLB3vjfJiKK0Sfl7BE662SBzoabIlat2bRLo4Bb4WoPHzx9WYOEpNDZYBMsUCM0QoV5OC9wOYPv5r6vhK6y/sZZIGShUO0ALKRZwsdfIJWfThNnpbq5s6S30cM6HwslJMzIrYHKqiFy8S5ejFsQvEmApRdj2rqHHfnx/5IfOwLf05KQkTEUJXbJAkMV5qGzRpKmrdv5w/542PH/WD9Pn/rQ97U7WwQAumMGUvcAaHWPBBiPsPMHJcLDDrUww4z8Me+QmTuy18gZ+fE/t2fkVkxYvv+j8vpfz6vOJ5i08dzQ/T0W/drk/B2+3OS+ZlUvJksg6Fax/BwfKFpcyt/NWIeUn7VHgG4GG2uW5bbY7bhAoxAgkbSzu/Fy6IXFJLVeTNbHwGyRtbzSw0RZFJ2EURZYTNLdHiYb42S2gJbKcC9Wbtj4FXl528Vzh9oPl/WP5FrTnSbp9PJaaYONWtZoO+iyKy5qa9nmonMOaduh7ZgrTjvoYkXaMj2vl7t5jES2bIhkXeQooowq6nyofbae7CkHT1/ORw6eqGunnLh6KR9rW+ixdosgfvmva+c1fZl3AAAAAA==";
  const fontName = "CJK Feature Probe";
  let capabilities;
  let checking = false;

  async function checkCapabilities() {
    let face;
    let box;
    try {
      const bytes = Uint8Array.from(atob(fontData), char => char.charCodeAt(0));
      face = new FontFace(fontName, bytes.buffer);
      document.fonts.add(await face.load());

      // For the Han–kana boundary, WebKit can paint the substitution even
      // when its inline layout reports the unchanged advance. Canvas with
      // this probe gives the same result as painting the distributed fonts.
      const context = document.createElement("canvas").getContext("2d");
      const result = {kanjiKana: false, horizontal: {}, vertical: {}};
      if (context) {
        context.font = `48px "${fontName}"`;
        const width = text => context.measureText(text).width;
        result.kanjiKana = width("弁え") > width("弁") + width("え") + 1;
      }

      // For the IVS conditions, use inline layout rather than Canvas.
      box = document.createElement("div");
      box.lang = "ja";
      box.setAttribute("aria-hidden", "true");
      box.style.cssText = `position:absolute;top:0;left:0;opacity:0;pointer-events:none;white-space:nowrap;font:48px "${fontName}"`;
      document.body.append(box);
      for (const vertical of [false, true]) {
        const writingMode = vertical ? "vertical-rl" : "horizontal-tb";
        const extent = vertical ? "height" : "width";
        const rules = result[vertical ? "vertical" : "horizontal"];
        for (const sample of ["台\u{E0100}台", "芸\u{E0102}芸"]) {
          const spans = [0, 1].map(value => {
            const span = document.createElement("span");
            span.style.cssText = `display:inline-block;writing-mode:${writingMode};font-feature-settings:"calt" ${value}`;
            span.textContent = sample;
            return span;
          });
          box.replaceChildren(...spans);
          const [off, on] = spans.map(span => span.getBoundingClientRect()[extent]);
          rules[sample.codePointAt(0)] = on > off + 1;
        }
      }
      capabilities = result;
      update();
    } catch {
      // If the probe fails, the unverified rules receive no annotation.
    } finally {
      box?.remove();
      if (face) document.fonts.delete(face);
    }
  }

  function supportedRule({before, after}, units, index, vertical) {
    const {base} = units[index];
    const previous = units[index - 1];
    const kanjiKana = base === 0x5F01 && !before.length && after.length === 1 && units[index + 1]?.base === 0x3048;
    const ivsContext = (base === 0x53F0 || base === 0x82B8) && before.length === 1 && !after.length
      && previous?.ivs && previous.base === base;
    if (!kanjiKana && !ivsContext) return true;
    if (!checking) {
      checking = true;
      checkCapabilities();
    }
    if (kanjiKana) return capabilities?.kanjiKana === true;
    return capabilities?.[vertical ? "vertical" : "horizontal"][base] === true;
  }

  return function matchCalt(units, lookups, rectFor, vertical) {
    const glyphs = units.map(({glyph}) => glyph);
    const notes = units.map(({ivs}, index) => ivs ? {type: "ivs", index} : null);
    const position = vertical ? "left" : "top";

    // Replay the glyph substitutions in lookup order, limited to the same
    // rendered line or column. An earlier replacement can feed a later rule.
    for (const lookup of lookups) {
      for (let index = 0; index < glyphs.length; index++) {
        const rules = lookup[glyphs[index]];
        if (!rules) continue;
        const sameLine = other => Math.abs(rectFor(other)[position] - rectFor(index)[position]) < 1;
        const rule = rules.find(candidate =>
          candidate.before.every((glyph, step) => glyph === glyphs[index - step - 1] && sameLine(index - step - 1)) &&
          candidate.after.every((glyph, step) => glyph === glyphs[index + step + 1] && sameLine(index + step + 1)) &&
          supportedRule(candidate, units, index, vertical));
        if (!rule) continue;
        glyphs[index] = rule.replacement;
        notes[index] ||= {type: "context", index, first: index - rule.before.length, last: index + rule.after.length};
      }
    }
    return notes.filter(Boolean);
  };
};
