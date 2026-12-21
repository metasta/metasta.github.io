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
