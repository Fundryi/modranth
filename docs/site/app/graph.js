(() => {
  var SVG = "http://www.w3.org/2000/svg";
  function fill(element, attributes, children) {
    for (const [name, value] of Object.entries(attributes)) {
      if (typeof value === "function") element.addEventListener(name, value);
      else element.setAttribute(name, String(value));
    }
    element.append(...children);
  }
  function h(tag, attributes = {}, ...children) {
    const element = document.createElement(tag);
    fill(element, attributes, children);
    return element;
  }
  function s(tag, attributes = {}, ...children) {
    const element = document.createElementNS(SVG, tag);
    fill(element, attributes, children);
    return element;
  }
  var CUBE = "M51.7 92.5V51.7L16.4 31.3l35.3 20.4L87 31.3 51.7 11 16.4 31.3v40.8l35.3 20.4L87 72V31.3L51.7 11";

  var ENGLISH = "en-US";
  var NAME = /^\s*(\w+)\s*/;
  var CHOICE = /^\s*(=\d+|\w+)\s*\{/;
  var english = /* @__PURE__ */ new Map();
  var compiled = /* @__PURE__ */ new Map();
  var translated = {};
  var current = ENGLISH;
  var forIntl = () => current === ENGLISH ? "en-GB" : current;
  function compile(text2, locale, used = /* @__PURE__ */ new Set()) {
    let at = 0;
    const fail = (why) => {
      throw new Error(`${why} at ${at} in "${text2}"`);
    };
    const sequence = (inside, counting) => {
      const nodes2 = [];
      let plain = "";
      const flush = () => {
        if (plain) nodes2.push(plain);
        plain = "";
      };
      for (; ; ) {
        const char = text2[at];
        if (char === void 0 || char === "}") {
          if (char === void 0 === inside) fail(inside ? "missing }" : "extra }");
          flush();
          return (values, count) => nodes2.flatMap((node) => typeof node === "string" ? [node] : node(values, count));
        }
        at++;
        if (char === "{") {
          flush();
          nodes2.push(placeholder());
        } else if (char === "#" && counting) {
          flush();
          nodes2.push((_values, count = 0) => [new Intl.NumberFormat(locale).format(count)]);
        } else {
          if (char === "'" && text2[at] === "'") at++;
          plain += char;
        }
      }
    };
    const placeholder = () => {
      const name = NAME.exec(text2.slice(at)) ?? fail("no name after {");
      at += name[0].length;
      const key2 = name[1] ?? "";
      used.add(key2);
      if (text2[at] === "}") {
        at++;
        return (values) => {
          const value = values[key2];
          return [typeof value === "number" ? new Intl.NumberFormat(locale).format(value) : value ?? `{${key2}}`];
        };
      }
      const kind = /^,\s*(plural|select)\s*,/.exec(text2.slice(at)) ?? fail("expected } or plural or select");
      at += kind[0].length;
      const plural = kind[1] === "plural";
      const choices = /* @__PURE__ */ new Map();
      for (let choice = CHOICE.exec(text2.slice(at)); choice; choice = CHOICE.exec(text2.slice(at))) {
        at += choice[0].length;
        choices.set(choice[1] ?? "", sequence(true, plural));
        at++;
      }
      const other = choices.get("other") ?? fail('no "other"');
      while (/\s/.test(text2[at] ?? "")) at++;
      if (text2[at] !== "}") fail("missing }");
      at++;
      const rules = plural ? new Intl.PluralRules(locale) : null;
      return (values, count) => {
        const value = values[key2];
        const chosen = rules ? choices.get(`=${Number(value)}`) ?? choices.get(rules.select(Number(value))) : choices.get(String(value));
        return (chosen ?? other)(values, rules ? Number(value) : count);
      };
    };
    return sequence(false, false);
  }
  function partsOf(key2) {
    const known = compiled.get(key2);
    if (known) return known;
    const source = english.get(key2) ?? key2;
    let node;
    try {
      const own = translated[key2];
      node = own === void 0 ? compile(source, "en-GB") : compile(own, forIntl());
    } catch {
      node = compile(source, "en-GB");
    }
    compiled.set(key2, node);
    return node;
  }
  var text = (key2, values = {}) => partsOf(key2)(values).join("");
  function addEnglish(scope, texts) {
    for (const [name, value] of Object.entries(texts)) english.set(`${scope}.${name}`, value);
  }
  function defineTexts(scope, texts) {
    addEnglish(scope, texts);
    const result = {};
    for (const [name, value] of Object.entries(texts)) {
      const key2 = `${scope}.${name}`;
      const withValues = Object.assign((values) => text(key2, values), { parts: (values) => partsOf(key2)(values) });
      Object.defineProperty(result, name, { enumerable: true, get: () => value.includes("{") ? withValues : text(key2) });
    }
    return result;
  }

  var strings = defineTexts("dependencies", {
    title: "Dependencies",
    required: "Required",
    optional: "Optional",
    incompatible: "Incompatible",
    embedded: "Embedded",
    explore: "Show graph",
    showAll: "Show all {count}",
    showLess: "Show less",
    unknownProject: "Unknown project",
    dialogTitle: "Dependency graph",
    loading: "Loading dependencies",
    failed: "The dependency graph could not be loaded.",
    retry: "Try again",
    graphLabel: "Dependency graph. The list next to it holds the same projects.",
    listLabel: "Projects in the graph",
    count: "{count, plural, one {# dependency} other {# dependencies}}",
    shownOf: "{shown} of {count, plural, one {# dependency} other {# dependencies}}",
    filterLabel: "Dependency types shown",
    requiredLines: "{count, plural, =0 {No required dependencies in this graph} one {# required line} other {# required lines}}",
    optionalLines: "{count, plural, =0 {No optional dependencies in this graph} one {# optional line} other {# optional lines}}",
    embeddedLines: "{count, plural, =0 {No embedded dependencies in this graph} one {# embedded line} other {# embedded lines}}",
    cut: "Not the whole tree: the graph stops at {nodes} dependencies or {depth} levels.",
    thisProject: "This project",
    typeAndLevel: "{type}, {level, plural, one {# level} other {# levels}} deep",
    open: "Open project",
    openNamed: "Open project {name}",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    fit: "Fit to view"
  });

  var TYPES = ["required", "optional", "embedded"];
  var OUT = "modranth-dependencies-out";
  var DIM = "modranth-dependencies-dim";
  function createFilter({ tree: tree2, graph, rows, count, selected, select }) {
    const root = tree2.nodes[0].key;
    const total = (type) => tree2.edges.filter((edge) => edge.type === type).length;
    const present = TYPES.filter((type) => total(type) > 0);
    const switches = /* @__PURE__ */ new Map();
    let on = new Set(present);
    const apply = () => {
      const lines = graph.querySelectorAll(".modranth-dependencies-edge");
      const nodes2 = graph.querySelectorAll(".modranth-dependencies-node");
      if (lines.length !== tree2.edges.length || nodes2.length !== tree2.nodes.length) return;
      const shown = /* @__PURE__ */ new Set([root]);
      tree2.edges.forEach((edge, i) => {
        if (on.has(edge.type)) shown.add(edge.source).add(edge.target);
        lines[i].classList.toggle(OUT, !on.has(edge.type));
      });
      tree2.nodes.forEach(({ key: key3 }, i) => {
        nodes2[i].classList.toggle(OUT, !shown.has(key3));
        rows.get(key3).hidden = !shown.has(key3);
      });
      for (const [type, button] of switches) button.setAttribute("aria-pressed", String(on.has(type)));
      const all = tree2.nodes.length - 1;
      count.textContent = shown.size > all ? strings.count({ count: all }) : strings.shownOf({ shown: shown.size - 1, count: all });
      const key2 = selected();
      select(key2 !== null && shown.has(key2) ? key2 : null);
    };
    const flip = (type) => {
      if (!on.delete(type)) on.add(type);
      if (on.size === 0) on = new Set(present);
      apply();
    };
    const entry = (type) => {
      const lines = total(type);
      const sample = s("svg", { class: "modranth-dependencies-sample", viewBox: "0 0 32 8", "aria-hidden": "true" }, s("path", { d: "M2 4H30", class: `modranth-dependencies-edge modranth-dependencies-${type}` }));
      const button = h(
        "button",
        { type: "button", class: "modranth-dependencies-switch", "aria-pressed": String(lines > 0), "aria-label": strings[`${type}Lines`]({ count: lines }), click: () => flip(type) },
        sample,
        strings[type],
        h("span", { class: "modranth-dependencies-lines" }, String(lines))
      );
      if (lines === 0 || present.length < 2) button.disabled = true;
      else switches.set(type, button);
      return button;
    };
    return {
      element: h("div", { class: "modranth-dependencies-legend flex items-center text-sm", role: "group", "aria-label": strings.filterLabel }, ...TYPES.map(entry)),
      shade(key2) {
        if (key2 === null || on.size === present.length) return;
        const near = /* @__PURE__ */ new Set([key2]);
        for (const edge of tree2.edges) if (on.has(edge.type) && (edge.source === key2 || edge.target === key2)) near.add(edge.source).add(edge.target);
        graph.querySelectorAll(".modranth-dependencies-node").forEach((node, i) => {
          if (!near.has(tree2.nodes[i].key)) node.classList.add(DIM);
        });
      }
    };
  }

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

  var GAP = 28;
  var SEPARATE_ROUNDS = 300;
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

  var LINE_HEIGHT = 1.2;
  function createMeasure(family) {
    const context = document.createElement("canvas").getContext("2d");
    return (text2, size, weight) => {
      if (!context) return text2.length * size * 0.6;
      context.font = `${weight} ${size}px ${family}`;
      return context.measureText(text2).width;
    };
  }

  var MIN_ZOOM = 0.15;
  var MAX_ZOOM = 4;
  var FIT_ZOOM = 1.15;
  var NAME_ZOOM = 0.64;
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
  function createGraphView(element, tree2, footer, onSelect) {
    const room = () => ({ width: Math.max(1, element.clientWidth - 2 * MARGIN), height: Math.max(1, element.clientHeight - MARGIN - footer() - MARGIN / 2) });
    const measure = createMeasure(getComputedStyle(element).fontFamily);
    const placed = tree2.nodes.map((node, i) => ({ node, vx: 0, vy: 0, ...window.modpack.placed[i] }));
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
    element.classList.toggle("modranth-dependencies-dense", tree2.edges.length > MANY_LINES);
    const pairs = /* @__PURE__ */ new Map();
    const pairOf = (e) => [e.source, e.target].sort().join(" ");
    for (const edge of tree2.edges) pairs.set(pairOf(edge), [...pairs.get(pairOf(edge)) ?? [], edge]);
    for (const edge of tree2.edges) {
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
      const place = (x, y) => {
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
          frame = requestAnimationFrame(() => place(from.x + dx / zoom, from.y + dy / zoom));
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
        if (!event.ctrlKey && !window.modpack.wheel) return;
        event.preventDefault();
        const box = element.getBoundingClientRect();
        const scale = box.width / element.clientWidth;
        const unit = event.deltaMode === 1 ? 25 : event.deltaMode ? 500 : 1;
        zoomAt(2 ** (-event.deltaY * unit * WHEEL_SPEED * (event.ctrlKey ? 8 : 1)), (event.clientX - box.left) / scale, (event.clientY - box.top) / scale);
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
      select(key2) {
        if (selected) groups[indexOf.get(selected)].classList.remove("modranth-dependencies-selected");
        selected = key2;
        const near = /* @__PURE__ */ new Set([key2]);
        for (const { edge, path } of lines) {
          const touches = edge.source === key2 || edge.target === key2;
          if (touches) near.add(edge.source).add(edge.target);
          path.classList.toggle("modranth-dependencies-dim", key2 !== null && !touches);
          path.classList.toggle("modranth-dependencies-lit", touches);
        }
        placed.forEach(({ node }, i) => groups[i].classList.toggle("modranth-dependencies-dim", key2 !== null && !near.has(node.key)));
        if (key2) groups[indexOf.get(key2)].classList.add("modranth-dependencies-selected");
        drawTag();
      },
      reveal(key2) {
        const p = placed[indexOf.get(key2) ?? -1];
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

  var modpack_default = { nodes: [["Fabulously Optimized", null, 0, 0, -1], ["LambDynamicLights - Dynamic Lights", "embedded", 1, 1, 0], ["Zoomify (Zoom)", "embedded", 1, 2, 0], ["MixinTrace Reborn", "embedded", 1, 3, 0], ["Better Mount HUD", "embedded", 1, 4, 0], ["ModernFix-mVUS", "embedded", 1, 5, 0], ["BetterGrassify", "embedded", 1, 6, 0], ["Crash Assistant", "embedded", 1, 7, 0], ["Fabric Language Kotlin", "embedded", 1, 8, 0], ["Config Manager", "embedded", 1, 9, 0], ["Text Placeholder API", "embedded", 1, 10, 0], ["Cloth Config API", "embedded", 1, 11, 0], ["Dynamic FPS", "embedded", 1, 12, 0], ["FerriteCore", "embedded", 1, 13, 0], ["Animatica Refabricated", "embedded", 1, 14, 0], ["Sodium", "embedded", 1, 15, 0], ["Renice Shot", "embedded", 1, 16, 0], ["Forge Config API Port", "embedded", 1, 17, 0], ["Debugify", "embedded", 1, 18, 0], ["Lithium", "embedded", 1, 19, 0], ["Cubes Without Borders", "embedded", 1, 20, 0], ["Entity Culling", "embedded", 1, 21, 0], ["YetAnotherConfigLib (YACL)", "embedded", 1, 22, 0], ["Remove Reloading Screen", "embedded", 1, 23, 0], ["Skyboxify", "embedded", 1, 24, 0], ["Fabric API", "embedded", 1, 25, 0], ["Iris Shaders", "embedded", 1, 26, 0], ["Controlify (Controller support)", "embedded", 1, 27, 0], ["ModMenuHelper.zip", "embedded", 1, -1, 0], ["Mod Menu", "embedded", 1, 28, 0], ["Chat Reporting Helper", "embedded", 1, 29, 0], ["Sodium Shadowy Path Blocks (SSPB)", "embedded", 1, 30, 0], ["Reese's Sodium Options", "embedded", 1, 31, 0], ["Ixeris", "embedded", 1, 32, 0], ["Sodium Extra", "embedded", 1, 33, 0], ["More Culling", "embedded", 1, 34, 0], ["[EMF] Entity Model Features", "embedded", 1, 35, 0], ["[ETF] Entity Texture Features", "embedded", 1, 36, 0], ["Cape Provider", "embedded", 1, 37, 0], ["Main Menu Credits", "embedded", 1, 38, 0], ["Continuity", "embedded", 1, 39, 0], ["More Chat History", "embedded", 1, 40, 0], ["Translations for Sodium", "embedded", 1, 41, 0], ["ImmediatelyFast", "embedded", 1, 42, 0], ["Better Block Entities", "embedded", 1, 43, 0], ["KotlinLangForge", "required", 2, 44, 2], ["Greenlight", "optional", 2, 45, 34]], edges: [[0, 1, "embedded"], [0, 2, "embedded"], [0, 3, "embedded"], [0, 4, "embedded"], [0, 5, "embedded"], [0, 6, "embedded"], [0, 7, "embedded"], [0, 8, "embedded"], [0, 9, "embedded"], [0, 10, "embedded"], [0, 11, "embedded"], [0, 12, "embedded"], [0, 13, "embedded"], [0, 14, "embedded"], [0, 15, "embedded"], [0, 16, "embedded"], [0, 17, "embedded"], [0, 18, "embedded"], [0, 19, "embedded"], [0, 20, "embedded"], [0, 21, "embedded"], [0, 22, "embedded"], [0, 23, "embedded"], [0, 24, "embedded"], [0, 25, "embedded"], [0, 26, "embedded"], [0, 27, "embedded"], [0, 28, "embedded"], [0, 29, "embedded"], [0, 30, "embedded"], [0, 31, "embedded"], [0, 32, "embedded"], [0, 33, "embedded"], [0, 34, "embedded"], [0, 35, "embedded"], [0, 36, "embedded"], [0, 37, "embedded"], [0, 38, "embedded"], [0, 39, "embedded"], [0, 40, "embedded"], [0, 41, "embedded"], [0, 42, "embedded"], [0, 43, "embedded"], [0, 44, "embedded"], [1, 25, "required"], [2, 8, "required"], [2, 45, "required"], [2, 25, "required"], [2, 29, "optional"], [2, 22, "required"], [5, 25, "required"], [6, 11, "optional"], [6, 25, "required"], [9, 29, "required"], [12, 25, "required"], [12, 11, "optional"], [12, 29, "optional"], [14, 25, "required"], [16, 11, "optional"], [16, 29, "optional"], [16, 25, "required"], [17, 25, "required"], [17, 29, "optional"], [20, 29, "optional"], [20, 25, "optional"], [20, 11, "optional"], [20, 22, "optional"], [21, 25, "required"], [22, 25, "required"], [23, 17, "optional"], [24, 29, "optional"], [24, 25, "required"], [24, 22, "required"], [26, 15, "required"], [27, 25, "required"], [27, 29, "optional"], [27, 22, "required"], [29, 10, "required"], [29, 25, "required"], [31, 15, "required"], [32, 15, "required"], [32, 34, "optional"], [32, 26, "optional"], [34, 32, "optional"], [34, 15, "required"], [34, 46, "optional"], [34, 26, "optional"], [35, 11, "required"], [36, 37, "required"], [38, 29, "optional"], [38, 25, "required"], [40, 25, "required"], [42, 15, "required"], [44, 15, "required"]], keys: ["1KVo5zza", "yBW8D80W", "w7ThoJFB", "Ok6FyXJ9", "kqJFAPU9", "TjSm1wrD", "m5T5xmUy", "ix1qq8Ux", "Ha28R6CL", "jlNms3Jp", "eXts2L7r", "9s6osm5g", "LQ3K71Q1", "uXXizFIs", "xEyZuswh", "AANobbMI", "ZDCwiIc3", "ohNO6lps", "QwxR6Gcd", "gvQqBUqZ", "ETlrkaYF", "NNAgCjsB", "1eAoo2KR", "ZP7xHXtw", "DWuwk8aA", "P7dR8mSH", "YL57xq9U", "DOUdJVEm", "ModMenuHelper.zip", "mOgUt4GM", "tN4E9NfV", "EIa1eiMm", "Bh37bMuy", "p8RJPJIC", "PtjYWJkn", "51shyZVL", "4I1XuqiY", "BVzZfTc1", "orXAsira", "qJDfP7WN", "1IjD5062", "8qkXwOnk", "yfDziwn1", "5ZwdcRci", "ONZm0H7Y", "1vrSzlao", "EE4vxUHj"], placed: [{ x: -9.807357915337866, y: -156.30851402616483, half: 40, low: 68.73229773540137, wide: 92.36875915527344, name: { lines: ["Fabulously Optimized"], cut: false, size: 17.64263896033418, width: 184.73751831054688, height: 21.171166752401017 } }, { x: 112.59514592055756, y: 151.89298573919643, half: 22, low: 61.6, wide: 58.26947784423828, name: { lines: ["LambDynamic", "Lights - Dynami…"], cut: true, size: 14, width: 116.53895568847656, height: 33.6 } }, { x: -27.285423537450264, y: 151.84235029791407, half: 22, low: 44.8, wide: 53.61109161376953, name: { lines: ["Zoomify (Zoom)"], cut: false, size: 14, width: 107.22218322753906, height: 16.8 } }, { x: 292.7113444910565, y: -108.13140053321808, half: 22, low: 61.6, wide: 36.374610900878906, name: { lines: ["MixinTrace", "Reborn"], cut: false, size: 14, width: 72.74922180175781, height: 33.6 } }, { x: 379.42588572933505, y: 115.29672773925886, half: 22, low: 61.6, wide: 43.95628356933594, name: { lines: ["Better Mount", "HUD"], cut: false, size: 14, width: 87.91256713867188, height: 33.6 } }, { x: -184.64766096447923, y: -81.97773395744215, half: 22, low: 61.6, wide: 38.646629333496094, name: { lines: ["ModernFix-", "mVUS"], cut: false, size: 14, width: 77.29325866699219, height: 33.6 } }, { x: 50.61515051941587, y: 358.17513707053894, half: 22, low: 44.8, wide: 48.33128356933594, name: { lines: ["BetterGrassify"], cut: false, size: 14, width: 96.66256713867188, height: 16.8 } }, { x: 251.6199605102669, y: 114.99941934825353, half: 22, low: 44.8, wide: 52.842979431152344, name: { lines: ["Crash Assistant"], cut: false, size: 14, width: 105.68595886230469, height: 16.8 } }, { x: 196.4664183905075, y: 304.4630613069194, half: 22, low: 61.6, wide: 55.726524353027344, name: { lines: ["Fabric Language", "Kotlin"], cut: false, size: 14, width: 111.45304870605469, height: 33.6 } }, { x: 32.02165916481792, y: 57.09298573919645, half: 22, low: 44.8, wide: 53.601173400878906, name: { lines: ["Config Manager"], cut: false, size: 14, width: 107.20234680175781, height: 16.8 } }, { x: -81.41037665955992, y: 246.5903069549026, half: 22, low: 61.6, wide: 55.98004913330078, name: { lines: ["Text Placeholder", "API"], cut: false, size: 14, width: 111.96009826660156, height: 33.6 } }, { x: 57.65330320797399, y: 263.43082407952204, half: 22, low: 44.8, wide: 55.1622314453125, name: { lines: ["Cloth Config API"], cut: false, size: 14, width: 110.324462890625, height: 16.8 } }, { x: -209.33584305024937, y: 213.71931837286866, half: 22, low: 44.8, wide: 44.0184326171875, name: { lines: ["Dynamic FPS"], cut: false, size: 14, width: 88.036865234375, height: 16.8 } }, { x: -146.5604549912806, y: 118.91931837286867, half: 22, low: 44.8, wide: 37.7567138671875, name: { lines: ["FerriteCore"], cut: false, size: 14, width: 75.513427734375, height: 16.8 } }, { x: -324.1453393771484, y: 181.0973663277204, half: 22, low: 61.6, wide: 42.85258483886719, name: { lines: ["Animatica", "Refabricated"], cut: false, size: 14, width: 85.70516967773438, height: 33.6 } }, { x: 22.43041814957669, y: -269.02175476781144, half: 22, low: 44.8, wide: 25.18853759765625, name: { lines: ["Sodium"], cut: false, size: 14, width: 50.3770751953125, height: 16.8 } }, { x: -291.2596083829079, y: -116.77848104347487, half: 22, low: 44.8, wide: 39.97900390625, name: { lines: ["Renice Shot"], cut: false, size: 14, width: 79.9580078125, height: 16.8 } }, { x: -451.17934358857417, y: 152.76245352446162, half: 22, low: 61.6, wide: 56.181419372558594, name: { lines: ["Forge Config API", "Port"], cut: false, size: 14, width: 112.36283874511719, height: 33.6 } }, { x: -242.53637692680667, y: 86.29736632772043, half: 22, low: 44.8, wide: 30.314254760742188, name: { lines: ["Debugify"], cut: false, size: 14, width: 60.628509521484375, height: 16.8 } }, { x: -325.43711761374243, y: 80.34545497862456, half: 22, low: 44.8, wide: 24.67646026611328, name: { lines: ["Lithium"], cut: false, size: 14, width: 49.35292053222656, height: 16.8 } }, { x: -585.1518109509752, y: 79.66714034759676, half: 22, low: 61.6, wide: 49.869972229003906, name: { lines: ["Cubes Without", "Borders"], cut: false, size: 14, width: 99.73994445800781, height: 33.6 } }, { x: -579.5065858871528, y: 191.16845667051516, half: 22, low: 44.8, wide: 44.20734405517578, name: { lines: ["Entity Culling"], cut: false, size: 14, width: 88.41468811035156, height: 16.8 } }, { x: -573.1067256436289, y: -31.93285965240323, half: 22, low: 61.6, wide: 57.44171142578125, name: { lines: ["YetAnother", "ConfigLib (YACL)"], cut: false, size: 14, width: 114.8834228515625, height: 33.6 } }, { x: -650.6557292372213, y: -145.4577711121597, half: 22, low: 61.6, wide: 58.43354034423828, name: { lines: ["Remove", "Reloading Screen"], cut: false, size: 14, width: 116.86708068847656, height: 33.6 } }, { x: -392.15449121721787, y: -116.84269792140145, half: 22, low: 44.8, wide: 32.97405242919922, name: { lines: ["Skyboxify"], cut: false, size: 14, width: 65.94810485839844, height: 16.8 } }, { x: -354.64260709024495, y: -14.914818208937596, half: 22, low: 44.8, wide: 33.97333526611328, name: { lines: ["Fabric API"], cut: false, size: 14, width: 67.94667053222656, height: 16.8 } }, { x: -360.81670713634105, y: -323.17152313306826, half: 22, low: 44.8, wide: 39.55890655517578, name: { lines: ["Iris Shaders"], cut: false, size: 14, width: 79.11781311035156, height: 16.8 } }, { x: -508.68375951927294, y: -143.43417597532164, half: 22, low: 61.6, wide: 55.6270751953125, name: { lines: ["Controlify", "(Controller sup…"], cut: true, size: 14, width: 111.254150390625, height: 33.6 } }, { x: -354.91206754278403, y: -228.44269792140148, half: 22, low: 61.6, wide: 33.63776397705078, name: { lines: ["ModMenu", "Helper.zip"], cut: false, size: 14, width: 67.27552795410156, height: 33.6 } }, { x: -187.80832969638448, y: -176.72052163805967, half: 22, low: 44.8, wide: 35.47227478027344, name: { lines: ["Mod Menu"], cut: false, size: 14, width: 70.94454956054688, height: 16.8 } }, { x: -97.68844011781012, y: -357.5062751228743, half: 22, low: 61.6, wide: 50.67786407470703, name: { lines: ["Chat Reporting", "Helper"], cut: false, size: 14, width: 101.35572814941406, height: 33.6 } }, { x: -234.8136476638823, y: -288.3205216380597, half: 22, low: 61.6, wide: 58.53545379638672, name: { lines: ["Sodium Shadowy", "Path Blocks (SS…"], cut: true, size: 14, width: 117.07090759277344, height: 33.6 } }, { x: 156.59609770537108, y: -312.49387170836405, half: 22, low: 61.6, wide: 52.867835998535156, name: { lines: ["Reese's Sodium", "Options"], cut: false, size: 14, width: 105.73567199707031, height: 33.6 } }, { x: -198.27709323640147, y: -383.06330931867717, half: 22, low: 44.8, wide: 22, name: { lines: ["Ixeris"], cut: false, size: 14, width: 35.77055358886719, height: 16.8 } }, { x: -47.31519145716923, y: -458.4501946675733, half: 22, low: 44.8, wide: 44.36394500732422, name: { lines: ["Sodium Extra"], cut: false, size: 14, width: 88.72789001464844, height: 16.8 } }, { x: 173.39491253140386, y: -29.623886200755784, half: 22, low: 44.8, wide: 42.054649353027344, name: { lines: ["More Culling"], cut: false, size: 14, width: 84.10929870605469, height: 16.8 } }, { x: 289.0603204951283, y: -364.2894440277823, half: 22, low: 61.6, wide: 51.684608459472656, name: { lines: ["[EMF] Entity", "Model Features"], cut: false, size: 14, width: 103.36921691894531, height: 33.6 } }, { x: 424.9160462295214, y: -331.1821977001799, half: 22, low: 61.6, wide: 56.258460998535156, name: { lines: ["[ETF] Entity", "Texture Features"], cut: false, size: 14, width: 112.51692199707031, height: 33.6 } }, { x: 28.40344830992425, y: -363.74291040407394, half: 22, low: 44.8, wide: 47.414024353027344, name: { lines: ["Cape Provider"], cut: false, size: 14, width: 94.82804870605469, height: 16.8 } }, { x: 274.14929987883926, y: -252.75666511426903, half: 22, low: 61.6, wide: 36.78477478027344, name: { lines: ["Main Menu", "Credits"], cut: false, size: 14, width: 73.56954956054688, height: 33.6 } }, { x: 61.575002303491, y: -37.644852601129145, half: 22, low: 44.8, wide: 34.542579650878906, name: { lines: ["Continuity"], cut: false, size: 14, width: 69.08515930175781, height: 16.8 } }, { x: 373.899238843683, y: -219.660218218967, half: 22, low: 61.6, wide: 34.96516418457031, name: { lines: ["More Chat", "History"], cut: false, size: 14, width: 69.93032836914062, height: 33.6 } }, { x: 176.19474292855648, y: -141.15666511426903, half: 22, low: 61.6, wide: 52.141990661621094, name: { lines: ["Translations for", "Sodium"], cut: false, size: 14, width: 104.28398132324219, height: 33.6 } }, { x: 412.30268088028214, y: -79.99304284226685, half: 22, low: 44.8, wide: 55.28155517578125, name: { lines: ["ImmediatelyFast"], cut: false, size: 14, width: 110.5631103515625, height: 16.8 } }, { x: 284.3682096505445, y: 3.3994193482535273, half: 22, low: 61.6, wide: 40.91864776611328, name: { lines: ["Better Block", "Entities"], cut: false, size: 14, width: 81.83729553222656, height: 33.6 } }, { x: 253.165976629759, y: 209.73023922972513, half: 22, low: 44.8, wide: 54.394126892089844, name: { lines: ["KotlinLangForge"], cut: false, size: 14, width: 108.78825378417969, height: 16.8 } }, { x: 114.67458561826263, y: -458.4718984738866, half: 22, low: 44.8, wide: 34.818504333496094, name: { lines: ["Greenlight"], cut: false, size: 14, width: 69.63700866699219, height: 16.8 } }] };

  var key = (n) => modpack_default.keys[n];
  var nodes = modpack_default.nodes.map(([name, type, depth, icon, parent], n) => ({ key: key(n), parent: parent < 0 ? null : key(parent), name, type, depth, project: { icon_url: icon } }));
  var edges = modpack_default.edges.map(([source, target, type]) => ({ source: key(source), target: key(target), type }));
  var tree = { nodes, edges, cut: false };
  var pack = { nodes, edges, placed: modpack_default.placed, sheet: "", wheel: false, draw: (element, sheet, footer, onSelect) => {
    pack.sheet = sheet;
    return createGraphView(element, tree, footer, onSelect);
  }, filter: (spec) => createFilter({ tree, ...spec }) };
  Object.assign(window, { modpack: pack });
})();
