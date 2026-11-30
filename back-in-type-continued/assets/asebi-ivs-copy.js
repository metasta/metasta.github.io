(() => {
  const actions = document.querySelector(".b-copy-actions");
  const button = actions.querySelector("button");
  const status = actions.querySelector("[data-ivs-copy-status]");
  if (!navigator.clipboard?.writeText) return;
  actions.hidden = false;
  button.hidden = false;

  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText("余\u{E0100}");
      status.textContent = "VS付きの「余」をコピーしました。";
    } catch {
      document.querySelector(".b-copy").open = true;
      status.textContent = "下の一覧からVS付きの「余」をコピーしてください。";
    }
  });
})();
