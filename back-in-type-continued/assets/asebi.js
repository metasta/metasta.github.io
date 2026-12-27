(() => {
  if (!window.createTrialInput) return;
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
  const loader = window.createTrialLoader(resources);
  const presetChars = new Set(Array.from(presets.values(), preset => preset.preview).join(""));
  const readingFaces = () => Array.from(document.fonts).filter(face =>
    face.family.replace(/["']/g, "") === "Asebi Reading");
  const readingFace = () => readingFaces().find(face => face.status === "loaded");
  let fullInstalled = false;
  let requested;
  let timer;

  const readPreview = window.createTrialInput(input, () => {
    select.value = "custom";
    citation.hidden = true;
    updatePreview();
    loadTrial();
  });
  let preview;
  let rendered;

  const isVariation = point =>
    (point >= 0xFE00 && point <= 0xFE0F) || (point >= 0xE0100 && point <= 0xE01EF);
  const isIVS = point => point >= 0xE0100 && point <= 0xE01EF;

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

  function updatePreview() {
    const next = readPreview(presets.get(select.value)?.preview ?? input.value);
    if (preview?.text !== next.text) preview = next;
  }

  function renderInput() {
    rendered = preview;
    units = [];
    if (!coverage) {
      output.textContent = preview.text;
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
    for (const cluster of preview.parts) {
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
    updatePreview();
    if (preset) frame.scrollLeft = 0;
  }

  select.addEventListener("change", () => {
    loadPreset();
    loadTrial();
  });
  const appearance = document.getElementById("asebi-sample-appearance");
  appearance.addEventListener("change", () => {
    frame.dataset.sampleAppearance = appearance.value;
    loadTrial();
  });
  controls.querySelectorAll('[name="asebi-direction"]').forEach(radio => {
    radio.addEventListener("change", () => {
      frame.dataset.direction = radio.value;
      renderAnnotations();
      loadTrial();
    });
  });
  function updateSize() {
    const pixels = size.value + "px";
    if (controls.style.getPropertyValue("--asebi-size") === pixels) return;
    controls.style.setProperty("--asebi-size", pixels);
    size.setAttribute("aria-valuetext", size.value + "ピクセル");
    renderAnnotations();
  }

  window.addEventListener("resize", renderAnnotations);
  window.bindTrialSize(size, sizeValue, () => {
    updateSize();
    loadTrial();
  });

  function showPreview() {
    clearTimeout(timer);
    loadingStatus.hidden = true;
    content.style.visibility = "";
    content.hidden = false;
    frame.removeAttribute("aria-busy");
    renderInput();
  }

  // The small reading face already contains every preset, including VS.
  // Never show text outside that subset until the full face is installed.
  async function loadTrial() {
    const preset = !fullInstalled && Array.from(preview.text).every(char => presetChars.has(char));
    const mode = preset ? "preset" : "full";
    if (requested?.mode === mode) {
      if (!content.hidden && rendered !== preview) renderInput();
      return;
    }
    document.fonts.removeEventListener("loadingdone", revealReading);
    const task = {mode};
    requested = task;
    clearTimeout(timer);
    const reading = preset && readingFace();
    if (coverage && (reading || fullInstalled)) {
      showPreview();
      return;
    }
    content.style.visibility = "";
    content.hidden = !reading;
    if (reading) renderInput();
    else {
      units = [];
      renderAnnotations();
      frame.scrollLeft = 0;
    }
    frame.setAttribute("aria-busy", "true");
    loadingStatus.hidden = true;
    if (!reading) timer = setTimeout(() => {
      fontStatus.textContent = "見本を読み込み中です。";
      loadingStatus.hidden = false;
      retry.hidden = true;
    }, 450);

    try {
      const link = resources.querySelector("link");
      const pending = preset && !reading && readingFaces().find(face => face.status === "loading" || face.status === "unloaded");
      const full = () => loader.font(link.getAttribute("href"), "Asebi Trial", "300");
      const [face, data, matcher] = await Promise.all([
        reading || (pending ? pending.load().catch(full) : full()),
        loader.script("AsebiFontCoverage", "[data-trial-coverage]"),
        loader.script("createTrialCaltMatcher", "[data-trial-calt]"),
      ]);
      if (requested !== task) return;
      if (!coverage) {
        if (!data.calt) throw new Error("Missing Asebi trial coverage");
        matchCalt = matcher(renderAnnotations);
        codepoints = new Set(data.codepoints);
        coverage = data;
      }
      if (face !== reading && face !== pending) {
        document.fonts.add(face);
        fullInstalled = true;
        output.dataset.fullFont = "";
      }
      showPreview();
    } catch {
      if (requested !== task) return;
      clearTimeout(timer);
      frame.removeAttribute("aria-busy");
      content.hidden = true;
      fontStatus.textContent = "見本を読み込めませんでした。";
      retry.hidden = false;
      loadingStatus.hidden = false;
    }
  }

  const sample = window.trialTransfer.take();
  if (sample) {
    select.value = "custom";
    input.value = sample.text;
    if (sample.direction === "vertical") {
      controls.querySelector('[name="asebi-direction"][value="vertical"]').checked = true;
    }
    if (["page", "light", "dark"].includes(sample.appearance)) {
      appearance.value = sample.appearance;
      frame.dataset.sampleAppearance = appearance.value;
    }
    size.value = sample.size;
  }
  frame.dataset.direction = controls.querySelector('[name="asebi-direction"]:checked').value;
  controls.hidden = false;
  fallback.hidden = true;
  loadPreset();
  // Keep the initial sample in place while its CSS face is in flight.
  if (sample) loadTrial();
  else renderInput();
  function revealReading() {
    if (requested || !readingFace()) return;
    document.fonts.removeEventListener("loadingdone", revealReading);
    showPreview();
  }
  if (!sample && !readingFace()) {
    content.style.visibility = "hidden";
    document.fonts.addEventListener("loadingdone", revealReading);
    document.fonts.ready.then(revealReading);
    timer = setTimeout(() => {
      if (readingFace()) revealReading();
      else {
        content.hidden = true;
        fontStatus.textContent = "入力欄や設定を選ぶと、見本を読み込みます。";
        loadingStatus.hidden = false;
      }
    }, 1600);
  }
  sizeValue.value = size.value;
  updateSize();
  controls.addEventListener("focusin", event => {
    if (event.target !== retry) loadTrial();
  });
  retry.addEventListener("click", () => {
    requested = null;
    input.focus({preventScroll: true});
    loadTrial();
  });
  document.querySelectorAll('a[href="#try"]').forEach(link => link.addEventListener("click", loadTrial));
})();
