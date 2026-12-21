window.startSeijiTrialAnnotations = function (root, canvas, cards, manifest) {
  "use strict";

  const legend = root.querySelector("[data-trial-legend]");
  const legendItems = legend.querySelectorAll("[data-trial-note]");
  const labels = {normal: "通常", ivs: "VS付", context: "登録語"};
  const noteNames = {normal: "通常の字形", ivs: "異体字セレクタ付きの字", context: "自動切替の対象字"};
  const states = new Map();
  const range = new Range();
  let pending = 0;
  const matchCalt = window.createTrialCaltMatcher(update);

  for (const card of cards) {
    const text = card.querySelector(".sample-text");
    const viewport = text.parentElement;
    const content = document.createElement("div");
    content.className = "seiji-trial-content";
    const highlights = document.createElement("span");
    highlights.className = "seiji-trial-highlights";
    highlights.setAttribute("aria-hidden", "true");
    const annotations = highlights.cloneNode();
    annotations.className = "seiji-trial-annotations";
    const description = document.createElement("p");
    description.className = "visually-hidden";
    description.id = "seiji-trial-notes-" + card.dataset.fontFile;
    description.hidden = true;
    viewport.append(content, description);
    content.append(highlights, text, annotations);
    states.set(card, {viewport, content, highlights, annotations, description, runs: []});
  }

  function setRuns(card, runs) {
    const {variations, calt} = manifest[card.dataset.fontFile];
    states.get(card).runs = runs.map(({node, parts}) => {
      let start = 0;
      const units = parts.map(part => {
        const [base, selector, ...rest] = Array.from(part, char => char.codePointAt(0));
        const plain = selector === undefined;
        const variant = rest.length ? undefined : variations[base]?.[selector];
        const ivs = variant != null && selector >= 0xE0100 && selector <= 0xE01EF;
        const end = start + part.length;
        const unit = {start, end, base, plain, ivs, glyph: plain ? calt.glyphs[base] : variant};
        start = end;
        return unit;
      });
      return {node, units, lookups: calt.lookups};
    });
  }

  function mark(className, left, top, width, height) {
    const element = document.createElement("span");
    element.className = className;
    element.style.left = left + "px";
    element.style.top = top + "px";
    if (width != null) element.style.width = width + "px";
    if (height != null) element.style.height = height + "px";
    return element;
  }

  function addLabel(container, type) {
    const label = document.createElement("span");
    label.className = "seiji-trial-note-label";
    label.textContent = labels[type];
    container.dataset.feature = type;
    container.append(label);
  }

  function contextGroups(notes) {
    const groups = [];
    for (const {first, last} of notes.filter(note => note.type === "context").sort((a, b) => a.first - b.first)) {
      const previous = groups.at(-1);
      if (previous && first <= previous.last) previous.last = Math.max(previous.last, last);
      else groups.push({first, last});
    }
    return groups;
  }

  function render() {
    pending = 0;
    const vertical = canvas.dataset.direction === "vertical";
    const types = new Set();
    for (const [card, {viewport, content, highlights, annotations, description, runs}] of states) {
      const positions = new Map();
      const rectFor = (run, index) => {
        const unit = run.units[index];
        if (!positions.has(unit)) {
          range.setStart(run.node, unit.start);
          range.setEnd(run.node, unit.end);
          positions.set(unit, range.getBoundingClientRect());
        }
        return positions.get(unit);
      };
      const matches = card.hasAttribute("data-waiting") ? [] : runs.map(run => matchCalt(run.units, run.lookups, index => rectFor(run, index), vertical));
      const matchedBases = new Set(matches.flatMap((notes, i) => notes.map(note => runs[i].units[note.index].base)));
      const matchesAny = matchedBases.size > 0;
      const layoutChanged = card.hasAttribute("data-trial-noted") !== matchesAny;
      card.toggleAttribute("data-trial-noted", matchesAny);
      if (layoutChanged) positions.clear();
      const cells = document.createDocumentFragment();
      const marks = document.createDocumentFragment();
      const counts = new Map();
      const origin = content.getBoundingClientRect();

      if (matchesAny) for (const [runIndex, run] of runs.entries()) {
        const notes = matches[runIndex];
        const byIndex = new Map(notes.map(note => [note.index, note.type]));
        const groups = contextGroups(notes);
        for (const {first, last} of groups) {
          const start = rectFor(run, first);
          const end = rectFor(run, last);
          const left = Math.min(start.left, end.left) - origin.left;
          const top = Math.min(start.top, end.top) - origin.top;
          const right = Math.max(start.right, end.right) - origin.left;
          const bottom = Math.max(start.bottom, end.bottom) - origin.top;
          const line = vertical
            ? mark("seiji-trial-underline", left - 3, top + 1, 1, bottom - top - 2)
            : mark("seiji-trial-underline", left + 1, bottom + 2, right - left - 2, 1);
          addLabel(line, "context");
          marks.append(line);
        }
        for (const [index, unit] of run.units.entries()) {
          const type = byIndex.get(index) || (unit.plain && matchedBases.has(unit.base) ? "normal" : null);
          if (!type) continue;
          types.add(type);
          counts.set(type, (counts.get(type) || 0) + 1);
          const rect = rectFor(run, index);
          const left = rect.left - origin.left;
          const top = rect.top - origin.top;
          if (type !== "normal") {
            const cell = mark("seiji-trial-highlight", left + 1, top + 1, rect.width - 2, rect.height - 2);
            cell.dataset.feature = type;
            cells.append(cell);
          }
          if (type !== "context") {
            const sharesLine = groups.some(({first, last}) => index >= first && index <= last);
            const shift = sharesLine ? 14 : 0;
            const marker = mark("seiji-trial-note",
              vertical ? left - 2 - shift : left + rect.width / 2,
              vertical ? top + rect.height / 2 : top + rect.height + 2 + shift);
            addLabel(marker, type);
            marks.append(marker);
          }
        }
      }
      highlights.replaceChildren(cells);
      annotations.replaceChildren(marks);
      description.hidden = !matchesAny;
      if (matchesAny) {
        const summary = [...counts].map(([type, count]) => noteNames[type] + "「" + labels[type] + "」" + count + "字").join("、") + "。";
        if (description.textContent !== summary) description.textContent = summary;
        viewport.setAttribute("aria-describedby", description.id);
      } else {
        viewport.removeAttribute("aria-describedby");
      }
    }
    legend.hidden = !types.size;
    for (const item of legendItems) item.hidden = !types.has(item.dataset.trialNote);
  }

  function update() {
    if (!pending) pending = requestAnimationFrame(render);
  }

  if (window.ResizeObserver) new ResizeObserver(update).observe(canvas);
  window.addEventListener("resize", update, {passive: true});
  return {setRuns, update};
};
