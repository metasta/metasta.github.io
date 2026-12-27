(function () {
  "use strict";
  var trial = document.querySelector("[data-seiji-trial]");
  if (!trial || !window.startFamilyFontLab) return;

  var editor = trial.querySelector("[data-seiji-trial-editor]");
  var form = editor.querySelector("[data-font-lab-controls]");
  var output = editor.querySelector("[data-seiji-trial-output]");
  var feedback = editor.querySelector("[data-seiji-trial-feedback]");
  var status = editor.querySelector("[data-seiji-trial-status]");
  var retry = editor.querySelector("[data-seiji-trial-retry]");
  var input = form.elements.namedItem("sample-text");
  var select = form.elements.namedItem("sample-preset");
  var resources = trial.querySelector("[data-seiji-trial-resources]").content;
  var fontLinks = Array.from(resources.querySelectorAll("link[data-family]"));
  const loader = window.createTrialLoader(resources);
  const samples = fontLinks.map(link => {
    const name = link.dataset.family.split(" ").pop().toLowerCase();
    const key = name + (link.dataset.weight === "700" ? "-bold" : "-regular");
    const card = output.querySelector(`[data-font-file="${key}"]`);
    const note = document.createElement("span");
    note.className = "trial-card-status";
    card.querySelector(".sample-viewport").append(note);
    return {link, card, note};
  });
  let current;
  let initialized = false;
  let timer;
  var presetChars = new Set();
  var presets = {};
  trial.querySelectorAll("[data-seiji-preset]").forEach(function (sample) {
    var key = sample.dataset.seijiPreset;
    presets[key] = sample.content.textContent;
    for (var char of presets[key]) presetChars.add(char);
    select.add(new Option(sample.dataset.title, key));
  });
  select.add(new Option("自由入力", "custom"));
  select.value = "short";

  // Only request the other font's inventory when the preview has missing characters.
  const suggestion = editor.querySelector("[data-asebi-suggestion]");
  const message = suggestion.querySelector('[role="status"]');
  const transfer = suggestion.querySelector("button");
  const manual = suggestion.querySelector("[data-manual-copy]");
  const destination = manual.querySelector("a");
  let asebi;
  let latestMissing;
  async function suggestAsebi(missing, supported) {
    latestMissing = missing;
    suggestion.hidden = true;
    if (!missing.length) return;
    if (!asebi) {
      try {
        const data = await loader.script("AsebiFontCoverage", "[data-asebi-coverage]");
        if (missing !== latestMissing) return;
        asebi = {codepoints: new Set(data.codepoints), variations: data.variations};
      } catch {
        return; // The Seiji preview works independently of this suggestion.
      }
    }
    const matches = missing.filter(part => supported(part, asebi));
    if (!matches.length) return;
    const list = matches.slice(0, 8).map(part => "「" + part + "」").join("");
    const text = list + (matches.length > 8 ? "など" : "") + "は馬酔木明朝で表示できます。";
    suggestion.hidden = false;
    if (message.textContent !== text) message.textContent = text;
  }

  transfer.addEventListener("click", () => {
    const trial = {
      text: input.value,
      direction: form.elements.namedItem("sample-direction").value,
      appearance: form.elements.namedItem("sample-appearance").value,
      size: form.elements.namedItem("sample-size-range").value
    };
    if (window.trialTransfer.save(trial)) {
      location.assign(destination.href);
    } else {
      transfer.hidden = true;
      manual.hidden = false;
      destination.focus();
    }
  });

  var lab = window.startFamilyFontLab(editor, null, presets, null, suggestAsebi);
  if (!lab) return;
  document.documentElement.dataset.fontsActive = "true";
  editor.hidden = false;

  // The cover leads straight to the controls on phones. The contents link
  // still opens the full section, including its heading and introduction.
  var shortcut = document.querySelector("[data-seiji-trial-open]");
  function fitGrid() {
    var inset = parseFloat(getComputedStyle(form).getPropertyValue("--compact-inset"));
    if (shortcut) shortcut.hash = inset ? "font-lab" : "faces";
    // Allow for the outer frame, the divider and six full-width characters.
    var column = Math.floor((form.clientWidth - 2) / 2) - 1;
    lab.setCompactSize(inset ? Math.min(24, Math.floor((column - 2 * inset) / 6)) : 0);
  }
  fitGrid();
  if (window.ResizeObserver) new ResizeObserver(fitGrid).observe(form);

  function refresh() {
    const failed = samples.filter(sample => sample.error);
    const canRender = current.initial || initialized;
    const busy = !canRender || samples.some(sample => !sample.ready && !sample.error);
    const error = current.error || failed.length > 0;
    // One shared notice while no face can be shown. Keep the grid in
    // place on fast switches between sample and full fonts.
    const visible = (canRender && samples.some(sample => sample.ready))
      || (!output.hidden && !current.delayed && !error);
    output.hidden = !visible;
    feedback.hidden = visible && !error;
    retry.hidden = !error;
    const message = current.error || failed.length === samples.length
      ? "見本を読み込めませんでした。"
      : error ? "一部の書体を読み込めませんでした。"
      : current.delayed && busy ? "見本を読み込み中です。" : "";
    if (status.textContent !== message) status.textContent = message;
    for (const {card, note, ready: loaded, error} of samples) {
      const ready = canRender && loaded;
      card.toggleAttribute("data-waiting", !ready);
      if (!ready && !error) card.setAttribute("aria-busy", "true");
      else card.removeAttribute("aria-busy");
      const label = ready ? "" : error ? "読み込み失敗" : current.delayed ? "読み込み中" : "";
      if (note.textContent !== label) note.textContent = label;
    }
    if (initialized) lab.updateAnnotations();
    if (current.error || !busy) clearTimeout(timer);
  }

  async function install(sample, task) {
    const {link} = sample;
    const path = task.full ? link.getAttribute("href") : link.dataset.presetSrc;
    try {
      const face = await loader.font(path, link.dataset.family, link.dataset.weight);
      if (current !== task) return;
      if (sample.face) document.fonts.delete(sample.face);
      document.fonts.add(face);
      sample.face = face;
      sample.full = task.full;
      sample.ready = true;
    } catch {
      if (current !== task) return;
      sample.error = true;
    }
    refresh();
  }

  async function loadTrial() {
    // Keep usable faces on screen, including full faces on a return to presets.
    const full = Array.from(lab.previewText).some(char => !presetChars.has(char));
    const initial = select.value === "short";
    if (current?.full === full && (initialized || current.initial === initial)) return;
    const task = {full, initial};
    current = task;
    clearTimeout(timer);
    timer = setTimeout(() => {
      task.delayed = true;
      refresh();
    }, 450);
    for (const sample of samples) {
      sample.error = false;
      sample.ready = Boolean(sample.face && (!full || sample.full));
      if (!sample.ready) install(sample, task);
    }
    refresh();
    if (initial || initialized) return;
    try {
      const [coverage, , annotations] = await Promise.all([
        loader.script("SeijiFontCoverage", "[data-trial-coverage]"),
        loader.script("createTrialCaltMatcher", "[data-trial-calt]"),
        loader.script("startSeijiTrialAnnotations", "[data-trial-annotations]")
      ]);
      if (current !== task) return;
      lab.setResources(coverage, annotations);
      initialized = true;
    } catch {
      if (current !== task) return;
      task.error = true;
    }
    refresh();
  }

  function loadForControl(event) {
    if (!event.isComposing && event.target.matches("input, textarea, select")) loadTrial();
  }

  input.addEventListener("input", loadForControl);
  form.addEventListener("change", loadForControl);
  input.addEventListener("compositionend", loadTrial);
  retry.addEventListener("click", function () {
    input.focus({preventScroll: true});
    current = null;
    loadTrial();
  });
  // On Back the browser may restore form values after pageshow.
  window.addEventListener("pageshow", event => {
    if (event.persisted || performance.getEntriesByType("navigation")[0]?.type !== "back_forward") return;
    requestAnimationFrame(() => {
      if (select.value !== "custom") return;
      input.dispatchEvent(new Event("input", {bubbles: true}));
      form.elements.namedItem("sample-size-range").dispatchEvent(new Event("input"));
      form.dispatchEvent(new Event("change"));
    });
  });
  // Start the six small subsets without waiting for a click or focus.
  loadTrial();
}());
