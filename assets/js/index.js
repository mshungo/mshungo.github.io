// choki — directory index behaviour
// selection + preview, keyboard navigation, Apache-style column sorting (?C=N;O=A),
// "where you came from" highlight, same-document view transitions.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

document.documentElement.classList.add('js');

const pane = $('.preview');
const tbody = $('table.listing tbody');
const narrow = matchMedia('(max-width: 1023px)');   // phones and tablets: a tapped file opens full screen
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const transition = (fn) =>
  document.startViewTransition && !calm.matches ? document.startViewTransition(fn) : fn();

const whenVisible = (fn) =>
  document.prerendering
    ? document.addEventListener('prerenderingchange', fn, { once: true })
    : fn();

// ---------- a cover image that fails to load is dropped (title and citation stay) ----------
for (const img of $$('img[data-fallback]')) {
  const drop = () => img.closest('figure')?.remove();
  const check = () => { if (img.naturalWidth < 20) drop(); };
  if (img.complete && img.src) check();                  // already loaded (or failed) before this ran
  else {
    img.addEventListener('error', drop, { once: true });
    img.addEventListener('load', check, { once: true });
  }
}

// ---------- wide pictures (slides, photos, square covers) may be held by the window width, not by --pic ----------
for (const img of $$('.pv img, .photos img, figure.photo img')) {
  // squarer than a page or a cover: let the window width hold it too
  const mark = () => { if (img.naturalWidth > img.naturalHeight * .8) img.classList.add('wide'); };
  if (img.complete && img.naturalWidth) mark();
  else img.addEventListener('load', mark, { once: true });
}

// ---------- preview ----------
// With JS the sections are looked up by data-key and lose their ids, so the browser has no
// #anchor to jump (and re-jump after layout) to: the preview is a sticky pane, not a page section.
const details = new Map();
for (const d of pane ? $$('.detail', pane) : []) {
  d.dataset.key = d.id;
  details.set(d.id, d);
  d.removeAttribute('id');
}

function show(id, { animate = false } = {}) {
  if (!pane) return;
  let d = id ? details.get(id) : null;
  if (!d) {
    d = $('.detail.default', pane);
    id = d?.dataset.key ?? '';
  }
  const apply = () => {
    $$('.detail.active', pane).forEach((e) => e.classList.remove('active'));
    $$('tr.sel', tbody).forEach((e) => e.classList.remove('sel'));
    if (!d) return;
    d.classList.add('active');
    // a PDF starts loading only when its window is opened (Chrome fetches a hidden lazy iframe at once)
    for (const f of $$('iframe[data-src]', d)) {
      if (getComputedStyle(f).display === 'none') continue;   // touch screens show the first page instead
      f.src = f.dataset.src; delete f.dataset.src;
    }
    $(`tr[data-id="${CSS.escape(id)}"]`, tbody)?.classList.add('sel');
    pane.scrollTop = 0;
    const view = $('.view', d);
    if (view) view.scrollTop = 0;   // wide screens scroll inside the window
  };
  animate ? transition(apply) : apply();
}

const urlFor = (id) => `${location.pathname}${location.search}${id ? '#' + id : ''}`;
const setHash = (id) => history.replaceState(history.state, '', urlFor(id));

// ---------- narrow screens: a tapped file opens as a full-screen window ----------
// Opening pushes a history entry, so the phone's Back button closes the window.
const root = document.documentElement;
let pushed = false;

function backToRow() {
  const row = $('tr.sel', tbody);
  row?.scrollIntoView({ block: 'nearest' });
  $('td.name a', row)?.focus({ preventScroll: true });
}

function closeSheet() {
  if (!root.classList.contains('sheet')) return;
  root.classList.remove('sheet');
  backToRow();
  if (pushed) { pushed = false; history.back(); }
  else setHash('');
}

function openFile(id, { animate = true } = {}) {
  if (narrow.matches && pane) {
    if (root.classList.contains('sheet')) history.replaceState({ sheet: true }, '', urlFor(id));
    else { history.pushState({ sheet: true }, '', urlFor(id)); pushed = true; }
    show(id);
    root.classList.add('sheet');
    $('.detail.active .close', pane)?.focus({ preventScroll: true });
  } else {
    setHash(id);
    show(id, { animate });
  }
}

addEventListener('popstate', (ev) => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (ev.state?.sheet && narrow.matches && details.has(id)) {
    pushed = true;
    show(id);
    root.classList.add('sheet');
  } else if (root.classList.contains('sheet')) {
    pushed = false;
    root.classList.remove('sheet');
    if (id) show(id);            // back to the bare list: keep the row you opened highlighted
    backToRow();
  }
});

