(() => {
  const controls = document.querySelector("[data-asebi-controls]");
  const loadingStatus = document.querySelector("[data-asebi-loading]");
  const fontStatus = document.querySelector("[data-asebi-font-status]");
  const retry = document.querySelector("[data-asebi-retry]");
  const resources = document.querySelector("[data-asebi-resources]").content;
  const missingGlyph = resources.querySelector(".asebi-missing-glyph");
  const select = document.getElementById("asebi-preset");
  const fallback = document.querySelector("[data-asebi-fallback]");
  const presets = new Map(Array.from(document.querySelectorAll("[data-asebi-preset]"), element => {
    const source = element.content ?? element;
    const preview = source.querySelector("p").textContent;
    return [element.dataset.asebiPreset, {
      text: preview.replace(/\n/g, "　"),
      preview,
      citation: source.querySelector("cite"),
    }];
  }));
  const input = document.getElementById("asebi-input");
  const output = document.getElementById("asebi-typed");
  const frame = document.getElementById("asebi-output-frame");
  const content = output.parentElement;
  const highlights = content.querySelector(".asebi-highlights");
  const annotations = content.querySelector(".asebi-annotations");
  const legend = document.querySelector(".asebi-legend");
  const legendItems = legend.querySelectorAll("[data-asebi-legend]");
  const citation = document.querySelector("[data-asebi-citation]");
  const featureNote = document.getElementById("asebi-feature-note");
  const size = document.getElementById("asebi-size");
  const sizeValue = document.getElementById("asebi-size-value");
  const missingStatus = document.querySelector("[data-asebi-missing]");
  const noteTypes = {
    context: {short: "登録語", name: "登録語で字形を自動切替した字"},
    ivs: {short: "VS付", name: "異体字セレクタ付きの字"},
    normal: {short: "通常", name: "通常の字形"},
  };
  let units = [];
  let coverage;
  let codepoints;
  let matchCalt;
  let loadingTrial;
  let trialLoadFailed = false;

  function showFontStatus(message, failed = false) {
    loadingStatus.hidden = !message;
    fontStatus.textContent = message;
    retry.hidden = !failed;
  }

  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("ja", {granularity: "grapheme"}) : null;

  const isVariation = point =>
    (point >= 0xFE00 && point <= 0xFE0F) || (point >= 0xE0100 && point <= 0xE01EF);
  const isIVS = point => point >= 0xE0100 && point <= 0xE01EF;

  function clusters(text) {
    if (segmenter) return Array.from(segmenter.segment(text), part => part.segment);
    const parts = [];
    for (const char of text) {
      if (parts.length && isVariation(char.codePointAt(0))) parts[parts.length - 1] += char;
      else parts.push(char);
    }
    return parts;
  }

  function canDisplay(cluster, points) {
    if (/^\s+$/u.test(cluster)) return true;
    return points.every((point, index) => isVariation(point)
      ? coverage.variations[points[index - 1]]?.[point] != null
      : codepoints.has(point));
  }

  function featureMatches(rectFor, vertical) {
    const notes = matchCalt(units, coverage.calt.lookups, rectFor, vertical);
    const byIndex = new Map(notes.map(note => [note.index, note.type]));
    const comparedBases = new Set(notes.map(({index}) => units[index].base));
    for (const [index, unit] of units.entries()) {
      if (!byIndex.has(index) && unit.plain && comparedBases.has(unit.base)) {
        notes.push({type: "normal", index});
      }
    }
    return notes.sort((a, b) => a.index - b.index);
  }

  function outline(className, left, top, width, height) {
    const element = document.createElement("span");
    element.className = className;
    element.style.left = left + "px";
    element.style.top = top + "px";
    if (width != null) element.style.width = width + "px";
    if (height != null) element.style.height = height + "px";
    return element;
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

  function noteLabel(type) {
    const caption = document.createElement("span");
    caption.className = "asebi-example-label";
    caption.dataset.label = noteTypes[type].short;
    return caption;
  }

  function drawContextUnderlines(fragment, groups, rectFor, origin, vertical) {
    for (const {first, last} of groups) {
      const start = rectFor(first);
      const end = rectFor(last);
      const left = Math.min(start.left, end.left) - origin.left;
      const top = Math.min(start.top, end.top) - origin.top;
      const right = Math.max(start.right, end.right) - origin.left;
      const bottom = Math.max(start.bottom, end.bottom) - origin.top;
      const line = vertical
        ? outline("asebi-context-underline", left - 4, top + 1, 1, bottom - top - 2)
        : outline("asebi-context-underline", left + 1, bottom + 3, right - left - 2, 1);
      line.append(noteLabel("context"));
      fragment.append(line);
    }
  }

  function renderAnnotations() {
    if (controls.hidden) return;
    const previousScroll = frame.scrollLeft;
    highlights.replaceChildren();
    annotations.replaceChildren();
    output.style.removeProperty("--asebi-annotation-line-height");
    const vertical = frame.dataset.direction === "vertical";
    const range = new Range();
    const positions = new Map();
    const rectFor = index => {
      if (!positions.has(index)) {
        const {node, start, end} = units[index];
        range.setStart(node, start);
        range.setEnd(node, end);
        positions.set(index, range.getBoundingClientRect());
      }
      return positions.get(index);
    };
    const notes = units.length ? featureMatches(rectFor, vertical) : [];
    const types = new Set(notes.map(note => note.type));
    legend.hidden = !types.size;
    for (const item of legendItems) item.hidden = !types.has(item.dataset.asebiLegend);
    featureNote.hidden = !notes.length;
    if (!notes.length) {
      frame.removeAttribute("aria-describedby");
      return;
    }

    const em = Number(size.value);
    const labelSize = Math.max(9, Math.min(em * .43, 12));
    const groups = contextGroups(notes);
    const contextIndices = new Set();
    for (const {first, last} of groups) {
      for (let index = first; index <= last; index++) contextIndices.add(index);
    }
    const shiftedIndices = new Set(notes
      .filter(({type, index}) => type !== "context" && contextIndices.has(index))
      .map(({index}) => index));
    const secondRow = shiftedIndices.size ? labelSize + 3 : 0;
    output.style.setProperty("--asebi-annotation-line-height",
      Math.max(2 * em, em + labelSize + 12 + secondRow) + "px");
    positions.clear();
    const origin = content.getBoundingClientRect();
    const markers = document.createDocumentFragment();
    const cells = document.createDocumentFragment();
    drawContextUnderlines(markers, groups, rectFor, origin, vertical);
    const counts = new Map();
    for (const {type, index} of notes) {
      const rect = rectFor(index);
      const left = rect.left - origin.left;
      const top = rect.top - origin.top;
      if (type !== "normal") {
        const cell = outline("asebi-cell-highlight", left + 1, top + 1, rect.width - 2, rect.height - 2);
        cell.dataset.feature = type;
        cell.dataset.index = units[index].offset;
        cells.append(cell);
      }
      if (type !== "context") {
        const shift = shiftedIndices.has(index) ? secondRow : 0;
        const marker = outline("asebi-example-marker",
          vertical ? left - 3 - shift : left + rect.width / 2,
          vertical ? top + rect.height / 2 : top + rect.height + 3 + shift);
        marker.dataset.feature = type;
        marker.dataset.index = units[index].offset;
        marker.append(noteLabel(type));
        markers.append(marker);
      }
      counts.set(type, (counts.get(type) || 0) + 1);
    }
    highlights.append(cells);
    annotations.append(markers);
    if (vertical) frame.scrollLeft = previousScroll;
    featureNote.textContent = Array.from(counts, ([type, count]) => noteTypes[type].name + count + "字").join("、") + "。";
    frame.setAttribute("aria-describedby", featureNote.id);
  }

  function renderInput() {
    units = [];
    const preview = presets.get(select.value)?.preview ?? input.value;
    if (!coverage) {
      output.textContent = preview;
      renderAnnotations();
      return;
    }
    const missing = new Set();
    const fragment = document.createDocumentFragment();
    let node = document.createTextNode("");
    let text = "";
    let offset = 0;
    function flush() {
      if (!text) return;
      node.data = text;
      fragment.append(node);
      node = document.createTextNode("");
      text = "";
    }
    for (const cluster of clusters(preview)) {
      const points = Array.from(cluster, char => char.codePointAt(0));
      const [base, selector] = points;
      if (!canDisplay(cluster, points)) {
        flush();
        const marker = missingGlyph.cloneNode(true);
        marker.title = "「" + cluster + "」は、見本のフォントに未収録です";
        marker.setAttribute("aria-label", marker.title);
        fragment.append(marker);
        missing.add(cluster);
        units.push({base});
        offset++;
        continue;
      }
      const plain = points.length === 1;
      const variant = points.length === 2 ? coverage.variations[base]?.[selector] : undefined;
      const glyph = variant ?? (plain ? coverage.calt.glyphs[base] : undefined);
      const start = text.length;
      text += cluster;
      units.push({
        node, start, end: text.length, offset, base, glyph, plain, ivs: variant != null && isIVS(selector),
      });
      offset += cluster.length;
    }
    flush();
    output.replaceChildren(fragment);
    renderAnnotations();
    const firstMissing = Array.from(missing).slice(0, 16);
    const message = missing.size
      ? "未収録の文字 " + firstMissing.join("・") + (missing.size > 16 ? " ほか" : "") + "。見本では □ で表示します。"
      : "";
    if (missingStatus.textContent !== message) missingStatus.textContent = message;
    missingStatus.classList.toggle("visually-hidden", !message);
  }

  function loadPreset() {
    const preset = presets.get(select.value);
    if (preset) input.value = preset.text;
    citation.replaceChildren();
    if (preset?.citation) citation.append(preset.citation.cloneNode(true));
    citation.hidden = !preset?.citation;
    renderInput();
    if (preset) frame.scrollLeft = 0;
  }

  function updateCustomText() {
    select.value = "custom";
    citation.hidden = true;
    renderInput();
  }

  select.addEventListener("change", () => {
    loadPreset();
    loadTrial();
  });
  const appearance = document.getElementById("asebi-sample-appearance");
  appearance.addEventListener("change", () => {
    frame.dataset.sampleAppearance = appearance.value;
  });
  controls.querySelectorAll('[name="asebi-direction"]').forEach(radio => {
    radio.addEventListener("change", () => {
      frame.dataset.direction = radio.value;
      renderAnnotations();
      loadTrial();
    });
  });
  function updateSize(syncNumber = true) {
    if (syncNumber && sizeValue.value !== size.value) sizeValue.value = size.value;
    const pixels = size.value + "px";
    if (controls.style.getPropertyValue("--asebi-size") === pixels) return;
    controls.style.setProperty("--asebi-size", pixels);
    size.setAttribute("aria-valuetext", size.value + "ピクセル");
    renderAnnotations();
  }

  function commitSizeNumber() {
    if (Number.isFinite(sizeValue.valueAsNumber)) size.value = sizeValue.value;
    updateSize();
    loadTrial();
  }

  window.addEventListener("resize", renderAnnotations);
  size.addEventListener("input", () => {
    updateSize();
    loadTrial();
  });
  sizeValue.addEventListener("input", () => {
    const value = sizeValue.valueAsNumber;
    if (!Number.isFinite(value) || value < Number(size.min) || value > Number(size.max)) return;
    size.value = sizeValue.value;
    updateSize(false);
    loadTrial();
  });
  sizeValue.addEventListener("change", commitSizeNumber);
  sizeValue.addEventListener("blur", commitSizeNumber);
  sizeValue.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      commitSizeNumber();
    }
  });
  input.addEventListener("input", event => {
    if (!event.isComposing) {
      updateCustomText();
      loadTrial();
    }
  });
  input.addEventListener("compositionend", () => {
    if (input.value !== presets.get(select.value)?.text) {
      updateCustomText();
      loadTrial();
    }
  });

  function loadScript(key, selector) {
    if (window[key]) return Promise.resolve(window[key]);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = resources.querySelector(selector).getAttribute("src");
      script.onload = () => {
        script.remove();
        if (window[key]) resolve(window[key]);
        else reject(new Error("Missing Asebi resource: " + key));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error("Unable to load Asebi resource: " + key));
      };
      document.head.append(script);
    });
  }

  async function loadTrial() {
    if (coverage || loadingTrial || trialLoadFailed) return;
    loadingTrial = true;
    showFontStatus("");
    const loading = setTimeout(() => showFontStatus("自由入力用のフォントを読み込み中です。"), 350);
    try {
      const url = resources.querySelector("link").getAttribute("href");
      const font = new FontFace("Asebi Trial", `url("${url}") format("woff2")`, {weight: "300"});
      const [face, data, matcher] = await Promise.allSettled([
        font.load(),
        loadScript("AsebiFontCoverage", "[data-trial-coverage]"),
        loadScript("createTrialCaltMatcher", "[data-trial-calt]"),
      ]);
      if (face.status === "rejected" || data.status === "rejected" || matcher.status === "rejected" || !data.value.calt) {
        throw new Error("Asebi trial could not load");
      }
      document.fonts.add(face.value);
      matchCalt = matcher.value(renderAnnotations);
      coverage = data.value;
      codepoints = new Set(coverage.codepoints);
      output.dataset.fullFont = "";
      renderInput();
    } catch {
      trialLoadFailed = true;
      showFontStatus("自由入力用のフォントを読み込めませんでした。", true);
    } finally {
      clearTimeout(loading);
      loadingTrial = false;
      if (coverage) showFontStatus("");
    }
  }

  frame.dataset.direction = controls.querySelector('[name="asebi-direction"]:checked').value;
  controls.hidden = false;
  fallback.hidden = true;
  loadPreset();
  updateSize();
  input.addEventListener("focus", loadTrial);
  retry.addEventListener("click", () => {
    trialLoadFailed = false;
    loadTrial();
    input.focus();
  });
  document.querySelectorAll('a[href="#try"]').forEach(link => link.addEventListener("click", loadTrial));
})();
