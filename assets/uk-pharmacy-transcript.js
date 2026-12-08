/* 학교생활기록부 PDF → 원점수 평균 계산기.
 * 파일은 브라우저 안에서만 읽는다(fetch·전송 없음). pdf.js는 이 사이트에 직접 둔 사본을 쓴다. */
(function () {
  'use strict';
  var input = document.getElementById('raw-file');
  var statusEl = document.getElementById('raw-status');
  var resultEl = document.getElementById('raw-result');
  var form = document.getElementById('diag-form');
  if (!input || !resultEl || !form) return;
  var PDFJS = '/assets/vendor/pdfjs-3.11.174/';
  var rows = [];

  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function status(msg, kind) { statusEl.hidden = !msg; statusEl.className = 'raw-status' + (kind ? ' ' + kind : ''); statusEl.innerHTML = msg || ''; }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = PDFJS + 'pdf.min.js';
      sc.onload = function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; resolve(window.pdfjsLib); };
      sc.onerror = function () { reject(new Error('pdfjs')); };
      document.head.appendChild(sc);
    });
  }

  /* ---------- PDF → 줄 ---------- */
  function pageLines(content) {
    var items = content.items.filter(function (it) { return it.str && it.str.trim(); }).map(function (it) {
      return { s: it.str.replace(/\s+/g, ' ').trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0 };
    });
    items.sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var lines = [];
    items.forEach(function (it) {
      var ln = lines.length ? lines[lines.length - 1] : null;
      if (ln && Math.abs(ln.y - it.y) <= 3) ln.items.push(it); else lines.push({ y: it.y, items: [it] });
    });
    lines.forEach(function (ln) {
      ln.items.sort(function (a, b) { return a.x - b.x; });
      // 글자 단위로 쪼개진 PDF: 바로 붙어 있는 조각은 한 단어로 합친다
      var merged = [];
      ln.items.forEach(function (it) {
        var prev = merged[merged.length - 1];
        var gap = prev ? it.x - (prev.x + prev.w) : 99;
        var size = prev ? Math.max(2, prev.w / Math.max(1, prev.s.length)) : 6;
        if (prev && gap < size * 0.25) { prev.s += it.s; prev.w = it.x + it.w - prev.x; }
        else merged.push({ s: it.s, x: it.x, y: it.y, w: it.w });
      });
      ln.items = merged;
      ln.text = merged.map(function (i) { return i.s; }).join(' ');
    });
    return lines;
  }

  var SCORE = /(\d{1,3}(?:\.\d{1,2})?)\s*\/\s*(\d{1,3}(?:\.\d{1,2})?)(?:\s*\(\s*(\d{1,3}(?:\.\d{1,2})?)\s*\))?/;
  var YEAR = /^\[?\s*([1-3])\s*학년\s*\]?$/;

  /* 한 줄에서 과목 행을 읽는다: [학기] [교과] 과목 단위(학점)수 원점수/과목평균(표준편차) ... */
  function parseLine(ln, ctx) {
    var t = ln.text;
    var m = t.match(SCORE);
    if (!m) return null;
    var raw = parseFloat(m[1]), avg = parseFloat(m[2]);
    if (!(raw >= 0 && raw <= 100 && avg >= 0 && avg <= 100)) return null;
    var before = t.slice(0, m.index).trim();
    var toks = before.split(' ').filter(Boolean);
    if (!toks.length) return null;
    var units = parseFloat(toks[toks.length - 1]);
    if (!(units >= 1 && units <= 10) || /\./.test(toks[toks.length - 1]) && units % 1) return null;
    toks.pop();
    var sem = null;
    if (toks.length && /^[12]$/.test(toks[0])) sem = +toks.shift();
    if (sem == null) sem = ctx.sem; else ctx.sem = sem;
    if (!toks.length) return null;
    var group = '', subject = '';
    if (ctx.cols && ctx.cols.subjectX != null && ctx.cols.groupX != null) {
      var g = [], sbj = [];
      ln.items.forEach(function (it) {
        if (it.x + 1 >= ctx.cols.unitsX - 2) return;
        if (/^[12]$/.test(it.s) && it.x < ctx.cols.groupX - 2) return;
        (it.x + 2 < ctx.cols.subjectX ? g : sbj).push(it.s);
      });
      group = g.join(' '); subject = sbj.join(' ');
      if (!subject) { subject = group; group = ''; }
    } else if (toks.length === 1) subject = toks[0];
    else { group = toks[0]; subject = toks.slice(1).join(' '); }
    subject = subject.replace(/\s+/g, ' ').trim();
    if (!subject || /합계|이수단위|이수학점/.test(subject)) return null;
    return { year: ctx.year, sem: sem, group: group, subject: subject, units: units, raw: raw, avg: avg, sd: m[3] ? parseFloat(m[3]) : null, on: true };
  }

  function headerCols(ln) {
    var find = function (re) { var it = ln.items.filter(function (i) { return re.test(i.s); })[0]; return it ? it.x : null; };
    var unitsX = find(/단위|학점/), scoreX = find(/원점수/);
    if (unitsX == null || scoreX == null) return null;
    return { groupX: find(/^교\s*과$/), subjectX: find(/^과\s*목$/), unitsX: unitsX, scoreX: scoreX };
  }

  function extract(pdf) {
    var ctx = { year: null, sem: null, cols: null }, out = [], hadText = false;
    var chain = Promise.resolve();
    for (var n = 1; n <= pdf.numPages; n++) (function (n) {
      chain = chain.then(function () { return pdf.getPage(n); }).then(function (page) { return page.getTextContent(); }).then(function (c) {
        pageLines(c).forEach(function (ln) {
          hadText = true;
          var t = ln.text.trim();
          var y = t.match(YEAR) || t.match(/^\[\s*([1-3])\s*학년\s*\]/);
          if (y) { ctx.year = +y[1]; ctx.sem = null; return; }
          if (/원점수/.test(t) && /(단위수|학점수)/.test(t)) { ctx.cols = headerCols(ln) || ctx.cols; return; }
          var r = parseLine(ln, ctx);
          if (r) out.push(r);
        });
      });
    })(n);
    return chain.then(function () { return { rows: out, hadText: hadText }; });
  }

  /* ---------- 계산 ---------- */
  var KIND = {
    chem: function (r) { return /화학/.test(r.subject); },
    bio: function (r) { return /생명/.test(r.subject); },
    math: function (r) { return /^수학/.test(r.group) || /수학|미적분|확률과\s*통계|기하|대수/.test(r.subject); }
  };
  function avg(list, weighted) {
    var n = 0, d = 0;
    list.forEach(function (r) { var w = weighted ? r.units : 1; n += r.raw * w; d += w; });
    return d ? Math.round(n / d * 10) / 10 : null;
  }
  function stats() {
    var on = rows.filter(function (r) { return r.on && isFinite(r.raw) && isFinite(r.units) && r.units > 0; });
    var by = function (f) { return on.filter(f); };
    var years = [1, 2, 3].filter(function (y) { return on.some(function (r) { return r.year === y; }); });
    var last = years.length ? years[years.length - 1] : null;
    return {
      count: on.length, simple: avg(on, false), weighted: avg(on, true),
      chem: avg(by(KIND.chem), true), bio: avg(by(KIND.bio), true), math: avg(by(KIND.math), true),
      last: last,
      lastChem: last ? avg(by(function (r) { return r.year === last && KIND.chem(r); }), true) : null,
      lastBio: last ? avg(by(function (r) { return r.year === last && KIND.bio(r); }), true) : null,
      lastMath: last ? avg(by(function (r) { return r.year === last && KIND.math(r); }), true) : null,
      years: years.map(function (y) { var L = by(function (r) { return r.year === y; }); return { y: y, all: avg(L, true), chem: avg(L.filter(KIND.chem), true), bio: avg(L.filter(KIND.bio), true), math: avg(L.filter(KIND.math), true) }; })
    };
  }
  var pct = function (v) { return v == null ? '—' : v.toFixed(1) + '%'; };
  var mark = function (v) { return v == null ? '' : v >= 70 ? ' ok' : ' low'; };

  /* ---------- 화면 ---------- */
  function render() {
    var s = stats();
    var conservative = s.simple == null ? null : Math.min(s.simple, s.weighted);
    var html = '<div class="raw-summary">' +
      '<div class="raw-stat' + mark(conservative) + '"><span>전체 평균 (단순)</span><b>' + pct(s.simple) + '</b></div>' +
      '<div class="raw-stat' + mark(conservative) + '"><span>전체 평균 (단위수 가중)</span><b>' + pct(s.weighted) + '</b></div>' +
      '<div class="raw-stat' + mark(s.chem) + '"><span>화학</span><b>' + pct(s.chem) + '</b></div>' +
      '<div class="raw-stat' + mark(s.bio) + '"><span>생명과학</span><b>' + pct(s.bio) + '</b></div>' +
      '<div class="raw-stat' + mark(s.math) + '"><span>수학</span><b>' + pct(s.math) + '</b></div></div>';
    if (s.years.length) html += '<div class="table-wrap"><table class="kv raw-years"><thead><tr><th scope="col">학년</th><th scope="col">전체</th><th scope="col">화학</th><th scope="col">생명과학</th><th scope="col">수학</th></tr></thead><tbody>' +
      s.years.map(function (y) { return '<tr><th scope="row">' + y.y + '학년</th><td>' + pct(y.all) + '</td><td>' + pct(y.chem) + '</td><td>' + pct(y.bio) + '</td><td>' + pct(y.math) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    html += '<p class="small">UCL은 전체·화학·생명과학 각각 70%, KCL은 전체 70%와 최종 학년(' + (s.last ? s.last + '학년' : '—') + ') 관련 과목 70%를 봅니다. 학교가 평균을 내는 방식이 조금씩 달라, 자가진단에는 단순·가중 평균 중 낮은 값을 넣어 보수적으로 판정합니다.</p>';
    html += '<details class="raw-edit"' + (rows.length ? '' : ' open') + '><summary>읽어 온 과목 ' + s.count + '개 확인·수정 <small>틀린 칸은 직접 고치거나 빼 주세요</small></summary>' +
      '<div class="table-wrap"><table class="raw-table"><thead><tr><th scope="col">반영</th><th scope="col">학년</th><th scope="col">학기</th><th scope="col">과목</th><th scope="col">단위수</th><th scope="col">원점수</th><th scope="col"><span class="sr-only">삭제</span></th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        return '<tr data-i="' + i + '"><td><input type="checkbox" data-k="on"' + (r.on ? ' checked' : '') + ' aria-label="반영"></td>' +
          '<td><input type="number" data-k="year" min="1" max="3" value="' + esc(r.year == null ? '' : r.year) + '" aria-label="학년"></td>' +
          '<td><input type="number" data-k="sem" min="1" max="2" value="' + esc(r.sem == null ? '' : r.sem) + '" aria-label="학기"></td>' +
          '<td><input type="text" data-k="subject" value="' + esc(r.subject) + '" aria-label="과목"></td>' +
          '<td><input type="number" data-k="units" min="1" max="10" step="1" value="' + esc(r.units) + '" aria-label="단위수"></td>' +
          '<td><input type="number" data-k="raw" min="0" max="100" step="0.1" value="' + esc(r.raw) + '" aria-label="원점수"></td>' +
          '<td><button type="button" class="raw-del" data-del="' + i + '" aria-label="이 과목 삭제">✕</button></td></tr>';
      }).join('') + '</tbody></table></div><button type="button" class="button ghost" id="raw-add">+ 과목 직접 추가</button></details>';
    html += '<div class="hero-cta"><button type="button" class="button primary" id="raw-apply">이 평균으로 진단하기</button></div>';
    resultEl.innerHTML = html; resultEl.hidden = false;
    resultEl._stats = s;
  }

  function fillForm(s) {
    var set = function (name, v) { if (form.elements[name]) form.elements[name].value = v == null ? '' : v; };
    set('raw', s.simple == null ? '' : Math.min(s.simple, s.weighted));
    set('raw_chem', s.chem); set('raw_bio', s.bio); set('raw_math', s.math);
    form.dataset.rawLast = JSON.stringify({ year: s.last, chem: s.lastChem, bio: s.lastBio, math: s.lastMath });
  }

  resultEl.addEventListener('input', function (ev) {
    var tr = ev.target.closest('tr[data-i]'); if (!tr) return;
    var r = rows[+tr.getAttribute('data-i')], k = ev.target.getAttribute('data-k');
    if (k === 'on') r.on = ev.target.checked;
    else if (k === 'subject') r.subject = ev.target.value;
    else r[k] = ev.target.value === '' ? null : parseFloat(ev.target.value);
    clearTimeout(resultEl._t);
    resultEl._t = setTimeout(function () {
      var focus = document.activeElement && document.activeElement.closest('tr[data-i]') ? [document.activeElement.closest('tr').getAttribute('data-i'), document.activeElement.getAttribute('data-k')] : null;
      render(); fillForm(resultEl._stats);
      var det = resultEl.querySelector('details.raw-edit'); if (det) det.open = true;
      if (focus) { var el = resultEl.querySelector('tr[data-i="' + focus[0] + '"] [data-k="' + focus[1] + '"]'); if (el) { el.focus(); if (el.setSelectionRange && el.type === 'text') el.setSelectionRange(el.value.length, el.value.length); } }
    }, 450);
  });
  resultEl.addEventListener('change', function (ev) { if (ev.target.getAttribute('data-k') === 'on') ev.target.dispatchEvent(new Event('input', { bubbles: true })); });
  resultEl.addEventListener('click', function (ev) {
    var del = ev.target.closest('[data-del]');
    if (del) { rows.splice(+del.getAttribute('data-del'), 1); render(); fillForm(resultEl._stats); resultEl.querySelector('details.raw-edit').open = true; return; }
    if (ev.target.id === 'raw-add') { rows.push({ year: rows.length ? rows[rows.length - 1].year : 3, sem: 1, group: '', subject: '', units: 2, raw: null, avg: null, on: true }); render(); var d = resultEl.querySelector('details.raw-edit'); d.open = true; var last = d.querySelector('tbody tr:last-child [data-k="subject"]'); if (last) last.focus(); return; }
    if (ev.target.id === 'raw-apply') {
      fillForm(resultEl._stats);
      if (form.requestSubmit) form.requestSubmit(); else form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  input.addEventListener('change', function () {
    var file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 30 * 1024 * 1024) { status('파일이 너무 큽니다(30MB 이하). 학교생활기록부 PDF가 맞는지 확인해 주세요.', 'err'); return; }
    status('학생부를 읽는 중입니다… (이 기기 안에서만 처리)', 'busy');
    loadPdfJs().then(function (lib) {
      return file.arrayBuffer().then(function (buf) {
        var task = lib.getDocument({ data: new Uint8Array(buf), cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, isEvalSupported: false });
        task.onPassword = function () { task.destroy(); status('암호가 걸린 PDF는 열 수 없습니다. 암호 없이 내려받은 파일을 올리거나, 아래에 직접 입력해 주세요.', 'err'); };
        return task.promise;
      });
    }).then(function (pdf) {
      if (!pdf) return;
      return extract(pdf).then(function (res) {
        rows = res.rows;
        input.value = '';
        if (!res.hadText) { status('글자를 읽을 수 없는 PDF(스캔·사진 형태)입니다. 나이스·정부24에서 받은 원본 PDF를 올리거나, 아래 표에 과목을 직접 넣어 주세요.', 'err'); render(); return; }
        if (!rows.length) { status('성적표에서 "원점수/과목평균" 칸을 찾지 못했습니다. 교과학습발달상황이 들어 있는 학생부인지 확인하거나, 아래 표에 직접 넣어 주세요.', 'err'); render(); return; }
        var years = rows.map(function (r) { return r.year; }).filter(Boolean);
        status('과목 ' + rows.length + '개를 읽었습니다' + (years.length ? ' (' + Math.min.apply(null, years) + '~' + Math.max.apply(null, years) + '학년)' : '') + '. 표에서 틀린 곳이 없는지 확인해 주세요.', 'ok');
        render(); fillForm(resultEl._stats);
      });
    }).catch(function () { status('PDF를 읽지 못했습니다. 다른 파일로 다시 시도하거나 아래에 직접 입력해 주세요.', 'err'); render(); });
  });
})();
