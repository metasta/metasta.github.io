document.querySelectorAll(".font-ivs-copy").forEach(panel => {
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
