// choki editor — see tools/editor.py
const $ = (s, el = document) => el.querySelector(s);
const el = {
  posts: $('#posts'), form: $('#form'), empty: $('#empty'), fname: $('#fname'),
  title: $('#title'), date: $('#date'), body: $('#body'), state: $('#state'),
  tray: $('#tray'), photos: $('#photos'), file: $('#file'), frame: $('#frame'),
  open: $('#open'), newdlg: $('#newdlg'),
};
let hugo = 1313;
let cur = null;      // the post being edited
let dirty = false;

// ---------- server ----------
async function api(path, { json, body, headers = {} } = {}) {
  const opt = { headers: { 'X-Choki': '1', ...headers } };
  if (json !== undefined) { opt.method = 'POST'; opt.body = JSON.stringify(json); opt.headers['Content-Type'] = 'application/json'; }
  if (body !== undefined) { opt.method = 'POST'; opt.body = body; }
  const res = await fetch(path, opt);
  const out = await res.json();
  if (!res.ok) throw new Error(out.error || res.status);
  return out;
}

// ---------- dates: front matter <-> <input type=datetime-local> (Japan time) ----------
const toInput = (s) => {
  const m = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d))?/.exec(s || '');
  return m ? `${m[1]}T${m[2] || '09:00'}` : '';
};
const fromInput = (v) => `${v}:00+09:00`;

// ---------- list ----------
async function loadList() {
  const { posts, hugo: port } = await api('/api/posts');
  hugo = port;
  el.posts.replaceChildren(...posts.map((p) => {
    const li = document.createElement('li');
    li.dataset.slug = p.slug;
    li.classList.toggle('on', p.slug === cur?.slug);
    li.innerHTML = '<span class="d"></span><span class="t"></span>';
    li.firstChild.textContent = (p.date || '').slice(0, 10);
    li.lastChild.textContent = p.title || p.slug;
    return li;
  }));
}
el.posts.addEventListener('click', (ev) => {
  const li = ev.target.closest('li');
  if (li) location.hash = li.dataset.slug;
});

// ---------- open / save ----------
function setDirty(on) {
  dirty = on;
  el.state.textContent = on ? '未保存' : (cur ? '保存済み' : '');
  el.state.classList.toggle('dirty', on);
}

async function openPost(slug) {
  if (!slug) return;
  if (dirty && cur && cur.slug !== slug && !confirm('保存していない変更があります。破棄して開きますか？')) {
    history.replaceState(null, '', `#${cur.slug}`);
    return;
  }
  try { cur = await api(`/api/post?slug=${encodeURIComponent(slug)}`); }
  catch (e) { alert(e.message); return; }
  el.empty.hidden = true;
  el.form.hidden = false;
  el.fname.textContent = cur.path;
  el.title.value = cur.title;
  el.date.value = toInput(cur.date);
  el.body.value = cur.body;
  setDirty(false);
  renderPhotos();
  for (const li of el.posts.children) li.classList.toggle('on', li.dataset.slug === slug);
  const url = `http://localhost:${hugo}/blog/${slug}/`;
  el.open.href = url;
  el.frame.src = url;
}
addEventListener('hashchange', () => openPost(decodeURIComponent(location.hash.slice(1))));

async function save() {
  if (!cur) return;
  try {
    cur = await api('/api/post', { json: { slug: cur.slug, title: el.title.value.trim(), date: fromInput(el.date.value), body: el.body.value } });
  } catch (e) { alert(`保存できませんでした：${e.message}`); return; }
  el.fname.textContent = cur.path;
  setDirty(false);
  loadList();
  reloadPreview(900);   // Hugo rebuilds in well under a second
}
el.form.addEventListener('submit', (ev) => { ev.preventDefault(); save(); });
addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); save(); }
});
for (const x of [el.title, el.date, el.body]) x.addEventListener('input', () => { setDirty(true); if (x === el.body) markUsed(); });
addEventListener('beforeunload', (ev) => { if (dirty) ev.preventDefault(); });

