(() => {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const works = document.getElementById("works");
  const family = works.querySelector(".project-symbol--family svg");
  const asebi = works.querySelector(".project-symbol--asebi svg");
  const svgNS = "http://www.w3.org/2000/svg";

  const familyLayers = document.getElementById("b-open").firstElementChild.cloneNode(true);
  const contourOffsets = [[-16, 12], [5, -19], [19, 15]];
  const contours = [...familyLayers.children].map(layer => {
    const movable = document.createElementNS(svgNS, "g");
    layer.replaceWith(movable);
    movable.append(layer);
    return movable;
  });
  family.replaceChildren(familyLayers);

  const warp = [...asebi.querySelectorAll("path")].slice(0, -1).map(path => {
    const original = path.getAttribute("d");
    const segments = [...original.matchAll(/M([\d.]+) ([\d.]+)V([\d.]+)/g)]
      .map(([, x, top, bottom]) => ({x: Number(x), top: Number(top), bottom: Number(bottom)}));
    const gaps = segments.slice(1).map((segment, index) => (segments[index].bottom + segment.top) / 2);
    return {path, original, x: segments[0].x, top: segments[0].top, bottom: segments.at(-1).bottom, gaps};
  });
  const weft = document.createElementNS(svgNS, "g");
  const topWeft = document.createElementNS(svgNS, "path");
  const bridges = document.createElementNS(svgNS, "path");
  const weftPath = asebi.lastElementChild;
  const rows = [48, 74, 100, 126, 152];
  const firstRow = rows[0];
  const halfGap = 4;
  const originalWeft = weftPath.getAttribute("d");
  const topWeftData = originalWeft.match(/^(?:M[\d.]+ [\d.]+H[\d.]+){3}/)[0];
  const topRuns = [...topWeftData.matchAll(/M([\d.]+) [\d.]+H([\d.]+)/g)]
    .map(([, start, end]) => ({start: Number(start), end: Number(end)}));
  const leftTip = topRuns[0].start;
  const rightTip = topRuns.at(-1).end;
  weftPath.setAttribute("d", `M${rightTip} ${firstRow}${originalWeft.slice(topWeftData.length)}`);
  topWeft.setAttribute("vector-effect", "non-scaling-stroke");
  topWeft.setAttribute("d", topWeftData);
  bridges.setAttribute("vector-effect", "non-scaling-stroke");
  weft.append(topWeft, weftPath, bridges);
  asebi.append(weft);

  const symbols = [
    {svg: family, move(amount) {
      contours.forEach((contour, index) => {
        const [x, y] = contourOffsets[index];
        contour.setAttribute("transform", `translate(${(x * amount).toFixed(2)} ${(y * amount).toFixed(2)})`);
      });
    }},
    {svg: asebi, move(amount) {
      const spacing = 1 + amount * 0.9;
      const displaced = y => firstRow + (y - firstRow) * spacing;
      const tip = leftTip + amount * (rightTip - leftTip);
      const visibleRuns = topRuns
        .filter(({end}) => tip < end)
        .map(({start, end}) => `M${Math.max(start, tip)} ${firstRow}H${end}`);
      topWeft.setAttribute("d", visibleRuns.join(""));
      weft.setAttribute("transform", `translate(0 ${firstRow}) scale(1 ${spacing}) translate(0 ${-firstRow})`);
      const joins = [];
      for (const {path, original, x, top, bottom, gaps} of warp) {
        if (amount === 0) {
          path.setAttribute("d", original);
          continue;
        }
        // Only the gaps caused by crossing weft move. Both ends of each warp are fixed.
        let line = `M${x} ${top}`;
        for (const gap of gaps) {
          const y = displaced(gap);
          const passed = gap === firstRow ? Math.max(0, x - tip) : halfGap;
          const clearance = Math.min(passed, halfGap, bottom - y - 1);
          if (clearance > 0) line += `V${(y - clearance).toFixed(3)}M${x} ${(y + clearance).toFixed(3)}`;
        }
        path.setAttribute("d", line + `V${bottom}`);
        // Close the gaps in the weft once there is no warp in front of that row.
        for (const row of rows) {
          if (gaps.includes(row)) continue;
          const clearance = Math.max(0, Math.min(halfGap, (bottom - displaced(row)) * (halfGap / 6)));
          if (clearance < halfGap) {
            joins.push(`M${x - halfGap} ${row}H${(x - clearance).toFixed(3)}M${(x + clearance).toFixed(3)} ${row}H${x + halfGap}`);
          }
        }
      }
      bridges.setAttribute("d", joins.join(""));
    }},
  ];

  const renri = works.querySelector(".project-symbol--renri svg");
  const [leftCircle, rightCircle] = renri.querySelectorAll("circle");
  const leftCenter = Number(leftCircle.getAttribute("cx"));
  const rightCenter = Number(rightCircle.getAttribute("cx"));
  const middle = (leftCenter + rightCenter) / 2;
  const circleY = Number(leftCircle.getAttribute("cy"));
  const radius = Number(leftCircle.getAttribute("r"));
  const lens = renri.querySelector("path");
  const originalLens = lens.getAttribute("d");
  const lensOpacity = Number(lens.getAttribute("opacity"));
  symbols.push({svg: renri, move(amount) {
    const halfDistance = (rightCenter - middle) * (1 - amount);
    const halfHeight = Math.sqrt(radius ** 2 - halfDistance ** 2);
    const height = 2 * halfHeight;
    leftCircle.setAttribute("cx", middle - halfDistance);
    rightCircle.setAttribute("cx", middle + halfDistance);
    lens.setAttribute("d", amount === 0 ? originalLens :
      `M${middle} ${circleY - halfHeight}a${radius} ${radius} 0 0 1 0 ${height}a${radius} ${radius} 0 0 1 0 ${-height}Z`);
    lens.setAttribute("opacity", lensOpacity * (1 - amount));
  }});

  const nagame = works.querySelector(".project-symbol--nagame svg");
  const rain = nagame.querySelector("path");
  const originalRain = rain.getAttribute("d");
  const drops = [...originalRain.matchAll(/M(\d+) (\d+)v(\d+)m0 (\d+)v(\d+)/g)]
    .map(match => {
      const [x, top, firstLength, gap, lastLength] = match.slice(1).map(Number);
      const firstEnd = top + firstLength;
      const lastStart = firstEnd + gap;
      return {x, top, firstEnd, lastStart, bottom: lastStart + lastLength};
    });
  const revealStarts = [.12, .29, .045, .35, .21];
  const revealDuration = .64;
  symbols.push({svg: nagame, move(amount) {
    if (amount === 0) {
      rain.setAttribute("d", originalRain);
      return;
    }
    let drawing = "";
    drops.forEach(({x, top, firstEnd, lastStart, bottom}, index) => {
      const elapsed = 1 - amount - revealStarts[index];
      if (elapsed <= 0) return;
      const progress = Math.min(1, elapsed / revealDuration);
      const tip = top + (bottom - top) * progress;
      for (const [start, end] of [[top, firstEnd], [lastStart, bottom]]) {
        const visibleEnd = Math.min(end, tip);
        if (visibleEnd > start) drawing += `M${x} ${start}V${visibleEnd.toFixed(2)}`;
      }
    });
    rain.setAttribute("d", drawing);
  }});

  let frame = 0;
  let previousFrame;
  let measureNeeded = true;
  let maxScroll;

  function measureSymbols() {
    const scroll = scrollY;
    const viewport = innerHeight;
    maxScroll = Math.max(0, document.documentElement.scrollHeight - viewport);
    for (const symbol of symbols) {
      const {top, height} = symbol.svg.getBoundingClientRect();
      const center = top + scroll + height / 2;
      symbol.entry = center - viewport - height * 0.35;
      symbol.travel = Math.max(1, Math.min(maxScroll, center - viewport * 0.52) - symbol.entry);
      // The weft can extend below its SVG viewport while unwoven.
      symbol.exit = center + height * 0.85;
    }
    measureNeeded = false;
  }

  function applyMotion(symbol, amount) {
    const drawn = Math.round(amount * 1000) / 1000;
    if (drawn === symbol.drawn) return;
    symbol.move(drawn);
    symbol.drawn = drawn;
  }

  function moveSymbols(now) {
    frame = 0;
    if (reducedMotion.matches) return;
    if (measureNeeded) measureSymbols();

    const scroll = Math.max(0, Math.min(maxScroll, scrollY));
    // Ease between uneven scroll samples over successive animation frames.
    const elapsed = previousFrame === undefined ? 1000 / 60 : now - previousFrame;
    const blend = 1 - Math.exp(-elapsed / 28);
    let moving = false;
    for (const symbol of symbols) {
      const progress = Math.max(0, Math.min(1, (scroll - symbol.entry) / symbol.travel));
      const target = 1 - progress * progress * (3 - 2 * progress);
      const difference = target - symbol.amount;
      if (symbol.amount === undefined || scroll <= symbol.entry || scroll >= symbol.exit ||
          Math.abs(difference) < 0.001) {
        symbol.amount = target;
      } else {
        symbol.amount += difference * blend;
      }
      applyMotion(symbol, symbol.amount);
      moving ||= symbol.amount !== target;
    }

    previousFrame = moving ? now : undefined;
    if (moving) queueMotion();
  }

  function queueMotion() {
    if (!frame && !reducedMotion.matches) frame = requestAnimationFrame(moveSymbols);
  }

  function invalidateGeometry() {
    measureNeeded = true;
    queueMotion();
  }

  function syncMotionPreference() {
    if (reducedMotion.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      previousFrame = undefined;
      for (const symbol of symbols) {
        symbol.amount = undefined;
        applyMotion(symbol, 0);
      }
    } else {
      invalidateGeometry();
    }
  }

  window.addEventListener("scroll", queueMotion, {passive: true});
  window.addEventListener("resize", invalidateGeometry);
  window.visualViewport?.addEventListener("resize", invalidateGeometry);
  window.addEventListener("pageshow", invalidateGeometry);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(invalidateGeometry);
    observer.observe(document.body);
    for (const work of works.children) observer.observe(work);
  }
  if (reducedMotion.addEventListener) reducedMotion.addEventListener("change", syncMotionPreference);
  else reducedMotion.addListener(syncMotionPreference);
  syncMotionPreference();
})();
