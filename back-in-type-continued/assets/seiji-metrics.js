// Analytics is limited to the public Seiji page. Never load a third-party script.
(() => {
  "use strict";
  const website = document.currentScript.dataset.websiteId;
  const path = "/back-in-type-continued/seiji/";
  const preference = "seiji-no-analytics";
  const toggle = document.querySelector("[data-seiji-optout]");
  const status = document.querySelector("[data-analytics-status]");
  if (!toggle || !status || !website || location.origin !== "https://metasta.github.io" ||
      ![path, path + "index.html"].includes(location.pathname)) return;

  let stopped = false;
  let storageError = false;
  const browserOptOut = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  function excluded() {
    try {
      return browserOptOut || storageError || localStorage.getItem(preference) === "1";
    } catch {
      storageError = true;
      return true;
    }
  }
  function preferences() {
    toggle.checked = excluded();
    if (toggle.checked) stopped = true;
    toggle.disabled = browserOptOut || storageError;
    status.textContent = browserOptOut ? "ブラウザの設定により計測は停止中です。"
      : storageError ? "設定を保存できないため、このページの計測を停止しました。" : "";
  }
  toggle.parentElement.hidden = false;
  toggle.addEventListener("change", () => {
    try {
      if (toggle.checked) localStorage.setItem(preference, "1");
      else localStorage.removeItem(preference);
    } catch { storageError = true; }
    preferences();
    if (!toggle.checked) status.textContent = "次の閲覧から計測を再開します。";
  });
  preferences();
  window.addEventListener("storage", event => {
    if (!event.key || event.key === preference) preferences();
  });
  window.addEventListener("pageshow", preferences);
  if (excluded()) return;

  const q = new URLSearchParams(location.search);
  const source = q.get("utm_source");
  const content = q.get("utm_content");
  const page = {website, hostname: location.hostname, url: path};
  if (["x", "bluesky"].includes(source) && q.get("utm_medium") === "social" &&
      q.get("utm_campaign") === "seiji_2027_01" &&
      ["asebi", "trial", "ben", "coverage"].includes(content)) {
    page.url += "?utm_source=" + source + "&utm_medium=social&utm_campaign=seiji_2027_01&utm_content=" + content;
  } else if (document.referrer) {
    const ref = new URL(document.referrer);
    if (ref.origin === location.origin && ref.pathname === "/back-in-type-continued/asebi-mincho/") {
      page.tag = "from_asebi";
    }
  }

  // A disabled visit stays disabled until the next page load.
  const recorded = new Set();
  function record(name) {
    if (stopped || recorded.has(name) || excluded()) return;
    recorded.add(name);
    fetch("https://gateway.umami.is/api/send", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: true,
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({type: "event", payload: {...page, name}})
    }).catch(() => {}); // No retries or dependence on the analytics response.
  }

  function start() {
    if (excluded()) return;
    record();
    observeSeiji();
  }
  if (document.prerendering) document.addEventListener("prerenderingchange", start, {once: true});
  else start();

  // Count only the first completed edit and first ZIP activation per page.
  function observeSeiji() {
    for (const link of document.querySelectorAll('a[href^="https://github.com/metasta/seiji-fonts/releases/download/"][href$=".zip"]')) {
      function onZip(event) {
        if (event.isTrusted && !event.defaultPrevented && (event.type === 'click' || event.button === 1)) {
          record('seiji_zip_click');
        }
      }
      link.addEventListener('click', onZip);
      link.addEventListener('auxclick', onZip);
    }

    const output = document.querySelector('[data-seiji-trial-output]');
    const input = document.getElementById('sample-text');
    const preset = document.getElementById('sample-preset');
    if (!output || !input || !preset) return;

    let composing = false;
    let frame = 0;
    const listeners = new AbortController();
    const options = {signal: listeners.signal};
    const watch = new MutationObserver(schedule);
    function schedule() {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (composing || output.hidden || output.querySelector('[data-waiting]')) return;
        const canvas = output.querySelector('[data-font-lab-canvas]');
        if (canvas?.dataset.preset !== preset.value) return;
        if (!output.querySelector('.sample-text')?.textContent.trim()) return;
        watch.disconnect();
        listeners.abort();
        record('seiji_trial');
      });
    }
    function edited(event) {
      if ((event.target === input && !event.isTrusted) || composing || event.isComposing) return;
      watch.observe(output, {subtree: true, childList: true, attributeFilter: ['hidden', 'data-waiting']});
      schedule();
    }
    input.addEventListener('compositionstart', () => { composing = true; }, options);
    input.addEventListener('compositionend', event => {
      composing = false;
      if (event.data) edited(event);
    }, options);
    input.addEventListener('input', edited, options);
    preset.addEventListener('change', event => {
      if (preset.value !== 'custom') edited(event);
    }, options);
  }
})();
