(function () {
  "use strict";
  var trial = document.querySelector("[data-seiji-trial]");
  if (!trial || !window.startFamilyFontLab) return;

  var editor = trial.querySelector("[data-seiji-trial-editor]");
  var form = editor.querySelector("[data-font-lab-controls]");
  var canvas = editor.querySelector("[data-font-lab-canvas]");
  var feedback = editor.querySelector("[data-seiji-trial-feedback]");
  var status = editor.querySelector("[data-seiji-trial-status]");
  var retry = editor.querySelector("[data-seiji-trial-retry]");
  var input = form.elements.namedItem("sample-text");
  var select = form.elements.namedItem("sample-preset");
  var resources = trial.querySelector("[data-seiji-trial-resources]").content;
  var fontLinks = Array.from(resources.querySelectorAll("link[data-family]"));
  var fontLoads = new Map();
  var phase = "idle";
  var presets = {};
  trial.querySelectorAll("[data-seiji-preset]").forEach(function (sample) {
    var key = sample.dataset.seijiPreset;
    presets[key] = sample.content.textContent;
    select.add(new Option(sample.dataset.title, key));
  });
  select.add(new Option("自由入力", "custom"));
  select.value = "short";

  canvas.hidden = true;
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

  function loadFonts() {
    return fontLinks.map(function (link) {
      if (fontLoads.has(link)) return fontLoads.get(link);
      var source = new URL(link.getAttribute("href"), document.baseURI);
      var face = new FontFace(link.dataset.family, 'url("' + source.href + '") format("woff2")', {
        weight: link.dataset.weight
      });
      var load = face.load().catch(function (error) {
        fontLoads.delete(link);
        throw error;
      });
      fontLoads.set(link, load);
      return load;
    });
  }

  async function loadTrial() {
    if (phase !== "idle") return;
    phase = "loading";
    retry.setAttribute("aria-disabled", "true");
    status.textContent = "見本を読み込み中です。";
    try {
      var results = await Promise.allSettled([
        loadScript("SeijiFontCoverage", "[data-trial-coverage]"),
        loadScript("createTrialCaltMatcher", "[data-trial-calt]"),
        loadScript("startSeijiTrialAnnotations", "[data-trial-annotations]")
      ].concat(loadFonts()));
      if (results.some(function (result) { return result.status === "rejected"; })) {
        throw new Error("Unable to load Seiji specimens");
      }
      results.slice(3).forEach(function (result) { document.fonts.add(result.value); });
      lab.setResources(results[0].value, results[2].value);
      phase = "ready";
      if (document.activeElement === retry) input.focus({preventScroll: true});
      feedback.hidden = true;
      canvas.hidden = false;
    } catch {
      phase = "failed";
      status.textContent = "見本を読み込めませんでした。";
      retry.removeAttribute("aria-disabled");
      retry.hidden = false;
    }
  }

  function loadForControl(event) {
    if (event.target.matches("input, select")) loadTrial();
  }

  form.addEventListener("focusin", loadForControl);
  form.addEventListener("input", loadForControl);
  form.addEventListener("change", loadForControl);
  retry.addEventListener("click", function () {
    if (phase !== "failed") return;
    phase = "idle";
    loadTrial();
  });
  document.querySelectorAll('a[href="#faces"], [data-seiji-trial-open]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) loadTrial();
    });
  });
  if (location.hash === "#font-lab") loadTrial();

}());
