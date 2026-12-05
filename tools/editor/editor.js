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
  if (on) keepDraft();
  else if (cur) localStorage.removeItem(draftKey(cur.slug));
}

// unsaved text is also kept in this browser, so a closed tab or a crash loses nothing
const draftKey = (slug) => `choki-draft:${slug}`;
let draftTimer = 0;
function keepDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => {
    if (!dirty || !cur) return;
    localStorage.setItem(draftKey(cur.slug), JSON.stringify({
      title: el.title.value, date: el.date.value, body: el.body.value, at: Date.now(),
    }));
  }, 700);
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
  let draft = null;
  try { draft = JSON.parse(localStorage.getItem(draftKey(slug)) || 'null'); } catch { /* broken: ignore */ }
  setDirty(false);
  if (draft && (draft.body !== cur.body || draft.title !== cur.title || draft.date !== el.date.value)) {
    const when = new Date(draft.at).toLocaleString('ja-JP');
    if (confirm(`この記事には、保存していない下書きが残っています（${when}）。
下書きを編集欄に戻しますか？
（「キャンセル」で下書きを捨て、保存済みの版を開きます）`)) {
      el.title.value = draft.title; el.date.value = draft.date; el.body.value = draft.body;
      setDirty(true);
    }
  }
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

// ---------- history: the versions kept in _backup/editor/ (see editor.py) ----------
const hist = {
  dlg: $('#histdlg'), list: $('#histlist'), meta: $('#histmeta'), body: $('#histbody'),
  use: $('#histuse'), photos: $('#histphotos'),
};
let histSel = null;

$('#hist').addEventListener('click', async () => {
  if (!cur) return;
  let b;
  try { b = await api(`/api/backups?slug=${encodeURIComponent(cur.slug)}`); } catch (e) { alert(e.message); return; }
  histSel = null;
  hist.use.disabled = true;
  hist.body.value = '';
  hist.meta.textContent = '左から版を選ぶと、ここに中身が出ます。';
  hist.list.replaceChildren(...b.versions.map((v) => {
    const li = document.createElement('li');
    li.dataset.id = v.id;
    li.dataset.when = v.when;
    li.innerHTML = '<span class="w"></span><span class="t"></span>';
    li.firstChild.textContent = `${v.when}　${v.chars} 字`;
    li.lastChild.textContent = v.title || '（タイトルなし）';
    return li;
  }));
  if (!b.versions.length) hist.list.innerHTML = '<li class="note">まだありません。保存すると、その前の版がここに入ります。</li>';
  hist.photos.innerHTML = b.photos.length ? '<p class="note">削除した写真（「戻す」で記事のフォルダに戻ります）</p><ul></ul>' : '';
  $('ul', hist.photos)?.replaceChildren(...b.photos.map((ph) => {
    const li = document.createElement('li');
    li.dataset.id = ph.id;
    li.innerHTML = '<img alt=""><span class="nm"></span><span class="nm w"></span><button type="button">戻す</button>';
    $('img', li).src = `/backup-photo/${encodeURIComponent(cur.slug)}/${encodeURIComponent(ph.id)}`;
    $('.nm', li).textContent = ph.name;
    $('.nm', li).title = ph.name;
    $('.w', li).textContent = ph.when.slice(0, 16);
    return li;
  }));
  hist.dlg.showModal();
});

hist.list.addEventListener('click', async (ev) => {
  const li = ev.target.closest('li[data-id]');
  if (!li) return;
  try { histSel = await api(`/api/backup?slug=${encodeURIComponent(cur.slug)}&id=${encodeURIComponent(li.dataset.id)}`); }
  catch (e) { alert(e.message); return; }
  for (const x of hist.list.children) x.classList.toggle('on', x === li);
  hist.meta.textContent = `${li.dataset.when} に保存する前の版 ／ ${histSel.title || '（タイトルなし）'} ／ 日付 ${(histSel.date || '').slice(0, 16).replace('T', ' ')}`;
  hist.body.value = histSel.body;
  hist.body.scrollTop = 0;
  hist.use.disabled = false;
});

hist.photos.addEventListener('click', async (ev) => {
  const btn = ev.target.closest('button');
  if (!btn) return;
  btn.disabled = true;
  try {
    const out = await api('/api/backup/photo', { json: { slug: cur.slug, id: btn.closest('li').dataset.id } });
    cur.photos = out.post.photos;
    cur.path = out.post.path;
    el.fname.textContent = cur.path;
    btn.textContent = `戻しました（${out.name}）`;
    renderPhotos();
    restartPreview();
  } catch (e) { alert(e.message); btn.disabled = false; }
});

hist.dlg.addEventListener('close', () => {
  if (hist.dlg.returnValue !== 'ok' || !histSel) return;
  if (dirty && !confirm('保存していない今の編集内容を、この版で置き換えます。よいですか？')) return;
  el.title.value = histSel.title;
  el.date.value = toInput(histSel.date);
  el.body.value = histSel.body;
  setDirty(true);
  markUsed();
  el.state.textContent = '古い版を戻しました（未保存。よければ「保存」）';
});

