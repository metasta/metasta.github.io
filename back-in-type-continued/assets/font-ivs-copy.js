document.querySelectorAll(".font-ivs-copy").forEach(panel => {
  // This shortcut works even when the clipboard API is unavailable.
  const link = panel.querySelector("a[data-trial-input]");
  const input = link && document.getElementById(link.hash.slice(1));
  const preset = input?.closest(".lab-text-entry")?.querySelector("select");
  if (preset && !input.closest("[hidden]")) {
    link.hidden = false;
    link.addEventListener("click", event => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      // Let the anchor scroll. Only a preset can be replaced by the next paste.
      const end = input.selectionEnd;
      input.focus({preventScroll: true});
      if (preset.value === "custom") input.setSelectionRange(end, end);
      else input.select();
    });
  }

  const clipboard = navigator.clipboard;
  if (!clipboard?.writeText) return;

  const status = panel.querySelector(".font-ivs-status");
  status.hidden = false;

  panel.querySelectorAll("input[readonly]").forEach(field => {
    const glyph = field.value;
    const label = field.getAttribute("aria-label");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = glyph;
    button.setAttribute("aria-label", `${label}をコピー`);
    button.addEventListener("click", async () => {
      try {
        await clipboard.writeText(glyph);
        status.textContent = `「${glyph}」をコピーしました。`;
      } catch {
        field.hidden = false;
        button.hidden = true;
        field.focus();
        field.select();
        status.textContent = "選択した字をコピーしてください。";
      }
    });
    field.hidden = true;
    field.after(button);
  });
});
