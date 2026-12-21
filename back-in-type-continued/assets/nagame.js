(() => {
  const toggle = document.querySelector('.night-toggle');
  const page = toggle.closest('.night-page');
  function setDark(dark) {
    page.dataset.mode = dark ? 'dark' : 'light';
    toggle.setAttribute('aria-pressed', String(dark));
  }
  toggle.hidden = false;
  toggle.addEventListener('click', () => setDark(page.dataset.mode !== 'dark'));
  window.addEventListener('pageshow', event => {
    if (event.persisted) setDark(false);
  });

  const text = document.getElementById('washi');
  const space = text.parentElement;
  const panel = document.querySelector('.trial');
  const length = document.getElementById('line-length');
  const face = document.getElementById('face');
  const bleed = document.getElementById('bleed');
  const root = document.documentElement;
  if (!CSS.supports('writing-mode', 'vertical-rl') || !CSS.supports('column-fill', 'auto')) {
    root.classList.remove('opening');
    return;
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  function finish() {
    if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
      space.style.removeProperty('mask-image');
      space.style.removeProperty('mask-position');
      space.style.removeProperty('mask-size');
    }
    root.classList.remove('opening');
    text.removeAttribute('data-revealing');
  }

  // Mask the whole reading area, including the columns overflowing #washi.
  // Keep every mask fixed to its line. Only the gradient stops change.
  function reveal() {
    if (!root.classList.contains('opening') || document.hidden || reduced.matches ||
        !space.classList.contains('vertical') ||
        !CSS.supports('mask-image', 'linear-gradient(black, transparent)')) {
      finish();
      return;
    }
    const box = space.getBoundingClientRect();
    const range = document.createRange();
    const lines = [];
    for (const p of text.children) {
      range.selectNodeContents(p);
      for (const rect of range.getClientRects()) {
        if (!rect.width || !rect.height) continue;
        const last = lines.at(-1);
        if (last && Math.abs(rect.left - last.left) < 1 && rect.top <= last.bottom + 3) {
          last.bottom = Math.max(last.bottom,rect.bottom);
        } else {
          lines.push({left:rect.left,top:rect.top,bottom:rect.bottom,width:rect.width});
        }
      }
    }
    if (!lines.length || lines.length > 80) return finish();
    const playbackRate = 1.5;
    const fade = 1060;
    const longest = Math.max(...lines.map(line => line.bottom - line.top + 8));
    const step = Math.min(90,1500 / lines.length);
    let delay = 0;
    const strips = lines.map(({left,top,bottom,width},i) => {
      const h = bottom - top + 8;
      const pace = 1.55 - 1.1 * i / Math.max(1,lines.length - 1);
      const speed = longest / (530 * pace);
      const start = delay;
      delay += step * pace;
      return {
        position: (left - box.left - 4) + 'px ' + (top - box.top - 4) + 'px',
        size: (width + 8) + 'px ' + h + 'px',
        start, speed, end: start + h / speed + fade
      };
    });
    space.style.maskPosition = strips.map(s => s.position).join(',');
    space.style.maskSize = strips.map(s => s.size).join(',');
    const end = Math.max(...strips.map(s => s.end));
    const startTime = performance.now();
    function draw(now) {
      const elapsed = (now - startTime) * playbackRate;
      if (elapsed >= end) return finish();
      space.style.maskImage = strips.map(line => {
        if (elapsed <= line.start) return 'linear-gradient(transparent,transparent)';
        if (elapsed >= line.end) return 'linear-gradient(black,black)';
        // Each point progresses from invisible to 34% and finally 100%
        // over the same interval, even on the faster lines near the end.
        const front = (elapsed - line.start) * line.speed;
        const tail = fade * line.speed;
        return `linear-gradient(black ${front-tail}px,rgba(0,0,0,.34) ${front-tail/2}px,transparent ${front}px)`;
      }).join(',');
      frame = requestAnimationFrame(draw);
    }
    draw(startTime);
    root.classList.remove('opening');
  }
  // The visible height of all the vertical columns belongs to the page scroll.
  function layout() {
    if (frame) finish();
    space.classList.add('vertical');
    if (text.scrollWidth > text.clientWidth + 1) {
      space.classList.remove('vertical');
      space.style.removeProperty('height');
      return;
    }
    space.style.height = Math.ceil(text.scrollHeight) + 'px';
  }
  // Compare with the distributed theme. The preview starts in Seiji Mincho.
  function showThemeSettings() {
    const changes = [];
    const font = face.selectedOptions[0].dataset.themeFont;
    if (font) changes.push(['Font', font]);
    if (length.value !== '26') changes.push(['LineLength', length.selectedOptions[0].text]);
    if (bleed.checked) changes.push(['Ink bleed', 'オン']);

    const single = document.getElementById('theme-single');
    const list = document.getElementById('theme-changes');
    document.getElementById('theme-defaults').hidden = changes.length !== 0;
    document.getElementById('theme-instructions').hidden = changes.length === 0;
    document.getElementById('theme-multiple').hidden = changes.length < 2;
    single.hidden = changes.length !== 1;
    list.hidden = changes.length < 2;
    list.replaceChildren();
    for (const [name, value] of changes) {
      const label = document.createElement(single.hidden ? 'dt' : 'span');
      label.lang = 'en';
      label.textContent = name;
      if (!single.hidden) {
        const choice = name === 'Ink bleed' ? value : '「' + value + '」';
        single.replaceChildren('「', label, '」を' + choice + 'にします。');
      } else {
        const setting = document.createElement('dd');
        setting.textContent = value;
        list.append(label, setting);
      }
    }
  }
  function update() {
    text.dataset.face = face.value;
    text.classList.toggle('ink-bleed', bleed.checked);
    text.style.setProperty('--length', length.value + 'em');
    showThemeSettings();
    layout();
  }
  panel.open = matchMedia('(min-width: 761px) and (min-height: 680px)').matches;
  // Keep the reading and keyboard order in sync with the visible layout.
  const narrow = matchMedia('(max-width: 760px)');
  const intro = document.querySelector('.reading-intro');
  const tools = document.querySelector('.reading-tools');
  const excerpt = document.getElementById('washi-start');
  function arrangeReading() {
    tools.hidden = !narrow.matches;
    if (narrow.matches) {
      tools.prepend(panel);
      excerpt.after(intro);
    } else if (panel.parentElement !== intro) {
      intro.append(panel);
      excerpt.before(intro);
    }
  }
  arrangeReading();
  narrow.addEventListener('change', arrangeReading);
  panel.hidden = false;
  panel.addEventListener('change', () => { finish(); update(); });
  panel.querySelector('.reset').addEventListener('click', () => {
    finish();
    face.selectedIndex = length.selectedIndex = 0;
    bleed.checked = false;
    update();
  });
  update();
  if ('ResizeObserver' in window) new ResizeObserver(layout).observe(text);
  else window.addEventListener('resize', layout);
  document.fonts?.addEventListener('loadingdone', layout);
  window.addEventListener('pageshow', e => { if (e.persisted) update(); });
  if (root.classList.contains('opening')) {
    text.setAttribute('data-revealing', '');
    window.addEventListener('pagehide', finish, {once:true});
    reduced.addEventListener('change',finish,{once:true});
    document.addEventListener('visibilitychange',finish,{once:true});
    document.fonts.ready.then(() => {
      layout();
      requestAnimationFrame(() => requestAnimationFrame(reveal));
    },finish);
  }
})();
