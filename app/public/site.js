'use strict';
(function () {
  // ---------- helpers ----------
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v; // only used for server-rendered markdown you wrote
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  var SVGNS = 'http://www.w3.org/2000/svg';
  function icon(d, size) {
    var s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('width', size || 18); s.setAttribute('height', size || 18); s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); s.appendChild(p);
    return s;
  }
  function safeUrl(u) {
    u = String(u || '').trim();
    if (!u) return '';
    if (/^(https?:|mailto:|tel:)/i.test(u) || u[0] === '/' || u[0] === '#') return u;
    if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(u)) return 'https://' + u;
    return '';
  }
  function isExternal(u) { return /^https?:/i.test(u) && u.indexOf(location.host) === -1; }
  function linkAttrs(u) { var s = safeUrl(u); return isExternal(s) ? { href: s, target: '_blank', rel: 'noopener' } : { href: s || '#' }; }
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function ymd(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseYmd(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; }
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function niceDate(s) { var d = parseYmd(s); return d ? MONTHS[d.getMonth()].slice(0, 3) + ' ' + d.getDate() + ', ' + d.getFullYear() : (s || ''); }
  function host(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }

  // ---------- navigation ----------
  var NAV = [
    { id: '', label: 'Home', key: '1', d: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z' },
    { id: 'about', label: 'About', key: '2', d: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
    { id: 'photo365', label: 'Photo365', key: '3', count: 'photos', d: 'M3 8h4l2-3h6l2 3h4v12H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z' },
    { id: 'resume', label: 'Resume', key: '4', d: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7' },
    { id: 'projects', label: 'Projects', key: '5', count: 'projects', d: 'M8 7l-5 5 5 5M16 7l5 5-5 5' },
    { id: 'writing', label: 'Writing', key: '6', count: 'posts', d: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4' },
    { id: 'reading', label: 'Reading', count: 'books', d: 'M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3zM21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z' }
  ];
  var RESOURCES = [
    { id: 'bookmarks', label: 'Bookmarks', key: '7', count: 'bookmarks', d: 'M6 3h12v18l-6-4-6 4z' },
    { id: 'goods', label: 'Goods', key: '8', count: 'goods', d: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2' },
    { id: 'talent', label: 'Talent', key: '9', count: 'talent', d: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3l-5.5 2.9 1-6.2L3 9.6l6.2-.9z' },
    { id: 'media', label: 'Media', key: '0', count: 'media', d: 'M4 5h16v14H4zM10 9l5 3-5 3z' }
  ];
  var ALL = NAV.concat(RESOURCES);

  function buildNav() {
    function item(n) {
      return h('a', { class: 'nav-item', href: '#/' + n.id, 'data-route': n.id },
        icon(n.d), h('span', { class: 'grow', text: n.label }), countBadge(n));
    }
    // Badge = how many items the section holds (hidden when it has none or isn't a list).
    function countBadge(n) {
      var c = n.count && Array.isArray(DATA[n.count]) ? DATA[n.count].length : 0;
      return c ? h('span', { class: 'count', 'aria-label': c + ' items', text: String(c) }) : null;
    }
    var m = document.getElementById('nav-main'); m.textContent = ''; NAV.forEach(function (n) { m.appendChild(item(n)); });
    var r = document.getElementById('nav-resources'); r.textContent = ''; RESOURCES.forEach(function (n) { r.appendChild(item(n)); });
    var l = document.getElementById('nav-links'); l.textContent = '';
    (DATA.links || []).forEach(function (x) {
      var u = safeUrl(x.url); if (!u || !x.label) return;
      l.appendChild(h('a', Object.assign({ class: 'nav-item' }, linkAttrs(u)), h('span', { class: 'grow', text: x.label }), h('span', { class: 'muted', text: '↗' })));
    });
    document.getElementById('nav-links-group').hidden = !l.children.length;
  }

  // ---------- theme ----------
  function savedTheme() { try { return localStorage.getItem('theme'); } catch (e) { return null; } }
  function applyTheme(choice) {
    var root = document.documentElement;
    if (choice === 'light' || choice === 'dark') root.dataset.theme = choice; else delete root.dataset.theme;
    document.querySelectorAll('[data-theme-choice]').forEach(function (b) {
      b.setAttribute('aria-checked', String(b.dataset.themeChoice === (choice || 'auto')));
    });
  }
  document.querySelectorAll('[data-theme-choice]').forEach(function (b) {
    b.addEventListener('click', function () {
      var c = b.dataset.themeChoice;
      try { localStorage.setItem('theme', c); } catch (e) {}
      applyTheme(c);
    });
  });
  applyTheme(savedTheme() || 'auto');

  function applySettings(s) {
    var root = document.documentElement.style;
    if (/^#[0-9a-f]{3,8}$/i.test(s.accentLight || '')) root.setProperty('--accent-light', s.accentLight);
    if (/^#[0-9a-f]{3,8}$/i.test(s.accentDark || '')) root.setProperty('--accent-dark', s.accentDark);
    if (!savedTheme()) applyTheme(s.defaultTheme || 'auto');
    var name = s.name || 'Stephan Brumbaugh';
    document.getElementById('brand-name').textContent = name;
    document.getElementById('footer-name').textContent = '© ' + new Date().getFullYear() + ' ' + name;
    document.getElementById('footer-note').textContent = [s.footerNote, typeof DATA.visits === 'number' ? DATA.visits.toLocaleString() + ' visits' : ''].filter(Boolean).join(' · ');
    var mark = document.getElementById('brand-mark');
    mark.textContent = name.split(/\s+/).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase();
    if (DATA.about && DATA.about.photo) { mark.textContent = ''; mark.appendChild(h('img', { src: DATA.about.photo, alt: '' })); }
  }

  // ---------- drawer (phones) ----------
  var sidebar = document.getElementById('sidebar'), scrim = document.getElementById('scrim'), menuBtn = document.getElementById('menu-btn');
  function setDrawer(open) {
    sidebar.classList.toggle('open', open); scrim.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open));
  }
  menuBtn.addEventListener('click', function () { setDrawer(!sidebar.classList.contains('open')); });
  scrim.addEventListener('click', function () { setDrawer(false); });
  sidebar.addEventListener('click', function (e) { if (e.target.closest('a')) setDrawer(false); });

  // keyboard shortcuts 1–0
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.getElementById('lightbox').open) return;
    var n = ALL.filter(function (x) { return x.key === e.key; })[0];
    if (n) location.hash = '#/' + n.id;
  });

  // ---------- lightbox ----------
  var lb = document.getElementById('lightbox'), lbBody = document.getElementById('lb-body');
  function openLightbox(src, type, title, sub) {
    lbBody.textContent = '';
    lbBody.appendChild(type === 'video' ? h('video', { src: src, controls: true, autoplay: true, playsinline: true }) : h('img', { src: src, alt: title || '' }));
    if (title || sub) lbBody.appendChild(h('div', { class: 'lb-caption' }, sub ? h('span', { class: 'mono', text: sub }) : null, title ? h('span', { text: title }) : null));
    lb.showModal();
  }
  lb.addEventListener('click', function (e) { if (e.target === lb || e.target.closest('[data-close]')) lb.close(); });
  lb.addEventListener('close', function () { lbBody.textContent = ''; });

  // ---------- Photo365 ----------
  var photoMonth = null; // Date (1st of month) shown in calendars
  function photoMap() { var m = {}; (DATA.photos || []).forEach(function (p) { if (p.date && p.image) m[p.date.slice(0, 10)] = p; }); return m; }
  function streak(map) {
    var d = new Date(); var n = 0;
    if (!map[ymd(d)]) d.setDate(d.getDate() - 1); // today not posted yet doesn't break the streak
    while (map[ymd(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function openPhoto(p) { location.hash = '#/photo365/day/' + p.date; }
  function dayLabel(date) {
    var start = parseYmd((DATA.settings || {}).photo365Start), d = parseYmd(date);
    if (!start || !d) return '';
    if (d < start) return 'Practice';
    return 'Day ' + (Math.round((d - start) / 864e5) + 1);
  }
  function defaultMonth() {
    var ph = DATA.photos || [];
    var start = parseYmd((DATA.settings || {}).photo365Start);
    var today = new Date();
    if (ph.length) { var last = parseYmd(ph[ph.length - 1].date); if (last) return new Date(last.getFullYear(), last.getMonth(), 1); }
    if (start && start > today) return new Date(start.getFullYear(), start.getMonth(), 1);
    return new Date(today.getFullYear(), today.getMonth(), 1);
  }
  function calendar(month, size, rerender) {
    var map = photoMap(), todayS = ymd(new Date());
    var grid = h('div', { class: 'cal ' + size, role: 'grid', 'aria-label': MONTHS[month.getMonth()] + ' ' + month.getFullYear() });
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(function (d) { grid.appendChild(h('span', { class: 'dow', text: d, 'aria-hidden': 'true' })); });
    for (var i = 0; i < month.getDay(); i++) grid.appendChild(h('span'));
    var days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    for (var dnum = 1; dnum <= days; dnum++) {
      var key = ymd(new Date(month.getFullYear(), month.getMonth(), dnum));
      var p = map[key];
      var cls = 'day' + (p ? ' has' : '') + (key === todayS ? ' today' : '');
      if (p) {
        (function (p) {
          grid.appendChild(h('button', { class: cls, type: 'button', 'aria-label': niceDate(p.date) + (p.caption ? ': ' + p.caption : ''), onclick: function () { openPhoto(p); } },
            h('img', { src: p.thumb || p.image, alt: '', loading: 'lazy' }), h('span', { text: String(dnum) })));
        })(p);
      } else grid.appendChild(h('span', { class: cls, text: String(dnum) }));
    }
    var head = h('div', { class: 'cal-head' },
      h('span', { class: 'mono muted', style: 'font-size:12px', text: MONTHS[month.getMonth()] + ' ' + month.getFullYear() }),
      h('div', { class: 'cal-nav' },
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Previous month', onclick: function () { photoMonth = new Date(month.getFullYear(), month.getMonth() - 1, 1); rerender(); } }, icon('M15 6l-6 6 6 6', 16)),
        h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Next month', onclick: function () { photoMonth = new Date(month.getFullYear(), month.getMonth() + 1, 1); rerender(); } }, icon('M9 6l6 6-6 6', 16))));
    return h('div', { style: 'display:flex;flex-direction:column;gap:10px' }, head, grid);
  }
  function stats() {
    var map = photoMap();
    return h('div', { class: 'stats' },
      h('div', null, h('strong', { text: String(Object.keys(map).length) }), h('span', { text: 'Photos' })),
      h('div', null, h('strong', { text: String(streak(map)) }), h('span', { text: 'Day streak' })));
  }
  function photoCard(rerender) {
    var ph = DATA.photos || [], latest = ph[ph.length - 1];
    var hero = latest
      ? h('button', { class: 'hero', type: 'button', 'aria-label': 'Open latest photo', onclick: function () { openPhoto(latest); } }, h('img', { src: latest.image, alt: latest.caption || 'Latest Photo365 photo' }))
      : h('div', { class: 'hero placeholder', text: 'The first photo lands ' + niceDate((DATA.settings || {}).photo365Start) });
    return h('section', { class: 'card p365', 'aria-labelledby': 'p365h' },
      hero,
      h('div', { class: 'side' },
        h('div', { class: 'section-head' }, h('h2', { id: 'p365h', text: 'Photo365' }),
          latest ? h('span', { class: 'mono muted', style: 'font-size:12px', text: [dayLabel(latest.date), niceDate(latest.date)].filter(Boolean).join(' · ') }) : null),
        latest && latest.caption ? h('p', { class: 'muted', text: latest.caption }) : null,
        h('div', { class: 'cal-wrap', style: 'max-width:330px' }, calendar(photoMonth || defaultMonth(), 'small', rerender)),
        stats(),
        h('div', { class: 'btns', style: 'margin-top:auto' },
          h('a', { class: 'btn primary', href: '#/photo365', text: 'Open the calendar' }),
          h('a', { class: 'btn', href: '#/photo365/grid', text: 'Gallery' }))));
  }

  // ---------- Photo365 timeline: every week since the first photo in one continuous grid ----------
  // Newest week at the top. A month appears once it starts; a thin line steps around each month change,
  // and the month's name sits in the left margin at the top of that month.
  function timelineOrder() { try { return localStorage.getItem('p365order') === 'old' ? 'old' : 'new'; } catch (e) { return 'new'; } }
  function timeline() {
    var map = photoMap();
    var dates = Object.keys(map).sort();
    var first = parseYmd(dates[0]);
    var start = parseYmd((DATA.settings || {}).photo365Start) || first;
    var today = new Date(); today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var todayS = ymd(today);
    var monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
    function dayNum(d) { return Math.round((d - start) / 864e5) + 1; }
    var begin = addDays(first, -first.getDay());
    var end = addDays(monthEnd, 6 - monthEnd.getDay());
    var weeks = [];
    for (var w = new Date(begin); w <= end; w = addDays(w, 7)) weeks.push(new Date(w));
    var newest = timelineOrder() !== 'old';
    if (newest) weeks.reverse();

    var grid = h('div', { class: 'tl card', role: 'grid', 'aria-label': 'Every day of Photo365' },
      h('div', { class: 'tl-head', role: 'row', 'aria-hidden': 'true' }, h('span'), ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(function (d) { return h('span', { text: d }); })));

    weeks.forEach(function (ws) {
      var gutter = h('div', { class: 'tl-gutter' });
      var row = h('div', { class: 'tl-row', role: 'row' }, gutter);
      for (var i = 0; i < 7; i++) {
        var d = addDays(ws, i);
        var inRange = d <= monthEnd && d >= begin;
        var last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
        // the month flag: at the top of each month as you read it
        var flagHere = inRange && (newest ? d.getDate() === last.getDate() : (d.getDate() === 1 || (ws.getTime() === begin.getTime() && i === 6)));
        if (flagHere && !gutter.firstChild) {
          var mFirst = new Date(d.getFullYear(), d.getMonth(), 1);
          var kind = last < start ? 'Practice' : (mFirst < start ? 'Practice → Day 1' : 'Days ' + dayNum(mFirst) + '–' + dayNum(last));
          gutter.appendChild(h('div', { class: 'tl-flag' },
            h('b', { text: MONTHS[d.getMonth()].slice(0, 3) }), h('span', { class: 'tl-yr', text: String(d.getFullYear()) }), h('span', { class: 'tl-kind', text: kind })));
        }
        var cell = h('div', { class: 'tl-wrap', role: 'gridcell' });
        if (inRange) {
          var above = addDays(d, newest ? 7 : -7), left = addDays(d, -1);
          var aboveShown = newest ? above <= monthEnd : above >= begin;
          if (aboveShown && above.getMonth() !== d.getMonth()) cell.classList.add('tl-bt');
          if (i > 0 && left.getMonth() !== d.getMonth()) cell.classList.add('tl-bl');
          cell.appendChild(timelineDay(d, map[ymd(d)], ymd(d) === todayS, d > today, d < first));
        }
        row.appendChild(cell);
      }
      grid.appendChild(row);
    });
    return grid;
  }
  function timelineDay(d, p, isToday, isFuture, beforeFirst) {
    var label = [h('span', { class: 'tl-n', text: String(d.getDate()) }),
      d.getDate() === 1 ? h('span', { class: 'tl-mon', text: MONTHS[d.getMonth()].slice(0, 3).toUpperCase() }) : null];
    var cls = 'tl-day' + (isToday ? ' today' : '');
    if (p) {
      return h('button', { type: 'button', class: cls + ' photo', 'aria-label': niceDate(p.date) + (p.caption ? ': ' + p.caption : ''), onclick: function () { openPhoto(p); } },
        h('img', { src: p.thumb || p.image, alt: '', loading: 'lazy' }), label);
    }
    return h('div', { class: cls + (isFuture ? ' future' : (isToday ? '' : ' blank')), 'aria-label': niceDate(ymd(d)) + (isToday ? ', today, no photo yet' : '') }, label);
  }
  // ---------- pages ----------
  function sectionHead(title, link, linkText) {
    return h('div', { class: 'section-head' }, h('h2', { text: title }), link ? h('a', { href: link, text: linkText }) : null);
  }
  function empty(text) { return h('div', { class: 'empty', text: text }); }
  function updatesList(items) {
    if (!items.length) return empty('No updates yet.');
    return h('div', { class: 'card rows' }, items.map(function (u) {
      var u2 = safeUrl(u.url);
      return h(u2 ? 'a' : 'div', Object.assign({ class: 'row' }, u2 ? linkAttrs(u2) : {}),
        h('span', { class: 'when', text: u.when || '' }),
        h('div', { class: 'body' }, h('strong', { text: u.title || '' }), u.detail ? h('span', { class: 'muted', text: u.detail }) : null));
    }));
  }
  function postCard(p) {
    return h('a', { class: 'card post-card', href: '#/writing/' + encodeURIComponent(p.slug || p.id) },
      p.tags ? h('span', { class: 'tag', text: String(p.tags).split(',')[0].trim() }) : null,
      h('strong', { text: p.title || 'Untitled' }),
      h('span', { class: 'muted', text: [niceDate(p.date), p.summary].filter(Boolean).join(' · ') }));
  }
  function itemCard(x, opts) {
    var img = x.thumb || x.image;
    var u = safeUrl(x.link || x.url);
    return h(u ? 'a' : 'div', Object.assign({ class: 'card item-card' }, u ? linkAttrs(u) : {}),
      img ? h('img', { class: 'media', src: img, alt: '', loading: 'lazy' }) : h('div', { class: 'media placeholder', text: x.title || '' }),
      h('div', { class: 'info' },
        h('div', { style: 'display:flex;justify-content:space-between;gap:8px;align-items:start' },
          h('strong', { text: x.title || '' }), opts && opts.badge ? h('span', { class: 'badge', text: opts.badge }) : null),
        x.description ? h('span', { class: 'muted', style: 'font-size:14px', text: x.description }) : null,
        opts && opts.meta ? h('div', { class: 'meta' }, opts.meta) : null));
  }
  // One line of detail shows as text; several lines become a bullet list.
  function detailView(text) {
    var lines = String(text || '').split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
    if (!lines.length) return null;
    if (lines.length === 1) return h('span', { class: 'muted', style: 'font-size:14px', text: lines[0] });
    return h('ul', { class: 'bullets' }, lines.map(function (l) { return h('li', { text: l }); }));
  }
  // ---------- books ----------
  var CURRENT = 'Currently reading';
  function isAudio(b) { return b.format === 'Audiobook'; }
  function bookCover(b, cls) {
    var src = b.cover || (b.isbn ? 'https://covers.openlibrary.org/b/isbn/' + encodeURIComponent(String(b.isbn).replace(/[^0-9Xx]/g, '')) + '-M.jpg' : '');
    var ph = h('div', { class: 'cover placeholder ' + (cls || ''), text: b.title || '' });
    if (!src) return ph;
    var img = h('img', { class: 'cover ' + (cls || ''), src: src, alt: '', loading: 'lazy' });
    // Open Library returns a 1×1 image when it has no cover; swap in the placeholder then.
    img.addEventListener('load', function () { if (img.naturalWidth < 10 && img.parentNode) img.parentNode.replaceChild(ph, img); });
    img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(ph, img); });
    return img;
  }
  function stars(n) { n = Number(n) || 0; return n ? h('span', { class: 'stars', 'aria-label': n + ' out of 5', text: '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n) }) : null; }
  function nowCard(b, full) {
    var u = safeUrl(b.link);
    return h(u ? 'a' : 'div', Object.assign({ class: 'card now-card' }, u ? linkAttrs(u) : {}),
      bookCover(b),
      h('div', { class: 'now-info' },
        h('span', { class: 'tag', text: isAudio(b) ? 'Listening to' : 'Reading' }),
        h('strong', { text: b.title || 'Untitled' }),
        b.author ? h('span', { class: 'muted', text: b.author }) : null,
        b.synopsis ? h('p', { class: 'synopsis' + (full ? ' full' : ''), text: b.synopsis }) : null,
        b.started ? h('span', { class: 'mono muted', style: 'font-size:12px', text: 'Started ' + niceDate(b.started) }) : null));
  }
  function currentBooks() { return (DATA.books || []).filter(function (b) { return b.status === CURRENT; }); }
  function goodsCard(g) {
    return itemCard(g, { badge: g.status, meta: [h('span', { text: g.price || '' })] });
  }

  var pages = {
    '': function (render) {
      var a = DATA.about || {};
      var posts = (DATA.posts || []).slice(0, 3);
      var goods = (DATA.goods || []).slice(0, 2);
      return [
        h('section', { class: 'intro' }, h('h1', { text: a.heading || 'Hello' }), a.intro ? h('p', { text: a.intro }) : null),
        photoCard(render),
        currentBooks().length ? h('section', { class: 'section' }, sectionHead('Now reading', '#/reading', 'Reading history'), h('div', { class: 'now-grid' }, currentBooks().map(nowCard))) : null,
        h('section', { class: 'section' }, sectionHead('Updates', (DATA.updates || []).length > 5 ? '#/updates' : null, 'All updates'), updatesList((DATA.updates || []).slice(0, 5))),
        h('div', { class: 'grid-2' },
          h('section', { class: 'section' }, sectionHead('Writing', '#/writing', 'All posts'), posts.length ? posts.map(postCard) : empty('No posts yet.')),
          h('section', { class: 'section' }, sectionHead('Goods', '#/goods', 'All goods'),
            goods.length ? h('div', { style: 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px' }, goods.map(goodsCard)) : empty('Nothing listed right now.')))
      ];
    },
    updates: function () {
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Updates' }), h('p', { text: 'What’s new: Photo365 days, posts, projects, books and everything else.' })),
        updatesList(DATA.updates || [])
      ];
    },
    about: function () {
      var a = DATA.about || {};
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'About' })),
        h('div', { class: 'resume-head' }, a.photo ? h('img', { class: 'avatar', src: a.photo, alt: '' }) : null,
          h('div', { class: 'who' }, h('h2', { text: (DATA.settings || {}).name || '' }), h('span', { class: 'muted', text: (DATA.settings || {}).tagline || '' }))),
        h('article', { class: 'prose', html: a.bodyHtml || '' })
      ];
    },
    photo365: function (render, sub, parts) {
      var ph = DATA.photos || [];
      if (sub === 'day') {
        var date = parts[2] || '';
        var i = -1;
        ph.forEach(function (x, j) { if (x.date === date) i = j; });
        if (i < 0) return [h('a', { href: '#/photo365', class: 'muted', style: 'font-size:13px', text: '← Photo365' }), empty('No photo for that day.')];
        var p = ph[i], prev = ph[i - 1], next = ph[i + 1];
        var d = parseYmd(p.date);
        if (d) photoMonth = new Date(d.getFullYear(), d.getMonth(), 1);
        document.title = niceDate(p.date) + ' · Photo365';
        var pager = h('div', { class: 'btns', style: 'justify-content:space-between' },
          prev ? h('a', { class: 'btn', href: '#/photo365/day/' + prev.date }, icon('M15 6l-6 6 6 6', 16), niceDate(prev.date)) : h('span'),
          next ? h('a', { class: 'btn', href: '#/photo365/day/' + next.date }, niceDate(next.date), icon('M9 6l6 6-6 6', 16)) : h('span'));
        return [
          h('a', { href: '#/photo365', class: 'muted', style: 'font-size:13px', text: '← Photo365' }),
          h('header', { class: 'intro' },
            h('span', { class: 'tag', text: dayLabel(p.date) }),
            h('h1', { text: niceDate(p.date) }),
            p.caption ? h('p', { text: p.caption }) : null),
          h('button', { type: 'button', class: 'day-photo', 'aria-label': 'View full size', onclick: function () { openLightbox(p.image, 'image', p.caption, niceDate(p.date)); } },
            h('img', { src: p.image, alt: p.caption || ('Photo for ' + niceDate(p.date)) })),
          p.postHtml ? h('article', { class: 'prose', html: p.postHtml }) : null,
          pager
        ];
      }
      var view = sub === 'grid' ? 'grid' : (sub === 'timeline' ? 'timeline' : 'calendar');
      var tabs = h('div', { class: 'tabs', role: 'tablist' },
        h('button', { role: 'tab', 'aria-selected': String(view === 'calendar'), onclick: function () { location.hash = '#/photo365'; } }, 'Calendar'),
        h('button', { role: 'tab', 'aria-selected': String(view === 'timeline'), onclick: function () { location.hash = '#/photo365/timeline'; } }, 'Timeline'),
        h('button', { role: 'tab', 'aria-selected': String(view === 'grid'), onclick: function () { location.hash = '#/photo365/grid'; } }, 'Gallery'));
      var body;
      if (view === 'timeline') {
        var order = timelineOrder();
        var setOrder = function (o) { try { localStorage.setItem('p365order', o); } catch (e) {} render(); };
        body = ph.length ? h('div', { class: 'section', style: 'gap:10px' },
          h('div', { style: 'display:flex;justify-content:flex-end' },
            h('div', { class: 'tabs small', role: 'radiogroup', 'aria-label': 'Order' },
              h('button', { type: 'button', role: 'radio', 'aria-checked': String(order === 'new'), onclick: function () { setOrder('new'); } }, 'Newest first'),
              h('button', { type: 'button', role: 'radio', 'aria-checked': String(order === 'old'), onclick: function () { setOrder('old'); } }, 'Oldest first'))),
          timeline()) : empty('No photos yet.');
        // oldest-first puts today at the bottom: bring it into view
        if (order === 'old') setTimeout(function () { var t = document.querySelector('.tl-day.today'); if (t) t.scrollIntoView({ block: 'center' }); }, 0);
      } else if (view === 'grid') {
        body = ph.length ? h('div', { class: 'photo-grid' }, ph.slice().reverse().map(function (p) {
          return h('button', { type: 'button', 'aria-label': niceDate(p.date), onclick: function () { openPhoto(p); } }, h('img', { src: p.thumb || p.image, alt: p.caption || '', loading: 'lazy' }));
        })) : empty('No photos yet.');
      } else {
        body = h('div', { class: 'card', style: 'padding:20px' }, calendar(photoMonth || defaultMonth(), 'big', render));
      }
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Photo365' }), h('p', { text: 'One photo, every day, for a year.' })),
        h('div', { style: 'display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between' }, stats(), tabs),
        body
      ];
    },
    resume: function () {
      var s = DATA.settings || {}, a = DATA.about || {};
      var groups = {};
      (DATA.resume || []).forEach(function (r) { var k = r.section || 'Experience'; (groups[k] = groups[k] || []).push(r); });
      var talent = DATA.talent || [];
      return [
        h('div', { class: 'resume-head' },
          a.photo ? h('img', { class: 'avatar', src: a.photo, alt: '' }) : null,
          h('div', { class: 'who' }, h('h1', { text: s.name || 'Resume' }), h('span', { class: 'muted', text: [s.tagline, s.location].filter(Boolean).join(' · ') })),
          h('button', { class: 'btn no-print', type: 'button', onclick: function () { window.print(); } }, icon('M6 9V3h12v6M6 18H4v-7h16v7h-2M8 14h8v7H8z', 16), 'Print / PDF')),
        a.resumeSummary ? h('p', { class: 'prose', style: 'color:var(--muted)', text: a.resumeSummary }) : null,
        Object.keys(groups).map(function (k) {
          return h('section', { class: 'section' }, h('h2', { text: k }),
            h('div', { class: 'timeline' }, groups[k].map(function (r) {
              return h('div', { class: 'tl-item' }, h('strong', { text: r.title || '' }),
                r.org ? h('span', { class: 'org', text: r.org }) : null, r.dates ? h('span', { class: 'dates', text: r.dates }) : null,
                detailView(r.detail));
            })));
        }),
        talent.length ? h('section', { class: 'section' }, h('h2', { text: 'Skills' }), h('div', { class: 'chips' }, talent.map(function (t) { return h('span', { class: 'chip', style: 'cursor:default', text: t.name }); }))) : null
      ];
    },
    projects: function () {
      var p = DATA.projects || [];
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Projects' }), h('p', { text: 'Things I have built. Most of the code is on GitHub.' })),
        p.length ? h('div', { class: 'grid-cards' }, p.map(function (x) {
          return itemCard(x, { meta: [h('span', { class: 'tag', text: x.tags || '' }), x.repo ? h('a', Object.assign({ text: 'Code ↗', onclick: function (e) { e.stopPropagation(); } }, linkAttrs(x.repo))) : null] });
        })) : empty('No projects yet.')
      ];
    },
    writing: function (render, slug) {
      var posts = DATA.posts || [];
      if (slug) {
        var p = posts.filter(function (x) { return (x.slug || x.id) === decodeURIComponent(slug); })[0];
        if (!p) return [empty('That post was not found.')];
        document.title = p.title + ' · ' + ((DATA.settings || {}).name || '');
        return [
          h('a', { href: '#/writing', class: 'muted', style: 'font-size:13px', text: '← All posts' }),
          h('header', { class: 'intro' }, p.tags ? h('span', { class: 'tag', text: p.tags }) : null, h('h1', { text: p.title || '' }), h('span', { class: 'mono muted', style: 'font-size:12px', text: niceDate(p.date) })),
          p.cover ? h('img', { src: p.cover, alt: '', style: 'border-radius:14px;width:100%;max-height:480px;object-fit:cover' }) : null,
          h('article', { class: 'prose', html: p.bodyHtml || '' })
        ];
      }
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Writing' })),
        posts.length ? h('div', { class: 'card rows' }, posts.map(function (p) {
          return h('a', { class: 'row', href: '#/writing/' + encodeURIComponent(p.slug || p.id) },
            h('span', { class: 'when', text: niceDate(p.date) }),
            h('div', { class: 'body' }, h('strong', { text: p.title || 'Untitled' }), p.summary ? h('span', { class: 'muted', text: p.summary }) : null));
        })) : empty('No posts yet.')
      ];
    },
    bookmarks: function (render) {
      var all = DATA.bookmarks || [];
      var cats = Array.from(new Set(all.map(function (b) { return b.category || 'General'; })));
      var filter = pages._bmFilter || 'All';
      var shown = all.filter(function (b) { return filter === 'All' || (b.category || 'General') === filter; });
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Bookmarks' }), h('p', { text: 'Links worth keeping.' })),
        cats.length > 1 ? h('div', { class: 'chips' }, ['All'].concat(cats).map(function (c) {
          return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === filter), onclick: function () { pages._bmFilter = c; render(); } }, c);
        })) : null,
        shown.length ? h('div', { class: 'card rows' }, shown.map(function (b) {
          var u = safeUrl(b.url), hn = host(u);
          return h('a', Object.assign({ class: 'row' }, linkAttrs(u)),
            hn ? h('img', { class: 'favicon', src: 'https://icons.duckduckgo.com/ip3/' + hn + '.ico', alt: '', loading: 'lazy' }) : null,
            h('div', { class: 'body', style: 'flex:1' }, h('strong', { text: (b.title || hn) + ' ↗' }), h('span', { class: 'muted', text: [b.category || 'General', b.note].filter(Boolean).join(' · ') })));
        })) : empty('No bookmarks yet.')
      ];
    },
    goods: function () {
      var g = DATA.goods || [];
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Goods' }), h('p', { text: "Handmade at Brumbaugh's Woods and Crafts. Find the booth at spring craft shows, or get in touch." })),
        g.length ? h('div', { class: 'grid-cards' }, g.map(goodsCard)) : empty('Nothing listed right now.')
      ];
    },
    reading: function () {
      var books = DATA.books || [], s = DATA.settings || {};
      var cur = books.filter(function (b) { return b.status === CURRENT; });
      var next = books.filter(function (b) { return b.status === 'Up next'; });
      var done = books.filter(function (b) { return b.status === 'Finished' || b.status === 'Did not finish'; })
        .sort(function (a, b) { return String(b.finished || '').localeCompare(String(a.finished || '')); });
      var years = {}, order = [];
      done.forEach(function (b) { var y = (b.finished || '').slice(0, 4) || 'Undated'; if (!years[y]) { years[y] = []; order.push(y); } years[y].push(b); });
      var lib = safeUrl(s.libraryUrl);
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Reading' }), h('p', { text: 'What I’m reading and listening to now, and everything I’ve finished.' }),
          lib ? h('div', { class: 'btns', style: 'margin-top:6px' }, h('a', Object.assign({ class: 'btn primary' }, linkAttrs(lib)), s.libraryLabel || 'Browse my home library', icon('M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', 16))) : null),
        h('section', { class: 'section' }, h('h2', { text: 'Now' }), cur.length ? h('div', { class: 'now-grid' }, cur.map(function (b) { return nowCard(b, true); })) : empty('Nothing on the nightstand right now.')),
        next.length ? h('section', { class: 'section' }, h('h2', { text: 'Up next' }), h('div', { class: 'now-grid' }, next.map(function (b) { var c = nowCard(b); c.querySelector('.tag').textContent = isAudio(b) ? 'Audiobook' : (b.format || 'Book'); return c; }))) : null,
        h('section', { class: 'section' }, h('div', { class: 'section-head' }, h('h2', { text: 'Finished' }), h('span', { class: 'muted', style: 'font-size:13px', text: done.length ? done.length + ' book' + (done.length === 1 ? '' : 's') : '' })),
          done.length ? order.map(function (y) {
            return h('div', { class: 'section', style: 'gap:10px' }, h('span', { class: 'tag', text: y + ' · ' + years[y].length }),
              h('div', { class: 'card rows' }, years[y].map(function (b) {
                var u = safeUrl(b.link);
                return h(u ? 'a' : 'div', Object.assign({ class: 'row book-row' }, u ? linkAttrs(u) : {}),
                  bookCover(b, 'small'),
                  h('div', { class: 'body', style: 'flex:1' },
                    h('strong', { text: b.title || 'Untitled' }),
                    h('span', { class: 'muted', text: [b.author, b.format, b.status === 'Did not finish' ? 'Did not finish' : (b.finished ? niceDate(b.finished) : '')].filter(Boolean).join(' · ') }),
                    stars(b.rating),
                    b.notes ? h('span', { style: 'font-size:14px;margin-top:4px', text: b.notes }) : null));
              })));
          }) : empty('No finished books logged yet.'))
      ];
    },
    talent: function () {
      var groups = {};
      (DATA.talent || []).forEach(function (t) { var k = t.group || 'Skills'; (groups[k] = groups[k] || []).push(t); });
      var keys = Object.keys(groups);
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Talent' }), h('p', { text: 'Skills, tools and things I can help with.' })),
        keys.length ? h('div', { class: 'skill-groups' }, keys.map(function (k) {
          return h('div', { class: 'card skill-group' }, h('span', { class: 'tag', text: k }),
            groups[k].map(function (t) { return h('div', { class: 'skill' }, h('strong', { text: t.name }), t.detail ? h('small', { text: t.detail }) : null); }));
        })) : empty('Nothing here yet.')
      ];
    },
    media: function (render) {
      var all = DATA.media || [];
      var albums = Array.from(new Set(all.map(function (m) { return m.album || 'Other'; })));
      var filter = pages._mFilter || 'All';
      var shown = all.filter(function (m) { return filter === 'All' || (m.album || 'Other') === filter; });
      return [
        h('section', { class: 'intro' }, h('h1', { text: 'Media' }), h('p', { text: 'Photos and videos I have made.' })),
        albums.length > 1 ? h('div', { class: 'chips' }, ['All'].concat(albums).map(function (c) {
          return h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === filter), onclick: function () { pages._mFilter = c; render(); } }, c);
        })) : null,
        shown.length ? h('div', { class: 'photo-grid' }, shown.map(function (m) {
          var isVid = m.type === 'video';
          return h('button', { type: 'button', style: 'position:relative', 'aria-label': m.title || (isVid ? 'Video' : 'Photo'), onclick: function () { openLightbox(m.url, m.type, m.title, [m.album, niceDate(m.date)].filter(Boolean).join(' · ')); } },
            isVid ? (m.thumb ? h('img', { src: m.thumb, alt: '', loading: 'lazy' }) : h('video', { src: m.url + '#t=0.5', muted: true, preload: 'metadata', playsinline: true, style: 'width:100%;height:100%;object-fit:cover' }))
                  : h('img', { src: m.thumb || m.url, alt: m.title || '', loading: 'lazy' }),
            isVid ? h('span', { style: 'position:absolute;inset:0;display:grid;place-items:center;color:#fff' }, icon('M8 5v14l11-7z', 36)) : null);
        })) : empty('No media yet.')
      ];
    }
  };

  // ---------- router ----------
  var DATA = {};
  // Visit counter: one small ping per page shown (no cookies). See /admin → Visits.
  var firstHit = true, lastHit = null;
  function hit(route) {
    try {
      var body = JSON.stringify({ path: '/' + route, ref: firstHit ? document.referrer : '' });
      firstHit = false;
      if (navigator.sendBeacon) navigator.sendBeacon('/api/hit', new Blob([body], { type: 'application/json' }));
      else fetch('/api/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true });
    } catch (e) {}
  }
  function render() {
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    var route = parts[0] || '', sub = parts[1];
    if (!pages[route] || route[0] === '_') route = '';
    var nav = ALL.filter(function (n) { return n.id === route; })[0] || (route === 'updates' ? { label: 'Updates' } : ALL[0]);
    document.querySelectorAll('.nav-item[data-route]').forEach(function (a) {
      if (a.dataset.route === route) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    document.getElementById('crumb').textContent = nav.label;
    document.title = (route ? nav.label + ' · ' : '') + ((DATA.settings || {}).name || 'Stephan Brumbaugh');
    var main = document.getElementById('main');
    main.textContent = '';
    add(main, pages[route](render, sub, parts));
    // what gets counted: the page, plus the post for Writing (all Photo365 day pages count as one)
    var hitKey = route === 'writing' && sub ? 'writing/' + sub : (route === 'photo365' && sub === 'day' ? 'photo365/day' : route);
    if (hitKey !== lastHit) { lastHit = hitKey; hit(hitKey); }
  }
  var lastRoute = '';
  window.addEventListener('hashchange', function () {
    var r = location.hash;
    render();
    if (r !== lastRoute) { window.scrollTo(0, 0); document.getElementById('main').focus({ preventScroll: true }); }
    lastRoute = r;
  });

  fetch('/api/content').then(function (r) { return r.json(); }).then(function (d) {
    DATA = d;
    buildNav();
    applySettings(d.settings || {});
    render();
  }).catch(function () {
    document.getElementById('main').textContent = 'Could not load the site content.';
  });
})();
