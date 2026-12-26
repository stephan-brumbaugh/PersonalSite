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
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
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
    s.setAttribute('width', size || 16); s.setAttribute('height', size || 16); s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    var p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); s.appendChild(p); return s;
  }
  var I = { up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', plus: 'M12 5v14M5 12h14', camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', upload: 'M12 16V4M7 9l5-5 5 5M4 20h16', ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6' };
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function slugify(s) { return String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function api(method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: Object.assign({ 'X-Admin': '1' }, body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      body: body !== undefined ? JSON.stringify(body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && url !== '/api/login') { state.authed = false; render(); }
        if (!r.ok) throw new Error(j.error || ('Request failed (' + r.status + ')'));
        return j;
      });
    });
  }
  function uploadFiles(files, onProgress) {
    return new Promise(function (resolve, reject) {
      var fd = new FormData();
      Array.prototype.forEach.call(files, function (f) { fd.append('files', f); });
      var x = new XMLHttpRequest();
      x.open('POST', '/api/admin/upload');
      x.setRequestHeader('X-Admin', '1');
      x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      x.onload = function () {
        var j = {}; try { j = JSON.parse(x.responseText); } catch (e) {}
        if (x.status >= 200 && x.status < 300) resolve(j); else reject(new Error(j.error || 'Upload failed'));
      };
      x.onerror = function () { reject(new Error('Upload failed (network)')); };
      x.send(fd);
    });
  }
  function pickFiles(accept, multiple, capture) {
    return new Promise(function (resolve) {
      var inp = h('input', { type: 'file', accept: accept, multiple: multiple || null, capture: capture || null, style: 'display:none' });
      inp.addEventListener('change', function () { resolve(inp.files); inp.remove(); });
      document.body.appendChild(inp); inp.click();
    });
  }
  function progressBar() { var bar = h('div'); var el = h('div', { class: 'progress' }, bar); el.set = function (p) { bar.style.width = Math.round(p * 100) + '%'; }; return el; }

  // ---------- schema ----------
  var HIDE = { key: 'hidden', type: 'checkbox', label: 'Hide from the site' };
  var SECTIONS = [
    { id: 'about', label: 'About', single: true, fields: [
      { key: 'heading', type: 'text', label: 'Home page heading', hint: 'Shown at the top of the home page.' },
      { key: 'intro', type: 'textarea', label: 'Short intro', hint: 'One or two sentences under the heading.' },
      { key: 'photo', type: 'image', label: 'Profile photo', hint: 'Used on About, Resume and as the sidebar badge.' },
      { key: 'resumeSummary', type: 'textarea', label: 'Resume summary', hint: 'The paragraph at the top of the Resume page.' },
      { key: 'body', type: 'markdown', label: 'About page text' }
    ] },
    { id: 'photos', label: 'Photo365', sort: 'dateDesc', title: function (x) { return x.date || 'No date'; }, sub: function (x) { return x.caption || String(x.post || '').slice(0, 90); }, thumb: function (x) { return x.thumb || x.image; },
      defaults: function () { return { date: today(), image: '', thumb: '', caption: '', post: '' }; },
      fields: [
        { key: 'date', type: 'date', label: 'Day' },
        { key: 'image', type: 'image', label: 'Photo', thumbKey: 'thumb', camera: true },
        { key: 'caption', type: 'text', label: 'Caption (optional)', hint: 'A short line shown under the date.' },
        { key: 'post', type: 'markdown', label: 'Post (optional)', hint: 'Write as much or as little as you like. Blank line between paragraphs.' }
      ] },
    { id: 'posts', label: 'Writing', sort: 'dateDesc', title: function (x) { return x.title || 'Untitled'; }, sub: function (x) { return (x.date || '') + (x.tags ? ' · ' + x.tags : ''); }, thumb: function (x) { return x.cover; },
      pill: function (x) { return x.draft ? 'Draft' : ''; },
      defaults: function () { return { title: '', slug: '', date: today(), tags: '', summary: '', cover: '', body: '', draft: true }; },
      fields: [
        { key: 'title', type: 'text', label: 'Title' },
        { key: 'slug', type: 'text', label: 'Web address', hint: 'Leave blank to make one from the title. Example: shop-cabinet-build' },
        { key: 'date', type: 'date', label: 'Date' },
        { key: 'tags', type: 'text', label: 'Tags', hint: 'Comma separated. The first one shows on cards, e.g. Homelab, Shop, Home Assistant.' },
        { key: 'summary', type: 'textarea', label: 'Summary', hint: 'One line shown in lists.' },
        { key: 'cover', type: 'image', label: 'Cover image' },
        { key: 'body', type: 'markdown', label: 'Post' },
        { key: 'draft', type: 'checkbox', label: 'Draft (not shown on the site yet)' }
      ] },
    { id: 'media', label: 'Media', title: function (x) { return x.title || (x.type === 'video' ? 'Video' : 'Photo'); }, sub: function (x) { return [x.album, x.date].filter(Boolean).join(' · '); }, thumb: function (x) { return x.thumb || (x.type === 'image' ? x.url : ''); },
      pill: function (x) { return x.type === 'video' ? 'Video' : ''; },
      defaults: function () { return { title: '', album: '', date: today(), type: 'image', url: '', thumb: '' }; },
      fields: [
        { key: 'url', type: 'media', label: 'File' },
        { key: 'title', type: 'text', label: 'Title' },
        { key: 'album', type: 'text', label: 'Album', hint: 'Groups items into filters on the Media page, e.g. Robotics, Shop, Travel.' },
        { key: 'date', type: 'date', label: 'Date' },
        HIDE
      ] },
    { id: 'projects', label: 'Projects', title: function (x) { return x.title || 'Untitled'; }, sub: function (x) { return x.repo || x.url || ''; }, thumb: function (x) { return x.thumb || x.image; },
      defaults: function () { return { title: '', description: '', repo: '', url: '', tags: '', image: '', thumb: '' }; },
      fields: [
        { key: 'title', type: 'text', label: 'Name' },
        { key: 'description', type: 'textarea', label: 'Description' },
        { key: 'repo', type: 'url', label: 'GitHub repository', hint: 'https://github.com/you/project' },
        { key: 'url', type: 'url', label: 'Live link or write-up (optional)' },
        { key: 'tags', type: 'text', label: 'Tags', hint: 'e.g. Apps Script, Python' },
        { key: 'image', type: 'image', label: 'Screenshot', thumbKey: 'thumb' },
        HIDE
      ] },
    { id: 'goods', label: 'Goods', title: function (x) { return x.title || 'Untitled'; }, sub: function (x) { return [x.price, x.status].filter(Boolean).join(' · '); }, thumb: function (x) { return x.thumb || x.image; },
      defaults: function () { return { title: '', price: '', status: 'Available', description: '', image: '', thumb: '', link: '' }; },
      fields: [
        { key: 'title', type: 'text', label: 'Item' },
        { key: 'price', type: 'text', label: 'Price', hint: 'e.g. $45 or $35 – $60' },
        { key: 'status', type: 'select', label: 'Status', options: ['Available', 'Seasonal', 'Made to order', 'Sold out'] },
        { key: 'description', type: 'textarea', label: 'Description' },
        { key: 'image', type: 'image', label: 'Photo', thumbKey: 'thumb' },
        { key: 'link', type: 'url', label: 'Buy or contact link (optional)', hint: 'e.g. mailto:you@example.com or an Etsy listing' },
        HIDE
      ] },
    { id: 'bookmarks', label: 'Bookmarks', title: function (x) { return x.title || x.url || 'Untitled'; }, sub: function (x) { return [x.category, x.url].filter(Boolean).join(' · '); },
      defaults: function () { return { title: '', url: '', category: '', note: '' }; },
      fields: [
        { key: 'url', type: 'url', label: 'Link' },
        { key: 'title', type: 'text', label: 'Title' },
        { key: 'category', type: 'text', label: 'Category', hint: 'Becomes a filter, e.g. Homelab, Woodworking, Teaching.' },
        { key: 'note', type: 'text', label: 'Note (optional)' },
        HIDE
      ] },
    { id: 'books', label: 'Reading', sort: 'books', title: function (x) { return x.title || 'Untitled'; },
      sub: function (x) { return [x.author, x.format, x.status === 'Finished' && x.finished ? 'Finished ' + x.finished : x.status].filter(Boolean).join(' · '); },
      thumb: function (x) { return x.cover || (x.isbn ? 'https://covers.openlibrary.org/b/isbn/' + String(x.isbn).replace(/[^0-9Xx]/g, '') + '-S.jpg' : ''); },
      pill: function (x) { return x.status === 'Currently reading' ? (x.format === 'Audiobook' ? 'Listening' : 'Reading') : ''; },
      defaults: function () { return { title: '', author: '', synopsis: '', format: 'Book', status: 'Currently reading', isbn: '', cover: '', started: today(), finished: '', rating: '', notes: '', link: '' }; },
      fields: [
        { key: 'title', type: 'text', label: 'Title' },
        { key: 'author', type: 'text', label: 'Author' },
        { key: '_lookup', type: 'booklookup' },
        { key: 'synopsis', type: 'textarea', label: 'Synopsis', hint: 'Filled in by Find cover & synopsis. Edit or shorten it however you like.' },
        { key: 'format', type: 'select', label: 'Format', options: ['Book', 'eBook', 'Audiobook'], hint: 'Audiobooks show as “Listening to” on the home page.' },
        { key: 'status', type: 'select', label: 'Status', options: ['Currently reading', 'Finished', 'Up next', 'Did not finish'], hint: '“Currently reading” shows on the home page. Switch it to Finished and add the date when you’re done.' },
        { key: 'started', type: 'date', label: 'Started' },
        { key: 'finished', type: 'date', label: 'Finished' },
        { key: 'rating', type: 'select', label: 'Rating', options: ['', '1', '2', '3', '4', '5'] },
        { key: 'isbn', type: 'text', label: 'ISBN (optional)', hint: 'Filled in by the lookup. If there’s no cover below, the site tries Open Library with this.' },
        { key: 'cover', type: 'image', label: 'Cover', hint: 'Filled in by the lookup, or upload a photo of your own copy.' },
        { key: 'notes', type: 'textarea', label: 'Notes (optional)', hint: 'A line or two about it. Shows in your reading history.' },
        { key: 'link', type: 'url', label: 'Link (optional)', hint: 'e.g. the Audible or Goodreads page.' }
      ] },
    { id: 'talent', label: 'Talent', title: function (x) { return x.name || 'Untitled'; }, sub: function (x) { return x.group || ''; },
      defaults: function () { return { name: '', group: '', detail: '' }; },
      fields: [
        { key: 'name', type: 'text', label: 'Skill' },
        { key: 'group', type: 'text', label: 'Group', hint: 'e.g. Teaching, Design, Tools, Shop, Homelab' },
        { key: 'detail', type: 'text', label: 'Detail (optional)' }
      ] },
    { id: 'resume', label: 'Resume', title: function (x) { return x.title || 'Untitled'; }, sub: function (x) { return [x.section, x.org, x.dates].filter(Boolean).join(' · '); },
      defaults: function () { return { section: 'Experience', title: '', org: '', dates: '', detail: '' }; },
      fields: [
        { key: 'section', type: 'select', label: 'Section', options: ['Teaching Experience', 'Experience', 'Curriculum and Student Programs', 'Grants and District Service', 'Education', 'Licensure', 'Certifications', 'Affiliations', 'Other Experience', 'Awards', 'Volunteer'], hint: 'Sections appear on the Resume page in the order their first item appears here.' },
        { key: 'title', type: 'text', label: 'Role or credential' },
        { key: 'org', type: 'text', label: 'Organization' },
        { key: 'dates', type: 'text', label: 'Dates', hint: 'e.g. Aug 2013 – Present' },
        { key: 'detail', type: 'textarea', label: 'Details', hint: 'Put each bullet point on its own line.' }
      ] },
    { id: 'updates', label: 'Updates', title: function (x) { return x.title || 'Untitled'; }, sub: function (x) { return x.when || ''; },
      pill: function (x) { return x.autoKey ? 'Auto' : ''; },
      defaults: function () { return { when: '', title: '', detail: '', url: '' }; },
      fields: [
        { key: 'when', type: 'text', label: 'When', hint: 'Short label, e.g. Mar 2027 or Spring' },
        { key: 'title', type: 'text', label: 'Title' },
        { key: 'detail', type: 'text', label: 'Detail' },
        { key: 'url', type: 'text', label: 'Link (optional)', hint: 'A full https:// link, or a page on the site like #/goods' },
        HIDE
      ] },
    { id: 'links', label: 'Stay in touch', title: function (x) { return x.label || 'Untitled'; }, sub: function (x) { return x.url || 'No link yet (hidden)'; },
      defaults: function () { return { label: '', url: '' }; },
      fields: [
        { key: 'label', type: 'text', label: 'Label', hint: 'e.g. Email, GitHub, LinkedIn, Instagram' },
        { key: 'url', type: 'text', label: 'Link', hint: 'https://… or mailto:you@example.com. Links left empty are hidden.' },
        HIDE
      ] },
    { id: 'stats', label: 'Visits', custom: true },
    { id: 'settings', label: 'Settings', single: true, fields: [
      { key: 'name', type: 'text', label: 'Name' },
      { key: 'tagline', type: 'text', label: 'Tagline', hint: 'Shown on About and Resume.' },
      { key: 'location', type: 'text', label: 'Location' },
      { key: 'accentLight', type: 'color', label: 'Accent color – light mode' },
      { key: 'accentDark', type: 'color', label: 'Accent color – dark mode' },
      { key: 'defaultTheme', type: 'select', label: 'Default theme for new visitors', options: ['auto', 'light', 'dark'], hint: 'Auto follows the visitor’s device. Visitors can still switch at the top of the page.' },
      { key: 'photo365Start', type: 'date', label: 'Photo365 start date' },
      { key: 'footerNote', type: 'text', label: 'Footer note' },
      { key: 'libraryUrl', type: 'url', label: 'Home library link', hint: 'Shown as a button on the Reading page. Leave empty to hide it.' },
      { key: 'libraryLabel', type: 'text', label: 'Home library button text', hint: 'Default: Browse my home library' },
      { key: 'autoUpdates', type: 'checkbox', defaultOn: true, label: 'Add updates automatically', hint: 'New Photo365 days, posts, projects, books and other changes add a line to Updates (one per section per day). Your own updates are unaffected. Edit or delete any automatic line; it then stays as you left it.' },
      { key: 'showVisits', type: 'checkbox', label: 'Show the total visit count in the site footer' }
    ] }
  ];
  function section(id) { return SECTIONS.filter(function (s) { return s.id === id; })[0]; }

  // ---------- state ----------
  var state = { authed: null, data: null, sec: (location.hash.slice(1) || 'photos'), editing: null, draft: null, dirty: false };
  if (!section(state.sec)) state.sec = 'photos';

  function confirmLeave() { return !state.dirty || confirm('You have unsaved changes. Leave without saving?'); }
  window.addEventListener('beforeunload', function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
  function go(id) {
    if (!confirmLeave()) return;
    state.sec = id; state.editing = null; state.draft = null; state.dirty = false;
    history.replaceState(null, '', '#' + id);
    render(); window.scrollTo(0, 0);
  }

  // ---------- views ----------
  var app = document.getElementById('app');
  function render() {
    app.textContent = '';
    if (state.authed === false) return add(app, loginView());
    if (!state.data) return add(app, h('p', { style: 'padding:24px', text: 'Loading…' }));
    var s = section(state.sec);
    var body = s.custom ? statsView() : (s.single ? singleView(s) : (state.editing !== null ? editorView(s) : listView(s)));
    add(app, h('div', { class: 'shell' }, sideNav(), h('div', { class: 'main' }, mobileNav(), body)));
  }

  function navButtons() {
    return SECTIONS.map(function (s) {
      var n = (s.single || s.custom) ? '' : String((state.data[s.id] || []).length);
      return h('button', { class: 'nav-btn', type: 'button', 'aria-current': s.id === state.sec ? 'page' : null, onclick: function () { go(s.id); } },
        h('span', { text: s.label }), n ? h('span', { class: 'count muted', text: n }) : null);
    });
  }
  function sideNav() {
    return h('nav', { class: 'side', 'aria-label': 'Sections' },
      h('h1', { text: 'Site editor' }),
      h('div', { class: 'group' }, navButtons()),
      h('div', { class: 'foot' },
        h('a', { class: 'btn small', href: '/', target: '_blank', rel: 'noopener' }, 'View site', icon(I.ext, 14)),
        h('a', { class: 'btn small', href: '/api/admin/export' }, 'Download backup'),
        h('button', { class: 'btn small', type: 'button', onclick: importFile }, 'Import content file'),
        h('button', { class: 'btn small', type: 'button', onclick: logout }, 'Sign out')));
  }
  function mobileNav() { return h('nav', { class: 'mobile-nav', 'aria-label': 'Sections' }, navButtons()); }
  function topbar(title, actions) { return h('div', { class: 'topbar' }, h('h2', { text: title }), actions); }

  function loginView() {
    var err = h('p', { class: 'error', role: 'alert' });
    var pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
    var btn = h('button', { class: 'btn primary', type: 'submit', text: 'Sign in' });
    return h('div', { class: 'login' }, h('form', {
      onsubmit: function (e) {
        e.preventDefault(); btn.disabled = true; err.textContent = '';
        api('POST', '/api/login', { password: pw.value }).then(function () { state.authed = true; return load(); })
          .catch(function (x) { err.textContent = x.message; btn.disabled = false; });
      }
    }, h('h1', { style: 'font-size:22px', text: 'Site editor' }), h('p', { class: 'muted', text: 'brumbaugh.fyi' }),
      h('div', { class: 'field' }, h('label', { for: 'pw', text: 'Password' }), pw), err, btn));
  }
  // Load a content file (e.g. resume + skills Claude prepared). Only the sections in the file change.
  function importFile() {
    if (!confirmLeave()) return;
    pickFiles('.json,application/json', false).then(function (files) {
      if (!files || !files.length) return;
      var reader = new FileReader();
      reader.onload = function () {
        var data;
        try { data = JSON.parse(reader.result); } catch (e) { toast('That file isn’t a valid content file.'); return; }
        var merging = Array.isArray(data._merge) ? data._merge : [];
        var keys = Object.keys(data).filter(function (k) { return section(k); });
        var names = keys.map(function (k) { return section(k).label; });
        if (!names.length) { toast('Nothing in that file matches a section of the site.'); return; }
        var adds = keys.filter(function (k) { return merging.indexOf(k) > -1; }).map(function (k) { return section(k).label; });
        var reps = keys.filter(function (k) { return merging.indexOf(k) < 0; }).map(function (k) { return section(k).label; });
        var what = (adds.length ? 'This adds to: ' + adds.join(', ') + ' (what you already have is kept).\n' : '') + (reps.length ? 'This replaces: ' + reps.join(', ') + '.\n' : '');
        if (!confirm(what + '\nEverything else stays as it is, and the current version is kept as a backup on the server. Continue?')) return;
        api('POST', '/api/admin/import-sections', data).then(function () {
          state.editing = null; state.draft = null; state.dirty = false;
          toast('Imported: ' + names.join(', '));
          return load();
        }).catch(function (e) { toast(e.message); });
      };
      reader.readAsText(files[0]);
    });
  }
  function logout() { api('POST', '/api/logout').then(function () { state.authed = false; state.data = null; render(); }); }

  // list of a collection
  function sorted(s) {
    var arr = (state.data[s.id] || []).map(function (x, i) { return { x: x, i: i }; });
    if (s.sort === 'dateDesc') arr.sort(function (a, b) { return String(b.x.date || '').localeCompare(String(a.x.date || '')); });
    if (s.sort === 'books') {
      var rank = { 'Currently reading': 0, 'Up next': 1 };
      arr.sort(function (a, b) {
        var ra = rank[a.x.status] == null ? 2 : rank[a.x.status], rb = rank[b.x.status] == null ? 2 : rank[b.x.status];
        return ra - rb || String(b.x.finished || b.x.started || '').localeCompare(String(a.x.finished || a.x.started || ''));
      });
    }
    return arr;
  }
  function listView(s) {
    var items = sorted(s);
    var canOrder = !s.sort;
    var actions = h('div', { class: 'btns' }, h('button', { class: 'btn primary', type: 'button', onclick: function () { openEditor(s, null); } }, icon(I.plus), 'Add'));
    var extra = null;
    if (s.id === 'photos') extra = photoQuickAdd(s);
    if (s.id === 'media') extra = mediaBulkAdd(s);
    var list = items.length ? h('div', { class: 'list' }, items.map(function (o, pos) {
      var x = o.x, th = s.thumb ? s.thumb(x) : null, pill = s.pill ? s.pill(x) : '';
      var hidden = x.hidden ? 'Hidden' : '';
      return h('div', { class: 'item' },
        h('button', { class: 'open', type: 'button', onclick: function () { openEditor(s, o.i); } },
          s.thumb ? (th ? h('img', { class: 'thumb', src: th, alt: '', loading: 'lazy' }) : h('span', { class: 'thumb', text: '—' })) : null,
          h('span', { class: 'txt' }, h('strong', null, s.title(x), pill ? h('span', { class: 'pill', text: pill }) : null, hidden ? h('span', { class: 'pill', text: hidden }) : null), h('span', { text: s.sub ? s.sub(x) : '' }))),
        canOrder ? h('div', { class: 'order' },
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Move up', disabled: pos === 0, onclick: function () { move(s, o.i, -1); } }, icon(I.up)),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Move down', disabled: pos === items.length - 1, onclick: function () { move(s, o.i, 1); } }, icon(I.down))) : null);
    })) : h('div', { class: 'empty', text: 'Nothing here yet. Use Add to create the first one.' });
    var note = canOrder && items.length > 1 ? h('p', { class: 'muted', style: 'font-size:13px;margin-top:10px', text: 'The order here is the order on the site.' }) : null;
    if (s.id === 'photos') note = importCard();
    if (s.id === 'updates') note = h('p', { class: 'muted', style: 'font-size:13px;margin-top:10px', text: 'Lines marked Auto were added for you when you posted or changed something. Edit or delete them like any other; your own updates go at the top when you press Add.' });
    return [topbar(s.label, actions), extra, list, note];
  }
  function importCard() {
    var btn = h('button', { class: 'btn small', type: 'button', text: 'Sync now' });
    var msg = h('span', { class: 'muted', style: 'font-size:13px', text: 'Days posted with the Photo365 app (brumbaugh.fyi/photo365) are copied here automatically every few minutes, including caption edits and deletions. Days you add here yourself are left alone.' });
    btn.addEventListener('click', function () {
      btn.disabled = true; btn.textContent = 'Syncing…';
      api('POST', '/api/admin/import-photo365').then(function (r) {
        var t = [r.added + ' new', r.updated + ' updated', r.removed + ' removed'].join(', ');
        if (r.keptOnCloudinary) t += ', ' + r.keptOnCloudinary + ' still linked to Cloudinary';
        toast(t);
        return load();
      }).catch(function (e) { toast(e.message); btn.disabled = false; btn.textContent = 'Sync now'; });
    });
    return h('div', { class: 'action-card' }, h('div', { class: 'grow' }, h('strong', { text: 'Photo365 app' }), msg),
      h('div', { class: 'btns' }, h('a', { class: 'btn small', href: '/photo365/add.html', target: '_blank', rel: 'noopener' }, 'Open the app'), btn));
  }
  function move(s, i, dir) {
    var arr = state.data[s.id].slice(); var j = i + dir;
    if (j < 0 || j >= arr.length) return;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    saveCollection(s, arr).then(function () { render(); });
  }

  function photoQuickAdd(s) {
    var bar = progressBar(); bar.style.display = 'none';
    var btn = h('button', { class: 'btn primary', type: 'button' }, icon(I.camera), 'Add today’s photo');
    btn.addEventListener('click', function () {
      pickFiles('image/*', false).then(function (files) {
        if (!files || !files.length) return;
        btn.disabled = true; bar.style.display = '';
        uploadFiles(files, bar.set).then(function (res) {
          var r = res[0]; btn.disabled = false; bar.style.display = 'none';
          var d = s.defaults(); d.image = r.url; d.thumb = r.thumb; d.date = r.takenAt || today();
          state.editing = -1; state.draft = d; state.dirty = true; render();
        }).catch(function (e) { btn.disabled = false; bar.style.display = 'none'; toast(e.message); });
      });
    });
    var map = {}; (state.data.photos || []).forEach(function (p) { map[p.date] = 1; });
    var posted = map[today()];
    return h('div', { class: 'action-card' },
      h('div', { class: 'grow' }, h('strong', { text: posted ? 'Today’s photo is posted.' : 'No photo yet today.' }),
        h('span', { class: 'muted', style: 'font-size:13px', text: 'Pick from your library or take one. The date comes from the photo if it has one.' }), bar),
      btn);
  }
  function mediaBulkAdd(s) {
    var album = h('input', { type: 'text', placeholder: 'Album for these uploads (optional)', 'aria-label': 'Album for these uploads' });
    var bar = progressBar(); bar.style.display = 'none';
    var btn = h('button', { class: 'btn primary', type: 'button' }, icon(I.upload), 'Upload photos & videos');
    btn.addEventListener('click', function () {
      pickFiles('image/*,video/*', true).then(function (files) {
        if (!files || !files.length) return;
        btn.disabled = true; bar.style.display = '';
        uploadFiles(files, bar.set).then(function (res) {
          var arr = (state.data.media || []).slice();
          res.forEach(function (r) {
            arr.unshift({ title: '', album: album.value.trim(), date: r.takenAt || today(), type: r.type, url: r.url, thumb: r.thumb || '' });
          });
          return saveCollection(s, arr).then(function () { toast(res.length + ' added'); render(); });
        }).catch(function (e) { toast(e.message); }).then(function () { btn.disabled = false; bar.style.display = 'none'; });
      });
    });
    return h('div', { class: 'action-card' }, h('div', { class: 'grow' }, album, bar), btn);
  }

  function openEditor(s, index) {
    state.editing = index === null ? -1 : index;
    state.draft = index === null ? s.defaults() : clone(state.data[s.id][index]);
    state.dirty = false; render(); window.scrollTo(0, 0);
  }

  function editorView(s) {
    var isNew = state.editing === -1, d = state.draft;
    var saveBtn = h('button', { class: 'btn primary', type: 'submit', text: 'Save' });
    var form = h('form', { class: 'form', onsubmit: function (e) {
      e.preventDefault();
      var arr = state.data[s.id].slice();
      var item = clone(d);
      if (s.id === 'posts' && !item.slug) item.slug = slugify(item.title) || ('post-' + Date.now());
      if (s.id === 'photos') {
        var clash = arr.filter(function (p, i) { return p.date === item.date && i !== state.editing; })[0];
        if (clash && !confirm('There is already a photo for ' + item.date + '. Save another one for the same day?')) return;
      }
      if (isNew) { if (s.sort) arr.push(item); else arr.unshift(item); } else arr[state.editing] = item;
      saveBtn.disabled = true;
      saveCollection(s, arr).then(function () {
        state.dirty = false; state.editing = null; state.draft = null; toast('Saved'); render();
      }).catch(function (x) { toast(x.message); saveBtn.disabled = false; });
    } }, s.fields.map(function (f) { return fieldView(f, d); }),
      h('div', { class: 'form-actions' },
        saveBtn,
        h('button', { class: 'btn', type: 'button', text: 'Cancel', onclick: function () { if (!confirmLeave()) return; state.editing = null; state.draft = null; state.dirty = false; render(); } }),
        h('span', { class: 'spacer' }),
        isNew ? null : h('button', { class: 'btn danger', type: 'button', text: 'Delete', onclick: function () {
          if (!confirm('Delete this item? This cannot be undone (backups are kept in the server’s data folder).')) return;
          var arr = state.data[s.id].slice(); arr.splice(state.editing, 1);
          saveCollection(s, arr).then(function () { state.dirty = false; state.editing = null; state.draft = null; toast('Deleted'); render(); });
        } })));
    return [topbar((isNew ? 'New · ' : 'Edit · ') + s.label, null), form];
  }

  // ---------- Visits ----------
  function statsView() {
    var box = h('div', { class: 'stats-wrap' }, h('p', { class: 'muted', style: 'margin-top:18px', text: 'Loading…' }));
    api('GET', '/api/admin/stats').then(function (st) {
      box.textContent = '';
      function tile(label, o) { return h('div', { class: 'stat-tile' }, h('span', { class: 'muted', text: label }), h('strong', { text: o.views.toLocaleString() }), h('span', { class: 'muted', text: o.visitors.toLocaleString() + ' visitors' })); }
      var max = Math.max.apply(null, st.last30.map(function (d) { return d.views; }).concat([1]));
      var chart = h('div', { class: 'chart', role: 'img', 'aria-label': 'Page views per day, last 30 days' },
        st.last30.map(function (d) {
          return h('div', { class: 'bar-col', title: d.day + ': ' + d.views + ' views, ' + d.visitors + ' visitors' },
            h('div', { class: 'bar', style: 'height:' + Math.round(d.views / max * 100) + '%' }));
        }));
      function list(title, rows, fmt) {
        return h('div', { class: 'stat-list' }, h('strong', { text: title }),
          rows.length ? rows.map(function (r) { return h('div', { class: 'stat-row' }, h('span', { text: fmt ? fmt(r.name) : r.name }), h('span', { class: 'mono', text: String(r.count) })); })
            : h('span', { class: 'muted', style: 'font-size:13px', text: 'Nothing yet.' }));
      }
      add(box, [
        h('div', { class: 'stat-tiles' }, tile('Today', st.today), tile('Last 7 days', st.week), tile('Last 30 days', st.month), tile('All time', st.total)),
        h('div', { class: 'stat-card' }, h('div', { style: 'display:flex;justify-content:space-between;gap:8px' }, h('strong', { text: 'Page views, last 30 days' }), h('span', { class: 'muted', style: 'font-size:12px', text: 'Busiest day: ' + max })), chart,
          h('div', { class: 'chart-axis muted' }, h('span', { text: st.last30[0].day.slice(5) }), h('span', { text: 'today' }))),
        h('div', { class: 'stat-cols' },
          list('Top pages (30 days)', st.pages, function (p) {
            if (p === '/') return 'Home';
            if (p === '/photo365/day') return 'Photo365 day pages';
            var parts = p.replace(/^\//, '').split('/');
            var sec = section(parts[0] === 'photo365' ? 'photos' : (parts[0] === 'writing' ? 'posts' : (parts[0] === 'reading' ? 'books' : parts[0])));
            var name = sec ? sec.label : parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
            return parts[1] ? name + ': ' + decodeURIComponent(parts[1]).replace(/-/g, ' ') : name;
          }),
          list('Where visitors came from (30 days)', st.referrers)),
        h('p', { class: 'muted', style: 'font-size:13px;margin-top:14px', text: 'Counting since ' + (st.since || 'today') + '. Your own visits aren’t counted while you’re signed in to the editor on that device, and bots are skipped. No cookies are used and no IP addresses are stored.' })
      ]);
    }).catch(function (e) { box.textContent = e.message; });
    return [topbar('Visits', h('button', { class: 'btn small', type: 'button', onclick: function () { render(); } }, 'Refresh')), box];
  }
  function singleView(s) {
    var d = state.draft || (state.draft = clone(state.data[s.id] || {}));
    var saveBtn = h('button', { class: 'btn primary', type: 'submit', text: 'Save' });
    var preview = s.id === 'settings' ? themePreview(d) : null;
    var form = h('form', { class: 'form', oninput: function () { if (preview) preview.update(); }, onsubmit: function (e) {
      e.preventDefault(); saveBtn.disabled = true;
      api('PUT', '/api/admin/single/' + s.id, clone(d)).then(function (saved) {
        state.data[s.id] = saved; state.dirty = false; toast('Saved'); saveBtn.disabled = false;
      }).catch(function (x) { toast(x.message); saveBtn.disabled = false; });
    } }, s.fields.map(function (f) { return fieldView(f, d); }), preview,
      h('div', { class: 'form-actions' }, saveBtn, h('a', { class: 'btn', href: '/', target: '_blank', rel: 'noopener' }, 'View site', icon(I.ext, 14)),
        s.id === 'settings' ? h('button', { class: 'btn', type: 'button', onclick: importFile }, 'Import content file') : null));
    return [topbar(s.label, null), form];
  }

  function themePreview(d) {
    function sw(bg, fg, muted, accent, onAccent, name) {
      var btn = h('span', { class: 'sbtn' }, 'Open the calendar'); var tag = h('span', { class: 'mono', style: 'font-size:11px' }, 'HOMELAB');
      var el = h('div', { class: 'swatch', style: 'background:' + bg + ';color:' + fg }, h('strong', { text: name }), tag, h('span', { style: 'color:' + muted + ';font-size:13px', text: 'Links, buttons and tags use the accent.' }), btn);
      el.update = function (a) { btn.style.background = a; btn.style.color = onAccent; tag.style.color = a; };
      return el;
    }
    var light = sw('#FFFFFF', '#1C1B1A', '#5E5A55', '', '#FFFFFF', 'Light');
    var dark = sw('#232325', '#EDEDEC', '#A8A6A2', '', '#1C1B1A', 'Dark');
    var wrap = h('div', { class: 'field' }, h('span', { class: 'lbl', text: 'Preview' }), h('div', { class: 'swatches' }, light, dark));
    wrap.update = function () { light.update(d.accentLight || '#9A4F18'); dark.update(d.accentDark || '#E3A15C'); };
    wrap.update();
    return wrap;
  }

  // ---------- fields ----------
  var fid = 0;
  function fieldView(f, d) {
    var id = 'f' + (++fid);
    function set(v) { d[f.key] = v; state.dirty = true; }
    var hint = f.hint ? h('span', { class: 'hint', id: id + 'h', text: f.hint }) : null;
    var describedBy = f.hint ? id + 'h' : null;
    switch (f.type) {
      case 'checkbox':
        return h('div', { class: 'field' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: f.defaultOn ? d[f.key] !== false : !!d[f.key], onchange: function (e) { set(e.target.checked); } }), f.label), hint);
      case 'textarea':
        return h('div', { class: 'field' }, h('label', { for: id, text: f.label }), hint,
          h('textarea', { id: id, 'aria-describedby': describedBy, value: d[f.key] || '', oninput: function (e) { set(e.target.value); } }));
      case 'select':
        return h('div', { class: 'field' }, h('label', { for: id, text: f.label }), hint,
          h('select', { id: id, 'aria-describedby': describedBy, onchange: function (e) { set(e.target.value); } },
            f.options.map(function (o) { var opt = h('option', { value: o, text: o === '' ? '—' : o.charAt(0).toUpperCase() + o.slice(1) }); if ((d[f.key] || f.options[0]) === o) opt.selected = true; return opt; })));
      case 'color': {
        var txt = h('input', { type: 'text', value: d[f.key] || '', 'aria-label': f.label + ' hex value', style: 'max-width:140px', oninput: function (e) { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) { set(e.target.value); pick.value = e.target.value; } } });
        var pick = h('input', { type: 'color', id: id, value: d[f.key] || '#9A4F18', oninput: function (e) { set(e.target.value); txt.value = e.target.value; } });
        return h('div', { class: 'field' }, h('label', { for: id, text: f.label }), hint, h('div', { class: 'color-row' }, pick, txt));
      }
      case 'booklookup': return bookLookupField(d);
      case 'image': return imageField(f, d, id, hint);
      case 'media': return mediaField(f, d, id);
      case 'markdown': return markdownField(f, d, id, hint);
      default:
        return h('div', { class: 'field' }, h('label', { for: id, text: f.label }), hint,
          h('input', { id: id, type: f.type === 'url' ? 'url' : (f.type === 'date' ? 'date' : 'text'), 'aria-describedby': describedBy, value: d[f.key] || '',
            autocapitalize: f.type === 'url' ? 'off' : null, inputmode: f.type === 'url' ? 'url' : null,
            oninput: function (e) { d[f.key] = e.target.value; state.dirty = true; } }));
    }
  }

  // "Find cover & synopsis": searches by the title/author typed above, you pick the right match.
  function bookLookupField(d) {
    var results = h('div', { class: 'lookup-results', 'aria-live': 'polite' });
    var btn = h('button', { class: 'btn small', type: 'button' }, icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', 14), 'Find cover & synopsis');
    function pick(b) {
      results.textContent = 'Getting the cover…';
      d.title = b.title || d.title; d.author = b.author || d.author; d.isbn = b.isbn || d.isbn;
      if (b.synopsis) d.synopsis = b.synopsis;
      state.dirty = true;
      var done = function () { render(); };
      if (!b.cover) { toast('Filled in. No cover was found for this one.'); return done(); }
      api('POST', '/api/admin/fetch-image', { url: b.cover })
        .then(function (r) { d.cover = r.thumb || r.url; toast('Cover and synopsis added'); })
        .catch(function (e) { toast(e.message); })
        .then(done);
    }
    btn.addEventListener('click', function () {
      if (!d.title) { toast('Type the title first'); return; }
      btn.disabled = true; results.textContent = 'Searching…';
      api('GET', '/api/admin/book-lookup?title=' + encodeURIComponent(d.title) + '&author=' + encodeURIComponent(d.author || ''))
        .then(function (list) {
          results.textContent = '';
          if (!list.length) { results.textContent = 'No matches. Check the spelling, or try without the author.'; return; }
          add(results, h('span', { class: 'hint', text: 'Pick the right one:' }));
          list.forEach(function (b) {
            add(results, h('button', { class: 'lookup-item', type: 'button', onclick: function () { pick(b); } },
              b.cover ? h('img', { src: b.cover, alt: '', loading: 'lazy' }) : h('span', { class: 'lookup-nocover', text: 'No cover' }),
              h('span', { class: 'txt' }, h('strong', { text: b.title + (b.subtitle ? ': ' + b.subtitle : '') }), h('span', { class: 'muted', text: [b.author, b.year].filter(Boolean).join(' · ') }),
                b.synopsis ? h('span', { class: 'lookup-syn', text: b.synopsis }) : null)));
          });
        })
        .catch(function (e) { results.textContent = e.message; })
        .then(function () { btn.disabled = false; });
    });
    return h('div', { class: 'field' }, h('div', { class: 'btns' }, btn), results);
  }
  function imageField(f, d, id, hint) {
    var wrap = h('div', { class: 'field' });
    var bar = progressBar(); bar.style.display = 'none';
    function draw() {
      wrap.textContent = '';
      var src = d[f.thumbKey] || d[f.key];
      add(wrap, [h('span', { class: 'lbl', id: id, text: f.label }), hint,
        h('div', { class: 'img-field' },
          src ? h('img', { src: src, alt: '' }) : h('div', { class: 'ph', text: 'No image' }),
          h('div', { class: 'btns' },
            h('button', { class: 'btn small', type: 'button', 'aria-describedby': id, onclick: choose }, icon(I.upload), src ? 'Replace' : 'Upload'),
            src ? h('button', { class: 'btn small', type: 'button', text: 'Remove', onclick: function () { d[f.key] = ''; if (f.thumbKey) d[f.thumbKey] = ''; state.dirty = true; draw(); } }) : null)),
        bar]);
    }
    function choose() {
      pickFiles('image/*', false).then(function (files) {
        if (!files || !files.length) return;
        bar.style.display = '';
        uploadFiles(files, bar.set).then(function (res) {
          var r = res[0]; d[f.key] = r.url; if (f.thumbKey) d[f.thumbKey] = r.thumb || r.url; state.dirty = true; bar.style.display = 'none'; draw();
        }).catch(function (e) { bar.style.display = 'none'; toast(e.message); });
      });
    }
    draw();
    return wrap;
  }

  function mediaField(f, d, id) {
    var wrap = h('div', { class: 'field' });
    var bar = progressBar(); bar.style.display = 'none';
    function draw() {
      wrap.textContent = '';
      var prev = d.url ? (d.type === 'video' ? h('video', { src: d.url, controls: true, preload: 'metadata' }) : h('img', { src: d.thumb || d.url, alt: '' })) : h('div', { class: 'ph', text: 'No file' });
      add(wrap, [h('span', { class: 'lbl', id: id, text: f.label }),
        h('div', { class: 'img-field' }, prev, h('button', { class: 'btn small', type: 'button', onclick: choose }, icon(I.upload), d.url ? 'Replace' : 'Upload photo or video')), bar]);
    }
    function choose() {
      pickFiles('image/*,video/*', false).then(function (files) {
        if (!files || !files.length) return;
        bar.style.display = '';
        uploadFiles(files, bar.set).then(function (res) {
          var r = res[0]; d.url = r.url; d.thumb = r.thumb || ''; d.type = r.type === 'video' ? 'video' : 'image';
          if (r.takenAt) d.date = r.takenAt;
          state.dirty = true; bar.style.display = 'none'; draw();
        }).catch(function (e) { bar.style.display = 'none'; toast(e.message); });
      });
    }
    draw();
    return wrap;
  }

  function markdownField(f, d, id, hint) {
    var ta = h('textarea', { id: id, class: 'md', value: d[f.key] || '', oninput: function (e) { d[f.key] = e.target.value; state.dirty = true; } });
    var prev = h('div', { class: 'preview', hidden: true });
    var bar = progressBar(); bar.style.display = 'none';
    function insert(text) {
      var s = ta.selectionStart || ta.value.length, e = ta.selectionEnd || s;
      ta.value = ta.value.slice(0, s) + text + ta.value.slice(e);
      ta.selectionStart = ta.selectionEnd = s + text.length; ta.focus();
      d[f.key] = ta.value; state.dirty = true;
    }
    function wrapSel(before, after) {
      var s = ta.selectionStart, e = ta.selectionEnd, sel = ta.value.slice(s, e) || 'text';
      insert(before + sel + after);
    }
    var togg = h('button', { class: 'btn small', type: 'button', text: 'Preview', onclick: function () {
      if (prev.hidden) {
        api('POST', '/api/admin/preview', { markdown: ta.value }).then(function (j) { prev.innerHTML = j.html; prev.hidden = false; ta.hidden = true; togg.textContent = 'Edit'; });
      } else { prev.hidden = true; ta.hidden = false; togg.textContent = 'Preview'; }
    } });
    var tools = h('div', { class: 'md-tools' },
      h('button', { class: 'btn small', type: 'button', text: 'Heading', onclick: function () { insert('\n## '); } }),
      h('button', { class: 'btn small', type: 'button', text: 'Bold', onclick: function () { wrapSel('**', '**'); } }),
      h('button', { class: 'btn small', type: 'button', text: 'Link', onclick: function () { var u = prompt('Link address (https://…)'); if (u) wrapSel('[', '](' + u + ')'); } }),
      h('button', { class: 'btn small', type: 'button', onclick: function () {
        pickFiles('image/*', true).then(function (files) {
          if (!files || !files.length) return;
          bar.style.display = '';
          uploadFiles(files, bar.set).then(function (res) {
            bar.style.display = 'none';
            insert('\n' + res.map(function (r) { return '![](' + r.url + ')'; }).join('\n\n') + '\n');
          }).catch(function (e) { bar.style.display = 'none'; toast(e.message); });
        });
      } }, icon(I.upload, 14), 'Image'),
      togg);
    return h('div', { class: 'field' }, h('label', { for: id, text: f.label }), hint || h('span', { class: 'hint', text: 'Markdown: ## heading, **bold**, - list, [link](https://…). Blank line between paragraphs.' }), tools, bar, ta, prev);
  }

  function saveCollection(s, arr) {
    return api('PUT', '/api/admin/collection/' + s.id, arr).then(function (saved) { state.data[s.id] = saved; });
  }

  function load() {
    return api('GET', '/api/admin/content').then(function (d) { state.data = d; render(); });
  }

  api('GET', '/api/session').then(function (j) {
    state.authed = j.authed;
    if (j.authed) return load();
    render();
  }).catch(function () { app.textContent = 'Could not reach the server.'; });
})();
