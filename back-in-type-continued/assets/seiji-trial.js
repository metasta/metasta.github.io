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
  var fontLoads = new Map();
  var scripts;
  var requested;
  var installed;
  var activeFaces = [];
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

  output.hidden = true;
  var lab = window.startFamilyFontLab(editor, null, presets);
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

  function loadScript(key, selector) {
    if (window[key]) return Promise.resolve(window[key]);

    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = resources.querySelector(selector).getAttribute("src");
      script.onload = function () {
        if (window[key]) resolve(window[key]);
        else reject(new Error("Missing Seiji resource: " + key));
        script.remove();
      };
      script.onerror = function () {
        script.remove();
        reject(new Error("Unable to load Seiji resource: " + key));
      };
      document.head.appendChild(script);
    });
  }

  function loadFonts(mode) {
    return fontLinks.map(function (link) {
      var path = mode === "full" ? link.getAttribute("href") : link.dataset.presetSrc;
      if (fontLoads.has(path)) return fontLoads.get(path);
      var source = new URL(path, document.baseURI);
      var face = new FontFace(link.dataset.family, 'url("' + source.href + '") format("woff2")', {
        weight: link.dataset.weight
      });
      var load = face.load().catch(function (error) {
        fontLoads.delete(path);
        throw error;
      });
      fontLoads.set(path, load);
      return load;
    });
  }

  function loadScripts() {
    if (!scripts) {
      scripts = Promise.all([
        loadScript("SeijiFontCoverage", "[data-trial-coverage]"),
        loadScript("createTrialCaltMatcher", "[data-trial-calt]"),
        loadScript("startSeijiTrialAnnotations", "[data-trial-annotations]")
      ]).catch(function (error) {
        scripts = null;
        throw error;
      });
    }
    return scripts;
  }

  function showTrial() {
    output.hidden = false;
    if (document.activeElement === retry) input.focus({preventScroll: true});
    feedback.hidden = true;
    retry.hidden = true;
  }

  async function loadTrial() {
    // Switching presets or deleting text does not require the full fonts.
    if (installed === "full") return;
    var mode = Array.from(lab.previewText).every(char => presetChars.has(char)) ? "preset" : "full";
    if (requested === mode) return;
    requested = mode;
    if (installed === mode) {
      showTrial();
      return;
    }
    output.hidden = true;
    feedback.hidden = false;
    retry.setAttribute("aria-disabled", "true");
    status.textContent = "見本を読み込み中です。";
    try {
      var [[coverage, , annotations], faces] = await Promise.all([loadScripts(), Promise.all(loadFonts(mode))]);
      // A previous request may finish after the user returned to a preset.
      if (requested !== mode || installed === mode) return;
      activeFaces.forEach(face => document.fonts.delete(face));
      activeFaces = faces;
      activeFaces.forEach(face => document.fonts.add(face));
      if (!installed) lab.setResources(coverage, annotations);
      installed = mode;
      showTrial();
    } catch {
      if (requested !== mode) return;
      status.textContent = "見本を読み込めませんでした。";
      retry.removeAttribute("aria-disabled");
      retry.hidden = false;
    }
  }

  function loadForControl(event) {
    if (!event.isComposing && event.target.matches("input, textarea, select")) loadTrial();
  }

  form.addEventListener("focusin", loadForControl);
  form.addEventListener("input", loadForControl);
  form.addEventListener("change", loadForControl);
  input.addEventListener("compositionend", loadTrial);
  retry.addEventListener("click", function () {
    if (retry.getAttribute("aria-disabled") === "true") return;
    requested = null;
    loadTrial();
  });
  document.querySelectorAll('a[href="#faces"], [data-seiji-trial-open]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) loadTrial();
    });
  });
  if (location.hash === "#font-lab") loadTrial();

}());
