window.startFamilyFontLab = function (root, manifest, presets, startAnnotations) {
  "use strict";
  var form = root.querySelector("[data-font-lab-controls]");
  var canvas = root.querySelector("[data-font-lab-canvas]");
  if (!form || !canvas) return;
  var status = root.querySelector("#coverage-status");
  if (!manifest && !root.matches?.("[data-seiji-trial-editor]")) {
    form.hidden = true;
    status.textContent = "収録情報を読み込めないため、固定の短文見本を表示しています。";
    status.classList.remove("visually-hidden");
    return;
  }
  var text = form.elements.namedItem("sample-text");
  presets = presets || {short: text.defaultValue};
  var preset = form.elements.namedItem("sample-preset");
  var credits = Array.from(root.querySelectorAll("[data-font-lab-credit]"));
  var slider = form.elements.namedItem("sample-size-range");
  var number = form.elements.namedItem("sample-size");
  var segmenter = window.Intl && Intl.Segmenter ? new Intl.Segmenter("ja", {granularity: "grapheme"}) : null;
  var cards = Array.from(canvas.querySelectorAll("[data-sample-card]"));
  var annotations;
  var tables;
  var composing = false;
  var manualSize = false;
  var compactSize = 0;
  function selectText() {
    // Keep the two groups of examples separate in the single-line editor.
    if (presets[preset.value]) {
      text.value = presets[preset.value].replace(/\n/g, preset.value === "forms" ? "　" : "");
    }
  }
  function setResources(coverage, createAnnotations) {
    tables = {};
    Object.keys(coverage).forEach(function (key) {
      tables[key] = {codepoints: new Set(coverage[key].codepoints), variations: coverage[key].variations};
    });
    if (createAnnotations) annotations = createAnnotations(root, canvas, cards, coverage);
    renderText();
  }
  function clusters(value) {
    if (segmenter) return Array.from(segmenter.segment(value), function (part) { return part.segment; });
    return Array.from(value).reduce(function (parts, char) {
      var cp = char.codePointAt(0);
      if (((cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0xE0100 && cp <= 0xE01EF)) && parts.length) parts[parts.length - 1] += char;
      else parts.push(char);
      return parts;
    }, []);
  }
  function supported(cluster, table) {
    if (/^[\s]+$/.test(cluster)) return true;
    var cps = Array.from(cluster, function (char) { return char.codePointAt(0); });
    return cps.every(function (cp, index) {
      if ((cp >= 0xFE00 && cp <= 0xFE0F) || (cp >= 0xE0100 && cp <= 0xE01EF)) {
        var selectors = table.variations[cps[index - 1]];
        return Array.isArray(selectors) ? selectors.includes(cp) : selectors?.[cp] != null;
      }
      return table.codepoints.has(cp);
    });
  }
  function renderText() {
    if (composing) return;
    var normalized = text.value.replace(/[\r\n\u2028\u2029]+/g, " ");
    if (text.value !== normalized) text.value = normalized;
    credits.forEach(function (credit) {
      credit.hidden = !tables || credit.dataset.fontLabCredit !== preset.value;
    });
    if (!tables) return;
    canvas.dataset.preset = preset.value;
    var parts = clusters(presets[preset.value] || text.value);
    var allMissing = new Set();
    cards.forEach(function (card) {
      var paragraph = card.querySelector(".sample-text");
      var table = tables[card.dataset.fontFile];
      var fragment = document.createDocumentFragment();
      var buffer = "";
      var runs = [];
      var run = [];
      function flush() {
        if (!buffer) return;
        var node = document.createTextNode(buffer);
        fragment.appendChild(node);
        if (annotations) runs.push({node: node, parts: run});
        buffer = "";
        run = [];
      }
      parts.forEach(function (part) {
        if (part === "\n") {
          flush();
          fragment.appendChild(document.createElement("br"));
        } else if (supported(part, table)) {
          buffer += part;
          if (annotations) run.push(part);
        }
        else {
          flush();
          var marker = document.createElement("span");
          marker.className = "missing-glyph";
          marker.setAttribute("role", "img");
          // The full-width space supplies this face's native text baseline.
          // Keep the square independent of it, centered in the same 1em cell.
          marker.innerHTML = '<span aria-hidden="true">\u3000</span><svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><rect x="10" y="10" width="80" height="80" stroke="currentColor" stroke-width="1" stroke-dasharray="1 2" vector-effect="non-scaling-stroke"/><rect x="29" y="29" width="42" height="42" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>';
          marker.title = "「" + part + "」は、見本のフォントに未収録です";
          marker.setAttribute("aria-label", marker.title);
          fragment.appendChild(marker);
          allMissing.add(part);
        }
      });
      flush();
      paragraph.replaceChildren(fragment);
      if (annotations) annotations.setRuns(card, runs);
    });
    var missing = Array.from(allMissing);
    var message = !text.value.trim() ? "見本の文を入力してください。" : missing.length ? "未収録の文字 " + missing.slice(0, 16).join("・") + (missing.length > 16 ? " ほか" : "") + "。見本では □ で表示します。" : "入力した文字は、どの書体・太さでも表示できます。";
    if (status.textContent !== message) status.textContent = message;
    status.classList.toggle("visually-hidden", !missing.length);
    if (annotations) annotations.update();
  }
  function setSize(value, editingNumber) {
    var size = Math.min(96, Math.max(16, Math.round(Number(value) || compactSize || slider.defaultValue)));
    slider.value = String(size);
    if (!editingNumber) number.value = String(size);
    slider.setAttribute("aria-valuetext", size + "ピクセル");
    canvas.style.setProperty("--sample-size", size + "px");
    canvas.toggleAttribute("data-fit-lines", size <= compactSize);
    if (annotations) annotations.update();
  }
  function setCompactSize(size) {
    if (compactSize === size) return;
    compactSize = size;
    setSize(manualSize ? slider.value : compactSize || slider.defaultValue, manualSize);
  }
  function setLayout() {
    var vertical = form.elements.namedItem("sample-direction").value === "vertical";
    var layout = form.elements.namedItem("sample-layout").value;
    var strip = vertical && layout === "list";
    canvas.dataset.layout = layout;
    canvas.dataset.direction = vertical ? "vertical" : "horizontal";
    canvas.dataset.sampleAppearance = form.elements.namedItem("sample-appearance").value;
    canvas.tabIndex = strip ? 0 : -1;
    canvas.setAttribute("role", strip ? "region" : "group");
    cards.forEach(function (card) {
      card.querySelector(".sample-viewport").tabIndex = vertical && !strip ? 0 : -1;
    });
    if (annotations) annotations.update();
  }
  preset.addEventListener("change", function () {
    selectText();
    renderText();
  });
  text.addEventListener("compositionstart", function () { composing = true; });
  text.addEventListener("input", function (event) {
    preset.value = "custom";
    if (!event.isComposing) renderText();
  });
  text.addEventListener("compositionend", function () { composing = false; renderText(); });
  slider.addEventListener("input", function () { manualSize = true; setSize(slider.value); });
  number.addEventListener("input", function () {
    manualSize = true;
    var value = Number(number.value);
    if (number.value && value > 96) { setSize(value); return; }
    if (value >= 16) setSize(value, true);
  });
  number.addEventListener("change", function () { setSize(number.value); });
  number.addEventListener("blur", function () { setSize(number.value); });
  form.addEventListener("change", setLayout);
  form.addEventListener("submit", function (event) { event.preventDefault(); });
  form.addEventListener("reset", function (event) {
    event.preventDefault();
    preset.value = "short";
    selectText();
    form.elements.namedItem("sample-layout").value = "grid";
    form.elements.namedItem("sample-direction").value = "horizontal";
    form.elements.namedItem("sample-appearance").value = "page";
    manualSize = false;
    setSize(compactSize || slider.defaultValue);
    setLayout();
    renderText();
  });
  selectText();
  setSize(slider.value);
  setLayout();
  form.hidden = false;
  if (manifest) setResources(manifest, startAnnotations);
  return {setResources: setResources, setCompactSize: setCompactSize};
};

if (!document.querySelector("[data-seiji-trial]")) {
  window.startFamilyFontLab(document, window.FamilyFontCoverage);
}