function reloadPreview(wait = 0) {
  setTimeout(() => { if (el.frame.src) el.frame.src = el.frame.src; }, wait);
}
$('#reload').addEventListener('click', () => reloadPreview());

// ---------- the body: small helpers ----------
function replaceRange(start, end, text, caret = start + text.length) {
  el.body.focus();
  el.body.setSelectionRange(start, end);
  // execCommand keeps Ctrl+Z working; fall back to setRangeText
  if (!document.execCommand('insertText', false, text)) el.body.setRangeText(text, start, end, 'end');
  el.body.setSelectionRange(caret, caret);
  setDirty(true);
  markUsed();
}

for (const b of document.querySelectorAll('[data-ins]')) {
  b.addEventListener('click', () => {
    const { selectionStart: s, selectionEnd: e, value: v } = el.body;
    const sel = v.slice(s, e);
    if (b.dataset.ins === 'h') {
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      replaceRange(ls, ls, '### ');
    } else if (b.dataset.ins === 'b') {
      replaceRange(s, e, `**${sel || '太字'}**`, sel ? s + sel.length + 4 : s + 2 + 2);
    } else {
      const t = `[${sel || 'リンクの文字'}](https://)`;
      replaceRange(s, e, t, s + t.length - 1);
    }
  });
}

// ---------- photos ----------
const shortcode = (name, cap = '') => `{{< photo "${name}" "${cap}" >}}`;
const capRe = (name) => new RegExp(`\\{\\{<\\s*photo\\s+"${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"(?:\\s+"([^"]*)")?\\s*>\\}\\}`);

// put a photo on its own paragraph at `at` (snapped to the end of that line); caret goes into the caption
function insertPhoto(name, at) {
  const v = el.body.value;
  let i = v.indexOf('\n', at);
  if (i < 0) i = v.length;
  const before = v.slice(0, i).replace(/\s+$/, '');
  const afterRaw = v.slice(i);
  const after = afterRaw.replace(/^\s+/, '');
  const sc = shortcode(name);
  const text = `${before ? '\n\n' : ''}${sc}\n\n`;
  const start = before.length;
  const end = i + (afterRaw.length - after.length);
  replaceRange(start, end, text, start + (before ? 2 : 0) + sc.length - 5);   // between the caption quotes
  return start + text.length;
}

