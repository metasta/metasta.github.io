// Keep the editor intact. Only the preview, coverage checks and font requests
// are limited to the first 400 graphemes, including line breaks.
window.createTrialInput = function (input, onEdit) {
  "use strict";
  const limit = 400;
  const notice = document.getElementById("trial-limit");
  const segmenter = typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("ja", {granularity: "grapheme"}) : null;

  function* clusters(value) {
    if (segmenter) {
      for (const part of segmenter.segment(value)) yield part.segment;
      return;
    }
    // Keep combining marks (including kana voicing marks and VS) with the base.
    let cluster = "";
    for (const char of value) {
      if (cluster && !/\p{Mark}/u.test(char)) {
        yield cluster;
        cluster = "";
      }
      cluster += char;
    }
    if (cluster) yield cluster;
  }

  let beforeComposition = null;
  input.addEventListener("compositionstart", () => { beforeComposition = input.value; });
  input.addEventListener("compositionend", () => {
    const changed = input.value !== beforeComposition;
    beforeComposition = null;
    if (changed) onEdit();
  });
  input.addEventListener("input", event => {
    if (!event.isComposing && beforeComposition === null) onEdit();
  });

  return function readPreview(value) {
    const parts = [];
    for (const cluster of clusters(value)) {
      if (parts.length === limit) break;
      parts.push(cluster);
    }
    const text = parts.join("");
    const truncated = text.length < value.length;
    if (truncated !== notice.hasChildNodes()) {
      notice.replaceChildren();
      if (truncated) {
        for (const sentence of ["見本には先頭の" + limit + "字を表示します。", "入力欄には全文が残ります。"]) {
          const span = document.createElement("span");
          span.textContent = sentence;
          notice.append(span);
        }
      }
    }
    return {parts, text};
  };
};

// Use the range control's min, max and step for both ways of setting the size.
window.bindTrialSize = function (slider, number, update) {
  "use strict";
  function sync() {
    if (number.value !== slider.value) number.value = slider.value;
    update();
  }
  function commit() {
    if (number.value === slider.value) return;
    // An empty field keeps the size currently shown in the preview.
    if (Number.isFinite(number.valueAsNumber)) slider.value = number.value;
    sync();
  }
  slider.addEventListener("input", sync);
  number.addEventListener("input", () => {
    const value = number.valueAsNumber;
    if (!Number.isFinite(value) || value < Number(slider.min) || value > Number(slider.max)) return;
    slider.value = number.value;
    update();
  });
  number.addEventListener("change", commit);
  number.addEventListener("blur", commit);
  number.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      commit();
    }
  });
};

// Share pending requests. Retry only failed resources, bypassing cached errors.
window.createTrialLoader = function (resources) {
  "use strict";
  const requests = new Map();
  function request(path, load) {
    if (requests.get(path)) return requests.get(path);
    const url = new URL(path, document.baseURI);
    if (requests.has(path)) url.searchParams.set("retry", Date.now());
    const promise = Promise.resolve().then(() => load(url.href)).catch(error => {
      requests.set(path, null);
      throw error;
    });
    requests.set(path, promise);
    return promise;
  }
  return {
    script(key, selector) {
      if (window[key]) return Promise.resolve(window[key]);
      const path = resources.querySelector(selector).getAttribute("src");
      return request(path, url => new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = url;
        script.onload = () => {
          script.remove();
          if (window[key]) resolve(window[key]);
          else reject(new Error("Missing trial resource: " + key));
        };
        script.onerror = () => {
          script.remove();
          reject(new Error("Unable to load trial resource: " + key));
        };
        document.head.append(script);
      }));
    },
    font(path, family, weight) {
      return request(path, url => new FontFace(family, `url("${url}") format("woff2")`, {weight}).load());
    }
  };
};

// One same-tab handoff. Keep the sample out of URLs and remove it on arrival.
window.trialTransfer = (() => {
  const key = "back-in-type-continued:asebi-trial";
  return {
    save(sample) {
      try {
        sessionStorage.setItem(key, JSON.stringify({...sample, time: Date.now()}));
        return true;
      } catch {
        return false;
      }
    },
    take() {
      try {
        const raw = sessionStorage.getItem(key);
        if (!raw) return;
        sessionStorage.removeItem(key);
        const sample = JSON.parse(raw);
        if (location.hash === "#try" && Date.now() - sample.time < 60000 &&
            typeof sample.text === "string") return sample;
      } catch {
        // Storage is optional for ordinary visits.
      }
    }
  };
})();
