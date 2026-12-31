/**
 * Research map: every paper as a dot, drawn once, in its primary area.
 *
 *   "By area"   one circle per area, grouped by strand
 *   "Over time" one row per area, one column per year
 *
 * Areas, strands and strand colors come from _data/research_areas.yml (the JSON
 * block #research-areas-data); papers are read from the list on the page, so a
 * paper added to publications.yml appears here with no other step.
 *
 * A dot is a link to the paper itself (the published version, or the preprint
 * when that is all there is), opened in a new tab: the same address as the
 * paper's title in the list. A paper with no address online links to its entry
 * in the list below instead. An area name filters the list. The map dims the
 * dots that the filters and the search box currently hide.
 *
 * The idea of a research map is Yiqing Xu's (yiqingxu.org); this code is new.
 */

(function () {
  "use strict";

  var host = document.getElementById("research-map");
  var card = document.getElementById("research-map-card");
  var dataEl = document.getElementById("research-areas-data");
  if (!host || !card || !dataEl) { return; }

  var ra;
  try { ra = JSON.parse(dataEl.textContent); } catch (e) { return; }

  var SVG = "http://www.w3.org/2000/svg";
  var DOT = 4.5;        // dot radius
  var PITCH = 6.2;      // spacing constant of the spiral that fills a circle
  var NEUTRAL = "#8c8c8c";
  var INK = "#191919";
  var GRID = "#e7e7e7";
  var BASELINE = "#c2c2c2";

  // ---- Data ----

  var strandById = {};
  ra.strands.forEach(function (s) { strandById[s.id] = s; });
  var areas = ra.areas.slice().sort(function (a, b) { return a.order - b.order; });
  var areaById = {};
  areas.forEach(function (a) { areaById[a.id] = a; });

  function colorOf(areaId) {
    var a = areaById[areaId];
    var s = a && strandById[a.strand];
    return (s && s.color) || NEUTRAL;
  }

  var papers = Array.prototype.map.call(document.querySelectorAll(".pub-entry"), function (el) {
    return {
      id: el.id,
      area: el.getAttribute("data-area"),
      type: el.getAttribute("data-type"),
      year: parseInt(el.getAttribute("data-year"), 10),
      yearText: el.getAttribute("data-year-text") || "",
      title: el.getAttribute("data-paper-title") || "",
      authors: el.getAttribute("data-authors") || "",
      venue: el.getAttribute("data-venue") || "",
      url: el.getAttribute("data-paper-url") || "",
      award: !!el.querySelector(".award-pill")
    };
  }).filter(function (p) { return areaById[p.area]; });

  if (!papers.length) { return; }

  var byArea = {};
  areas.forEach(function (a) { byArea[a.id] = []; });
  papers.forEach(function (p) { byArea[p.area].push(p); });

  var dotsById = {};   // paper id -> its dot elements (one per view)
  var order = [];      // dots in reading order, for the arrow keys

  // ---- Small helpers ----

  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text !== undefined) { e.textContent = text; }
    return e;
  }

  function s(tag, attrs) {
    var e = document.createElementNS(SVG, tag);
    for (var k in attrs) {
      if (Object.prototype.hasOwnProperty.call(attrs, k)) { e.setAttribute(k, attrs[k]); }
    }
    return e;
  }

  function shortAuthors(text) {
    return text.length > 110 ? text.slice(0, 107).replace(/[\s,]+\S*$/, "") + " \u2026" : text;
  }

  // One paper. Filled: published. Open ring: working paper. Extra ring: award.
  function makeDot(p, cx, cy, r) {
    var color = colorOf(p.area);
    var attrs = {
      "class": "map-dot",
      href: p.url || (window.location.pathname + "?open=" + encodeURIComponent(p.id)),
      "data-id": p.id,
      tabindex: "-1",
      "aria-label": p.title + (p.venue ? ", " + p.venue : "") + (p.yearText ? ", " + p.yearText : "") +
        (p.url ? ". Opens the paper in a new tab" : ". Shows this paper in the list below")
    };
    if (p.url) { attrs.target = "_blank"; attrs.rel = "noopener"; }
    var a = s("a", attrs);
    a.appendChild(s("circle", { cx: cx, cy: cy, r: r + 3.5, fill: "transparent", "class": "map-dot-hit" }));
    if (p.award) {
      a.appendChild(s("circle", { cx: cx, cy: cy, r: r + 1.2, fill: "#ffffff", stroke: INK, "stroke-width": 1.3, "class": "map-dot-award" }));
      a.appendChild(s("circle", { cx: cx, cy: cy, r: r - 1.4, fill: color, "class": "map-dot-mark" }));
    } else if (p.type === "working_paper" || p.type === "under_review") {
      a.appendChild(s("circle", { cx: cx, cy: cy, r: r + 1, fill: "#ffffff" }));
      a.appendChild(s("circle", { cx: cx, cy: cy, r: r - 1, fill: "#ffffff", stroke: color, "stroke-width": 2, "class": "map-dot-mark" }));
    } else {
      a.appendChild(s("circle", { cx: cx, cy: cy, r: r, fill: color, stroke: "#ffffff", "stroke-width": 1, "class": "map-dot-mark" }));
    }
    (dotsById[p.id] = dotsById[p.id] || []).push(a);
    order.push({ el: a, paper: p });
    return a;
  }

  function areaLabel(a, n) {
    var b = h("button", "map-area-label");
    b.type = "button";
    b.setAttribute("data-area", a.id);
    b.title = a.description || "";
    b.appendChild(h("span", "map-area-name", a.name));
    b.appendChild(h("span", "map-area-count", " " + n));
    b.setAttribute("aria-label", a.name + ", " + n + (n === 1 ? " paper" : " papers") + ". Filter the list to this area");
    return b;
  }

  function strandHeader(strand) {
    var head = h("div", "map-strand-name");
    var sw = h("span", "map-swatch");
    sw.style.background = strand.color || NEUTRAL;
    head.appendChild(sw);
    head.appendChild(document.createTextNode(strand.name));
    return head;
  }

  // ---- View 1: by area ----

  function buildAreas() {
    var view = h("div", "map-view map-view-areas");
    view.setAttribute("data-view", "areas");
    var biggest = 0;
    areas.forEach(function (a) { biggest = Math.max(biggest, byArea[a.id].length); });
    var maxD = 2 * (PITCH * Math.sqrt(Math.max(biggest, 1)) + DOT + 5);

    ra.strands.forEach(function (strand) {
      var mine = areas.filter(function (a) { return a.strand === strand.id && byArea[a.id].length; });
      if (!mine.length) { return; }
      var sec = h("section", "map-strand");
      sec.appendChild(strandHeader(strand));
      var row = h("div", "map-strand-areas");
      mine.forEach(function (a) {
        var ps = byArea[a.id].slice().sort(function (x, y) { return x.year - y.year; }); // oldest in the middle
        var n = ps.length;
        var R = PITCH * Math.sqrt(n) + DOT + 5;
        var cell = h("div", "map-area");
        cell.setAttribute("data-area", a.id);
        if (maxD + 6 > 90) { cell.style.width = Math.ceil(maxD + 6) + "px"; }   // a very large area widens the cells
        var holder = h("div", "map-bubble");
        holder.style.height = Math.ceil(maxD) + "px";
        var svg = s("svg", { width: Math.ceil(2 * R), height: Math.ceil(2 * R), viewBox: "0 0 " + (2 * R) + " " + (2 * R), "class": "map-svg" });
        svg.appendChild(s("circle", { cx: R, cy: R, r: R, fill: colorOf(a.id), "fill-opacity": 0.1, "class": "map-wash" }));
        ps.forEach(function (p, k) {
          var rad = PITCH * Math.sqrt(k + 0.5);
          var ang = k * 2.399963;            // the golden angle: fills a disc evenly
          svg.appendChild(makeDot(p, R + rad * Math.cos(ang), R + rad * Math.sin(ang), DOT));
        });
        holder.appendChild(svg);
        cell.appendChild(holder);
        cell.appendChild(areaLabel(a, n));
        row.appendChild(cell);
      });
      sec.appendChild(row);
      view.appendChild(sec);
    });
    return view;
  }

  // ---- View 2: over time ----

  function buildTime(width) {
    var view = h("div", "map-view map-view-time");
    view.setAttribute("data-view", "time");
    var narrow = width < 520;
    var labelW = narrow ? 0 : 200;
    var plotW = Math.max(220, width - labelW);
    var real = papers.filter(function (p) { return p.year < 9990; }).map(function (p) { return p.year; });
    var minY = Math.min.apply(null, real), maxY = Math.max.apply(null, real);
    var hasForth = papers.some(function (p) { return p.year >= 9990; });
    var slots = (maxY - minY) + (hasForth ? 2.5 : 1);
    var padL = 8, padR = 8;
    var step = (plotW - padL - padR) / slots;
    var r = Math.min(DOT, step / 2 - 0.6);
    var rise = 2 * r + 1.5;
    function xOf(year) { return padL + ((year >= 9990 ? maxY + 1.5 : year) - minY + 0.5) * step; }
    function ticks() {
      var t = [];
      for (var y = Math.ceil(minY / 5) * 5; y <= maxY; y += 5) { t.push(y); }
      return t;
    }

    ra.strands.forEach(function (strand) {
      var mine = areas.filter(function (a) { return a.strand === strand.id && byArea[a.id].length; });
      if (!mine.length) { return; }
      var sec = h("section", "map-strand");
      sec.appendChild(strandHeader(strand));
      mine.forEach(function (a) {
        var cols = {};
        byArea[a.id].forEach(function (p) {
          var key = p.year >= 9990 ? "f" : p.year;
          (cols[key] = cols[key] || []).push(p);
        });
        var tallest = 1;
        Object.keys(cols).forEach(function (k) { tallest = Math.max(tallest, cols[k].length); });
        var H = Math.max(24, tallest * rise + 9);
        var rowEl = h("div", "map-time-row");
        rowEl.setAttribute("data-area", a.id);
        rowEl.appendChild(areaLabel(a, byArea[a.id].length));
        var svg = s("svg", { width: plotW, height: H, viewBox: "0 0 " + plotW + " " + H, "class": "map-svg" });
        ticks().forEach(function (y) {
          svg.appendChild(s("line", { x1: xOf(y), x2: xOf(y), y1: 0, y2: H, stroke: GRID, "stroke-width": 1 }));
        });
        svg.appendChild(s("line", { x1: 0, x2: plotW, y1: H - 0.5, y2: H - 0.5, stroke: BASELINE, "stroke-width": 1 }));
        Object.keys(cols).forEach(function (k) {
          cols[k].slice().reverse().forEach(function (p, j) {   // newest on top
            svg.appendChild(makeDot(p, xOf(p.year), H - 3 - r - j * rise, r));
          });
        });
        rowEl.appendChild(svg);
        sec.appendChild(rowEl);
      });
      view.appendChild(sec);
    });

    // The year axis, once, under the last row.
    var axisRow = h("div", "map-time-row map-time-axis");
    axisRow.appendChild(h("span", "map-axis-spacer"));
    // "Forthcoming" goes on a second line when it would run into the last year.
    var tk = ticks();
    var lower = hasForth && tk.length && (plotW - 2 - 62 < xOf(tk[tk.length - 1]) + 18);
    var axH = lower ? 32 : 20;
    var ax = s("svg", { width: plotW, height: axH, viewBox: "0 0 " + plotW + " " + axH, "class": "map-svg", "aria-hidden": "true" });
    tk.forEach(function (y) {
      var t = s("text", { x: xOf(y), y: 14, "text-anchor": "middle", "class": "map-axis-text" });
      t.textContent = y;
      ax.appendChild(t);
    });
    if (hasForth) {
      var f = s("text", { x: plotW - 2, y: lower ? 27 : 14, "text-anchor": "end", "class": "map-axis-text" });
      f.textContent = "Forthcoming";
      ax.appendChild(f);
    }
    axisRow.appendChild(ax);
    view.appendChild(axisRow);
    return view;
  }

  // ---- The card on a dot ----

  var tip = h("div", "map-tip");
  tip.setAttribute("role", "status");
  tip.hidden = true;

  function showTip(item) {
    var p = item.paper;
    tip.textContent = "";
    tip.appendChild(h("strong", "map-tip-title", p.title));
    if (p.authors) { tip.appendChild(h("span", "map-tip-line", shortAuthors(p.authors))); }
    var where = [p.venue, p.yearText].filter(Boolean).join(" \u00B7 ");
    if (where) { tip.appendChild(h("span", "map-tip-line map-tip-venue", where)); }
    var note = p.type === "working_paper" ? "Working paper" : (p.type === "under_review" ? "Under review" : "");
    if (p.award) { note = (note ? note + " \u00B7 " : "") + "Award-winning"; }
    if (note) { tip.appendChild(h("span", "map-tip-line map-tip-note", note)); }
    tip.appendChild(h("span", "map-tip-hint", p.url ? "Select to open the paper" : "No link to the paper yet. Select to see its entry in the list below"));
    tip.hidden = false;

    var box = host.getBoundingClientRect();
    var d = item.el.getBoundingClientRect();
    var w = tip.offsetWidth, hgt = tip.offsetHeight;
    var left = d.left + d.width / 2 - box.left - w / 2;
    left = Math.max(0, Math.min(left, box.width - w));
    var top = d.top - box.top - hgt - 8;
    if (top < -host.offsetTop - 4 && d.bottom - box.top + 8 + hgt < box.height + 60) { top = d.bottom - box.top + 8; }
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }

  function hideTip() { tip.hidden = true; }

  function itemOf(target) {
    var a = target.closest ? target.closest(".map-dot") : null;
    if (!a) { return null; }
    for (var i = 0; i < order.length; i++) { if (order[i].el === a) { return order[i]; } }
    return null;
  }

  host.addEventListener("pointerover", function (ev) {
    var it = itemOf(ev.target);
    if (it) { showTip(it); }
  });
  host.addEventListener("pointerout", function (ev) {
    if (itemOf(ev.target)) { hideTip(); }
  });
  host.addEventListener("focusin", function (ev) {
    var it = itemOf(ev.target);
    if (it) { showTip(it); }
  });
  host.addEventListener("focusout", hideTip);

  host.addEventListener("click", function (ev) {
    var it = itemOf(ev.target);
    if (it) {
      // A paper with an address online: the link opens it, in a new tab.
      if (it.paper.url) { hideTip(); return; }
      // Otherwise a plain click goes to the paper's entry in the list below.
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || !window.ResearchFilter) { return; }
      ev.preventDefault();
      hideTip();
      window.ResearchFilter.open(it.paper.id, true);
      return;
    }
    var label = ev.target.closest ? ev.target.closest(".map-area-label") : null;
    if (label && window.ResearchFilter) {
      var id = label.getAttribute("data-area");
      var on = window.ResearchFilter.state().area === id;
      window.ResearchFilter.set("area", on ? "all" : id);   // a second click takes the filter off
      var status = document.getElementById("pub-count");
      if (!on && status) {
        status.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
      }
    }
  });

  // Arrow keys walk through the dots of the view on screen; Tab leaves the map.
  host.addEventListener("keydown", function (ev) {
    var it = itemOf(ev.target);
    if (!it) { return; }
    var step = (ev.key === "ArrowRight" || ev.key === "ArrowDown") ? 1 : ((ev.key === "ArrowLeft" || ev.key === "ArrowUp") ? -1 : 0);
    if (!step) { return; }
    ev.preventDefault();
    var shown = order.filter(function (o) { return o.el.getBoundingClientRect().width > 0; });
    var i = shown.indexOf(it);
    var next = shown[(i + step + shown.length) % shown.length];
    it.el.setAttribute("tabindex", "-1");
    next.el.setAttribute("tabindex", "0");
    next.el.focus();
  });

  // ---- Follow the filters ----

  function follow(detail) {
    if (!detail) { return; }
    var visible = {};
    detail.visible.forEach(function (id) { visible[id] = true; });
    Object.keys(dotsById).forEach(function (id) {
      dotsById[id].forEach(function (el) {
        el.classList.toggle("is-dim", !visible[id]);
        el.classList.toggle("is-open", detail.state.open === id);
      });
    });
    Array.prototype.forEach.call(host.querySelectorAll("[data-area]"), function (el) {
      el.classList.toggle("is-active", detail.state.area === el.getAttribute("data-area"));
      if (el.classList.contains("map-area-label")) {
        el.setAttribute("aria-pressed", detail.state.area === el.getAttribute("data-area") ? "true" : "false");
      }
    });
  }

  var last = null;
  document.addEventListener("research:change", function (ev) {
    last = ev.detail;
    follow(last);
  });

  // ---- Build ----

  var current = "areas";

  function build() {
    host.textContent = "";
    dotsById = {};
    order = [];
    var width = host.clientWidth || 600;
    host.appendChild(buildAreas());
    host.appendChild(buildTime(width));
    host.appendChild(tip);
    show(current);
    if (last) { follow(last); }
  }

  function show(view) {
    current = view;
    Array.prototype.forEach.call(host.querySelectorAll(".map-view"), function (v) {
      v.hidden = v.getAttribute("data-view") !== view;
    });
    Array.prototype.forEach.call(card.querySelectorAll(".map-toggle button"), function (b) {
      var on = b.getAttribute("data-view") === view;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    // One tab stop: the first dot of the view on screen.
    var first = true;
    order.forEach(function (o) {
      var mine = o.el.closest(".map-view").getAttribute("data-view") === view;
      o.el.setAttribute("tabindex", mine && first ? "0" : "-1");
      if (mine) { first = false; }
    });
    hideTip();
  }

  Array.prototype.forEach.call(card.querySelectorAll(".map-toggle button"), function (b) {
    b.addEventListener("click", function () { show(b.getAttribute("data-view")); });
  });

  // The legend's three marks are drawn here so that they match the dots exactly.
  Array.prototype.forEach.call(card.querySelectorAll(".map-key[data-key]"), function (k) {
    var svg = s("svg", { width: 16, height: 16, viewBox: "0 0 16 16", "aria-hidden": "true" });
    var kind = k.getAttribute("data-key");
    if (kind === "award") {
      svg.appendChild(s("circle", { cx: 8, cy: 8, r: DOT + 1.2, fill: "#ffffff", stroke: INK, "stroke-width": 1.3 }));
      svg.appendChild(s("circle", { cx: 8, cy: 8, r: DOT - 1.4, fill: NEUTRAL }));
    } else if (kind === "working") {
      svg.appendChild(s("circle", { cx: 8, cy: 8, r: DOT - 1, fill: "#ffffff", stroke: NEUTRAL, "stroke-width": 2 }));
    } else {
      svg.appendChild(s("circle", { cx: 8, cy: 8, r: DOT, fill: NEUTRAL }));
    }
    k.insertBefore(svg, k.firstChild);
  });

  card.hidden = false;
  if (window.matchMedia("(max-width: 768px)").matches) { card.open = false; }   // folded on a phone
  build();

  // The time view is drawn to the pixel width of the card: redraw when that changes.
  var lastWidth = host.clientWidth, timer = null;
  function maybeRebuild() {
    window.clearTimeout(timer);
    timer = window.setTimeout(function () {
      if (host.clientWidth && host.clientWidth !== lastWidth) { lastWidth = host.clientWidth; build(); }
    }, 150);
  }
  window.addEventListener("resize", maybeRebuild);
  card.addEventListener("toggle", function () { if (card.open) { lastWidth = 0; maybeRebuild(); } });
})();