// ---------- publish: content/blog/ -> pull request -> merge -> GitHub Actions (see editor.py) ----------
const pub = {
  dlg: $('#pubdlg'), body: $('#pubbody'), go: $('#pubgo'), cancel: $('#pubcancel'),
  msgRow: $('#pubmsgrow'), how: $('#pubhow'),
};
const SITE = 'https://mshungo.github.io/';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let publishing = false;

function pubShow(html) { pub.body.innerHTML = html; }

$('#pub').addEventListener('click', async () => {
  if (dirty) await save();
  const f = $('form', pub.dlg);
  f.message.value = cur ? `ブログ：${cur.title}` : 'ブログを更新';
  pub.go.disabled = true;
  pub.go.hidden = false;
  pub.cancel.textContent = 'やめる';
  pub.msgRow.hidden = pub.how.hidden = true;
  pubShow('<p class="note">変更を確かめています…</p>');
  pub.dlg.showModal();
  let info;
  try { info = await api('/api/publish/check', { json: {} }); }
  catch (e) { pubShow(`<p class="bad">${esc(e.message)}</p>`); return; }
  const rows = info.changes.map((c) => `<li><span class="st">${esc(c.status)}</span>${esc(c.path.replace(/^content\/blog\//, ''))}</li>`).join('');
  pubShow(
    (rows ? `<p class="note">公開する変更（content/blog/）</p><ul class="files">${rows}</ul>` : '') +
    info.blockers.map((b) => `<p class="bad">${esc(b)}</p>`).join('') +
    info.notes.map((n) => `<p class="note">${esc(n)}</p>`).join('') +
    (info.dry_run ? '<p class="note">（試運転モード：GitHub には何も送りません）</p>' : ''));
  if (!info.blockers.length) {
    pub.msgRow.hidden = pub.how.hidden = false;
    pub.go.disabled = false;
    f.message.select();
  }
});

pub.dlg.addEventListener('cancel', (ev) => { if (publishing) ev.preventDefault(); });   // Esc does not stop it halfway
pub.go.addEventListener('click', async (ev) => {
  ev.preventDefault();          // keep the dialog open to show progress
  if (publishing) return;
  publishing = true;
  pub.go.disabled = true;
  pub.cancel.disabled = true;
  pub.msgRow.hidden = pub.how.hidden = true;
  pubShow('<p class="note">確かめて、サイトを作り、GitHub に送っています…（数十秒）</p>');
  try {
    const out = await api('/api/publish', { json: { message: $('form', pub.dlg).message.value } });
    if (out.dry_run) {
      pubShow(`<p class="ok">試運転：ここまで問題ありません。GitHub には送っていません。</p><pre class="stat">${esc(out.stat)}</pre>`);
    } else {
      const note = out.note ? `<p class="note">${esc(out.note)}</p>` : '';
      pubShow(`<p class="note">プルリクエストをマージしました（<a href="${esc(out.pr)}" target="_blank" rel="noopener">${esc(out.pr.split('/').slice(-2).join(' #'))}</a>）。サイトに反映しています…</p>${note}`);
      let st = {};
      for (let i = 0; i < 60; i++) {            // up to ~5 minutes
        await sleep(5000);
        try { st = await api('/api/publish/status', { json: { sha: out.merge } }); } catch { continue; }
        if (st.status === 'completed') break;
      }
      const link = `<a href="${SITE}${cur ? '#' + cur.slug : ''}" target="_blank" rel="noopener">${SITE}</a>`;
      if (st.conclusion === 'success') pubShow(`<p class="ok">公開しました。${link}</p>${note}`);
      else if (st.status === 'completed') pubShow(`<p class="bad">サイトへの反映に失敗しました（${esc(st.conclusion)}）。<a href="${esc(st.url)}" target="_blank" rel="noopener">GitHub Actions を見る</a></p>${note}`);
      else pubShow(`<p class="note">マージは済みました。反映にまだ時間がかかっています。${st.url ? `<a href="${esc(st.url)}" target="_blank" rel="noopener">進み具合</a>` : ''}</p>${note}`);
    }
  } catch (e) {
    pubShow(`<p class="bad">公開できませんでした：${esc(e.message)}</p>`);
  } finally {
    publishing = false;
    pub.cancel.disabled = false;
    pub.cancel.textContent = '閉じる';
    pub.go.hidden = true;
    await loadList();
    if (cur) {                                   // the folder may have been synced with GitHub
      try { cur = await api(`/api/post?slug=${encodeURIComponent(cur.slug)}`); } catch { /* removed */ }
      if (!dirty && cur) { el.title.value = cur.title; el.date.value = toInput(cur.date); el.body.value = cur.body; renderPhotos(); }
    }
    reloadPreview(800);
  }
});

// ---------- start ----------
await loadList();
if (location.hash.length > 1) openPost(decodeURIComponent(location.hash.slice(1)));
