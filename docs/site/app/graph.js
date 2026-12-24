(() => {
  // web/modules/dependencies/dom.ts
  var SVG = "http://www.w3.org/2000/svg";
  function fill(element, attributes, children) {
    for (const [name, value] of Object.entries(attributes)) {
      if (typeof value === "function") element.addEventListener(name, value);
      else element.setAttribute(name, String(value));
    }
    element.append(...children);
  }
  function s(tag, attributes = {}, ...children) {
    const element = document.createElementNS(SVG, tag);
    fill(element, attributes, children);
    return element;
  }
  var CUBE = "M51.7 92.5V51.7L16.4 31.3l35.3 20.4L87 31.3 51.7 11 16.4 31.3v40.8l35.3 20.4L87 72V31.3L51.7 11";

  // web/modules/dependencies/routes.ts
  var BEND_COST = 14;
  var TOUCH = 0.5;
  var CORNER = 14;
  var grown = (b, by) => ({ left: b.left - by, top: b.top - by, right: b.right + by, bottom: b.bottom + by });
  function spanInside(from, dx, dy, b) {
    let enter = -Infinity;
    let leave = Infinity;
    for (const [start, step, low, high] of [
      [from.x, dx, b.left, b.right],
      [from.y, dy, b.top, b.bottom]
    ]) {
      if (Math.abs(step) < 1e-9) {
        if (start <= low || start >= high) return null;
        continue;
      }
      const [one, two] = [(low - start) / step, (high - start) / step];
      enter = Math.max(enter, Math.min(one, two));
      leave = Math.min(leave, Math.max(one, two));
    }
    return enter < leave ? [enter, leave] : null;
  }
  function crosses(a, b, box) {
    if (a.x <= box.left && b.x <= box.left || a.x >= box.right && b.x >= box.right || a.y <= box.top && b.y <= box.top || a.y >= box.bottom && b.y >= box.bottom) return false;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const middle2 = dx * ((box.top + box.bottom) / 2 - a.y) - dy * ((box.left + box.right) / 2 - a.x);
    return Math.abs(middle2) < (Math.abs(dx) * (box.bottom - box.top) + Math.abs(dy) * (box.right - box.left)) / 2;
  }
  var contains = (b, p) => p.x > b.left && p.x < b.right && p.y > b.top && p.y < b.bottom;
  var obstacles = (boxes) => boxes.map((box, index) => ({ index, box, inner: grown(box, -TOUCH) }));
  var distance = (a, b) => Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
  function shortest(from, to, near) {
    const inner = near.map((o) => o.inner);
    const corners = near.flatMap(({ box: b }) => [
      { x: b.left, y: b.top, slant: -1 },
      { x: b.right, y: b.top, slant: 1 },
      { x: b.right, y: b.bottom, slant: -1 },
      { x: b.left, y: b.bottom, slant: 1 }
    ]);
    const points = [{ x: from.x, y: from.y, slant: 0 }, { x: to.x, y: to.y, slant: 0 }, ...corners.filter((p) => !inner.some((b) => contains(b, p)))];
    const rest = points.map((p) => distance(p, to));
    const cost = points.map((_, i) => i === 0 ? 0 : Infinity);
    const before = points.map(() => -1);
    const done = points.map(() => false);
    let blocker = 0;
    for (; ; ) {
      let at = -1;
      for (let i = 0; i < points.length; i++) if (!done[i] && cost[i] < Infinity && (at < 0 || cost[i] + rest[i] < cost[at] + rest[at])) at = i;
      if (at < 0) return null;
      if (at === 1) break;
      done[at] = true;
      const p = points[at];
      for (let i = 1; i < points.length; i++) {
        if (done[i]) continue;
        const q = points[i];
        const turn = (q.x - p.x) * (q.y - p.y);
        if (turn * p.slant < 0 || turn * q.slant < 0) continue;
        const next = cost[at] + distance(p, q) + (i === 1 ? 0 : BEND_COST);
        if (next >= cost[i] || next + rest[i] >= cost[1] || crosses(p, q, inner[blocker])) continue;
        const hit = inner.findIndex((b) => crosses(p, q, b));
        if (hit >= 0) {
          blocker = hit;
          continue;
        }
        cost[i] = next;
        before[i] = at;
      }
    }
    const path = [];
    for (let i = 1; i >= 0; i = before[i]) path.unshift(points[i]);
    return path;
  }
  function findRoute(from, to, all, skip) {
    const around = /* @__PURE__ */ new Set();
    const open = all.filter(({ index, box }) => !skip(index) && !contains(box, from) && !contains(box, to));
    let points = [from, to];
    for (; ; ) {
      const fresh = open.filter(({ index, inner }) => !around.has(index) && points.some((p, i) => i > 0 && crosses(points[i - 1], p, inner)));
      if (fresh.length === 0) return { points, around };
      for (const { index } of fresh) around.add(index);
      const found = shortest(from, to, open.filter(({ index }) => around.has(index)));
      if (!found) return { points: [from, to], around };
      points = found;
    }
  }
  function shifted(points, by) {
    if (by === 0) return points;
    return points.map((p, i) => {
      const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: p.x - (b.y - a.y) / length * by, y: p.y + (b.x - a.x) / length * by };
    });
  }
  var towards = (from, to, by) => {
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    return { x: from.x + (to.x - from.x) / length * by, y: from.y + (to.y - from.y) / length * by };
  };
  function drawn(points) {
    const at = ({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`;
    return points.map((p, i) => {
      if (i === 0) return `M${at(p)}`;
      const next = points[i + 1];
      if (!next) return `L${at(p)}`;
      const last = points[i - 1];
      const radius = Math.min(CORNER, Math.hypot(p.x - last.x, p.y - last.y) / 2, Math.hypot(p.x - next.x, p.y - next.y) / 2);
      return `L${at(towards(p, last, radius))}Q${at(p)} ${at(towards(p, next, radius))}`;
    }).join("");
  }

  // web/modules/dependencies/layout.ts
  var ROOT_HALF = 32;
  var NODE_HALF = 22;
  var NAME_GAP = 6;
  var GAP = 28;
  var LINE_ROOM = 14;
  var LINK_LENGTH = 62;
  var ALPHA_MIN = 0.01;
  var ALPHA_DECAY = 0.03;
  var VELOCITY_KEPT = 0.4;
  var REPULSION = -1600;
  var REPULSION_REACH = 700;
  var CENTRE_PULL = 0.2;
  var ROOT_PULL = 0.3;
  var LINE_PUSH = 0.7;
  var SEPARATE_ROUNDS = 300;
  var SIZE_WEIGHT = 4;
  var TRIES = 24;
  var WORK = 6e4;
  var boxOf = (p) => ({ left: p.x - p.wide, top: p.y - p.half, right: p.x + p.wide, bottom: p.y + p.low });
  function bounds(all) {
    const boxes = all.map(boxOf);
    return { left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) };
  }
  var zoomFor = (box, room) => Math.min(room.width / (box.right - box.left), room.height / (box.bottom - box.top));
  var middle = (p) => p.y + (p.low - p.half) / 2;
  function overlap(a, b, gap) {
    const dx = b.x - a.x;
    const dy = middle(b) - middle(a);
    const x = a.wide + b.wide + gap - Math.abs(dx);
    const y = (a.half + a.low + b.half + b.low) / 2 + gap - Math.abs(dy);
    if (x <= 0 || y <= 0) return null;
    return x < y ? { x: dx < 0 ? -x : x, y: 0 } : { x: 0, y: dy < 0 ? -y : y };
  }
  function makeRoom(all, fixed) {
    const moved = /* @__PURE__ */ new Set([fixed]);
    let edge = [fixed];
    for (let round = 0; round < SEPARATE_ROUNDS && edge.length > 0; round++) {
      const next = /* @__PURE__ */ new Set();
      for (const a of edge) {
        for (const b of all) {
          const push = b === a ? null : overlap(a, b, GAP);
          if (!push || Math.abs(push.x + push.y) < 0.1) continue;
          const share = a === fixed || !moved.has(b) ? 1 : b === fixed ? 0 : 0.5;
          a.x -= push.x * (1 - share);
          a.y -= push.y * (1 - share);
          b.x += push.x * share;
          b.y += push.y * share;
          if (share < 1) next.add(a);
          if (share > 0) next.add(b);
        }
      }
      next.forEach((p) => moved.add(p));
      edge = [...next];
    }
  }
  function separate(all) {
    for (let round = 0; round < SEPARATE_ROUNDS; round++) {
      let moved = false;
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const [a, b] = [all[i], all[j]];
          const push = overlap(a, b, GAP);
          if (!push || Math.abs(push.x + push.y) < 0.1) continue;
          moved = true;
          a.x -= push.x / 2;
          a.y -= push.y / 2;
          b.x += push.x / 2;
          b.y += push.y / 2;
        }
      }
      if (!moved) return;
    }
  }
  function place(tree, sizes, run) {
    const placed = /* @__PURE__ */ new Map();
    const siblings = /* @__PURE__ */ new Map();
    for (const node of tree.nodes) if (node.parent) siblings.set(node.parent, [...siblings.get(node.parent) ?? [], node]);
    for (const node of tree.nodes) {
      const parent = node.parent ? placed.get(node.parent) : void 0;
      const row = siblings.get(node.parent ?? "") ?? [node];
      const turn = (i) => run === 0 ? i : (i + 1) * run * 0.618 % 1;
      const own = turn(row.indexOf(node));
      const index = row.filter((_, i) => turn(i) < own).length;
      const angle = index / row.length * 2 * Math.PI + run * 0.7;
      const radius = parent ? 110 + 40 * Math.floor(index / 8) : 0;
      placed.set(node.key, { node, x: (parent?.x ?? 0) + radius * Math.cos(angle), y: (parent?.y ?? 0) + radius * Math.sin(angle), vx: 0, vy: 0, ...sizes.get(node.key) });
    }
    return [...placed.values()];
  }
  function pushOffLines(all, links, alpha) {
    const xs = all.map((p) => p.x);
    const middles = all.map(middle);
    for (const { s: s2, t } of links) {
      const dx = t.x - s2.x;
      const dy = t.y - s2.y;
      const squared = dx * dx + dy * dy || 1;
      const length = Math.sqrt(squared);
      for (let i = 0; i < all.length; i++) {
        const px = xs[i] - s2.x;
        const py = middles[i] - s2.y;
        const along = (px * dx + py * dy) / squared;
        if (along <= 0 || along >= 1) continue;
        const p = all[i];
        if (p === s2 || p === t) continue;
        const side = (px * -dy + py * dx) / length;
        const need = (Math.abs(dy) * p.wide + Math.abs(dx) * (p.half + p.low) / 2) / length + LINE_ROOM;
        const missing = need - Math.abs(side);
        if (missing <= 0) continue;
        const push = missing * LINE_PUSH * Math.min(1, alpha * 4) / length * (side < 0 ? -1 : 1);
        p.vx += -dy * push;
        p.vy += dx * push;
        s2.vx -= -dy * push * (1 - along) * 0.5;
        s2.vy -= dx * push * (1 - along) * 0.5;
        t.vx -= -dy * push * along * 0.5;
        t.vy -= dx * push * along * 0.5;
      }
    }
  }
  function settle(all, links, aspect) {
    for (let alpha = 1; alpha > ALPHA_MIN; alpha *= 1 - ALPHA_DECAY) {
      for (const { s: s2, t, strength, bias } of links) {
        const dx = t.x + t.vx - s2.x - s2.vx || 0.01;
        const dy = t.y + t.vy - s2.y - s2.vy || 0.01;
        const length = Math.hypot(dx, dy);
        const reach = Math.min((s2.wide + t.wide) / (Math.abs(dx) / length || 1e-6), (s2.half + s2.low + t.half + t.low) / 2 / (Math.abs(dy) / length || 1e-6));
        const pull = (length - reach - LINK_LENGTH) / length * alpha * strength;
        t.vx -= dx * pull * bias;
        t.vy -= dy * pull * bias;
        s2.vx += dx * pull * (1 - bias);
        s2.vy += dy * pull * (1 - bias);
      }
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j];
          const dx = b.x - a.x || 0.01 * (j - i);
          const dy = b.y - a.y || 0.01;
          const squared = Math.max(dx * dx + dy * dy, 1);
          if (squared < REPULSION_REACH * REPULSION_REACH) {
            const push = REPULSION * alpha / squared;
            a.vx += dx * push;
            a.vy += dy * push;
            b.vx -= dx * push;
            b.vy -= dy * push;
          }
          const apart = overlap(a, b, GAP);
          if (!apart) continue;
          a.vx -= apart.x * 0.4;
          a.vy -= apart.y * 0.4;
          b.vx += apart.x * 0.4;
          b.vy += apart.y * 0.4;
        }
        const pull = (a.node.depth === 0 ? ROOT_PULL : CENTRE_PULL) * alpha;
        a.vx -= a.x * pull / aspect;
        a.vy -= a.y * pull * aspect;
      }
      pushOffLines(all, links, alpha);
      for (const p of all) {
        p.vx *= VELOCITY_KEPT;
        p.vy *= VELOCITY_KEPT;
        p.x += p.vx;
        p.y += p.vy;
      }
    }
    separate(all);
  }
  function untidiness(all, links, room) {
    let count = 0;
    const boxes = all.map((p) => ({ p, box: grown(boxOf(p), LINE_ROOM / 2) }));
    links.forEach(({ s: s2, t }, i) => {
      for (const { p, box } of boxes) if (p !== s2 && p !== t && crosses(s2, t, box)) count += 2;
      for (let j = i + 1; j < links.length; j++) {
        const other = links[j];
        if (other.s === s2 || other.s === t || other.t === s2 || other.t === t) continue;
        const side = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (side(s2, t, other.s) * side(s2, t, other.t) < 0 && side(other.s, other.t, s2) * side(other.s, other.t, t) < 0) count++;
      }
    });
    return count / links.length + SIZE_WEIGHT / Math.min(1, zoomFor(bounds(all), room));
  }
  function createLayout(tree, nameOf, room) {
    const degree = /* @__PURE__ */ new Map();
    for (const { source, target } of tree.edges) for (const key of [source, target]) degree.set(key, (degree.get(key) ?? 0) + 1);
    const aspect = Math.min(2, Math.max(0.6, room.width / room.height));
    const sizesAt = (rootScale) => new Map(
      tree.nodes.map((node) => {
        const scale = node.depth === 0 ? rootScale : 1;
        const half = Math.round((node.depth === 0 ? ROOT_HALF : NODE_HALF) * scale);
        const name = nameOf(node, scale);
        return [node.key, { half, name, wide: Math.max(half, name.width / 2), low: half + NAME_GAP * scale + name.height }];
      })
    );
    const arrange = (sizes, run) => {
      const all = place(tree, sizes, run);
      const byKey = new Map(all.map((p) => [p.node.key, p]));
      const links = tree.edges.map(({ source, target }) => {
        const [a, b] = [degree.get(source), degree.get(target)];
        return { s: byKey.get(source), t: byKey.get(target), strength: 1 / Math.min(a, b), bias: a / (a + b) };
      });
      settle(all, links, aspect);
      return { all, score: untidiness(all, links, room) };
    };
    const runs = Math.max(1, Math.min(TRIES, Math.floor(WORK / (tree.nodes.length * (tree.edges.length + 1)))));
    const plain = sizesAt(1);
    let best = arrange(plain, 0);
    let chosen = 0;
    for (let run = 1; run < runs; run++) {
      const next = arrange(plain, run);
      if (next.score < best.score) [best, chosen] = [next, run];
    }
    const zoom = zoomFor(bounds(best.all), room);
    return zoom < 0.85 ? arrange(sizesAt(Math.min(3, 0.85 / zoom)), chosen).all : best.all;
  }

  // web/modules/dependencies/names.ts
  var LINE_HEIGHT = 1.2;
  var MAX_LINES = 2;
  function createMeasure(family) {
    const context = document.createElement("canvas").getContext("2d");
    return (text, size, weight) => {
      if (!context) return text.length * size * 0.6;
      context.font = `${weight} ${size}px ${family}`;
      return context.measureText(text).width;
    };
  }
  function breakBefore(text, count) {
    const last = (ends) => {
      for (let i = count; i > 0; i--) if (ends(i)) return i;
      return 0;
    };
    return last((i) => text[i] === " " || text[i - 1] === "-") || last((i) => /\p{Lu}/u.test(text[i]) && /\p{Ll}/u.test(text[i - 1])) || count;
  }
  function longestStart(text, fits) {
    if (fits(text.length)) return text.length;
    let low = 1;
    let high = text.length - 1;
    while (low < high) {
      const middle2 = Math.ceil((low + high) / 2);
      if (fits(middle2)) low = middle2;
      else high = middle2 - 1;
    }
    return low;
  }
  function wrapName(text, size, weight, room, measure) {
    const start = (count) => rest.slice(0, count).join("").trimEnd();
    const fits = (part) => measure(part, size, weight) <= room;
    const lines = [];
    let rest = Array.from(text.trim());
    while (rest.length > 0 && lines.length < MAX_LINES) {
      let count = longestStart(rest, (n) => fits(start(n)));
      if (count < rest.length) {
        if (lines.length === MAX_LINES - 1) {
          while (count > 1 && !fits(`${start(count)}…`)) count--;
          lines.push(`${start(count)}…`);
          return finish(true);
        }
        count = breakBefore(rest, count);
      }
      lines.push(rest.slice(0, count).join("").trim());
      rest = Array.from(rest.slice(count).join("").trimStart());
    }
    return finish(false);
    function finish(cut) {
      return { lines, cut, size, width: Math.max(0, ...lines.map((line) => measure(line, size, weight))), height: lines.length * size * LINE_HEIGHT };
    }
  }

  // web/modules/dependencies/graph.ts
  var MIN_ZOOM = 0.15;
  var MAX_ZOOM = 4;
  var FIT_ZOOM = 1.15;
  var NAME_ZOOM = 0.64;
  var NAME_SIZE = 14;
  var NAME_ROOM = 118;
  var ROOT_NAME_ROOM = 160;
  var WHEEL_SPEED = 12e-4;
  var DRAG_START = 3;
  var PARALLEL_GAP = 9;
  var ARROW_GAP = 5;
  var LINE_CLEARANCES = [8, 10.5, 13];
  var MANY_LINES = 60;
  var MARGIN = 28;
  function markOf({ node, half }) {
    const blank = () => {
      const size = half * 1.3;
      return s("svg", { x: -size / 2, y: -size / 2, width: size, height: size, viewBox: "0 0 104 104" }, s("path", { d: CUBE, class: "modranth-dependencies-blank" }));
    };
    const icon = Number(node.project?.icon_url);
    if (icon < 0) return blank();
    return s("g", { "clip-path": `url(#modranth-dependencies-clip-${half})` }, s("svg", { x: -half, y: -half, width: half * 2, height: half * 2, viewBox: `${icon % 8 * 64} ${Math.floor(icon / 8) * 64} 64 64` }, s("image", { href: window.modpack.sheet, width: 512, height: 384 })));
  }
  var meets = (points, box) => points.some((p, i) => i > 0 && crosses(points[i - 1], p, box));
  var linesOf = ({ lines, size }, top) => s("text", { "font-size": size }, ...lines.map((line, i) => s("tspan", { x: 0, y: top + size * (0.95 + i * LINE_HEIGHT) }, line)));
  function trimmed(end, next, p, named, gap) {
    const length = Math.hypot(next.x - end.x, next.y - end.y);
    if (length === 0) return end;
    const [dx, dy] = [(next.x - end.x) / length, (next.y - end.y) / length];
    const nameHalf = p.name.width / 2 + 4;
    const parts = [
      { left: p.x - p.half, top: p.y - p.half, right: p.x + p.half, bottom: p.y + p.half },
      ...named ? [{ left: p.x - nameHalf, top: p.y + p.half, right: p.x + nameHalf, bottom: p.y + p.low + 2 }] : []
    ];
    const leave = Math.max(0, ...parts.map((part) => spanInside(end, dx, dy, part)?.[1] ?? 0)) + gap;
    return leave < length ? { x: end.x + dx * leave, y: end.y + dy * leave } : next;
  }
  function createGraphView(element, tree, footer, onSelect) {
    const room = () => ({ width: Math.max(1, element.clientWidth - 2 * MARGIN), height: Math.max(1, element.clientHeight - MARGIN - footer() - MARGIN / 2) });
    const measure = createMeasure(getComputedStyle(element).fontFamily);
    const placed = createLayout(tree, ({ name, depth }, scale) => wrapName(name, NAME_SIZE * scale, depth === 0 ? 600 : 500, (depth === 0 ? ROOT_NAME_ROOM : NAME_ROOM) * scale, measure), room());
    const indexOf = new Map(placed.map((p, i) => [p.node.key, i]));
    const groups = [];
    const lines = [];
    const viewport = s("g");
    const tagBack = s("rect", { rx: 6 });
    const tagText = s("text", { "font-size": 13, y: 17 });
    const tag = s("g", { class: "modranth-dependencies-tag", visibility: "hidden" }, tagBack, tagText);
    element.append(
      s(
        "defs",
        {},
        ...["required", "optional", "embedded"].map(
          (type) => s("marker", { id: `modranth-dependencies-arrow-${type}`, markerWidth: 9, markerHeight: 8, refX: 8, refY: 4, orient: "auto", markerUnits: "userSpaceOnUse" }, s("path", { d: "M0 0 9 4 0 8Z", class: `modranth-dependencies-arrow modranth-dependencies-${type}` }))
        ),
        ...[...new Set(placed.map((p) => p.half))].map((half) => s("clipPath", { id: `modranth-dependencies-clip-${half}` }, s("rect", { x: -half, y: -half, width: half * 2, height: half * 2, rx: half / 3 })))
      ),
      viewport
    );
    element.classList.toggle("modranth-dependencies-dense", tree.edges.length > MANY_LINES);
    const pairs = /* @__PURE__ */ new Map();
    const pairOf = (e) => [e.source, e.target].sort().join(" ");
    for (const edge of tree.edges) pairs.set(pairOf(edge), [...pairs.get(pairOf(edge)) ?? [], edge]);
    for (const edge of tree.edges) {
      const pair = pairs.get(pairOf(edge));
      const path = s("path", { class: `modranth-dependencies-edge modranth-dependencies-${edge.type}`, "marker-end": `url(#modranth-dependencies-arrow-${edge.type})` });
      const offset = (pair.indexOf(edge) - (pair.length - 1) / 2) * PARALLEL_GAP * (edge.source < edge.target ? 1 : -1);
      lines.push({ edge, from: indexOf.get(edge.source), to: indexOf.get(edge.target), path, offset, route: { points: [], around: /* @__PURE__ */ new Set() } });
      viewport.append(path);
    }
    let frame = 0;
    let follow = true;
    let zoom = 1;
    let pan = { x: 0, y: 0 };
    let selected = null;
    let hovered = null;
    let dragging = false;
    let far = false;
    const drawNode = (index) => {
      const { x, y } = placed[index];
      groups[index].style.transform = `translate(${x}px,${y}px)`;
    };
    const drawLine = ({ from, to, path, offset, route }) => {
      const [a, b] = [placed[from], placed[to]];
      const points = shifted(route.points, offset);
      const [first, last] = [points[0], points.at(-1)];
      const start = trimmed(first, points[1], a, !far || a.node.depth === 0, 0);
      const end = trimmed(last, points.at(-2), b, !far || b.node.depth === 0, ARROW_GAP);
      const covered = points.length === 2 && (end.x - start.x) * (last.x - first.x) + (end.y - start.y) * (last.y - first.y) <= 0;
      path.setAttribute("d", covered ? "" : drawn([start, ...points.slice(1, -1), end]));
    };
    const drawLines = (moved) => {
      const lanes = LINE_CLEARANCES.map((clearance) => obstacles(placed.map((p) => grown(boxOf(p), clearance))));
      lines.forEach((line, lane) => {
        const all = lanes[lane % lanes.length];
        const { from, to, route } = line;
        const [a, b] = [placed[from], placed[to]];
        if (moved && !moved.has(from) && !moved.has(to) && ![...moved].some((i) => route.around.has(i) || meets(route.points, all[i].box))) return;
        line.route = findRoute({ x: a.x, y: a.y }, { x: b.x, y: b.y }, all, (i) => i === from || i === to);
        drawLine(line);
      });
    };
    const drawTag = () => {
      const p = placed[indexOf.get(hovered ?? selected ?? "") ?? -1];
      const needed = p && !dragging && (p.name.cut || far && p.node.depth > 0);
      tag.setAttribute("visibility", needed ? "visible" : "hidden");
      if (!needed) return;
      const width = measure(p.node.name, 13, 600) + 16;
      tagText.textContent = p.node.name;
      tagBack.setAttribute("x", String(-width / 2));
      tagBack.setAttribute("width", String(width));
      tagBack.setAttribute("height", "25");
      tag.style.transform = `translate(${p.x}px,${p.y + p.half + 2}px) scale(${1 / zoom})`;
    };
    const look = () => {
      viewport.style.transform = `translate(${pan.x}px,${pan.y}px) scale(${zoom})`;
      if (far !== zoom < NAME_ZOOM) {
        far = !far;
        element.classList.toggle("modranth-dependencies-far", far);
        lines.forEach(drawLine);
      }
      drawTag();
    };
    const fitView = () => {
      if (!element.clientWidth || !element.clientHeight) return;
      const { width, height } = room();
      const box = bounds(placed);
      zoom = Math.min(zoomFor(box, { width, height }), FIT_ZOOM);
      pan = { x: MARGIN + width / 2 - (box.left + box.right) / 2 * zoom, y: MARGIN + height / 2 - (box.top + box.bottom) / 2 * zoom };
      look();
    };
    const zoomAt = (factor, x, y) => {
      follow = false;
      const next = Math.min(MAX_ZOOM, Math.max(Math.min(MIN_ZOOM, zoom), zoom * factor));
      pan = { x: x - (x - pan.x) * next / zoom, y: y - (y - pan.y) * next / zoom };
      zoom = next;
      look();
    };
    const drag = (event, move, end) => {
      if (event.button !== 0) return;
      event.preventDefault();
      let moved = false;
      const onMove = (e) => {
        if (e.pointerId !== event.pointerId) return;
        const scale = element.getBoundingClientRect().width / element.clientWidth;
        const [dx, dy] = [(e.clientX - event.clientX) / scale, (e.clientY - event.clientY) / scale];
        moved ||= Math.hypot(dx, dy) > DRAG_START;
        if (moved) move(dx, dy);
      };
      const onEnd = (e) => {
        if (e.pointerId !== event.pointerId) return;
        element.removeEventListener("pointermove", onMove);
        element.removeEventListener("pointerup", onEnd);
        element.removeEventListener("pointercancel", onEnd);
        element.classList.remove("modranth-dependencies-dragging");
        end(moved || e.type === "pointercancel");
      };
      if (event.isTrusted) element.setPointerCapture(event.pointerId);
      element.classList.add("modranth-dependencies-dragging");
      element.addEventListener("pointermove", onMove);
      element.addEventListener("pointerup", onEnd);
      element.addEventListener("pointercancel", onEnd);
    };
    const dragNode = (event, index) => {
      const p = placed[index];
      const homes = placed.map(({ x, y }) => ({ x, y }));
      const from = homes[index];
      const place2 = (x, y) => {
        const before = placed.map((q) => ({ x: q.x, y: q.y }));
        placed.forEach((q, i) => Object.assign(q, homes[i]));
        p.x = x;
        p.y = y;
        makeRoom(placed, p);
        const moved = new Set(placed.flatMap((q, i) => q.x !== before[i].x || q.y !== before[i].y ? [i] : []));
        moved.forEach(drawNode);
        drawLines(moved);
      };
      drag(
        event,
        (dx, dy) => {
          follow = false;
          dragging = true;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => place2(from.x + dx / zoom, from.y + dy / zoom));
        },
        (moved) => {
          dragging = false;
          drawTag();
          if (!moved) onSelect(p.node.key);
        }
      );
    };
    placed.forEach((p, index) => {
      const { half, name, node } = p;
      const box = (grow, className) => s("rect", { class: className, x: -half - grow, y: -half - grow, width: (half + grow) * 2, height: (half + grow) * 2, rx: half / 3 + grow });
      const group = s(
        "g",
        { class: `modranth-dependencies-node${node.depth === 0 ? " modranth-dependencies-root" : ""}` },
        box(4, "modranth-dependencies-ring"),
        box(0, "modranth-dependencies-tile"),
        markOf(p),
        linesOf(name, p.low - name.height)
      );
      group.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
        dragNode(event, index);
      });
      group.addEventListener("pointerenter", () => {
        hovered = node.key;
        drawTag();
      });
      group.addEventListener("pointerleave", () => {
        hovered = null;
        drawTag();
      });
      groups.push(group);
      viewport.append(group);
      drawNode(index);
    });
    viewport.append(tag);
    element.addEventListener("pointerdown", (event) => {
      const from = pan;
      drag(
        event,
        (dx, dy) => {
          follow = false;
          pan = { x: from.x + dx, y: from.y + dy };
          look();
        },
        (moved) => {
          if (!moved) onSelect(null);
        }
      );
    });
    element.addEventListener(
      "wheel",
      (event) => {
        if (!event.ctrlKey) return;
        event.preventDefault();
        const box = element.getBoundingClientRect();
        const unit = event.deltaMode === 1 ? 25 : event.deltaMode ? 500 : 1;
        zoomAt(2 ** (-event.deltaY * unit * WHEEL_SPEED * (event.ctrlKey ? 8 : 1)), event.clientX - box.left, event.clientY - box.top);
      },
      { passive: false }
    );
    const resized = new ResizeObserver(() => {
      if (follow) fitView();
    });
    drawLines(null);
    fitView();
    resized.observe(element);
    return {
      select(key) {
        if (selected) groups[indexOf.get(selected)].classList.remove("modranth-dependencies-selected");
        selected = key;
        const near = /* @__PURE__ */ new Set([key]);
        for (const { edge, path } of lines) {
          const touches = edge.source === key || edge.target === key;
          if (touches) near.add(edge.source).add(edge.target);
          path.classList.toggle("modranth-dependencies-dim", key !== null && !touches);
          path.classList.toggle("modranth-dependencies-lit", touches);
        }
        placed.forEach(({ node }, i) => groups[i].classList.toggle("modranth-dependencies-dim", key !== null && !near.has(node.key)));
        if (key) groups[indexOf.get(key)].classList.add("modranth-dependencies-selected");
        drawTag();
      },
      reveal(key) {
        const p = placed[indexOf.get(key) ?? -1];
        if (!p) return;
        const { clientWidth: width, clientHeight: height } = element;
        const [x, y] = [pan.x + p.x * zoom, pan.y + p.y * zoom];
        const edge = 2 * MARGIN;
        if (x > edge && x < width - edge && y > edge && y < height - edge - footer()) return;
        follow = false;
        pan = { x: width / 2 - p.x * zoom, y: height / 2 - p.y * zoom };
        look();
      },
      zoomBy: (factor) => zoomAt(factor, element.clientWidth / 2, element.clientHeight / 2),
      fit() {
        follow = true;
        fitView();
      },
      destroy() {
        cancelAnimationFrame(frame);
        resized.disconnect();
      }
    };
  }

  var modpack_default = { nodes: [["Fabulously Optimized", null, 0, 0, -1], ["LambDynamicLights - Dynamic Lights", "embedded", 1, 1, 0], ["Zoomify (Zoom)", "embedded", 1, 2, 0], ["MixinTrace Reborn", "embedded", 1, 3, 0], ["Better Mount HUD", "embedded", 1, 4, 0], ["ModernFix-mVUS", "embedded", 1, 5, 0], ["BetterGrassify", "embedded", 1, 6, 0], ["Crash Assistant", "embedded", 1, 7, 0], ["Fabric Language Kotlin", "embedded", 1, 8, 0], ["Config Manager", "embedded", 1, 9, 0], ["Text Placeholder API", "embedded", 1, 10, 0], ["Cloth Config API", "embedded", 1, 11, 0], ["Dynamic FPS", "embedded", 1, 12, 0], ["FerriteCore", "embedded", 1, 13, 0], ["Animatica Refabricated", "embedded", 1, 14, 0], ["Sodium", "embedded", 1, 15, 0], ["Renice Shot", "embedded", 1, 16, 0], ["Forge Config API Port", "embedded", 1, 17, 0], ["Debugify", "embedded", 1, 18, 0], ["Lithium", "embedded", 1, 19, 0], ["Cubes Without Borders", "embedded", 1, 20, 0], ["Entity Culling", "embedded", 1, 21, 0], ["YetAnotherConfigLib (YACL)", "embedded", 1, 22, 0], ["Remove Reloading Screen", "embedded", 1, 23, 0], ["Skyboxify", "embedded", 1, 24, 0], ["Fabric API", "embedded", 1, 25, 0], ["Iris Shaders", "embedded", 1, 26, 0], ["Controlify (Controller support)", "embedded", 1, 27, 0], ["ModMenuHelper.zip", "embedded", 1, -1, 0], ["Mod Menu", "embedded", 1, 28, 0], ["Chat Reporting Helper", "embedded", 1, 29, 0], ["Sodium Shadowy Path Blocks (SSPB)", "embedded", 1, 30, 0], ["Reese's Sodium Options", "embedded", 1, 31, 0], ["Ixeris", "embedded", 1, 32, 0], ["Sodium Extra", "embedded", 1, 33, 0], ["More Culling", "embedded", 1, 34, 0], ["[EMF] Entity Model Features", "embedded", 1, 35, 0], ["[ETF] Entity Texture Features", "embedded", 1, 36, 0], ["Cape Provider", "embedded", 1, 37, 0], ["Main Menu Credits", "embedded", 1, 38, 0], ["Continuity", "embedded", 1, 39, 0], ["More Chat History", "embedded", 1, 40, 0], ["Translations for Sodium", "embedded", 1, 41, 0], ["ImmediatelyFast", "embedded", 1, 42, 0], ["Better Block Entities", "embedded", 1, 43, 0], ["KotlinLangForge", "required", 2, 44, 2], ["Greenlight", "optional", 2, 45, 34]], edges: [[0, 1, "embedded"], [0, 2, "embedded"], [0, 3, "embedded"], [0, 4, "embedded"], [0, 5, "embedded"], [0, 6, "embedded"], [0, 7, "embedded"], [0, 8, "embedded"], [0, 9, "embedded"], [0, 10, "embedded"], [0, 11, "embedded"], [0, 12, "embedded"], [0, 13, "embedded"], [0, 14, "embedded"], [0, 15, "embedded"], [0, 16, "embedded"], [0, 17, "embedded"], [0, 18, "embedded"], [0, 19, "embedded"], [0, 20, "embedded"], [0, 21, "embedded"], [0, 22, "embedded"], [0, 23, "embedded"], [0, 24, "embedded"], [0, 25, "embedded"], [0, 26, "embedded"], [0, 27, "embedded"], [0, 28, "embedded"], [0, 29, "embedded"], [0, 30, "embedded"], [0, 31, "embedded"], [0, 32, "embedded"], [0, 33, "embedded"], [0, 34, "embedded"], [0, 35, "embedded"], [0, 36, "embedded"], [0, 37, "embedded"], [0, 38, "embedded"], [0, 39, "embedded"], [0, 40, "embedded"], [0, 41, "embedded"], [0, 42, "embedded"], [0, 43, "embedded"], [0, 44, "embedded"], [1, 25, "required"], [2, 8, "required"], [2, 45, "required"], [2, 25, "required"], [2, 29, "optional"], [2, 22, "required"], [5, 25, "required"], [6, 11, "optional"], [6, 25, "required"], [9, 29, "required"], [12, 25, "required"], [12, 11, "optional"], [12, 29, "optional"], [14, 25, "required"], [16, 29, "optional"], [16, 25, "required"], [16, 11, "optional"], [17, 25, "required"], [17, 29, "optional"], [20, 29, "optional"], [20, 25, "optional"], [20, 11, "optional"], [20, 22, "optional"], [21, 25, "required"], [22, 25, "required"], [23, 17, "optional"], [24, 25, "required"], [24, 22, "required"], [24, 29, "optional"], [26, 15, "required"], [27, 25, "required"], [27, 29, "optional"], [27, 22, "required"], [29, 10, "required"], [29, 25, "required"], [31, 15, "required"], [32, 15, "required"], [32, 34, "optional"], [32, 26, "optional"], [34, 32, "optional"], [34, 15, "required"], [34, 46, "optional"], [34, 26, "optional"], [35, 11, "required"], [36, 37, "required"], [38, 29, "optional"], [38, 25, "required"], [40, 25, "required"], [42, 15, "required"], [44, 15, "required"]] };

  var kinds = { nodes: modpack_default.nodes.map(([name, type, depth, icon, parent], key) => ({ key: String(key), parent: parent < 0 ? null : String(parent), name, type, depth, project: { icon_url: icon } })), edges: modpack_default.edges.map(([source, target, type]) => ({ source: String(source), target: String(target), type })), cut: false };
  Object.assign(window, { modpack: { ...kinds, draw: (element, sheet, footer, onSelect) => {
    window.modpack.sheet = sheet;
    return createGraphView(element, kinds, footer, onSelect);
  } } });
})();
