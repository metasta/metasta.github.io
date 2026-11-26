(function () {
  "use strict";
  var key = "metasta-appearance";
  var allowed = ["system", "light", "dark"];
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  var choice = "system";
  var control;
  var options;
  var current;
  function read() {
    try {
      var value = window.localStorage.getItem(key);
      return allowed.indexOf(value) !== -1 ? value : "system";
    } catch (error) { return "system"; }
  }
  function apply() {
    var dark = choice === "dark" || (choice === "system" && media && media.matches);
    document.documentElement.dataset.appearance = dark ? "dark" : "light";
    document.documentElement.dataset.appearanceChoice = choice;
    if (control) {
      options.forEach(function (option) {
        option.checked = option.value === choice;
        if (option.checked) current.textContent = "現在の設定は「" + option.labels[0].textContent.trim() + "」です。";
      });
    }
  }
  choice = read();
  apply();
  document.addEventListener("DOMContentLoaded", function () {
    control = document.querySelector(".appearance-control");
    if (!control) return;
    var summary = control.querySelector("summary");
    options = control.querySelectorAll('input[name="site-appearance"]');
    current = document.getElementById("appearance-current");
    control.addEventListener("change", function (event) {
      choice = event.target.value;
      try { window.localStorage.setItem(key, choice); } catch (error) {}
      apply();
    });
    control.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && control.open) {
        event.preventDefault();
        control.open = false;
        summary.focus();
      }
    });
    control.addEventListener("focusout", function (event) {
      if (event.relatedTarget && !control.contains(event.relatedTarget)) control.open = false;
    });
    document.addEventListener("click", function (event) {
      if (control.open && !control.contains(event.target)) control.open = false;
    });
    apply();
    control.hidden = false;
  });
  if (media) {
    if (media.addEventListener) media.addEventListener("change", apply);
    else if (media.addListener) media.addListener(apply);
  }
  window.addEventListener("storage", function (event) {
    if (event.key === key || event.key === null) { choice = read(); apply(); }
  });
}());
