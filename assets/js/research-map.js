/**
 * Research map (home page): every paper as a dot, drawn once, in its primary area.
 *
 *   "By area"   one circle per area, all in one picture; gray bands join areas
 *               that share cross-listed papers
 *   "Over time" the same dots, moved to one row per area and one column per year
 *
 * Data comes from the JSON block #map-data, written by _layouts/home-custom.html
 * from _data/research_areas.yml, _data/publications.yml and _data/paper_links.yml.
 * A paper added to publications.yml appears here with no other step.
 *
 * A book with an area in publications.yml is on the map too: a dot with two
 * white lines across it. It opens the book's page (its link in publications.yml,
 * else the one on the Books page), or the Books page when there is none.
 *
 * Pointing at a dot fades the rest of the map and keeps lit the papers linked to
 * it (paper_links.yml) and the areas it is cross-listed in. A dot is a link to
 * the paper itself (published version, else preprint), opened in a new tab; a
 * paper with no address on the site links to its entry on the Research page. An
 * area name or circle links to the Research page filtered to that area.
 *
 * The idea of a research map is Yiqing Xu's (yiqingxu.org); this code is new.
 */

(function () {
  "use strict";

  var section = document.getElementById("research-map");
  var host = document.getElementById("map-body");
  var dataEl = document.getElementById("map-data");
  if (!section || !host || !dataEl) { return; }

  var D;
  try { D = JSON.parse(dataEl.textContent); } catch (e) { return; }

  var SVG = "http://www.w3.org/2000/svg";
  var NEUTRAL = "#8c8c8c";
  var INK = "#191919";
  var BAND_MIN = 2;      // areas are joined by a band when they share this many papers
  var GLIDE = 650;       // ms, the move between the two views
  var GROW = 1.5;        // how much the dot under the pointer grows
  var REACH = 40;        // neighbors this close to it step aside
  var FIELD = 54;        // dots this close to the pointer drift away from it
  var still = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // ---- Data ----

  var strandById = {};
  D.strands.forEach(function (s) { strandById[s.id] = s; });
  var areaById = {};
  D.areas.forEach(function (a) { areaById[a.id] = a; });

  function colorOf(areaId) {
    var a = areaById[areaId];
    var s = a && strandById[a.strand];
    return (s && s.color) || NEUTRAL;
  }

  var papers = D.papers.filter(function (p) { return areaById[p.area]; });
  if (!papers.length) { return; }
  var nBooks = papers.filter(function (p) { return p.type === "book"; }).length;
  var paperById = {};
  papers.forEach(function (p) {
    paperById[p.id] = p;
    p.also = (p.also || []).filter(function (id) { return areaById[id]; });
    p.nb = [];                                   // linked papers
    p.x = p.y = 0; p.bs = 1;                     // place and size in the view on screen
    p.dx = p.dy = p.tx = p.ty = 0;               // a small offset, eased toward (tx, ty)
    p.hs = p.ths = 1;                            // grows under the pointer
  });

  var byArea = {};
  papers.forEach(function (p) { (byArea[p.area] = byArea[p.area] || []).push(p); });
  var shown = D.areas.filter(function (a) { return byArea[a.id]; })
    .sort(function (a, b) { return a.order - b.order; });
  shown.forEach(function (a) {
    byArea[a.id].sort(function (x, y) { return x.year - y.year; });   // oldest in the middle of the circle
  });

  // Paper-to-paper links, hand-written in _data/paper_links.yml.
  var links = [];
  (D.links || []).forEach(function (l) {
    var a = paperById[l.a], b = paperById[l.b];
    if (!a || !b || a === b) { return; }
    links.push({ a: a, b: b, why: l.why || "", strong: !!l.strong });
    a.nb.push({ paper: b, why: l.why || "" });
    b.nb.push({ paper: a, why: l.why || "" });
  });

  // Areas that share cross-listed papers.
  var pairCount = {};
  papers.forEach(function (p) {
    p.also.forEach(function (other) {
      var k = [p.area, other].sort().join("|");
      pairCount[k] = (pairCount[k] || 0) + 1;
    });
  });

  var order = [];        // dots in reading order, for the arrow keys
  shown.forEach(function (a) { byArea[a.id].forEach(function (p) { order.push(p); }); });

  // ---- Small helpers ----

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }

  function s(tag, attrs, parent) {
    var e = document.createElementNS(SVG, tag);
    for (var k in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, k)) { e.setAttribute(k, attrs[k]); }
    }
    if (parent) { parent.appendChild(e); }
    return e;
  }

  var ruler = document.createElement("canvas").getContext("2d");
  function textW(str, px, weight) {
    if (!ruler) { return str.length * px * 0.56; }
    ruler.font = (weight || 400) + " " + px + "px 'Helvetica Neue', Arial, sans-serif";
    return ruler.measureText(str).width * 1.05;
  }

  function wrapText(str, px, maxW, weight) {
    var words = str.split(/\s+/), lines = [], line = "";
    words.forEach(function (w) {
      var next = line ? line + " " + w : w;
      if (line && textW(next, px, weight) > maxW) { lines.push(line); line = w; } else { line = next; }
    });
    if (line) { lines.push(line); }
    return lines;
  }

  function shortAuthors(text) {
    return text.length > 110 ? text.slice(0, 107).replace(/[\s,]+\S*$/, "") + " \u2026" : text;
  }

  function shortTitle(text) {
    var t = text.split(/[:?]/)[0];
    return t.length > 58 ? t.slice(0, 56).replace(/\s+\S*$/, "") + "\u2026" : t;
  }

  function nameOf(a) { return a.short || a.name; }

  // ---- Layout: where everything goes at a given width ----

  // Circles (each with its name underneath) start at their anchor and are
  // pushed apart until none overlap.
  function relax(boxes, W) {
    var GAP = 12;
    function half(b) { return Math.max(b.r, b.lw / 2); }
    function bottom(b) { return b.y + b.r + 6 + b.lh; }
    for (var it = 0; it < 500; it++) {
      var moved = false;
      for (var i = 0; i < boxes.length; i++) {
        for (var j = i + 1; j < boxes.length; j++) {
          var a = boxes[i], b = boxes[j];
          var ox = Math.min(a.x + half(a), b.x + half(b)) - Math.max(a.x - half(a), b.x - half(b)) + GAP;
          var oy = Math.min(bottom(a), bottom(b)) - Math.max(a.y - a.r, b.y - b.r) + GAP;
          if (ox <= 0.01 || oy <= 0.01) { continue; }
          moved = true;
          if (ox < oy) {
            var sx = a.x <= b.x ? -1 : 1;
            a.x += sx * ox / 2; b.x -= sx * ox / 2;
          } else {
            var sy = a.y <= b.y ? -1 : 1;
            a.y += sy * oy / 2; b.y -= sy * oy / 2;
          }
        }
      }
      boxes.forEach(function (b) {
        b.x = Math.max(half(b) + 6, Math.min(W - half(b) - 6, b.x));
        b.y = Math.max(b.r + 8, b.y);
      });
      if (!moved) { break; }
    }
  }

  function layout(W) {
    var L = { W: W, tall: W < 620, areas: {}, rows: [] };
    var dot = L.tall ? 4.5 : Math.max(4.5, Math.min(6.5, W / 145));
    var pitch = dot * 1.38;                      // spacing of the spiral that fills a circle
    var fs = L.tall ? 11 : (W < 760 ? 12 : 13);
    var lineH = Math.round(fs * 1.25);
    L.dot = dot; L.fs = fs; L.lineH = lineH;

    var boxes = shown.map(function (a) {
      var n = byArea[a.id].length;
      var A = L.areas[a.id] = { id: a.id, n: n, r: pitch * Math.sqrt(n) + dot + 6 };
      return A;
    });

    function label(A, a, maxW) {
      A.lines = wrapText(nameOf(a), fs, maxW, 600);
      A.lw = 0;
      A.lines.forEach(function (str, j) {
        var w = textW(str, fs, 600) + (j === A.lines.length - 1 ? textW(" " + A.n, fs) : 0);
        A.lw = Math.max(A.lw, w);
      });
      A.lh = A.lines.length * lineH;
    }

    if (L.tall) {
      // Phone: rows of three or four circles, in strand order.
      var cols = W >= 500 ? 4 : 3, cw = W / cols, y = 8;
      for (var i = 0; i < shown.length; i += cols) {
        var row = shown.slice(i, i + cols), maxR = 0, maxL = 0;
        row.forEach(function (a) {
          var A = L.areas[a.id];
          label(A, a, cw - 8);
          maxR = Math.max(maxR, A.r); maxL = Math.max(maxL, A.lh);
        });
        var left = (W - row.length * cw) / 2;
        row.forEach(function (a, k) {
          var A = L.areas[a.id];
          A.x = left + (k + 0.5) * cw; A.y = y + maxR;
        });
        y += 2 * maxR + 6 + maxL + 14;
      }
      L.H = Math.ceil(y);
    } else {
      var H0 = Math.max(430, Math.round(W * 0.52));
      shown.forEach(function (a, i) {
        var A = L.areas[a.id];
        label(A, a, Math.max(2 * A.r + 34, 128));
        var m = a.map;
        A.x = m ? m[0] / 100 * W : W / 2 + (i % 2 ? 40 : -40);
        A.y = m ? m[1] / 100 * H0 : H0 / 2 + (i - shown.length / 2) * 6;
      });
      relax(boxes, W);
      var low = 0;
      boxes.forEach(function (b) { low = Math.max(low, b.y + b.r + 6 + b.lh); });
      L.H = Math.ceil(low + 10);
    }

    // Dots: a spiral from the middle of each circle.
    shown.forEach(function (a) {
      var A = L.areas[a.id];
      byArea[a.id].forEach(function (p, k) {
        var rad = pitch * Math.sqrt(k + 0.5), ang = k * 2.399963;   // the golden angle fills a disc evenly
        p.m = [A.x + rad * Math.cos(ang), A.y + rad * Math.sin(ang)];
      });
    });

    // Over time: a row per area, a column per year, "Forthcoming" last.
    var real = papers.filter(function (p) { return p.year < 9990; }).map(function (p) { return p.year; });
    var minY = Math.min.apply(null, real), maxY = Math.max.apply(null, real);
    var hasForth = papers.some(function (p) { return p.year >= 9990; });
    var labelW = 0;
    if (!L.tall) {
      shown.forEach(function (a) { labelW = Math.max(labelW, textW(nameOf(a), 12, 600)); });
      labelW = Math.ceil(labelW) + 16;
    }
    var x0 = labelW + 8, x1 = W - 8;
    var slots = (maxY - minY) + (hasForth ? 2.5 : 1);
    var step = (x1 - x0) / slots;
    var rt = Math.min(dot, 5.5, step / 2 - 0.6), rise = 2 * rt + 1.5;
    function xOf(year) { return x0 + ((year >= 9990 ? maxY + 1.5 : year) - minY + 0.5) * step; }
    L.rt = rt; L.x0 = x0; L.x1 = x1; L.labelW = labelW; L.xOf = xOf;
    L.ticks = [];
    for (var ty = Math.ceil(minY / 5) * 5; ty <= maxY; ty += 5) { L.ticks.push(ty); }

    var cy = 8, prev = null;
    shown.forEach(function (a) {
      if (prev && prev !== a.strand) { cy += 8; }   // a little air between strands
      prev = a.strand;
      var colsOf = {}, tallest = 1;
      byArea[a.id].forEach(function (p) {
        var key = p.year >= 9990 ? "f" : p.year;
        (colsOf[key] = colsOf[key] || []).push(p);
      });
      Object.keys(colsOf).forEach(function (k) { tallest = Math.max(tallest, colsOf[k].length); });
      var top = cy + (L.tall ? 17 : 0);
      var base = top + Math.max(24, tallest * rise + 8);
      Object.keys(colsOf).forEach(function (k) {
        colsOf[k].forEach(function (p, j) { p.t = [xOf(p.year), base - 3 - rt - j * rise]; });
      });
      L.rows.push({ id: a.id, top: cy, base: base });
      cy = base + 5;
    });
    L.axisY = cy;
    var lastTick = L.ticks.length ? xOf(L.ticks[L.ticks.length - 1]) : 0;
    L.hasForth = hasForth;
    L.forthLow = hasForth && L.ticks.length && (x1 - 2 - 66 < lastTick + 18);   // would run into the last year
    L.Ht = Math.ceil(cy + (L.forthLow ? 34 : 22));
    return L;
  }

  // ---- Drawing ----

  var L = null, svg = null, clip = null, view = "areas";
  var areaEls = {}, rowEls = {}, bandEls = [], alsoG = null;

  function isBook(p) { return p.type === "book"; }

  // The two white lines across a book's dot.
  function bookLines(parent, r, cx, cy) {
    var off = r * 0.36, half = Math.sqrt(r * r - off * off) - 0.5, w = Math.max(1, r * 0.24).toFixed(2);
    [-off, off].forEach(function (dy) {
      s("line", { "class": "map-dot-book", x1: (cx - half).toFixed(2), x2: (cx + half).toFixed(2), y1: (cy + dy).toFixed(2), y2: (cy + dy).toFixed(2), stroke: "#ffffff", "stroke-width": w }, parent);
    });
  }

  // One paper or book. Filled: published. Open ring: working paper. Extra ring:
  // award. Two white lines across: book.
  function makeDot(p, r, parent) {
    var color = colorOf(p.area), book = isBook(p);
    var attrs = {
      "class": "map-dot",
      href: p.url || (book ? D.books : D.research + "?open=" + encodeURIComponent(p.id)),
      "data-id": p.id,
      "data-area": p.area,
      tabindex: "-1",
      "aria-label": p.title + (p.venue ? ", " + p.venue : "") + (p.yearText ? ", " + p.yearText : "") +
        (book ? (p.url ? ". Book. Opens the book's page in a new tab" : ". Book. Opens the Books page")
          : (p.url ? ". Opens the paper in a new tab" : ". Opens this paper's entry on the Research page"))
    };
    if (p.url) { attrs.target = "_blank"; attrs.rel = "noopener"; }
    var a = s("a", attrs, parent);
    s("circle", { r: r + 3.5, fill: "transparent", "class": "map-dot-hit" }, a);
    if (book) {
      if (p.award) { s("circle", { r: r + 1.2, fill: "#ffffff", stroke: INK, "stroke-width": 1.3, "class": "map-dot-award" }, a); }
      var rb = p.award ? r - 1.4 : r;
      s("circle", { r: rb, fill: color, stroke: "#ffffff", "stroke-width": p.award ? 0 : 1, "class": "map-dot-mark" }, a);
      bookLines(a, rb, 0, 0);
    } else if (p.award) {
      s("circle", { r: r + 1.2, fill: "#ffffff", stroke: INK, "stroke-width": 1.3, "class": "map-dot-award" }, a);
      s("circle", { r: r - 1.4, fill: color, "class": "map-dot-mark" }, a);
    } else if (p.type === "working_paper" || p.type === "under_review") {
      s("circle", { r: r + 1, fill: "#ffffff" }, a);
      s("circle", { r: r - 1, fill: "#ffffff", stroke: color, "stroke-width": 2, "class": "map-dot-mark" }, a);
    } else {
      s("circle", { r: r, fill: color, stroke: "#ffffff", "stroke-width": 1, "class": "map-dot-mark" }, a);
    }
    p.el = a;
    return a;
  }

  function areaHref(a) { return D.research + "?area=" + encodeURIComponent(a.id); }

  function areaTitle(a) {
    var nb = byArea[a.id].filter(isBook).length, n = byArea[a.id].length - nb;
    return a.name + ", " + n + (n === 1 ? " paper" : " papers") + (nb ? " and " + nb + (nb === 1 ? " book" : " books") : "") +
      ". Opens the Research page with this area's papers";
  }

  function bandPath(A, B) {
    if (A.x > B.x) { var swap = A; A = B; B = swap; }   // always drawn left to right, so every band bows the same way
    var dx = B.x - A.x, dy = B.y - A.y, d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
    var xa = A.x + ux * A.r, ya = A.y + uy * A.r, xb = B.x - ux * B.r, yb = B.y - uy * B.r;
    var bend = 0.1 * Math.max(0, d - A.r - B.r);
    var mx = (xa + xb) / 2 - uy * bend, my = (ya + yb) / 2 + ux * bend;
    return "M" + xa.toFixed(1) + "," + ya.toFixed(1) + " Q" + mx.toFixed(1) + "," + my.toFixed(1) + " " + xb.toFixed(1) + "," + yb.toFixed(1);
  }

  function build() {
    var W = Math.max(280, Math.floor(host.clientWidth || 600));
    L = layout(W);
    unfocus(true);
    host.textContent = "";
    areaEls = {}; rowEls = {}; bandEls = [];

    clip = h("div", "map-clip");
    var Hmax = Math.max(L.H, L.Ht);
    svg = s("svg", {
      "class": "map-svg", width: W, height: Hmax, viewBox: "0 0 " + W + " " + Hmax,
      role: "group", "aria-label": "Map of " + (papers.length - nBooks) + " papers" + (nBooks ? " and " + nBooks + (nBooks === 1 ? " book" : " books") : "") + " in " + shown.length + " research areas"
    }, clip);

    // Bands between areas that share papers. Not on a phone: there the circles
    // sit in a grid, and bands across a grid are a tangle.
    var bandG = s("g", { "class": "map-bands", "aria-hidden": "true" }, svg);
    Object.keys(pairCount).forEach(function (k) {
      var n = pairCount[k];
      if (n < BAND_MIN || L.tall) { return; }
      var ids = k.split("|"), A = L.areas[ids[0]], B = L.areas[ids[1]];
      if (!A || !B) { return; }
      var e = s("path", { "class": "map-band", d: bandPath(A, B), "stroke-width": (1 + 0.7 * n).toFixed(1), "data-a": ids[0], "data-b": ids[1], "data-n": n }, bandG);
      bandEls.push({ a: ids[0], b: ids[1], el: e });
    });

    // A white disc under each circle, so that bands pass behind the circles.
    // The discs are below the lines between papers: those have to show inside
    // a circle too, since most linked papers share an area.
    var backG = s("g", { "class": "map-backs", "aria-hidden": "true" }, svg);
    shown.forEach(function (a) {
      var A = L.areas[a.id];
      s("circle", { "class": "map-back", cx: A.x.toFixed(1), cy: A.y.toFixed(1), r: A.r.toFixed(1), fill: "#ffffff" }, backG);
    });

    // Lines between linked papers: seen only for the paper pointed at. Above
    // the discs, below the circles' tint and the area names.
    var linkG = s("g", { "class": "map-links", "aria-hidden": "true" }, svg);
    links.forEach(function (l) {
      l.el = s("line", { "class": "map-link" + (l.strong ? " is-strong" : ""), "data-a": l.a.id, "data-b": l.b.id }, linkG);
    });

    // Area circles and names. Each is one link to the Research page.
    var areaG = s("g", { "class": "map-areas" }, svg);
    shown.forEach(function (a) {
      var A = L.areas[a.id];
      var link = s("a", { "class": "map-area", href: areaHref(a), "data-area": a.id, "aria-label": areaTitle(a) }, areaG);
      s("title", {}, link).textContent = a.name + (a.description ? ": " + a.description : "");
      s("circle", { "class": "map-wash", cx: A.x.toFixed(1), cy: A.y.toFixed(1), r: A.r.toFixed(1), fill: colorOf(a.id) }, link);
      var t = s("text", { "class": "map-area-label", x: A.x.toFixed(1), y: (A.y + A.r + 6 + L.fs).toFixed(1), "text-anchor": "middle", "font-size": L.fs }, link);
      A.lines.forEach(function (str, j) {
        var ts = s("tspan", { x: A.x.toFixed(1), dy: j ? L.lineH : 0 }, t);
        ts.textContent = str;
        if (j === A.lines.length - 1) { s("tspan", { "class": "map-area-count" }, t).textContent = " " + A.n; }
      });
      areaEls[a.id] = link;
    });

    // The scaffolding of the time view: row lines, row names, years.
    var axisG = s("g", { "class": "map-axis" }, svg);
    if (L.rows.length) {
      var topY = L.rows[0].top, botY = L.rows[L.rows.length - 1].base;
      L.ticks.forEach(function (yr) {
        s("line", { "class": "map-grid", x1: L.xOf(yr).toFixed(1), x2: L.xOf(yr).toFixed(1), y1: topY, y2: botY }, axisG);
        s("text", { "class": "map-axis-text", x: L.xOf(yr).toFixed(1), y: L.axisY + 14, "text-anchor": "middle" }, axisG).textContent = yr;
      });
      if (L.hasForth) {
        s("text", { "class": "map-axis-text", x: L.x1 - 2, y: L.axisY + (L.forthLow ? 27 : 14), "text-anchor": "end" }, axisG).textContent = "Forthcoming";
      }
    }
    L.rows.forEach(function (row) {
      var a = areaById[row.id], n = byArea[a.id].length;
      s("line", { "class": "map-baseline", x1: L.x0 - 4, x2: L.x1, y1: row.base - 0.5, y2: row.base - 0.5 }, axisG);
      var link = s("a", { "class": "map-row", href: areaHref(a), "data-area": a.id, "aria-label": areaTitle(a) }, axisG);
      s("title", {}, link).textContent = a.name + (a.description ? ": " + a.description : "");
      var t = L.tall
        ? s("text", { "class": "map-row-label", x: 2, y: row.top + 12, "text-anchor": "start" }, link)
        : s("text", { "class": "map-row-label", x: L.labelW - 6, y: row.base - 6, "text-anchor": "end" }, link);
      t.textContent = nameOf(a);
      s("tspan", { "class": "map-area-count" }, t).textContent = " " + n;
      rowEls[a.id] = link;
    });

    alsoG = s("g", { "class": "map-also", "aria-hidden": "true" }, svg);

    var dotG = s("g", { "class": "map-dots" }, svg);
    order.forEach(function (p) { makeDot(p, L.dot, dotG); });

    host.appendChild(clip);
    host.appendChild(tip);
    setView(view, true);
  }

  // ---- Movement: one loop eases everything ----

  var raf = 0, glide = null;

  function place() {
    papers.forEach(function (p) {
      p.el.setAttribute("transform", "translate(" + (p.x + p.dx).toFixed(2) + "," + (p.y + p.dy).toFixed(2) + ") scale(" + (p.bs * p.hs).toFixed(3) + ")");
    });
    links.forEach(function (l) {
      l.el.setAttribute("x1", (l.a.x + l.a.dx).toFixed(1)); l.el.setAttribute("y1", (l.a.y + l.a.dy).toFixed(1));
      l.el.setAttribute("x2", (l.b.x + l.b.dx).toFixed(1)); l.el.setAttribute("y2", (l.b.y + l.b.dy).toFixed(1));
    });
  }

  function tick(now) {
    raf = 0;
    var moving = false;
    if (glide) {
      var u = Math.min(1, (now - glide.t0) / GLIDE);
      if (u < 0) { u = 0; }
      var e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      papers.forEach(function (p) {
        p.x = p.fx + (p.gx - p.fx) * e; p.y = p.fy + (p.gy - p.fy) * e; p.bs = p.fb + (p.gb - p.fb) * e;
      });
      if (u < 1) { moving = true; } else { var done = glide.done; glide = null; done(); }
    }
    papers.forEach(function (p) {
      if (still) { p.dx = p.tx; p.dy = p.ty; p.hs = p.ths; return; }
      p.dx += (p.tx - p.dx) * 0.16; p.dy += (p.ty - p.dy) * 0.16; p.hs += (p.ths - p.hs) * 0.22;
      if (Math.abs(p.tx - p.dx) > 0.05 || Math.abs(p.ty - p.dy) > 0.05 || Math.abs(p.ths - p.hs) > 0.01) { moving = true; }
      else { p.dx = p.tx; p.dy = p.ty; p.hs = p.ths; }
    });
    place();
    if (moving) { kick(); }
  }

  function kick() { if (!raf) { raf = window.requestAnimationFrame(tick); } }

  // ---- The two views ----

  function setView(v, atOnce) {
    view = v;
    var time = v === "time";
    Array.prototype.forEach.call(section.querySelectorAll(".map-toggle button"), function (b) {
      var on = b.getAttribute("data-view") === v;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    unfocus(true);
    svg.classList.toggle("is-time", time);
    svg.setAttribute("data-view", v);
    var gb = time ? L.rt / L.dot : 1;
    var target = time ? L.Ht : L.H;
    clip.style.height = target + "px";
    papers.forEach(function (p) {
      var to = time ? p.t : p.m;
      p.fx = p.x; p.fy = p.y; p.fb = p.bs; p.gx = to[0]; p.gy = to[1]; p.gb = gb;
    });
    if (atOnce || still) {
      glide = null;
      papers.forEach(function (p) { p.x = p.gx; p.y = p.gy; p.bs = p.gb; });
      svg.removeAttribute("data-busy");
      place();
    } else {
      svg.setAttribute("data-busy", "1");
      glide = { t0: window.performance.now(), done: function () { svg.removeAttribute("data-busy"); } };
      kick();
    }
    // One tab stop among the dots: the first one.
    order.forEach(function (p, i) { p.el.setAttribute("tabindex", i === 0 ? "0" : "-1"); });
  }

  Array.prototype.forEach.call(section.querySelectorAll(".map-toggle button"), function (b) {
    b.addEventListener("click", function () {
      var v = b.getAttribute("data-view");
      if (v !== view) { setView(v, false); }
    });
  });

  // ---- The card on a dot ----

  var tip = h("div", "map-tip");
  tip.setAttribute("role", "status");
  tip.hidden = true;

  function showTip(p, pinnedByTouch) {
    tip.textContent = "";
    tip.classList.toggle("is-pinned", !!pinnedByTouch);
    tip.appendChild(h("strong", "map-tip-title", p.title));
    if (p.authors) { tip.appendChild(h("span", "map-tip-line", shortAuthors(p.authors))); }
    var where = [p.venue, p.yearText].filter(Boolean).join(" \u00B7 ");
    if (where) { tip.appendChild(h("span", "map-tip-line map-tip-venue", where)); }
    var book = isBook(p);
    var note = book ? "Book" : (p.type === "working_paper" ? "Working paper" : (p.type === "under_review" ? "Under review" : ""));
    if (p.award) { note = (note ? note + " \u00B7 " : "") + "Award-winning"; }
    if (note) { tip.appendChild(h("span", "map-tip-line map-tip-note", note)); }
    if (p.also.length) {
      tip.appendChild(h("span", "map-tip-line map-tip-also", "Also in: " + p.also.map(function (id) { return nameOf(areaById[id]); }).join("; ")));
    }
    if (p.nb.length) {
      var rel = h("span", "map-tip-related");
      rel.appendChild(h("span", "map-tip-head", "Related"));
      p.nb.slice(0, 3).forEach(function (n) {
        var row = h("span", "map-tip-rel");
        row.appendChild(h("span", "map-tip-why", n.why));
        row.appendChild(h("span", "map-tip-relpaper", shortTitle(n.paper.title) + (n.paper.yearText ? " (" + n.paper.yearText + ")" : "")));
        rel.appendChild(row);
      });
      if (p.nb.length > 3) { rel.appendChild(h("span", "map-tip-more", "and " + (p.nb.length - 3) + " more")); }
      tip.appendChild(rel);
    }
    if (pinnedByTouch) {
      var go = h("a", "map-tip-open", book ? (p.url ? "See the book" : "See it on the Books page") : (p.url ? "Open the paper" : "See its entry on the Research page"));
      go.href = p.el.getAttribute("href");
      if (p.url) { go.target = "_blank"; go.rel = "noopener"; }
      tip.appendChild(go);
    } else {
      tip.appendChild(h("span", "map-tip-hint", book ? (p.url ? "Select to see the book" : "Select to see it on the Books page")
        : (p.url ? "Select to open the paper" : "No link to the paper yet. Select to see its entry on the Research page")));
    }
    tip.hidden = false;

    // Where the card goes: beside the paper's circle (beside the dot in the time
    // view), so that it covers neither the dot nor its neighbors; above or below
    // the dot when there is no room at the side, as on a phone.
    var box = host.getBoundingClientRect();
    var d = p.el.getBoundingClientRect();
    var sv = svg.getBoundingClientRect();
    var w = tip.offsetWidth, hgt = tip.offsetHeight;
    var cx = d.left + d.width / 2 - box.left, cy = d.top + d.height / 2 - box.top;
    var A = view === "areas" ? L.areas[p.area] : null;
    var mid = A ? sv.left - box.left + A.x : cx;
    var left = null, top;
    // Beside the circle and its name when that fits; else beside the circle alone.
    var halves = A ? [Math.max(A.r, (A.lw || 0) / 2), A.r] : [d.width / 2 + 4];
    for (var hi = 0; hi < halves.length && left === null; hi++) {
      var half = halves[hi];
      var fitsRight = mid + half + 10 + w <= box.width, fitsLeft = mid - half - 10 - w >= 0;
      if (fitsRight && (mid < box.width * 0.55 || !fitsLeft)) { left = mid + half + 10; }
      else if (fitsLeft) { left = mid - half - 10 - w; }
    }
    if (left !== null) {
      top = cy - 34;
      top = Math.min(top, window.innerHeight - 8 - hgt - box.top);   // not off the bottom of the screen
      top = Math.max(top, 8 - box.top);                              // nor off the top
    } else {
      left = Math.max(0, Math.min(cx - w / 2, box.width - w));
      top = d.top - box.top - hgt - 10;
      if (d.top - hgt - 14 < 0) { top = d.bottom - box.top + 10; }   // no room above it on screen
    }
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }

  // ---- Pointing at a paper or an area ----

  var hot = null, pinned = null, focusedArea = null;

  function lightAreas(ids) {
    shown.forEach(function (a) {
      var on = ids.indexOf(a.id) >= 0;
      areaEls[a.id].classList.toggle("is-on", on);
      rowEls[a.id].classList.toggle("is-on", on);
    });
  }

  function nudge(p) {
    hot = p;
    papers.forEach(function (q) {
      q.tx = q.ty = 0; q.ths = 1;
      q.el.classList.toggle("is-hot", q === p);
      if (!p || still) { return; }
      if (q === p) { q.ths = GROW; return; }
      var ex = q.x - p.x, ey = q.y - p.y, d = Math.sqrt(ex * ex + ey * ey) || 1;
      if (d >= REACH) { return; }
      var r = L.dot * p.bs;
      var f = 7 * (1 - d / REACH) * (1 - d / REACH) + Math.max(0, r * GROW + r + 2 - d);
      q.tx = ex / d * f; q.ty = ey / d * f;
    });
    kick();
  }

  function focusPaper(p, pinnedByTouch) {
    focusedArea = null;
    svg.classList.add("is-dim");
    var lit = {};
    lit[p.id] = true;
    p.nb.forEach(function (n) { lit[n.paper.id] = true; });
    papers.forEach(function (q) { q.el.classList.toggle("is-on", !!lit[q.id]); });
    links.forEach(function (l) { l.el.classList.toggle("is-on", l.a === p || l.b === p); });
    bandEls.forEach(function (b) { b.el.classList.remove("is-on"); });
    lightAreas([p.area].concat(p.also));
    // A dashed line to each area the paper is cross-listed in (map view only).
    alsoG.textContent = "";
    if (view === "areas") {
      p.also.forEach(function (id) {
        var A = L.areas[id];
        if (!A) { return; }
        var dx = p.m[0] - A.x, dy = p.m[1] - A.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        s("line", { "class": "map-also-line", x1: p.m[0].toFixed(1), y1: p.m[1].toFixed(1), x2: (A.x + dx / d * A.r).toFixed(1), y2: (A.y + dy / d * A.r).toFixed(1), "data-area": id }, alsoG);
      });
    }
    nudge(p);
    showTip(p, pinnedByTouch);
  }

  function focusArea(id) {
    if (hot || pinned) { return; }
    focusedArea = id;
    svg.classList.add("is-dim");
    papers.forEach(function (q) { q.el.classList.toggle("is-on", q.area === id || q.also.indexOf(id) >= 0); });
    links.forEach(function (l) { l.el.classList.remove("is-on"); });
    bandEls.forEach(function (b) { b.el.classList.toggle("is-on", b.a === id || b.b === id); });
    lightAreas([id]);
    alsoG.textContent = "";
    tip.hidden = true;
  }

  function unfocus(quiet) {
    pinned = null; focusedArea = null;
    tip.hidden = true;
    if (!svg) { return; }
    svg.classList.remove("is-dim");
    papers.forEach(function (q) { if (q.el) { q.el.classList.remove("is-on"); } });
    links.forEach(function (l) { if (l.el) { l.el.classList.remove("is-on"); } });
    bandEls.forEach(function (b) { b.el.classList.remove("is-on"); });
    lightAreas([]);
    if (alsoG) { alsoG.textContent = ""; }
    if (!quiet) { nudge(null); } else { hot = null; papers.forEach(function (q) { q.tx = q.ty = 0; q.ths = 1; if (q.el) { q.el.classList.remove("is-hot"); } }); }
  }

  function paperOf(target) {
    var a = target && target.closest ? target.closest(".map-dot") : null;
    return a ? paperById[a.getAttribute("data-id")] : null;
  }

  function areaOf(target) {
    var a = target && target.closest ? target.closest(".map-area, .map-row") : null;
    return a ? a.getAttribute("data-area") : null;
  }

  var lastPointer = "mouse";
  document.addEventListener("pointerdown", function (ev) {
    lastPointer = ev.pointerType || "mouse";
    if (pinned && !host.contains(ev.target)) { unfocus(); }
  }, true);

  host.addEventListener("pointerover", function (ev) {
    if (ev.pointerType === "touch" || pinned) { return; }
    var p = paperOf(ev.target);
    if (p) { focusPaper(p, false); return; }
    var id = areaOf(ev.target);
    if (id) { focusArea(id); }
  });
  host.addEventListener("pointerout", function (ev) {
    if (ev.pointerType === "touch" || pinned) { return; }
    var p = paperOf(ev.target);
    if (p) {
      if (paperOf(ev.relatedTarget) === p) { return; }        // still on the same dot
      unfocus();
      return;
    }
    var id = areaOf(ev.target);
    if (id && focusedArea && areaOf(ev.relatedTarget) !== id) { unfocus(); }
  });
  host.addEventListener("focusin", function (ev) {
    if (lastPointer === "touch") { return; }
    var p = paperOf(ev.target);
    if (p) { focusPaper(p, false); return; }
    var id = areaOf(ev.target);
    if (id) { focusArea(id); }
  });
  host.addEventListener("focusout", function () { if (!pinned) { unfocus(); } });

  // Dots drift a little away from the moving pointer, and settle when it leaves.
  host.addEventListener("pointermove", function (ev) {
    if (still || hot || pinned || glide || ev.pointerType === "touch" || !svg) { return; }
    var box = svg.getBoundingClientRect();
    var mx = ev.clientX - box.left, my = ev.clientY - box.top;
    papers.forEach(function (q) {
      q.tx = q.ty = 0;
      var ex = q.x - mx, ey = q.y - my, d = Math.sqrt(ex * ex + ey * ey) || 1;
      if (d >= FIELD) { return; }
      var u = d / FIELD, f = 30 * u * (1 - u) * (1 - u);   // none right under the pointer, most a third of the way out
      q.tx = ex / d * f; q.ty = ey / d * f;
    });
    kick();
  });
  host.addEventListener("pointerleave", function () {
    if (hot || pinned) { return; }
    papers.forEach(function (q) { q.tx = q.ty = 0; });
    kick();
  });

  // A click on a dot or an area is a plain link. On a touch screen there is no
  // pointing first, so the first tap on a dot shows its card and the second one
  // opens it. A dot is smaller than a fingertip: a tap just beside one counts
  // as a tap on it, and a tap on the empty part of a circle goes nowhere (the
  // area's name is the link there).
  host.addEventListener("click", function (ev) {
    if (lastPointer !== "touch") { return; }
    var t = ev.target;
    if (t.closest && t.closest(".map-tip")) { return; }                       // the card's own link
    var p = paperOf(t);
    if (p) {
      if (pinned === p) { return; }                                           // second tap: the link opens
      ev.preventDefault();
      focusPaper(p, true);
      pinned = p;
      return;
    }
    if (t.closest && t.closest(".map-area-label, .map-row-label")) { return; }   // an area name: its link opens
    ev.preventDefault();
    var best = null, reach = 16;
    if (svg) {
      var box = svg.getBoundingClientRect(), mx = ev.clientX - box.left, my = ev.clientY - box.top;
      papers.forEach(function (q) {
        var d = Math.sqrt((q.x - mx) * (q.x - mx) + (q.y - my) * (q.y - my));
        if (d < reach) { reach = d; best = q; }
      });
    }
    if (best) {
      if (pinned !== best) { focusPaper(best, true); pinned = best; }
    } else if (pinned) {
      unfocus();
    }
  });

  // Arrow keys walk through the dots; Tab leaves them.
  host.addEventListener("keydown", function (ev) {
    var p = paperOf(ev.target);
    if (!p) { return; }
    if (ev.key === "Escape") { unfocus(); return; }
    var step = (ev.key === "ArrowRight" || ev.key === "ArrowDown") ? 1 : ((ev.key === "ArrowLeft" || ev.key === "ArrowUp") ? -1 : 0);
    if (!step) { return; }
    ev.preventDefault();
    var i = order.indexOf(p);
    var next = order[(i + step + order.length) % order.length];
    p.el.setAttribute("tabindex", "-1");
    next.el.setAttribute("tabindex", "0");
    next.el.focus();
  });

  // ---- Start ----

  // The legend's marks are drawn here so that they match the dots exactly.
  Array.prototype.forEach.call(section.querySelectorAll(".map-key[data-key]"), function (k) {
    var g = s("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" });
    var kind = k.getAttribute("data-key");
    if (kind === "award") {
      s("circle", { cx: 8, cy: 8, r: 5.7, fill: "#ffffff", stroke: INK, "stroke-width": 1.3 }, g);
      s("circle", { cx: 8, cy: 8, r: 3.1, fill: NEUTRAL }, g);
    } else if (kind === "working") {
      s("circle", { cx: 8, cy: 8, r: 3.5, fill: "#ffffff", stroke: NEUTRAL, "stroke-width": 2 }, g);
    } else if (kind === "book") {
      s("circle", { cx: 8, cy: 8, r: 5.5, fill: NEUTRAL }, g);
      bookLines(g, 5.5, 8, 8);
    } else {
      s("circle", { cx: 8, cy: 8, r: 4.5, fill: NEUTRAL }, g);
    }
    k.insertBefore(g, k.firstChild);
  });

  section.classList.add("has-map");
  Array.prototype.forEach.call(section.querySelectorAll("[data-map-only]"), function (e) { e.hidden = false; });
  build();
  window.requestAnimationFrame(function () { clip.classList.add("is-ready"); });   // height changes animate from now on

  // Everything is drawn to the pixel width of the section: redraw when that changes.
  var lastWidth = host.clientWidth, timer = null;
  window.addEventListener("resize", function () {
    window.clearTimeout(timer);
    timer = window.setTimeout(function () {
      if (host.clientWidth && host.clientWidth !== lastWidth) {
        lastWidth = host.clientWidth;
        build();
        clip.classList.add("is-ready");
      }
    }, 150);
  });
})();
