(() => {
  const root = document.querySelector('.font-features');
  if (!root) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');

  // Each specimen has its own clock. Leaving the viewport suspends playback.
  // Only the play button can resume after the reader stops or selects a sample.
  function player(panel, interval, onBeat, onStop = () => {}) {
    const button = panel.querySelector('.play');
    const stage = panel.querySelector('.word-stage');
    let enabled = !motion.matches;
    let visible = !('IntersectionObserver' in window);
    let timer = null;

    function setIcon(running) {
      const action = running ? '一時停止' : '再生';
      button.classList.toggle('running', running);
      button.title = action;
      button.setAttribute('aria-label', button.dataset.sample + 'の見本を' + action);
    }

    function sync() {
      const running = enabled && visible && !document.hidden;
      if (running === (timer !== null)) return;
      setIcon(running);
      if (!running) {
        clearTimeout(timer);
        timer = null;
        onStop();
        return;
      }

      // Use elapsed time so delayed callbacks never drift or replay missed frames.
      const origin = performance.now();
      let last = -1;
      function tick() {
        const beat = Math.floor((performance.now() - origin) / interval);
        if (beat !== last) {
          onBeat(beat);
          last = beat;
        }
        const next = origin + (beat + 1) * interval;
        timer = setTimeout(tick, Math.max(1, Math.ceil(next - performance.now())));
      }
      tick();
    }

    function pause() {
      enabled = false;
      sync();
    }
    button.addEventListener('click', () => {
      if (timer !== null) return pause();
      visible = enabled = true;
      sync();
    });
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        visible = entries[entries.length - 1].intersectionRatio >= 0.58;
        sync();
      }, { threshold: [0, 0.58] });
      observer.observe(stage);
    }
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', pause);
    sync();
    return pause;
  }

  function announce(node, manual, message) {
    node.setAttribute('aria-live', manual ? 'polite' : 'off');
    node.textContent = message;
  }

  function wordSample(panel) {
    const buttons = [...panel.querySelectorAll('button[data-index]')];
    const status = panel.querySelector('[role=status]');
    const input = panel.querySelectorAll('.original i');
    const output = panel.querySelectorAll('[data-glyph]');
    let current = 0;
    let first = 0;

    function select(i, manual = false) {
      const button = buttons[i];
      const word = button.textContent;
      const result = button.dataset.result;
      if (i !== current) {
        buttons[current].setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-pressed', 'true');
        current = i;
        input.forEach(el => el.classList.toggle('present', word.includes(el.textContent)));
        output.forEach(el => el.classList.toggle('present', result.includes(el.dataset.glyph)));
      }
      announce(status, manual, word + 'の表示は' + result + '。');
    }

    const pause = player(panel, 3200, beat => {
      if (beat === 0) first = current;
      else select((first + beat) % buttons.length);
    });
    buttons.forEach((button, i) => button.addEventListener('click', () => {
      pause();
      select(i, true);
    }));
  }

  function selectorSample(panel) {
    const field = panel.querySelector('.slot');
    const buttons = panel.querySelectorAll('button[data-vs]');
    const status = panel.querySelector('[role=status]');
    const code = panel.querySelector('.selector');
    const caret = panel.querySelector('.caret');
    const values = ['余', '余\u{E0100}'];
    let current = 0;
    let first = 0;

    function select(i, manual = false) {
      if (field.value !== values[i]) field.value = values[i];
      if (i !== current) {
        buttons[current].setAttribute('aria-pressed', 'false');
        buttons[i].setAttribute('aria-pressed', 'true');
        current = i;
        panel.classList.toggle('marked', i === 1);
        code.setAttribute('aria-hidden', String(i === 0));
      }
      announce(status, manual, i
        ? '異体字セレクタ付きの余を入力。「余は」の「余」は「私」の意で、一人称の正しい表記です。'
        : '通常の余を入力。「餘は」の「餘」は「あまり」の意で、一人称には誤りです。');
    }

    // One blink per 1.2 s: 3 blinks before the correction, 5 after.
    const bareBeats = 6;
    const cycle = bareBeats + 10;
    const pause = player(panel, 600, beat => {
      if (beat === 0) first = current;
      const phase = (beat + first * bareBeats) % cycle;
      const next = Number(phase >= bareBeats);
      if (next !== current) select(next);
      caret.classList.toggle('lit', !motion.matches && beat % 2 === 0);
      caret.classList.toggle('accent', beat > 0 && (phase === 0 || phase === bareBeats));
    }, () => caret.classList.remove('lit', 'accent'));

    buttons.forEach((button, i) => button.addEventListener('click', () => {
      pause();
      select(i, true);
    }));

    function accept(value) {
      pause();
      const index = values.indexOf(value.trim());
      if (index < 0) {
        field.value = values[current];
        field.select();
        announce(status, true, '余または異体字セレクタ付きの余を入力してください。');
        return;
      }
      select(index, true);
      field.setSelectionRange(field.value.length, field.value.length);
    }

    field.addEventListener('pointerdown', pause);
    field.addEventListener('focus', () => { pause(); field.select(); });
    field.addEventListener('click', () => field.select());
    field.addEventListener('paste', event => {
      if (!event.clipboardData) return;
      event.preventDefault();
      accept(event.clipboardData.getData('text/plain'));
    });
    field.addEventListener('drop', event => event.preventDefault());
    field.addEventListener('input', event => {
      if (!event.isComposing) accept(field.value);
    });
    field.addEventListener('compositionend', () => accept(field.value));
  }

  wordSample(root.querySelector('.auto'));
  selectorSample(root.querySelector('.vs'));
  root.querySelectorAll('.tools').forEach(el => el.hidden = false);
})();
