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
      count: on.length, simple: avg(on, false), weighted: avg(on, false),
      chem: avg(by(KIND.chem), false), bio: avg(by(KIND.bio), false), math: avg(by(KIND.math), false),
      last: last,
      lastChem: last ? avg(by(function (r) { return r.year === last && KIND.chem(r); }), false) : null,
      lastBio: last ? avg(by(function (r) { return r.year === last && KIND.bio(r); }), false) : null,
      lastMath: last ? avg(by(function (r) { return r.year === last && KIND.math(r); }), false) : null,
      years: years.map(function (y) { var L = by(function (r) { return r.year === y; }); return { y: y, all: avg(L, false), chem: avg(L.filter(KIND.chem), false), bio: avg(L.filter(KIND.bio), false), math: avg(L.filter(KIND.math), false) }; })
    };
  }
  var pct = function (v) { return v == null ? '—' : v.toFixed(1) + '%'; };
  var mark = function (v) { return v == null ? '' : v >= 70 ? ' ok' : ' low'; };

  /* ---------- 화면 ---------- */
  function render() {
    var s = stats();
    var html = '<div class="raw-summary">' +
      '<div class="raw-stat' + mark(s.simple) + '"><span>전체 원점수 평균</span><b>' + pct(s.simple) + '</b></div>' +
      '<div class="raw-stat' + mark(s.chem) + '"><span>화학</span><b>' + pct(s.chem) + '</b></div>' +
      '<div class="raw-stat' + mark(s.bio) + '"><span>생명과학</span><b>' + pct(s.bio) + '</b></div>' +
      '<div class="raw-stat' + mark(s.math) + '"><span>수학</span><b>' + pct(s.math) + '</b></div></div>';
    if (s.years.length) html += '<div class="table-wrap"><table class="kv raw-years"><thead><tr><th scope="col">학년</th><th scope="col">전체</th><th scope="col">화학</th><th scope="col">생명과학</th><th scope="col">수학</th></tr></thead><tbody>' +
      s.years.map(function (y) { return '<tr><th scope="row">' + y.y + '학년</th><td>' + pct(y.all) + '</td><td>' + pct(y.chem) + '</td><td>' + pct(y.bio) + '</td><td>' + pct(y.math) + '</td></tr>'; }).join('') + '</tbody></table></div>';
    html += '<p class="small">UCL은 전체·화학·생명과학 각각 70%, KCL은 전체 70%와 최종 학년(' + (s.last ? s.last + '학년' : '—') + ') 관련 과목 70%를 봅니다. 평균은 원점수를 과목 수로 나눈 단순 평균입니다.</p>';
    var ocrN = rows.filter(function (r) { return r.ocr; }).length, aiN = rows.filter(function (r) { return r.ai; }).length;
    if (aiN) html += '<p class="ocr-note ai"><strong>AI가 읽은 값입니다.</strong> 과목명과 원점수가 성적표와 같은지 한 번 확인해 주세요.' + (rows.some(function (r) { return r.warn; }) ? ' 노란 줄은 과목평균과 차이가 커서 특히 확인이 필요합니다.' : '') + '</p>';
    if (ocrN) html += '<p class="ocr-note"><strong>사진에서 읽은 값은 틀릴 수 있어요.</strong> 아래 과목표를 성적표와 한 줄씩 맞춰 보세요.' + (rows.some(function (r) { return r.warn; }) ? ' 노란 줄은 특히 확인이 필요합니다.' : '') + '</p>';
    html += '<details class="raw-edit"' + (rows.length && !ocrN && !aiN ? '' : ' open') + '><summary>읽어 온 과목 ' + s.count + '개 확인·수정 <small>틀린 칸은 직접 고치거나 빼 주세요</small></summary>' +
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
    set('raw', s.simple);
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

  function runLocal(files) {
    var heic = files.filter(function (f) { return /heic|heif/i.test(f.type) || /\.hei[cf]$/i.test(f.name); });
    var ctx = { year: null, sem: null, cols: null }, out = [], usedOcr = false, failed = [];
    status('이 기기 안에서 읽는 중입니다…', 'busy');
    var chain = Promise.resolve();
    files.forEach(function (f, i) {
      chain = chain.then(function () {
        var isPdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
        return (isPdf ? handlePdf(f, ctx, out, i, files.length) : handleImage(f, ctx, out, i, files.length))
          .then(function (r) { if (r && r.mode === 'ocr') usedOcr = true; })
          .catch(function (e) { failed.push(f.name + (e && e.message === 'password' ? '(암호 PDF)' : '')); });
      });
    });
    return chain.then(function () {
      if (worker) { worker.terminate(); worker = null; }
      rows = out;
      var tail = failed.length ? ' 읽지 못한 파일: ' + failed.join(', ') + (heic.length ? ' — 아이폰 HEIC 사진은 JPG로 저장하거나 화면 캡처로 올려 주세요.' : '') : '';
      if (!rows.length) { status('이 기기에서는 성적 칸을 찾지 못했습니다. 위의 "AI로 성적 읽기"를 이용하거나 아래 표에 직접 넣어 주세요.' + tail, 'err'); render(); return; }
      var years = rows.map(function (r) { return r.year; }).filter(Boolean);
      status('과목 ' + rows.length + '개를 읽었습니다' + (years.length ? ' (' + Math.min.apply(null, years) + '~' + Math.max.apply(null, years) + '학년)' : '') +
        (usedOcr ? '. 사진 인식 결과라 표를 꼭 확인해 주세요.' : '. 표에서 틀린 곳이 없는지 확인해 주세요.') + tail, 'ok');
      render(); fillForm(resultEl._stats);
    });
  }

  /* ---------- AI(Claude)로 읽기: 쪽 고르기 → 동의 → 전송 ---------- */
  var picker = document.getElementById('raw-picker');
  var pages = [], pickedFiles = [];
  var MAX_SEND = 8, LONG = 1568;

  function thumbOf(src, w, h) {
    var s = 150 / Math.max(w, h), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  }
  function collectPages(files) {
    pages = [];
    var chain = Promise.resolve();
    files.forEach(function (f) {
      chain = chain.then(function () {
        if (pages.length >= 30) return;
        var isPdf = /pdf/i.test(f.type) || /\.pdf$/i.test(f.name);
        if (!isPdf) {
          var make = window.createImageBitmap ? createImageBitmap(f, { imageOrientation: 'from-image' }) : Promise.reject(new Error('bitmap'));
          return make.then(function (bmp) { pages.push({ name: f.name, img: bmp, w: bmp.width, h: bmp.height, grades: null, thumb: thumbOf(bmp, bmp.width, bmp.height) }); },
            function () { pages.push({ name: f.name, bad: true }); });
        }
        return loadPdfJs().then(function (lib) { return f.arrayBuffer().then(function (buf) { return lib.getDocument({ data: new Uint8Array(buf), cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, isEvalSupported: false }).promise; }); })
          .then(function (pdf) {
            var c2 = Promise.resolve();
            for (var n = 1; n <= pdf.numPages && n <= 30; n++) (function (n) {
              c2 = c2.then(function () { return pdf.getPage(n); }).then(function (page) {
                return page.getTextContent().then(function (tc) {
                  var txt = tc.items.map(function (i) { return i.str; }).join('');
                  var vp = page.getViewport({ scale: 150 / Math.max(page.getViewport({ scale: 1 }).width, page.getViewport({ scale: 1 }).height) });
                  var c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
                  return page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise.then(function () {
                    pages.push({ name: f.name + ' ' + n + '쪽', page: page, grades: txt.replace(/\s/g, '').length > 20 ? /원점수|교과학습발달/.test(txt.replace(/\s/g, '')) : null, thumb: c.toDataURL('image/jpeg', 0.7) });
                  });
                });
              });
            })(n);
            return c2;
          }, function () { pages.push({ name: f.name, bad: true }); });
      });
    });
    return chain.then(function () {
      var known = pages.some(function (p) { return p.grades === true; });
      pages.forEach(function (p) { p.on = !p.bad && (known ? p.grades === true : pages.length <= MAX_SEND); });
      var on = pages.filter(function (p) { return p.on; });
      on.slice(MAX_SEND).forEach(function (p) { p.on = false; });
    });
  }
  function drawPicker() {
    var good = pages.filter(function (p) { return !p.bad; }), n = pages.filter(function (p) { return p.on; }).length;
    var auto = pages.some(function (p) { return p.grades === true; });
    picker.innerHTML = '<p class="pick-head"><strong>성적이 있는 쪽을 골라 주세요</strong> <span>' + n + '/' + MAX_SEND + '쪽 선택</span></p>' +
      (auto ? '<p class="small">"원점수"가 있는 쪽을 자동으로 골랐습니다. 이름·주민번호가 있는 첫 쪽 등은 보내지 않아도 됩니다.</p>' : '<p class="small">교과학습발달상황(원점수/과목평균 표)이 보이는 쪽만 골라 주세요. 이름·주민번호가 있는 쪽은 빼는 것을 권합니다.</p>') +
      '<div class="pick-grid">' + pages.map(function (p, i) {
        if (p.bad) return '<div class="pick bad"><span>' + esc(p.name) + '<br>읽을 수 없는 파일</span></div>';
        return '<label class="pick' + (p.on ? ' on' : '') + '"><input type="checkbox" data-pg="' + i + '"' + (p.on ? ' checked' : '') + '><img src="' + p.thumb + '" alt="' + esc(p.name) + '">' +
          '<span>' + esc(p.name.length > 18 ? '…' + p.name.slice(-16) : p.name) + (p.grades ? ' · 성적' : '') + '</span></label>';
      }).join('') + '</div>' +
      '<label class="consent"><input type="checkbox" id="ai-consent"><span>고른 쪽의 이미지를 성적 추출을 위해 <strong>Anthropic(미국)의 AI 서비스(Claude)</strong>로 전송하는 데 동의합니다. 전송된 이미지와 결과는 저장하지 않으며 AI 학습에 쓰이지 않습니다. <a href="/counsel/privacy.html#ai" target="_blank" rel="noopener">자세히</a></span></label>' +
      '<div class="pick-actions"><button type="button" class="button primary" id="ai-go" disabled>AI로 성적 읽기</button><button type="button" class="button ghost" id="local-go">AI 없이 이 기기에서만 읽기</button></div>';
    picker.hidden = !good.length && !pages.length;
    syncGo();
  }
  function syncGo() {
    var go = document.getElementById('ai-go'), c = document.getElementById('ai-consent');
    if (go) go.disabled = !(c && c.checked && pages.some(function (p) { return p.on; }));
  }
  function pageJpeg(p) {
    if (p.img) {
      var s = Math.min(1, LONG / Math.max(p.w, p.h)), c = document.createElement('canvas');
      c.width = Math.round(p.w * s); c.height = Math.round(p.h * s);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(p.img, 0, 0, c.width, c.height);
      return Promise.resolve(c.toDataURL('image/jpeg', 0.85));
    }
    var v1 = p.page.getViewport({ scale: 1 }), v = p.page.getViewport({ scale: LONG / Math.max(v1.width, v1.height) });
    var c2 = document.createElement('canvas'); c2.width = v.width; c2.height = v.height;
    var g2 = c2.getContext('2d'); g2.fillStyle = '#fff'; g2.fillRect(0, 0, c2.width, c2.height);
    return p.page.render({ canvasContext: g2, viewport: v }).promise.then(function () { return c2.toDataURL('image/jpeg', 0.85); });
  }
  function sendAi() {
    var chosen = pages.filter(function (p) { return p.on; });
    var go = document.getElementById('ai-go'); if (go) go.disabled = true;
    status('AI가 성적표를 읽는 중입니다… 보통 5~20초 걸립니다.', 'busy');
    return Promise.all(chosen.map(pageJpeg)).then(function (urls) {
      return fetch('/api/uk-pharmacy/transcript', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify({ consent: true, images: urls.map(function (u) { return { media_type: 'image/jpeg', data: u.split(',')[1] }; }) })
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (d) { if (!res.ok) throw new Error(d.error || ('오류 ' + res.status)); return d; });
    }).then(function (d) {
      rows = (d.rows || []).map(function (r) {
        return { year: r.year, sem: r.sem, group: r.group || '', subject: r.subject, units: r.units, raw: r.raw, avg: r.avg, sd: r.sd, on: true, ai: true,
          warn: r.sd != null && r.avg != null ? Math.abs(r.raw - r.avg) > 4 * Math.max(r.sd, 3) : false };
      });
      if (!rows.length) { status('AI가 원점수가 있는 과목을 찾지 못했습니다. 성적표 쪽을 골랐는지 확인하거나 아래 표에 직접 넣어 주세요.' + (d.notes ? ' (' + esc(d.notes) + ')' : ''), 'err'); render(); return; }
      var years = rows.map(function (r) { return r.year; }).filter(Boolean);
      status('AI가 과목 ' + rows.length + '개를 읽었습니다' + (years.length ? ' (' + Math.min.apply(null, years) + '~' + Math.max.apply(null, years) + '학년)' : '') + '. 성적표와 한 번 맞춰 보세요.' + (d.notes ? ' 참고: ' + esc(d.notes) : ''), 'ok');
      render(); fillForm(resultEl._stats);
    }).catch(function (e) {
      status(esc(e.message || '전송에 실패했습니다.') + ' <button type="button" class="linkish" id="local-go2">이 기기에서만 읽기로 시도</button>', 'err');
    }).then(syncGo);
  }
  picker && picker.addEventListener('change', function (ev) {
    var i = ev.target.getAttribute('data-pg');
    if (i != null) {
      var p = pages[+i];
      if (ev.target.checked && pages.filter(function (q) { return q.on; }).length >= MAX_SEND) { ev.target.checked = false; status('한 번에 ' + MAX_SEND + '쪽까지 보낼 수 있습니다.', 'err'); return; }
      p.on = ev.target.checked; ev.target.closest('.pick').classList.toggle('on', p.on);
      var head = picker.querySelector('.pick-head span'); if (head) head.textContent = pages.filter(function (q) { return q.on; }).length + '/' + MAX_SEND + '쪽 선택';
    }
    syncGo();
  });
  picker && picker.addEventListener('click', function (ev) {
    if (ev.target.id === 'ai-go') sendAi();
    if (ev.target.id === 'local-go') runLocal(pickedFiles);
  });
  statusEl.addEventListener('click', function (ev) { if (ev.target.id === 'local-go2') runLocal(pickedFiles); });

  input.addEventListener('change', function () {
    var files = Array.prototype.slice.call(input.files || []);
    if (!files.length) return;
    if (files.some(function (f) { return f.size > 30 * 1024 * 1024; })) { status('30MB 이하 파일만 올릴 수 있습니다.', 'err'); return; }
    pickedFiles = files; input.value = '';
    status('파일을 여는 중입니다… (아직 아무것도 전송되지 않았습니다)', 'busy');
    collectPages(files).then(function () {
      if (!picker) return runLocal(files);
      drawPicker();
      status('', '');
      picker.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }).catch(function () { status('파일을 열지 못했습니다. 다른 파일로 다시 시도해 주세요.', 'err'); });
  });
})();