narrow.addEventListener('change', (e) => { if (!e.matches) root.classList.remove('sheet'); });

tbody?.addEventListener('click', (ev) => {
  const row = ev.target.closest('tr[data-id]');
  if (!row || ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
  ev.preventDefault();
  $('td.name a', row).focus({ preventScroll: true });
  openFile(row.dataset.id);
});

// close box / "Back to index"
pane?.addEventListener('click', (ev) => {
  if (!ev.target.closest('button.close, button.up')) return;
  if (root.classList.contains('sheet')) closeSheet();
  else { setHash(''); show('', { animate: true }); backToRow(); }
});

// ---------- mailform.cgi: send through Web3Forms without leaving the page ----------
// (without JS the form still posts normally and Web3Forms shows its own "sent" page)
for (const form of $$('form.mailform')) {
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const status = $('.status', form);
    const btn = $('button[type=submit]', form);
    const say = (en, ja, cls = '') => {
      status.className = `status ${cls}`;
      status.replaceChildren(en, Object.assign(document.createElement('span'), { className: 'ja', lang: 'ja', textContent: ja }));
    };
    btn.disabled = true;
    say('Sending…', '送信中…');
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok || out.success === false) throw new Error(out.message || res.status);
      form.reset();
      say('Sent. Thank you!', '送信しました。ありがとうございます。', 'ok');
    } catch (err) {
      say(`Could not send (${err.message}). Please try again a little later.`, '送れませんでした。少し時間をおいて、もう一度お試しください。', 'err');
    } finally {
      btn.disabled = false;
    }
  });
}

// ---------- "new post": GitHub's new-file page, pre-filled with today's front matter ----------
for (const a of $$('a.newpost')) {
  a.addEventListener('click', () => {
    const day = new Date().toLocaleDateString('sv-SE');   // YYYY-MM-DD, local time
    const value = `---\ntitle: ""\ndate: ${day}\n---\n\n`;
    a.href = `https://github.com/${a.dataset.repo}/new/${a.dataset.branch}/content/blog?` +
      new URLSearchParams({ filename: `${day}.md`, value });
  });
}

// ---------- Apache-style sorting: ?C=N|M|S;O=A|D ----------
const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const sortKey = {
  N: (r) => r.dataset.name ?? '',
  M: (r) => r.dataset.date ?? '',
  S: (r) => Number(r.dataset.size) || 0,
};

function sortBy(c, o, { save = true } = {}) {
  if (!tbody || !sortKey[c]) return;
  const parent = $('tr.parent', tbody);
  const rows = $$('tr:not(.parent)', tbody);
  const key = sortKey[c];
  rows.sort((a, b) => {
    const dirFirst = (b.classList.contains('dir') ? 1 : 0) - (a.classList.contains('dir') ? 1 : 0);
    if (dirFirst) return dirFirst;
    const x = key(a), y = key(b);
    const r = typeof x === 'number' ? x - y : collator.compare(x, y);
    return o === 'D' ? -r : r;
  });
  transition(() => tbody.replaceChildren(...(parent ? [parent] : []), ...rows));
  for (const th of $$('thead th[data-sort]')) {
    const on = th.dataset.sort === c;
    $('a', th).href = `?C=${th.dataset.sort};O=${on && o === 'A' ? 'D' : 'A'}`;
    on ? th.setAttribute('aria-sort', o === 'A' ? 'ascending' : 'descending') : th.removeAttribute('aria-sort');
  }
  if (save) history.replaceState(history.state, '', `${location.pathname}?C=${c};O=${o}${location.hash}`);
}

for (const a of $$('thead th[data-sort] a')) {
  a.addEventListener('click', (ev) => {
    ev.preventDefault();
    const m = a.getAttribute('href').match(/C=([NMS]);O=([AD])/);
    if (m) sortBy(m[1], m[2]);
  });
}

// ---------- keyboard ----------
const rowsNow = () => $$('tr', tbody);
const currentRow = () => document.activeElement?.closest?.('tbody tr') ?? null;

function focusRow(row) {
  if (!row) return;
  const a = $('td.name a', row);
  a.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'nearest' });
  if (row.dataset.id && !narrow.matches) { setHash(row.dataset.id); show(row.dataset.id); }
}

function goParent() {
  const up = $('tr.parent a', tbody);
  if (up) location.href = up.href;
}

