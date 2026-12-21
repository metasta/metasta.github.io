// Observe the small CSS fonts without starting the on-demand trial downloads.
(() => {
  if (!document.fonts) return;

  const groups = [];
  const delayed = new WeakSet();
  const pending = new Set();
  const errors = new Map();
  const originals = new Map();
  const familyName = name => name.replace(/["']/g, "");
  const weightOf = value => value === "bold" ? 700 : Number(value) || 400;
  function face(name, weight = 400) {
    return familyName(name) + "/" + weightOf(weight);
  }

  function watch(selector, ...fonts) {
    const container = document.querySelector(selector);
    if (container) groups.push({container, fonts, cover: container.querySelector(".cover-motion-specimen")});
  }

  const mincho = face("Seiji Sample Mincho Regular");
  const gothic = face("Seiji Setting Gothic");
  const rounded = face("Seiji Sample Rounded");
  const reading = face("Asebi Reading", 300);
  watch(".seiji-reading", rounded);
  watch(".seiji-cover-figure", face("Seiji Cover Gothic", 700), mincho);
  watch("#tsukimiso", gothic, face("Seiji Setting Gothic", 700));
  watch(".seiji-forms", mincho, gothic, rounded);
  watch(".asebi-poem", face("Asebi Cover", 300));
  watch(".asebi-reading", reading);
  watch("#technical .font-intro-lead", reading);
  const sample = document.body.dataset.product === "asebi" ? reading : mincho;
  watch(".font-trial-example", sample);
  watch(".font-features", sample);

  const washi = document.getElementById("washi");
  if (washi) {
    const regular = face("Nagame Mincho");
    const sans = face("Nagame Gothic");
    watch(".examples", regular);
    watch(".night-example", regular, face("Nagame Mincho", 700));
    watch(".trial", regular, sans);
    new MutationObserver(update).observe(washi, {attributes: true, attributeFilter: ["data-face", "data-revealing"]});
  }

  // Resolve the release-specific URL from the deployed stylesheet, not a second manifest.
  function sourceFor(font) {
    for (const sheet of document.styleSheets) {
      const inline = sheet.ownerNode?.id === "cover-font";
      if (!inline && (!sheet.href || new URL(sheet.href).origin !== location.origin)) continue;
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const rule of rules) {
        if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
        const style = rule.style;
        if (familyName(style.fontFamily) !== familyName(font.family) ||
            weightOf(style.fontWeight) !== weightOf(font.weight)) continue;
        // Retry the external WOFF2, never append a query to a data URL.
        const sources = style.getPropertyValue("src").matchAll(/url\(["']?([^"')]+)["']?\)/g);
        for (const [, src] of sources) {
          if (!src.startsWith("data:")) return new URL(src, inline ? document.baseURI : sheet.href);
        }
      }
    }
  }

  async function retry(font) {
    const key = face(font.family, font.weight);
    if (pending.has(key)) return;
    pending.add(key);
    update();
    try {
      const url = sourceFor(font);
      if (!url) throw new Error("Missing font source");
      url.searchParams.set("retry", Date.now());
      const replacement = new FontFace(font.family, 'url("' + url.href + '")', {weight: font.weight});
      await replacement.load();
      document.fonts.add(replacement);
    } catch {
      // The original error remains active. A subsequent retry can still succeed.
    } finally {
      pending.delete(key);
      update();
    }
  }

  function notice(group) {
    const box = document.createElement("div");
    box.className = "specimen-notice";
    const message = document.createElement("span");
    message.setAttribute("role", "status");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "再読み込み";
    button.addEventListener("click", () => {
      if (button.getAttribute("aria-disabled") === "true") return;
      group.failed.forEach(retry);
    });
    box.append(message, button);
    const container = group.container;
    if (group.cover) group.cover.append(box);
    else if (container.matches(".font-trial-example")) container.before(box);
    else if (container.matches(".font-features, #technical .font-intro-lead")) container.querySelector("h2").after(box);
    else if (container.matches(".examples, .trial")) container.append(box);
    else if (container.matches(".night-example")) container.querySelector("figcaption").append(box);
    else container.prepend(box);
    return {box, button, message};
  }

  // WebKit can report an error during the first layout and then replace the
  // face without a loadingdone event. Re-read the live set before warning.
  function confirmError(key) {
    if (errors.has(key)) return;
    const timer = setTimeout(() => {
      errors.set(key, null);
      update();
    }, washi || coverFonts.has(key) ? 500 : 80);
    errors.set(key, timer);
  }

  const priority = {unloaded: 0, error: 1, loading: 2, loaded: 3};
  function update() {
    // Keep the reading area and settings still until the last column appears.
    if (washi?.hasAttribute("data-revealing")) return;
    // The original and a working replacement can coexist in either order.
    const current = new Map();
    for (const font of document.fonts) {
      const key = face(font.family, font.weight);
      if (!watched.has(key)) continue;
      const previous = current.get(key);
      if (!previous || priority[font.status] > priority[previous.status]) current.set(key, font);
    }
    for (const key of watched) {
      const font = current.get(key);
      if (font?.status === "error") {
        confirmError(key);
      } else if (errors.has(key)) {
        clearTimeout(errors.get(key));
        errors.delete(key);
      }
      if (!font) continue;
      if (font.status === "loading" && !observed.has(font)) {
        observed.add(font);
        if (washi || coverFonts.has(key)) {
          // A slow connection alone does not indicate a failed font.
          font.loaded.then(update, update);
          continue;
        }
        const timer = setTimeout(() => {
          if (font.status === "loading") {
            delayed.add(font);
            update();
          }
        }, 1600);
        const settled = () => { clearTimeout(timer); update(); };
        font.loaded.then(settled, settled);
      }
    }
    for (const group of groups) {
      const container = group.container;
      let fonts = group.fonts;
      const settings = container.matches(".trial");
      if (settings) {
        const choice = washi.dataset.face;
        fonts = choice === "seiji-gothic" ? [fonts[1]] : choice === "seiji" ? [fonts[0]] : [];
      }
      if (group.cover) {
        const status = current.get(fonts[0])?.status;
        group.cover.toggleAttribute("data-cover-wait", status === "loading" || status === "error");
      }
      const affected = fonts.filter(key => {
        const font = current.get(key);
        return errors.get(key) === null || (font?.status === "loading" && delayed.has(font));
      }).map(key => current.get(key));
      const visible = affected.length > 0;
      if (!visible && !group.ui) continue;
      if (!group.ui) group.ui = notice(group);
      const {box, message, button} = group.ui;
      group.failed = affected.filter(f => f.status === "error");
      const busy = fonts.some(key => pending.has(key));
      if (!visible) {
        if (document.activeElement === button && settings) {
          document.getElementById("face").focus({preventScroll: true});
        } else if (document.activeElement === button) {
          container.tabIndex = -1;
          container.focus({preventScroll: true});
          container.addEventListener("blur", () => container.removeAttribute("tabindex"), {once: true});
        }
        box.remove();
        group.ui = null;
      }
      container.toggleAttribute("data-specimen-unavailable", visible);
      // The literal input (e.g. 余) alone could contradict the example (餘).
      for (const sample of container.querySelectorAll("samp.font-feature-result, samp.font-feature-glyph")) {
        if (!originals.has(sample)) originals.set(sample, sample.textContent);
        const value = visible ? sample.getAttribute("aria-label") : originals.get(sample);
        if (value && sample.textContent !== value) sample.textContent = value;
      }
      if (!visible) continue;
      const text = busy ? "書体を再読み込み中です。" : group.failed.length ?
        "見本の書体を読み込めませんでした。" : "見本の書体を読み込み中です。";
      let note = text;
      if (washi) {
        if (!busy) note = "端末の書体で表示中です。";
        if (settings) {
          const name = document.getElementById("face").selectedOptions[0].textContent;
          const label = name + "を再読み込み";
          if (button.textContent !== label) button.textContent = label;
        }
      } else if (!group.cover && !container.matches(".seiji-forms")) {
        note += "\n代替書体での表示です。";
      }
      if (message.textContent !== note) message.textContent = note;
      button.hidden = !group.failed.length;
      button.setAttribute("aria-disabled", String(busy));
    }
  }

  const coverFonts = new Set(groups.filter(group => group.cover).flatMap(group => group.fonts));
  const watched = new Set(groups.flatMap(group => group.fonts));
  const observed = new WeakSet();
  window.addEventListener("pageshow", update);
  window.addEventListener("resize", update);
  document.addEventListener("visibilitychange", update);
  document.fonts.ready.then(update);
  document.fonts.addEventListener("loading", update);
  document.fonts.addEventListener("loadingerror", update);
  document.fonts.addEventListener("loadingdone", update);
  update();
})();
