(function () {
  var pane = document.querySelector('.preview');
  if (!pane) return;
  document.documentElement.classList.add('js');
  function show(id, scroll) {
    var d = id && document.getElementById(id);
    if (!d || !d.classList.contains('detail')) {
      d = pane.querySelector('.detail.default');
      id = d ? d.id : '';
    }
    pane.querySelectorAll('.detail.active').forEach(function (e) { e.classList.remove('active'); });
    document.querySelectorAll('tr.sel').forEach(function (e) { e.classList.remove('sel'); });
    if (!d) return;
    d.classList.add('active');
    var row = document.querySelector('tr[data-id="' + id + '"]');
    if (row) row.classList.add('sel');
    if (scroll && window.matchMedia('(max-width: 860px)').matches) {
      pane.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  document.querySelectorAll('tr[data-id] td.name a').forEach(function (a) {
    a.addEventListener('click', function (ev) {
      ev.preventDefault();
      var id = a.getAttribute('href').slice(1);
      history.replaceState(null, '', '#' + id);
      show(id, true);
    });
  });
  show(decodeURIComponent(location.hash.slice(1)), false);
})();
