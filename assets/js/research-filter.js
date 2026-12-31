/**
 * Research page: area, type and region filters, text search, and the state of
 * all of them in the address bar.
 *
 *   /research/?area=<id>&type=<type>&region=<id>&q=<words>&open=<paper id>
 *
 * A paper matches an area when the area is its primary area or one of its
 * secondary areas. Values are compared whole, never as substrings (a substring
 * test once made the "AI" filter match "foreign-influence-campaigns").
 *
 * Other scripts (the research map) drive the page through window.ResearchFilter.
 */

(function () {
  "use strict";

  var GROUPS = ["area", "type", "region"];

  var list = document.getElementById("publications-list");
  if (!list) { return; }

  var countEl = document.getElementById("pub-count");
  var clearBtn = document.getElementById("clear-filters");
  var noResults = document.getElementById("no-results");
  var searchBox = document.getElementById("pub-search");
  var filterSection = document.getElementById("research-filters");
  var phone = window.matchMedia("(max-width: 768px)");
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function words(s) {
    return (s || "").split(/\s+/).filter(Boolean);
  }

  // Lower case, accents removed, so "barbera" finds "Barberá".
  function fold(s) {
    return (s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0142/g, "l")
      .replace(/\u00f8/g, "o")
      .replace(/\u00df/g, "ss")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201c\u201d]/g, '"');
  }

  var entries = Array.prototype.map.call(
    list.querySelectorAll(".pub-entry"),
    function (el) {
      return {
        el: el,
        id: el.id,
        type: [el.getAttribute("data-type")],
        area: [el.getAttribute("data-area")].concat(words(el.getAttribute("data-also"))),
        region: words(el.getAttribute("data-region")),
        text: fold(el.getAttribute("data-search"))
      };
    }
  );
  var byId = {};
  entries.forEach(function (e) { byId[e.id] = e; });

  var buttons = Array.prototype.slice.call(document.querySelectorAll(".filter-btn"));
  var valid = { area: {}, type: {}, region: {} };
  buttons.forEach(function (b) {
    valid[b.getAttribute("data-group")][b.getAttribute("data-value")] = true;
  });

  var state = { area: "all", type: "all", region: "all", q: "", open: "" };

  function matches(entry, st) {
    for (var i = 0; i < GROUPS.length; i++) {
      var g = GROUPS[i];
      if (st[g] !== "all" && entry[g].indexOf(st[g]) === -1) { return false; }
    }
    var terms = words(fold(st.q));
    for (var j = 0; j < terms.length; j++) {
      if (entry.text.indexOf(terms[j]) === -1) { return false; }
    }
    return true;
  }

  function filtersActive() {
    return state.area !== "all" || state.type !== "all" || state.region !== "all" || state.q.trim() !== "";
  }

  function writeUrl() {
    var params = new URLSearchParams();
    GROUPS.forEach(function (g) {
      if (state[g] !== "all") { params.set(g, state[g]); }
    });
    if (state.q.trim() !== "") { params.set("q", state.q.trim()); }
    if (state.open) { params.set("open", state.open); }
    var qs = params.toString();
    try {
      window.history.replaceState(null, "", window.location.pathname + (qs ? "?" + qs : ""));
    } catch (e) { /* file:// pages and old browsers: the filters still work */ }
  }

  function render() {
    var visible = 0;
    entries.forEach(function (e) {
      var show = matches(e, state);
      e.el.style.display = show ? "" : "none";
      if (show) { visible++; }
      e.el.classList.toggle("is-open", state.open === e.id);
    });

    // Each button shows how many papers it would give with the other filters as they are.
    buttons.forEach(function (b) {
      var g = b.getAttribute("data-group");
      var v = b.getAttribute("data-value");
      var probe = { area: state.area, type: state.type, region: state.region, q: state.q };
      probe[g] = v;
      var n = 0;
      entries.forEach(function (e) { if (matches(e, probe)) { n++; } });
      var c = b.querySelector(".count");
      if (c) { c.textContent = n; }
      var on = state[g] === v;
      b.classList.toggle("active", on);
      b.classList.toggle("is-empty", n === 0 && !on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) {
        var cur = document.querySelector('.filter-current[data-current="' + g + '"]');
        if (cur) { cur.textContent = b.getAttribute("data-label"); }
      }
    });

    if (countEl) {
      countEl.textContent = visible === entries.length
        ? entries.length + " publications"
        : visible + " of " + entries.length + " publications";
    }
    if (clearBtn) { clearBtn.hidden = !filtersActive(); }
    if (noResults) { noResults.hidden = visible !== 0; }
    if (searchBox && searchBox.value !== state.q) { searchBox.value = state.q; }
    writeUrl();

    // For the research map: the filters in force and the papers on screen.
    try {
      document.dispatchEvent(new CustomEvent("research:change", {
        detail: { state: publicState(), visible: visibleIds() }
      }));
    } catch (e) { /* very old browsers: the map just does not follow the filters */ }
  }

  function publicState() {
    return { area: state.area, type: state.type, region: state.region, q: state.q, open: state.open };
  }

  function visibleIds() {
    return entries.filter(function (e) { return matches(e, state); }).map(function (e) { return e.id; });
  }

  function setFilter(group, value) {
    if (!valid[group] || !valid[group][value]) { return false; }
    state[group] = value;
    state.open = "";
    render();
    return true;
  }

  function setQuery(q) {
    state.q = q || "";
    state.open = "";
    render();
  }

  function clearAll() {
    state.area = "all";
    state.type = "all";
    state.region = "all";
    state.q = "";
    state.open = "";
    render();
  }

  function setAbstract(entryEl, show) {
    var btn = entryEl.querySelector(".abstract-btn");
    if (!btn) { return; }
    var box = btn.nextElementSibling;
    box.style.display = show ? "block" : "none";
    btn.textContent = show ? "Abstract \u25B2" : "Abstract \u25BC";
    btn.setAttribute("aria-expanded", show ? "true" : "false");
  }

  // Show one paper: clear any filter that hides it, open its abstract, mark it
  // and bring it to the top of the window.
  function openPaper(id, smooth) {
    var entry = byId[id];
    if (!entry) { return false; }
    if (!matches(entry, state)) {
      state.area = "all";
      state.type = "all";
      state.region = "all";
      state.q = "";
    }
    state.open = id;
    render();
    setAbstract(entry.el, true);
    entry.el.scrollIntoView({
      behavior: smooth && !reducedMotion.matches ? "smooth" : "auto",
      block: "start"
    });
    try { entry.el.focus({ preventScroll: true }); } catch (e) { /* older browsers */ }
    return true;
  }

  // ---- Controls ----

  buttons.forEach(function (b) {
    b.addEventListener("click", function () {
      setFilter(b.getAttribute("data-group"), b.getAttribute("data-value"));
      if (phone.matches) {
        var group = b.closest("details");
        if (group) { group.open = false; }
      }
    });
  });

  if (searchBox) {
    var timer = null;
    searchBox.addEventListener("input", function () {
      window.clearTimeout(timer);
      timer = window.setTimeout(function () { setQuery(searchBox.value); }, 120);
    });
  }

  if (clearBtn) { clearBtn.addEventListener("click", clearAll); }

  list.addEventListener("click", function (ev) {
    var pill = ev.target.closest(".pub-tag[data-group]");
    if (pill) {
      setFilter(pill.getAttribute("data-group"), pill.getAttribute("data-value"));
      if (filterSection) {
        filterSection.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
      }
      return;
    }
    var abs = ev.target.closest(".abstract-btn");
    if (abs) {
      setAbstract(abs.closest(".pub-entry"), abs.getAttribute("aria-expanded") !== "true");
    }
  });

  // On a phone the three groups start folded; the line under each label names the choice.
  if (phone.matches) {
    Array.prototype.forEach.call(document.querySelectorAll(".filter-group"), function (d) {
      d.open = false;
    });
  }

  // ---- Start from the address bar ----

  var params = new URLSearchParams(window.location.search);
  GROUPS.forEach(function (g) {
    var v = params.get(g);
    if (v && valid[g][v]) { state[g] = v; }
  });
  state.q = params.get("q") || "";
  var wanted = params.get("open") || decodeURIComponent(window.location.hash.replace(/^#/, ""));

  if (wanted && byId[wanted]) {
    openPaper(wanted, false);
    // The theme fades the page in and fonts load late; settle the position once more.
    window.addEventListener("load", function () {
      if (state.open === wanted) { byId[wanted].el.scrollIntoView({ block: "start" }); }
    });
  } else {
    render();
  }

  window.ResearchFilter = {
    set: setFilter,
    search: setQuery,
    clear: clearAll,
    open: openPaper,
    state: publicState,
    visible: visibleIds
  };

  // Kept for any old markup that still calls it.
  window.toggleAbstract = function (btn) {
    setAbstract(btn.closest(".pub-entry"), btn.getAttribute("aria-expanded") !== "true");
  };
})();
