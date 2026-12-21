// Observe the small CSS fonts without starting the on-demand trial downloads.
(() => {
  if (!document.fonts) return;

  const groups = [];
  const delays = new Map();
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
    if (!container) return;
    const cover = container.querySelector(".cover-motion-specimen");
    const caption = container.matches(".asebi-reading-quote, .seiji-cover-figure, .seiji-setting")
      ? container.querySelector("figcaption") : null;
    groups.push({container, fonts, cover, caption});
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
  watch(".asebi-reading-quote", reading);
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
    const box = document.createElement(group.caption ? "span" : "div");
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
    if (group.caption) {
      const title = group.caption.querySelector("cite").textContent;
      button.setAttribute("aria-label", title + "の書体を再読み込み");
      // Keep the type label's dimensions when it doubles as a status line.
      (group.caption.querySelector("small") || group.caption).append(box);
    } else if (group.cover) group.cover.append(box);
    else if (container.matches(".font-trial-example")) container.before(box);
    else if (container.matches(".font-features, #technical .font-intro-lead")) container.querySelector("h2").after(box);
    else if (container.matches(".examples, .trial")) container.append(box);
    else if (container.matches(".night-example")) container.querySelector("figcaption").append(box);
    else container.prepend(box);
    return {box, button, message};
  }

  // A null timer marks a condition that persisted through the grace period.
  function track(timers, key, active, wait) {
    if (!active) {
      clearTimeout(timers.get(key));
      timers.delete(key);
      return;
    }
    if (timers.has(key)) return;
    const timer = setTimeout(() => {
      timers.set(key, null);
      update();
    }, wait);
    timers.set(key, timer);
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
    // WebKit can report "error" for a face while its initial request is
    // still in flight. Recheck the live set on load before offering a retry.
    const starting = document.readyState !== "complete" && document.fonts.status === "loading";
    for (const key of watched) {
      const font = current.get(key);
      const loading = font?.status === "loading";
      const error = font?.status === "error";
      track(errors, key, error && !starting, 500);
      if (!washi && !coverFonts.has(key)) {
        track(delays, key, loading || error, 1600);
      }
      if (loading && !observed.has(font)) {
        observed.add(font);
        font.loaded.then(update, update);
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
      const failed = fonts.filter(key => errors.get(key) === null);
      const visible = failed.length > 0 || fonts.some(key => delays.get(key) === null);
      if (!visible && !group.ui) continue;
      if (!group.ui) group.ui = notice(group);
      const {box, message, button} = group.ui;
      group.failed = failed.map(key => current.get(key));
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
      if (group.caption) {
        note = busy ? "再読み込み中" : group.failed.length ? "代替書体を使用" : "書体を読み込み中";
      } else if (washi) {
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
  window.addEventListener("load", update);
  window.addEventListener("pageshow", update);
  window.addEventListener("resize", update);
  document.addEventListener("visibilitychange", update);
  document.fonts.ready.then(update);
  document.fonts.addEventListener("loading", update);
  document.fonts.addEventListener("loadingerror", update);
  document.fonts.addEventListener("loadingdone", update);
  update();
})();