document.addEventListener('keydown', (ev) => {
  if (ev.altKey || ev.ctrlKey || ev.metaKey || ev.isComposing) return;
  if (ev.target.closest?.('input, textarea, select, [contenteditable], iframe')) return;
  const help = $('#keys');
  if (ev.key === '?') { help?.togglePopover(); ev.preventDefault(); return; }
  if (help?.matches(':popover-open')) return;   // Esc closes it natively
  if (ev.key === 'e') {                          // edit the open post on GitHub
    const a = (pane && $('.detail.active a.edit', pane)) ?? $('a.edit');
    if (a) { open(a.href, '_blank', 'noopener'); ev.preventDefault(); }
    return;
  }
  if (ev.key === 'n') { $('a.newpost')?.click(); ev.preventDefault(); return; }
  if (root.classList.contains('sheet')) {        // a full-screen window is open
    if (ev.key === 'Escape' || ev.key === 'ArrowLeft' || ev.key === 'Backspace') { closeSheet(); ev.preventDefault(); }
    return;
  }

  // Space / Shift+Space / PageDown / PageUp: read on in the open window (wide screens scroll inside it)
  if ((ev.key === ' ' || ev.key === 'PageDown' || ev.key === 'PageUp') && !narrow.matches) {
    const v = pane && $('.detail.active .view', pane);
    if (v && v.scrollHeight > v.clientHeight + 1) {
      const up = ev.key === 'PageUp' || (ev.key === ' ' && ev.shiftKey);
      v.scrollBy({ top: (up ? -1 : 1) * v.clientHeight * 0.85, behavior: 'smooth' });
      ev.preventDefault();
      return;
    }
  }

  const rows = rowsNow();
  if (!rows.length) return;
  const cur = currentRow();
  const i = cur ? rows.indexOf(cur) : -1;

  switch (ev.key) {
    case 'ArrowDown': case 'j':   // nothing focused yet: start at the first entry under Parent Directory
      focusRow(i < 0 ? $('tr:not(.parent)', tbody) : rows[Math.min(i + 1, rows.length - 1)]); break;
    case 'ArrowUp': case 'k':
      focusRow(i < 0 ? rows.at(-1) : rows[Math.max(i - 1, 0)]); break;
    case 'Home': case 'g':
      focusRow(rows[0]); break;
    case 'End': case 'G':
      focusRow(rows.at(-1)); break;
    case 'ArrowRight': case 'l':
      if (!cur) { focusRow(rows[0]); break; }
      if (cur.dataset.id) openFile(cur.dataset.id);
      else location.href = $('td.name a', cur).href;
      break;
    case 'ArrowLeft': case 'h': case 'Backspace':
      goParent(); break;
    case 'Escape':
      setHash(''); show('', { animate: true }); document.activeElement?.blur(); break;
    default:
      return;
  }
  ev.preventDefault();
});

// ---------- the boat in the footer rides the waves again when clicked ----------
$('address .choki')?.addEventListener('click', (ev) => {
  const b = ev.currentTarget;
  root.classList.remove('sail');   // the first-visit ride is over; from now on only .rock moves it
  b.classList.remove('rock');
  void b.offsetWidth;              // restart the animation even if it is still running
  b.classList.add('rock');
});

// ---------- initial state ----------
const q = location.search.match(/C=([NMS]);O=([AD])/);
if (q) sortBy(q[1], q[2], { save: false });
const firstId = decodeURIComponent(location.hash.slice(1));
show(firstId);
// a shared link to one file opens it straight away on a phone (no history entry: Back leaves the page as usual)
// (a post's own permalink page, marked data-open, does the same)
if (narrow.matches && (details.has(firstId) || $('.ftp[data-open]'))) root.classList.add('sheet');
// undo a jump to #id that happened before this script ran
if (location.hash && details.size && !narrow.matches) {
  requestAnimationFrame(() => {
    scrollTo(0, 0);
    if (pane) pane.scrollTop = 0;
    $('tr.sel', tbody)?.scrollIntoView({ block: 'nearest' });
  });
}
addEventListener('hashchange', () => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (id || !narrow.matches) show(id, { animate: true });
});

// coming back up from a sub-folder or a post: mark the row you came from
whenVisible(() => {
  if (location.hash || !document.referrer || !tbody) return;
  let ref;
  try { ref = new URL(document.referrer); } catch { return; }
  if (ref.origin !== location.origin || ref.pathname === location.pathname) return;
  if (!ref.pathname.startsWith(location.pathname) && !ref.pathname.startsWith('/blog/')) return;
  const slug = ref.pathname.split('/').filter(Boolean).at(-1);
  const row =
    $$('tr.dir', tbody).find((r) => ref.pathname.startsWith(new URL($('a', r).href).pathname)) ??
    $(`tr[data-id="${CSS.escape(slug ?? '')}"]`, tbody);
  if (!row) return;
  row.classList.add('came');
  $('td.name a', row).focus({ preventScroll: true });
  row.scrollIntoView({ block: 'nearest' });
});
