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
  var TESS = '/assets/vendor/tesseract-5.1.1/';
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
  var YEAR = /^[\[(（]?\s*([1-3])\s*학\s*년\s*[\])）]?$/;

  /* 한 줄에서 과목 행을 읽는다: [학기] [교과] 과목 단위(학점)수 원점수/과목평균(표준편차) ... */
  function parseLine(ln, ctx, ocr) {
    var t = ln.text, fix = false;
    var m = t.match(SCORE);
    if (!m && ocr) { m = t.match(/(\d{2}|100)[17lI](\d{2}\.\d)\s*\(\s*(\d{1,2}\.\d)/); fix = !!m; }
    if (!m) return null;
    var raw = parseFloat(m[1]), avg = parseFloat(m[2]);
    if (ocr && raw > 100 && /^1\d{2}$/.test(m[1])) { raw = parseFloat(m[1].slice(1)); fix = true; }
    if (!(raw >= 0 && raw <= 100 && avg >= 0 && avg <= 100)) return null;
    var before = t.slice(0, m.index).trim();
    if (ocr) before = before.replace(/[^0-9A-Za-z가-힣ⅠⅡⅢ\s]/g, ' ').replace(/(\d)(?=[가-힣])/g, '$1 ');
    var toks = before.split(' ').filter(Boolean);
    if (!toks.length) return null;
    if (ocr && /^1[1-8]$/.test(toks[toks.length - 1])) { toks[toks.length - 1] = toks[toks.length - 1].slice(1); fix = true; }
    if (ocr && /^11$|^1[12]$/.test(toks[0])) { toks[0] = toks[0].slice(-1); }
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
    return { year: ctx.year, sem: sem, group: group, subject: subject, units: units, raw: raw, avg: avg, sd: m[3] ? parseFloat(m[3]) : null, on: true, fix: fix };
  }

  function headerCols(ln) {
    var find = function (re) { var it = ln.items.filter(function (i) { return re.test(i.s); })[0]; return it ? it.x : null; };
    var unitsX = find(/단위|학점/), scoreX = find(/원점수/);
    if (unitsX == null || scoreX == null) return null;
    return { groupX: find(/^교\s*과$/), subjectX: find(/^과\s*목$/), unitsX: unitsX, scoreX: scoreX };
  }

  function processLines(lines, ctx, out, ocr) {
    lines.forEach(function (ln) {
      if (ocr) { ln.text = normOcr(ln.text); ln.items.forEach(function (it) { it.s = normOcr(it.s); }); ln.items = ln.items.filter(function (it) { return it.s; }); }
      var t = ln.text.trim();
      var y = t.match(YEAR) || t.match(/^[\[(（]\s*([1-3])\s*학\s*년\s*[\])）]/) ||
        (ocr && t.length < 18 && !SCORE.test(t) && (t.match(/[\[(（{]\s*([1-3])\s*학\s*년/) || t.match(/^[\[(（{]\s*([1-3])[^\]\)）}]{0,5}[\])）}]$/)));
      if (y) { ctx.year = +y[1]; ctx.sem = null; ctx.yearSeen = true; return; }
      var isHead = !SCORE.test(t) && ((/학\s*기/.test(t) && /(석\s*차|성\s*취|과\s*목)/.test(t)) || (ocr && /(단\s*위\s*수|학\s*점\s*수)/.test(t) && /(과\s*목|석\s*차|등\s*급)/.test(t)));
      if (isHead) {
        if (!ctx.tables || ctx.rowsSince) {
          if (!ctx.yearSeen) ctx.year = ctx.tables ? (ctx.year || ctx.tables) + 1 : 1;
          ctx.tables = (ctx.tables || 0) + 1; ctx.rowsSince = 0;
        }
        ctx.yearSeen = false; ctx.sem = null;
        if (/(단\s*위\s*수|학\s*점\s*수)/.test(t) && /원\s*점\s*수/.test(t)) ctx.cols = headerCols(ln) || ctx.cols;
        return;
      }
      if (/원\s*점\s*수/.test(t) && /(단\s*위\s*수|학\s*점\s*수)/.test(t)) { ctx.cols = headerCols(ln) || ctx.cols; return; }
      var r = parseLine(ln, ctx, ocr);
      if (r) {
        ctx.rowsSince = (ctx.rowsSince || 0) + 1;
        if (ocr) {
          r.ocr = true;
          r.warn = r.fix || (r.sd != null ? Math.abs(r.raw - r.avg) > 4 * Math.max(r.sd, 3) : r.raw < 20);
        }
        out.push(r);
      }
    });
  }

  /* 사진 인식 결과에서 자주 틀리는 글자를 숫자 맥락에서 바로잡는다 */
  function normOcr(t) {
    return String(t || '').replace(/[|¦‖_~`'"“”‘’。、，]/g, ' ').replace(/(^|\s)[ㅣ.:;,ㅎ]+(?=\s|$)/g, ' ').replace(/[{［]/g, '(').replace(/[}］]/g, ')').replace(/[／∕]/g, '/')
      .replace(/(\d)\s*[,·]\s*(\d)/g, '$1.$2')
      .replace(/(\d)[Oo](?=\d|\b)/g, '$10').replace(/\b[Oo](\d)/g, '0$1')
      .replace(/(\d)\s*\/\s*(\d)/g, '$1/$2').replace(/(\d)\s*\(\s*/g, '$1(').replace(/\s*\)/g, ')')
      .replace(/\s+/g, ' ').trim();
  }

  function pdfTextPages(pdf) {
    var pages = [], chain = Promise.resolve();
    for (var n = 1; n <= pdf.numPages; n++) (function (n) {
      chain = chain.then(function () { return pdf.getPage(n); }).then(function (page) {
        return page.getTextContent().then(function (c) { pages.push({ page: page, lines: pageLines(c) }); });
      });
    })(n);
    return chain.then(function () { return pages; });
  }

  /* ---------- 사진·스캔: 기기 안 글자 인식(Tesseract) ---------- */
  var worker = null;
  function loadScript(src, globalName) {
    if (window[globalName]) return Promise.resolve(window[globalName]);
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script'); sc.src = src;
      sc.onload = function () { resolve(window[globalName]); }; sc.onerror = function () { reject(new Error(globalName)); };
      document.head.appendChild(sc);
    });
  }
  function getWorker(onProgress) {
    if (worker) return Promise.resolve(worker);
    return loadScript(TESS + 'tesseract.min.js', 'Tesseract').then(function (T) {
      return T.createWorker('kor', 1, {
        workerPath: TESS + 'worker.min.js', corePath: TESS + 'core', langPath: TESS + 'lang', gzip: false, cacheMethod: 'write',
        logger: function (m) { if (onProgress && m && m.status) onProgress(m); }
      });
    }).then(function (w) {
      return w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }).then(function () { worker = w; return w; });
    });
  }
  /* 사진 전처리: 흑백 → 기울기 보정 → 적응형 이진화 → 표 선 지우기 */
  function prepCanvas(src, w, h) {
    var scale = Math.min(2600 / Math.max(w, h), 2.5);
    var W = Math.round(w * scale), H = Math.round(h * scale);
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(src, 0, 0, W, H);
    var angle = estimateSkew(c);
    if (Math.abs(angle) > 0.15) {
      var r = document.createElement('canvas'); r.width = W; r.height = H;
      var rg = r.getContext('2d', { willReadFrequently: true });
      rg.fillStyle = '#fff'; rg.fillRect(0, 0, W, H);
      rg.translate(W / 2, H / 2); rg.rotate(-angle * Math.PI / 180); rg.drawImage(c, -W / 2, -H / 2);
      c = r; g = rg; g.setTransform(1, 0, 0, 1, 0, 0);
    }
    var img = g.getImageData(0, 0, W, H), d = img.data, N = W * H, gray = new Uint8ClampedArray(N), i;
    for (i = 0; i < N; i++) gray[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) | 0;
    // 적응형 이진화 (주변 평균보다 충분히 어두우면 글자)
    var I = new Int32Array((W + 1) * (H + 1)), x, y;
    for (y = 1; y <= H; y++) { var rowSum = 0; for (x = 1; x <= W; x++) { rowSum += gray[(y - 1) * W + x - 1]; I[y * (W + 1) + x] = I[(y - 1) * (W + 1) + x] + rowSum; } }
    var R = Math.max(8, Math.round(Math.min(W, H) / 60)), ink = new Uint8Array(N);
    for (y = 0; y < H; y++) {
      var y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
      for (x = 0; x < W; x++) {
        var x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1);
        var sum = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
        var mean = sum / ((x1 - x0) * (y1 - y0));
        ink[y * W + x] = gray[y * W + x] < mean * 0.82 ? 1 : 0;
      }
    }
    // 표 가로선·세로선 지우기 (글자보다 훨씬 긴 직선)
    var minH = Math.round(W * 0.06), minV = Math.round(H * 0.03), kill = new Uint8Array(N), run, k;
    for (y = 0; y < H; y++) { run = 0; for (x = 0; x <= W; x++) { if (x < W && ink[y * W + x]) run++; else { if (run >= minH) for (k = x - run; k < x; k++) kill[y * W + k] = 1; run = 0; } } }
    for (x = 0; x < W; x++) { run = 0; for (y = 0; y <= H; y++) { if (y < H && ink[y * W + x]) run++; else { if (run >= minV) for (k = y - run; k < y; k++) kill[k * W + x] = 1; run = 0; } } }
    for (i = 0; i < N; i++) { var v = ink[i] && !kill[i] ? 0 : 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    return c;
  }
  /* 가로 투영 분산이 가장 큰 각도 = 글줄이 수평인 각도 (-5°~5°) */
  function estimateSkew(c) {
    var s = Math.min(1, 700 / c.width), w = Math.round(c.width * s), h = Math.round(c.height * s);
    var t = document.createElement('canvas'); t.width = w; t.height = h;
    var tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(c, 0, 0, w, h);
    var dd = tg.getImageData(0, 0, w, h).data, pts = [], i, sum = 0;
    for (i = 0; i < w * h; i++) sum += dd[i * 4];
    var thr = (sum / (w * h)) * 0.7;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) if (dd[(y * w + x) * 4] < thr) pts.push(x, y);
    if (pts.length < 200) return 0;
    var best = 0, bestScore = -1;
    for (var a = -5; a <= 5.001; a += 0.25) {
      var rad = a * Math.PI / 180, sn = Math.sin(rad), cs = Math.cos(rad), bins = new Float64Array(h * 2 + 10);
      for (i = 0; i < pts.length; i += 2) { var yy = Math.round(-pts[i] * sn + pts[i + 1] * cs) + h / 2; if (yy >= 0 && yy < bins.length) bins[yy | 0]++; }
      var sc = 0; for (i = 1; i < bins.length; i++) { var df = bins[i] - bins[i - 1]; sc += df * df; }
      if (sc > bestScore) { bestScore = sc; best = a; }
    }
    return best;
  }
  function ocrCanvas(canvas, onProgress) {
    return getWorker(onProgress).then(function (w) { return w.recognize(canvas); }).then(function (res) {
      var lines = [];
      (res.data.lines || []).forEach(function (L) {
        var words = (L.words || []).filter(function (wd) { return wd.text && wd.text.trim(); });
        if (!words.length) return;
        var items = [];
        words.forEach(function (wd) {
          var it = { s: wd.text.trim(), x: wd.bbox.x0, y: -wd.bbox.y0, w: wd.bbox.x1 - wd.bbox.x0, h: wd.bbox.y1 - wd.bbox.y0 }, prev = items[items.length - 1];
          var gap = prev ? it.x - (prev.x + prev.w) : 1e9, hgt = Math.max(it.h, prev ? prev.h : 0, 8);
          var hangulJoin = prev && /[가-힣]$/.test(prev.s) && /^[가-힣ⅠⅡ]/.test(it.s);
          if (prev && gap < hgt * (hangulJoin ? 0.55 : 0.18)) { prev.s += it.s; prev.w = it.x + it.w - prev.x; prev.h = hgt; }
          else items.push(it);
        });
        lines.push({ y: -L.bbox.y0, items: items, text: items.map(function (i) { return i.s; }).join(' ') });
      });
      return lines;
    });
  }
  function imageFileToCanvas(file) {
    var make = window.createImageBitmap ? createImageBitmap(file, { imageOrientation: 'from-image' }) : Promise.reject();
    return make.then(function (bmp) { return prepCanvas(bmp, bmp.width, bmp.height); }, function () {
      return new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file), im = new Image();
        im.onload = function () { URL.revokeObjectURL(url); resolve(prepCanvas(im, im.naturalWidth, im.naturalHeight)); };
        im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('image')); };
        im.src = url;
      });
    });
  }
  function pdfPageToCanvas(page) {
    var vp = page.getViewport({ scale: 1 }), scale = Math.min(3, 2800 / Math.max(vp.width, vp.height));
    var v = page.getViewport({ scale: scale }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    return page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise.then(function () { return prepCanvas(c, c.width, c.height); });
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
    var ocrN = rows.filter(function (r) { return r.ocr; }).length;
    if (ocrN) html += '<p class="ocr-note"><strong>사진에서 읽은 값은 틀릴 수 있어요.</strong> 아래 과목표를 성적표와 한 줄씩 맞춰 보세요.' + (rows.some(function (r) { return r.warn; }) ? ' 노란 줄은 특히 확인이 필요합니다.' : '') + '</p>';
    html += '<details class="raw-edit"' + (rows.length && !ocrN ? '' : ' open') + '><summary>읽어 온 과목 ' + s.count + '개 확인·수정 <small>틀린 칸은 직접 고치거나 빼 주세요</small></summary>' +
      '<div class="table-wrap"><table class="raw-table"><thead><tr><th scope="col">반영</th><th scope="col">과목</th><th scope="col">원점수</th><th scope="col">단위수</th><th scope="col">학년</th><th scope="col">학기</th><th scope="col"><span class="sr-only">삭제</span></th></tr></thead><tbody>' +
      rows.map(function (r, i) {
        return '<tr data-i="' + i + '"' + (r.warn ? ' class="warn" title="사진 인식 값이 평균과 많이 달라요. 확인해 주세요"' : '') + '><td><input type="checkbox" data-k="on"' + (r.on ? ' checked' : '') + ' aria-label="반영"></td>' +
          '<td><input type="text" data-k="subject" value="' + esc(r.subject) + '" aria-label="과목"></td>' +
          '<td><input type="number" data-k="raw" min="0" max="100" step="0.1" value="' + esc(r.raw) + '" aria-label="원점수"></td>' +
          '<td><input type="number" data-k="units" min="1" max="10" step="1" value="' + esc(r.units) + '" aria-label="단위수"></td>' +
          '<td><input type="number" data-k="year" min="1" max="3" value="' + esc(r.year == null ? '' : r.year) + '" aria-label="학년"></td>' +
          '<td><input type="number" data-k="sem" min="1" max="2" value="' + esc(r.sem == null ? '' : r.sem) + '" aria-label="학기"></td>' +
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

  function progressText(prefix) {
    return function (m) {
      var pctTxt = m.progress ? ' ' + Math.round(m.progress * 100) + '%' : '';
      var label = /loading|initializ/.test(m.status) ? '인식 엔진 준비 중(처음 한 번 10~20초)' : /recogniz/.test(m.status) ? '글자 읽는 중' : '준비 중';
      status(prefix + label + pctTxt + ' · 이 기기 안에서만 처리', 'busy');
    };
  }

  function handlePdf(file, ctx, out, idx, total) {
    var tag = total > 1 ? '(' + (idx + 1) + '/' + total + ') ' : '';
    return loadPdfJs().then(function (lib) {
      return file.arrayBuffer().then(function (buf) {
        var task = lib.getDocument({ data: new Uint8Array(buf), cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, isEvalSupported: false });
        task.onPassword = function () { task.destroy(); };
        return task.promise.catch(function (e) { if (e && e.name === 'PasswordException') throw new Error('password'); throw e; });
      });
    }).then(pdfTextPages).then(function (pages) {
      var before = out.length;
      pages.forEach(function (pg) { processLines(pg.lines, ctx, out, false); });
      if (out.length > before) return { mode: 'text' };
      // 글자가 없거나 성적 칸을 못 찾은 PDF → 쪽마다 사진처럼 인식
      var chain = Promise.resolve();
      pages.forEach(function (pg, k) {
        chain = chain.then(function () { return pdfPageToCanvas(pg.page); }).then(function (c) {
          return ocrCanvas(c, progressText(tag + (k + 1) + '/' + pages.length + '쪽 · '));
        }).then(function (lines) { processLines(lines, ctx, out, true); });
      });
      return chain.then(function () { return { mode: 'ocr' }; });
    });
  }
  function handleImage(file, ctx, out, idx, total) {
    var tag = total > 1 ? '(' + (idx + 1) + '/' + total + ') ' : '';
    status(tag + '사진을 준비하는 중…', 'busy');
    return imageFileToCanvas(file).then(function (c) { return ocrCanvas(c, progressText(tag)); })
      .then(function (lines) { processLines(lines, ctx, out, true); return { mode: 'ocr' }; });
  }

  input.addEventListener('change', function () {
    var files = Array.prototype.slice.call(input.files || []);
    if (!files.length) return;
    if (files.some(function (f) { return f.size > 30 * 1024 * 1024; })) { status('30MB 이하 파일만 올릴 수 있습니다.', 'err'); return; }
    var heic = files.filter(function (f) { return /heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name); });
    var ctx = { year: null, sem: null, cols: null }, out = [], usedOcr = false, failed = [];
    status('학생부를 읽는 중입니다… (이 기기 안에서만 처리)', 'busy');
    var chain = Promise.resolve();
    files.forEach(function (f, i) {
      chain = chain.then(function () {
        var isPdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
        return (isPdf ? handlePdf(f, ctx, out, i, files.length) : handleImage(f, ctx, out, i, files.length))
          .then(function (r) { if (r && r.mode === 'ocr') usedOcr = true; })
          .catch(function (e) { failed.push(f.name + (e && e.message === 'password' ? '(암호 PDF)' : '')); });
      });
    });
    chain.then(function () {
      input.value = '';
      if (worker) { worker.terminate(); worker = null; }
      rows = out;
      var tail = failed.length ? ' 읽지 못한 파일: ' + failed.join(', ') + (heic.length ? ' — 아이폰 HEIC 사진은 JPG로 저장하거나 화면 캡처로 올려 주세요.' : '') : '';
      if (!rows.length) {
        status('성적표에서 "원점수/과목평균" 칸을 찾지 못했습니다. 성적표 부분이 잘 보이도록 밝은 곳에서 정면으로 다시 찍거나, 아래 표에 직접 넣어 주세요.' + tail, 'err');
        render(); return;
      }
      var years = rows.map(function (r) { return r.year; }).filter(Boolean);
      status('과목 ' + rows.length + '개를 읽었습니다' + (years.length ? ' (' + Math.min.apply(null, years) + '~' + Math.max.apply(null, years) + '학년)' : '') +
        (usedOcr ? '. 사진 인식 결과라 표를 꼭 확인해 주세요.' : '. 표에서 틀린 곳이 없는지 확인해 주세요.') + tail, 'ok');
      render(); fillForm(resultEl._stats);
    });
  });
})();