async function upload(files, at) {
  if (!cur) return;
  const imgs = [...files].filter((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
  if (!imgs.length) return;
  el.state.textContent = `写真を保存中… (${imgs.length})`;
  for (const f of imgs) {
    try {
      const out = await api(`/api/photo?slug=${encodeURIComponent(cur.slug)}`, {
        body: f, headers: { 'X-Filename': encodeURIComponent(f.name) },
      });
      cur.photos = out.post.photos;
      cur.path = out.post.path;
      el.fname.textContent = cur.path;
      if (at !== undefined) at = insertPhoto(out.name, at);
    } catch (e) { alert(`${f.name}：${e.message}`); }
  }
  setDirty(dirty);
  renderPhotos();
  if (at !== undefined) await save();   // the text now points at the photos: save so the preview can show them
  await restartPreview();
}

// Hugo does not notice photos added to an existing folder until it restarts (see editor.py)
async function restartPreview() {
  el.state.textContent = 'プレビューを更新中…';
  try { await api('/api/hugo/restart', { json: {} }); } catch { /* the preview just stays as it was */ }
  setDirty(dirty);
  reloadPreview(200);
}

function renderPhotos() {
  el.photos.replaceChildren(...(cur?.photos || []).map((name) => {
    const li = document.createElement('li');
    li.dataset.name = name;
    li.innerHTML = `<img alt="" draggable="true" loading="lazy"><span class="nm"></span><span class="use"></span>
      <input class="cap" type="text" placeholder="キャプション" hidden>
      <span class="acts"><button type="button" class="ins">本文へ</button><button type="button" class="del">削除</button></span>`;
    $('img', li).src = `/photo/${encodeURIComponent(cur.slug)}/${encodeURIComponent(name)}`;
    $('.nm', li).textContent = name;
    $('.nm', li).title = name;
    return li;
  }));
  markUsed();
}

// which photos are in the text (the rest go to the gallery under the post); captions can be edited here
function markUsed() {
  for (const li of el.photos.children) {
    const m = capRe(li.dataset.name).exec(el.body.value);
    const use = $('.use', li), cap = $('.cap', li);
    use.textContent = m ? '本文にあり' : '記事の下に並ぶ';
    use.classList.toggle('in', !!m);
    cap.hidden = !m;
    if (m && document.activeElement !== cap) cap.value = m[1] || '';
  }
}

el.photos.addEventListener('input', (ev) => {
  const cap = ev.target.closest('.cap');
  if (!cap) return;
  const name = cap.closest('li').dataset.name;
  const text = cap.value.replaceAll('"', '”');
  el.body.value = el.body.value.replace(capRe(name), shortcode(name, text));
  setDirty(true);
});

el.photos.addEventListener('click', async (ev) => {
  const li = ev.target.closest('li');
  if (!li) return;
  const name = li.dataset.name;
  if (ev.target.closest('.ins')) {
    insertPhoto(name, el.body.selectionEnd);
  } else if (ev.target.closest('.del')) {
    const inText = capRe(name).test(el.body.value);
    if (!confirm(`${name} を削除しますか？${inText ? '\n（本文の {{< photo >}} も消します）' : ''}`)) return;
    if (inText) {
      el.body.value = el.body.value.replace(capRe(name), '').replace(/\n{3,}/g, '\n\n');
      await save();
    }
    try { cur = { ...cur, ...(await api('/api/photo/delete', { json: { slug: cur.slug, name } })) }; }
    catch (e) { alert(e.message); return; }
    renderPhotos();
    restartPreview();
  }
});

// thumbnails dragged into the text: the browser drops the shortcode right where the mouse is
el.photos.addEventListener('dragstart', (ev) => {
  const li = ev.target.closest('li');
  if (!li) return;
  ev.dataTransfer.setData('text/plain', `\n\n${shortcode(li.dataset.name)}\n\n`);
  ev.dataTransfer.effectAllowed = 'copy';
});

// files from the desktop / Explorer
const hasFiles = (ev) => [...(ev.dataTransfer?.types || [])].includes('Files');
function caretAt(x, y) {
  const p = document.caretPositionFromPoint?.(x, y);
  return p && p.offsetNode === el.body ? p.offset : el.body.selectionEnd;
}
for (const [zone, toText] of [[el.body, true], [el.tray, false]]) {
  zone.addEventListener('dragover', (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = 'copy';
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (ev) => {
    zone.classList.remove('over');
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    upload(ev.dataTransfer.files, toText ? caretAt(ev.clientX, ev.clientY) : undefined);
  });
}
// a file dropped anywhere else must not open in the tab
addEventListener('dragover', (ev) => { if (hasFiles(ev)) ev.preventDefault(); });
addEventListener('drop', (ev) => { if (hasFiles(ev)) ev.preventDefault(); });

$('#pick').addEventListener('click', () => el.file.click());
el.file.addEventListener('change', () => { upload(el.file.files, el.body.selectionEnd); el.file.value = ''; });

// ---------- new post ----------
$('#new').addEventListener('click', () => {
  const f = $('form', el.newdlg);
  f.reset();
  f.slug.value = new Date().toLocaleDateString('sv-SE');   // YYYY-MM-DD
  el.newdlg.showModal();
  f.title.focus();
});
el.newdlg.addEventListener('close', async () => {
  if (el.newdlg.returnValue !== 'ok') return;
  const f = $('form', el.newdlg);
  if (dirty && !confirm('保存していない変更があります。破棄して新しい記事を作りますか？')) return;
  try {
    const p = await api('/api/new', { json: { slug: f.slug.value.trim(), title: f.title.value.trim() } });
    dirty = false;
    await loadList();
    location.hash = p.slug;
  } catch (e) { alert(e.message); }
});

// ---------- start ----------
await loadList();
if (location.hash.length > 1) openPost(decodeURIComponent(location.hash.slice(1)));
