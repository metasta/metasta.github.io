(() => {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const family = document.querySelector("#works .project-symbol--family svg");
  const asebi = document.querySelector("#works .project-symbol--asebi svg");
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

  const renri = document.querySelector("#works .project-symbol--renri svg");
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

  const nagame = document.querySelector("#works .project-symbol--nagame svg");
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

  function applyMotion(symbol, amount) {
    if (amount === symbol.amount) return;
    symbol.move(amount);
    symbol.amount = amount;
  }

  function moveSymbols() {
    frame = 0;
    if (reducedMotion.matches) return;

    const viewport = innerHeight;
    const pageBottom = document.documentElement.scrollHeight - scrollY;
    const amounts = symbols.map(({svg}) => {
      const box = svg.getBoundingClientRect();
      const center = box.top + box.height / 2;
      const entry = viewport + box.height * 0.35;
      const finish = viewport * 0.52;
      const centerAtPageBottom = center + viewport - pageBottom;
      const travel = Math.max(1, entry - Math.max(finish, centerAtPageBottom));
      const progress = Math.max(0, Math.min(1, (entry - center) / travel));
      return Math.round((1 - progress * progress * (3 - 2 * progress)) * 1000) / 1000;
    });
    symbols.forEach((symbol, index) => applyMotion(symbol, amounts[index]));
  }

  function queueMotion() {
    if (!frame && !reducedMotion.matches) frame = requestAnimationFrame(moveSymbols);
  }

  function syncMotionPreference() {
    if (reducedMotion.matches) {
      cancelAnimationFrame(frame);
      frame = 0;
      symbols.forEach(symbol => applyMotion(symbol, 0));
    } else {
      queueMotion();
    }
  }

  window.addEventListener("scroll", queueMotion, {passive: true});
  window.addEventListener("resize", queueMotion);
  window.addEventListener("pageshow", queueMotion);
  if (reducedMotion.addEventListener) reducedMotion.addEventListener("change", syncMotionPreference);
  else reducedMotion.addListener(syncMotionPreference);
  syncMotionPreference();
})();
