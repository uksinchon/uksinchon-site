/* 영국 약대 가이드: 유입 경로 기록, 자가진단, 비교표 필터. 입력값은 서버로 보내지 않는다. */
(function () {
  'use strict';
  var KAKAO = 'https://pf.kakao.com/_VNmTxd';
  var FX = 1800;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* ---------- 유입 경로 (상담 메시지에만 표시) ---------- */
  var SOURCES = [[/chatgpt\.com|openai\.com/, 'ChatGPT'], [/perplexity\.ai/, 'Perplexity'], [/claude\.ai/, 'Claude'], [/gemini\.google/, 'Gemini'],
    [/copilot\.microsoft|bing\.com/, 'Copilot/Bing'], [/google\./, '구글 검색'], [/naver\.com/, '네이버'], [/daum\.net/, '다음'], [/youtube\.com/, '유튜브'], [/instagram\.com/, '인스타그램']];
  var UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
  function detectSource() {
    var saved = null;
    try { saved = JSON.parse(sessionStorage.getItem('ukp_src') || 'null'); } catch (e) { }
    var utm = {};
    try {
      var params = new URLSearchParams(location.search);
      UTM.forEach(function (k) { var v = params.get(k); if (v && /^[\w.\-]{1,80}$/.test(v)) utm[k] = v; });
    } catch (e) { }
    // 새 광고 링크로 들어오면 새 값, 아니면 같은 방문(탭) 안에서 처음 기록한 값을 유지
    if (!utm.utm_source && saved && saved.label) return saved;
    var label = '';
    if (utm.utm_source) {
      var extra = [utm.utm_medium, utm.utm_campaign, utm.utm_content].filter(Boolean);
      label = utm.utm_source + (extra.length ? ' (' + extra.join(' · ') + ')' : '');
    } else {
      try {
        if (document.referrer) {
          var host = new URL(document.referrer).hostname;
          if (host !== location.hostname) {
            for (var i = 0; i < SOURCES.length; i++) if (SOURCES[i][0].test(host)) { label = SOURCES[i][1]; break; }
            if (!label) label = host;
          }
        }
      } catch (e) { }
    }
    var src = { label: label || '직접 방문', ad: !!utm.utm_source, studygroup: /^study_?group$/i.test(utm.utm_source || '') };
    try { sessionStorage.setItem('ukp_src', JSON.stringify(src)); } catch (e) { }
    return src;
  }
  var SRC = detectSource(), SOURCE = SRC.label;

  /* ---------- 광고 유입이면 맨 위에 바로 상담 / 성적 진단 버튼 ---------- */
  var adBar = $('#ad-bar');
  if (adBar && SRC.ad) {
    adBar.hidden = false;
    if (SRC.studygroup) $('#ad-bar-note').hidden = false;
  }

  /* ---------- 비교표 필터 ---------- */
  var filters = $('#compare-filters'), table = $('#compare-table');
  if (filters && table) {
    filters.hidden = false;
    var tbody = table.tBodies[0], original = $$('tr', tbody);
    var apply = function () {
      var on = {}; $$('input[data-filter]', filters).forEach(function (i) { on[i.dataset.filter] = i.checked; });
      var rows = original.slice(), sort = $('#compare-sort').value;
      if (sort === 'total') rows.sort(function (a, b) { return a.dataset.total - b.dataset.total; });
      if (sort === 'g3') rows.sort(function (a, b) { return b.dataset.g3 - a.dataset.g3 || a.dataset.total - b.dataset.total; });
      rows.forEach(function (r) {
        r.hidden = (on.mohw && r.dataset.mohw !== '1') || (on.jan && r.dataset.jan !== '1') || (on.g2 && r.dataset.g2 !== '1');
        tbody.appendChild(r);
      });
    };
    filters.addEventListener('change', apply);
  }

  /* ---------- 자가진단 ---------- */
  var form = $('#diag-form'), out = $('#diag-result');
  if (!form || !out) return;
  var DATA = null;
  var dataReady = fetch('/uk-pharmacy/data.json', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { DATA = d; FX = d.fx || FX; }).catch(function () { DATA = null; });

  // 5등급제 → 9등급제 근사 환산 (애스턴대 공개 환산 4→2.6, 6→3.9 기준 선형 보간). 참고용.
  function g5to9(x) {
    var pts = [[1, 1], [2.6, 4], [3.9, 6], [5, 9]];
    for (var i = 1; i < pts.length; i++) if (x <= pts[i][0]) { var a = pts[i - 1], b = pts[i]; return a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0]); }
    return 9;
  }
  var num = function (v) { var n = parseFloat(v); return isFinite(n) ? n : null; };
  var gtxt = function (r) {
    if (r === null) return '지원 경로 없음'; if (r === 'unknown') return '안내 없음';
    var p = []; if (r.max != null) p.push(r.max >= 9 ? '고교 졸업' : r.soft ? r.max + '~' + r.soft + '등급' : r.max + '등급 이내'); if (r.raw != null) p.push('원점수 ' + r.raw + '%');
    return p.join(' 또는 ');
  };
  function gradeCheck(rule, g, raw, label, approx) {
    if (rule === null) return { st: 'no', msg: label + '로는 지원 경로가 안내되지 않음' };
    if (rule === 'unknown') return { st: 'check', msg: label + ' 지원 기준 안내 없음 — 상담 확인' };
    var gs = g != null ? (Math.round(g * 10) / 10) + '등급' + (approx ? '(9등급제 환산 약)' : '') : '';
    if (rule.max != null && g != null && g <= rule.max) {
      if (approx && g > rule.max - 0.3) return { st: 'check', msg: label + ' ' + gtxt(rule) + ' — 환산 경계라 확인 필요' };
      return { st: 'ok', msg: label + ' ' + gtxt(rule) + ' 충족 (' + gs + ')' };
    }
    if (rule.soft != null && g != null && g <= rule.soft) return { st: 'check', msg: label + ' ' + gtxt(rule) + ' — 경계 구간이라 확인 필요' };
    if (rule.raw != null && raw != null && raw >= rule.raw) return { st: 'ok', msg: label + ' 원점수 ' + rule.raw + '% 기준 충족' };
    if (rule.raw != null && raw == null && (rule.max == null || g == null)) return { st: 'check', msg: label + ' ' + gtxt(rule) + ' — 원점수 평균을 넣으면 더 정확해요' };
    if (g == null) return { st: 'check', msg: label + ' ' + gtxt(rule) + ' — 내신 등급을 넣어 주세요' };
    return { st: 'no', msg: label + ' ' + gtxt(rule) + ' 필요 (현재 ' + gs + ')' };
  }
  function snCheck(rule, s) {
    if (s == null) return null;
    if (rule === 'no') return { st: 'no', msg: '수능 성적은 받지 않음(내신 기준)' };
    if (rule === 'yes') return { st: 'check', msg: '수능으로 대체 가능 — 기준 등급은 상담 확인' };
    if (rule === 'case') return { st: 'check', msg: '수능은 개별 심사' };
    if (rule === 'unknown') return { st: 'check', msg: '수능 기준 안내 없음 — 상담 확인' };
    if (s <= rule.max) return rule.refer ? { st: 'check', msg: '수능 ' + rule.max + '등급 이내(재량 심사) 충족 가능' } : { st: 'ok', msg: '수능 ' + rule.max + '등급 이내 충족' };
    return { st: 'no', msg: '수능 ' + rule.max + '등급 이내 필요 (현재 ' + s + '등급)' };
  }
  function gedCheck(rule, v) {
    if (rule === 'unknown') return { st: 'check', msg: '검정고시 기준 안내 없음 — 상담 확인' };
    if (v == null) return { st: 'check', msg: '검정고시 평균 ' + rule.min + '점 이상 — 점수를 넣어 주세요' };
    return v >= rule.min ? { st: 'ok', msg: '검정고시 평균 ' + rule.min + '점 이상 충족' } : { st: 'no', msg: '검정고시 평균 ' + rule.min + '점 이상 필요' };
  }
  var SUBJ = { chem: '화학', chem_or_bio: '화학 또는 생명과학', chem_and_bio: '화학·생명과학', chem_plus: '화학 + 생명과학(또는 수학)' };
  function subjCheck(p, s) {
    var need = s.stage === 'g2' && p.subj_g2 ? p.subj_g2 : p.subj, miss = [];
    need.forEach(function (t) {
      if ((t === 'chem' || t === 'chem_plus') && !s.chem) miss.push(SUBJ[t]);
      if (t === 'chem_or_bio' && !(s.chem || s.bio)) miss.push(SUBJ[t]);
      if (t === 'chem_and_bio' && !(s.chem && s.bio)) miss.push(SUBJ[t]);
    });
    return miss.length ? { st: 'no', msg: miss.join(', ') + ' 이수 필요' } : null;
  }
  var RANK = { ok: 2, check: 1, no: 0 };
  function evaluate(p, s) {
    var routes = [];
    if (s.stage === 'g2') routes.push(gradeCheck(p.g2, s.g, s.raw, '고2 내신', s.approx));
    else if (s.stage === 'g3') { routes.push(gradeCheck(p.g3, s.g, s.raw, '고3 내신', s.approx)); var sn = snCheck(p.sn, s.sn); if (sn) routes.push(sn); }
    else routes.push(gedCheck(p.ged, s.ged));
    routes.sort(function (a, b) { return RANK[b.st] - RANK[a.st]; });
    var best = routes[0], reasons = [best], st = best.st;
    var sub = subjCheck(p, s); if (sub) { reasons.push(sub); st = 'no'; }
    if (p.raw_subj && s.stage !== 'ged' && st !== 'no') {
      var rs = p.raw_subj, useLast = rs.scope === 'last' && s.rawLast && s.rawLast.year;
      var have = useLast ? { chem: s.rawLast.chem, bio: s.rawLast.bio, math: s.rawLast.math } : { chem: s.rawChem, bio: s.rawBio, math: s.rawMath }, KO = { chem: '화학', bio: '생명과학', math: '수학' };
      var anyGiven = have.chem != null || have.bio != null || have.math != null;
      if (!anyGiven) { if (st === 'ok') st = 'check'; reasons.push({ st: 'check', msg: rs.label + ' 필요 — 과목별 원점수를 넣으면 확인돼요' }); }
      else {
        var fails = [], unknown = [];
        rs.need.forEach(function (g) {
          var vals = g.filter(function (k) { return have[k] != null; });
          if (!vals.length) unknown.push(g.map(function (k) { return KO[k]; }).join('/'));
          else if (!vals.some(function (k) { return have[k] >= rs.min; })) fails.push(g.map(function (k) { return KO[k]; }).join('/'));
        });
        if (fails.length) { st = 'no'; reasons.push({ st: 'no', msg: (useLast ? s.rawLast.year + '학년 ' : '') + fails.join(', ') + ' 원점수 ' + rs.min + '% 이상 필요' }); }
        else if (unknown.length) { if (st === 'ok') st = 'check'; reasons.push({ st: 'check', msg: unknown.join(', ') + ' 원점수 확인 필요' }); }
        else reasons.push({ st: 'ok', msg: (useLast ? s.rawLast.year + '학년 ' : '') + '관련 과목 원점수 ' + rs.min + '% 이상 충족' });
      }
    }
    var notes = [];
    if (s.ielts == null) notes.push('IELTS ' + p.ielts.toFixed(1) + ' 이상 준비 필요');
    else if (s.ielts < p.ielts) notes.push('IELTS ' + p.ielts.toFixed(1) + ' 필요 (현재 ' + s.ielts.toFixed(1) + ')');
    else reasons.push({ st: 'ok', msg: 'IELTS ' + p.ielts.toFixed(1) + ' 기준 충족' });
    if (s.intake === '2027-01' && p.intakes.indexOf(1) < 0) notes.push('1월 개강 없음 — 9월 입학으로 검토');
    if (p.intake_note) notes.push(p.intake_note);
    if (p.fdn_interview) notes.push('파운데이션 입학 인터뷰·시험 있음');
    if (p.gphc === 'provisional') notes.push('신설 약대(GPhC 잠정 인증)');
    var over = s.budget && p.total * FX > s.budget;
    return { p: p, st: st, reasons: reasons, notes: notes, over: over };
  }
  var won = function (g) { return '약 ' + (g * FX / 1e8).toFixed(1) + '억 원'; };
  var MON = { 1: '1월', 3: '3월', 4: '4월', 9: '9월', 10: '10월' };

  function readForm() {
    var f = new FormData(form), s = { stage: f.get('stage') };
    var g = num(f.get('naesin')); s.approx = f.get('scale') === '5' && g != null;
    s.g5 = g; s.g = s.approx ? g5to9(g) : g; s.raw = num(f.get('raw')); s.sn = num(f.get('suneung')); s.ged = num(f.get('ged'));
    s.ielts = f.get('ielts_has') === 'yes' ? num(f.get('ielts')) : null; s.chem = !!f.get('chem'); s.bio = !!f.get('bio'); s.goal = f.get('goal'); s.intake = f.get('intake'); s.budget = num(f.get('budget'));
    s.scale = f.get('scale'); s.ucl = s.stage === 'g3' && !!f.get('ucl');
    s.rawChem = s.ucl ? num(f.get('raw_chem')) : null; s.rawBio = s.ucl ? num(f.get('raw_bio')) : null; s.rawMath = s.ucl ? num(f.get('raw_math')) : null;
    if (!s.ucl) s.raw = null;
    s.rawLast = null; if (s.ucl && form.dataset.rawLast) { try { s.rawLast = JSON.parse(form.dataset.rawLast); } catch (e) { } }
    return s;
  }
  function toggleFields() {
    var stage = (form.querySelector('input[name=stage]:checked') || {}).value;
    $$('[data-for]', form).forEach(function (el) {
      var k = el.getAttribute('data-for');
      el.hidden = (k === 'ged' && stage !== 'ged') || (k === 'school' && stage === 'ged') || (k === 'g3' && stage !== 'g3') || (k === 'g2' && stage !== 'g2');
    });
  }
  var errEl = $('#diag-error');
  function stepState() {
    var s = readForm(), ok2 = s.stage === 'ged' ? s.ged != null : s.stage === 'g2' ? s.g != null : (s.g != null || s.sn != null || (s.ucl && s.raw != null));
    var has = form.elements.ielts_has && form.elements.ielts_has.value;
    var ok4 = has !== 'yes' || s.ielts != null;
    var sc = form.querySelector('.ielts-score'); if (sc) sc.hidden = has !== 'yes';
    [[1, true], [2, ok2], [3, true], [4, ok4], [5, true]].forEach(function (x) { var el = form.querySelector('.dstep[data-step="' + x[0] + '"]'); if (el) el.classList.toggle('done', !!x[1]); });
    if (ok2 && errEl) { errEl.hidden = true; form.querySelector('.dstep[data-step="2"]').classList.remove('need'); }
    return ok2;
  }
  form.addEventListener('input', stepState);
  var rawPanel = $('#raw-panel');
  var syncUcl = function () { if (rawPanel) rawPanel.hidden = !(form.elements.ucl && form.elements.ucl.checked); };
  form.addEventListener('change', function (ev) { if (ev.target.name === 'stage') toggleFields(); if (ev.target.name === 'ucl') syncUcl(); stepState(); });

  var STAGE = { g2: '고2 수료 예정', g3: '고3·졸업생', ged: '검정고시' };
  var GOAL = { kr: '한국 약사 면허까지', uk: '영국 등 해외 약사', any: '아직 미정' };
  var INTAKE = { '2027-01': '2027년 1월', '2027-09': '2027년 9월', '2028': '2028년 이후' };
  function profileText(s) {
    var a = [STAGE[s.stage]];
    if (s.stage !== 'ged' && s.g5 != null) a.push('내신 ' + s.g5 + '등급(' + s.scale + '등급제)');
    if (s.raw != null) a.push('원점수 평균 ' + s.raw + '%');
    var rsub = [['화학', s.rawChem], ['생명과학', s.rawBio], ['수학', s.rawMath]].filter(function (x) { return x[1] != null; }).map(function (x) { return x[0] + ' ' + x[1] + '%'; });
    if (rsub.length) a.push('과목 원점수 ' + rsub.join('·'));
    if (s.stage === 'g3' && s.sn != null) a.push('수능 평균 ' + s.sn + '등급');
    if (s.stage === 'ged' && s.ged != null) a.push('검정고시 ' + s.ged + '점');
    a.push('화학 ' + (s.chem ? 'O' : 'X') + ' · 생명과학 ' + (s.bio ? 'O' : 'X'));
    a.push(s.ielts != null ? 'IELTS ' + s.ielts.toFixed(1) : 'IELTS 없음');
    return a.join(' · ');
  }

  var SORTS = [['rec', '추천순'], ['fee', '학비 낮은 순'], ['qs', '대학 명성순'], ['ph', '약대 평가순']];
  var SORT_NOTE = {
    rec: '지원 기준 충족 → 한국 약사 인정 → 학비 순으로 정렬했습니다.',
    fee: '파운데이션 1년 + 본과 4년 학비 총액(장학금 전, 생활비 제외)이 낮은 순입니다.',
    qs: 'QS 세계 대학 순위 2027 기준입니다. 순위가 없는 대학은 맨 뒤에 둡니다.',
    ph: '영국 내 약학 순위(Complete University Guide·Guardian·Times) 세 곳의 평균입니다. 신설 약대 등 순위가 없는 곳은 맨 뒤에 둡니다.'
  };
  var big = 99999;
  var CMP = {
    fee: function (a, b) { return a.p.total - b.p.total; },
    qs: function (a, b) { return (a.p.qs == null ? big : a.p.qs) - (b.p.qs == null ? big : b.p.qs) || a.p.total - b.p.total; },
    ph: function (a, b) { return (a.p.ph_avg == null ? big : a.p.ph_avg) - (b.p.ph_avg == null ? big : b.p.ph_avg) || a.p.total - b.p.total; }
  };
  function rankChips(p, key) {
    var qs = p.qs == null ? 'QS 순위 없음' : 'QS 세계 ' + p.qs + (p.qs_plus ? '위~' : '위');
    var ph = '영국 약대 순위 없음';
    if (p.ph_avg != null && p.ph) {
      var names = ['CUG', 'Guardian', 'Times'], best = Math.min.apply(null, p.ph);
      var who = names.filter(function (n, i) { return p.ph[i] === best; }).join('·');
      ph = '영국 약대 평균 ' + (Math.round(p.ph_avg * 10) / 10) + '위 · 최고 ' + who + ' ' + best + '위';
    }
    var fee = '학비 총액 ' + won(p.total);
    var chip = function (k, txt, title) { return '<span class="r-rank' + (key === k ? ' hi' : '') + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(txt) + '</span>'; };
    return '<p class="r-ranks">' + chip('fee', fee) + chip('qs', qs) + chip('ph', ph, p.ph ? 'CUG ' + p.ph[0] + '위 · Guardian ' + p.ph[1] + '위 · Times ' + p.ph[2] + '위' : '') + '</p>';
  }
  function card(r, opts) {
    var p = r.p, mark = { ok: '✓', check: '△', no: '✕' };
    return '<article class="r-card st-' + r.st + (opts.focus ? ' is-focus' : '') + '"><header><div class="r-title">' + (opts.top ? '<span class="r-top">TOP ' + opts.top + '</span>' : '') + '<a href="/uk-pharmacy/' + p.slug + '/"><strong>' + esc(p.uni_ko) + '</strong></a></div>' +
      '<span class="r-badges">' + (r.over ? '<span class="badge over">예산 초과</span>' : '') + '<span class="badge ' + (p.mohw ? 'ok' : 'review') + '">' + (p.mohw ? '보건복지부 인정' : '인정심사 필요') + '</span></span></header>' +
      '<p class="r-meta">' + esc(p.provider) + ' · ' + esc(p.city) + ' · 개강 ' + p.intakes.map(function (m) { return MON[m]; }).join('·') + '</p>' +
      rankChips(p, opts.sort) +
      '<ul class="r-why">' + r.reasons.map(function (x) { return '<li class="' + x.st + '"><span aria-hidden="true">' + mark[x.st] + '</span> ' + esc(x.msg) + '</li>'; }).join('') +
      r.notes.map(function (x) { return '<li class="note"><span aria-hidden="true">·</span> ' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<label class="r-pick"><input type="checkbox" data-pick="' + esc(p.name) + '"' + (opts.picked ? ' checked' : '') + '> 관심 학교로 상담에 포함</label></article>';
  }

  function roadmap(s, best) {
    var need = best.length ? Math.min.apply(null, best.map(function (r) { return r.p.ielts; })) : 5.5;
    var ielts = s.ielts != null && s.ielts >= need ? '보유 점수로 충족 가능 — 학교별 영역 점수 확인' : 'UKVI IELTS ' + need.toFixed(1) + ' 이상 목표(학교별 상이)';
    var steps;
    if (s.intake === '2027-01') steps = [['지금 바로', '1월 개강은 일정이 촉박합니다. 이번 주 안에 상담·학교 확정을 권합니다'], ['12월', '원서 제출 · 영문 성적·졸업증명서 준비'], ['12~1월', ielts], ['1월', '오퍼 수락 → CAS 발급 → 학생비자(ukvisa.kr 무료 대행)'], ['1월', '출국 · 파운데이션 개강']];
    else if (s.intake === '2027-09') steps = [['12~2월', '상담으로 2~4곳 압축 → 원서 제출(인기 과정·장학금은 빨리 마감)'], ['1~3월', '오퍼 확인 · 장학금 신청 기한 체크'], ['3~6월', ielts], ['6~8월', 'CAS 발급 → 학생비자(ukvisa.kr 무료 대행) · 기숙사'], ['9월', '출국 · 파운데이션 개강 → 이듬해 여름 본과 진학 심사(성적·인터뷰)']];
    else steps = [['지금', '목표 학교의 고2·고3 내신·과목 기준 확인 — 화학·생명과학 이수 계획 세우기'], ['다음 학기', '내신 관리 + 영어 기초(IELTS 준비 시작)'], ['입학 1년 전', '학교 2~4곳 압축 · 원서 · 장학금 일정 확인'], ['입학 3~6개월 전', ielts + ' · CAS · 학생비자'], ['입학', '파운데이션 1년 → 본과 MPharm 4년']];
    return '<ol class="timeline">' + steps.map(function (x) { return '<li><b>' + esc(x[0]) + '</b><span>' + esc(x[1]) + '</span></li>'; }).join('') + '</ol>';
  }

  function message(s, picks) {
    return ['[영국 약대 자가진단 결과로 상담 요청]', '· 현재: ' + profileText(s), '· 목표: ' + GOAL[s.goal] + ' / 희망 입학: ' + INTAKE[s.intake] + (s.budget ? ' / 학비 예산: ' + (s.budget / 1e8) + '억 원 이하' : ''),
      '· 관심 학교: ' + (picks.length ? picks.join(', ') : '추천받고 싶어요')].concat(SRC.studygroup ? ['· 광고에서 본 과정명: '] : [],
      ['· 궁금한 점: ', '', '(uksinchon.com 영국 약대 가이드 · 유입: ' + SOURCE + ')']).join('\n');
  }

  var cur = null;
  function drawGroups() {
    var c = cur, key = c.sort, recFn = c.recFn;
    var sorted = function (arr) { return arr.slice().sort(key === 'rec' ? recFn : CMP[key]); };
    var opts = function (r, i, withTop) { return { focus: r.p.slug === c.focus, picked: c.picks.has(r.p.name), sort: key, top: withTop && key !== 'rec' && i < 3 ? i + 1 : 0 }; };
    var grid = function (arr, top) { return '<div class="r-grid">' + sorted(arr).map(function (r, i) { return card(r, opts(r, i, top)); }).join('') + '</div>'; };
    var html = '<p class="r-sort-note">' + esc(SORT_NOTE[key]) + (key !== 'rec' && c.ok.length ? ' 지원 기준 충족 과정 중 이 기준 상위 3곳에 TOP 표시를 했습니다.' : '') + '</p>';
    if (c.ok.length) html += '<h4 class="r-group">지원 기준 충족 <small>' + c.ok.length + '곳</small></h4>' + grid(c.ok, true);
    if (c.chk.length) html += '<h4 class="r-group">조건 확인이 필요한 과정 <small>' + c.chk.length + '곳</small></h4>' + grid(c.chk, !c.ok.length);
    if (c.abroad.length) html += '<h4 class="r-group">졸업 후 인정심사를 거치면 가능한 과정 <small>' + c.abroad.length + '곳</small></h4><p class="r-sort-note">보건복지부 인정 목록에는 아직 없지만, 영국 약사 면허 취득 후 국시원 외국학교 인정심사를 통과하면 한국 약사 예비시험·국가시험에 응시할 수 있습니다. <a href="#recognition">절차 보기</a></p>' + grid(c.abroad, false);
    if (c.no.length) html += '<details class="r-more"' + (c.open.no ? ' open' : '') + ' data-k="no"><summary>현재 조건으로는 어려운 과정 ' + c.no.length + '곳과 이유</summary>' + grid(c.no, false) + '</details>';
    $('#r-groups').innerHTML = html;
    $$('.r-sort button', out).forEach(function (b) { var on = b.getAttribute('data-sort') === key; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  function refreshMsg() {
    var msg = $('#r-msg'); if (!msg || !cur) return;
    var picks = Array.from(cur.picks), q = msg.value.match(/· 궁금한 점: ([^\n]*)/);
    msg.value = message(cur.s, picks).replace('· 궁금한 점: ', '· 궁금한 점: ' + (q ? q[1] : ''));
  }
  out.addEventListener('change', function (ev) {
    if (!cur) return;
    if (ev.target.matches('input[data-pick]')) {
      var n = ev.target.getAttribute('data-pick');
      if (ev.target.checked) cur.picks.add(n); else cur.picks.delete(n);
      $$('input[data-pick]', out).forEach(function (i) { if (i.getAttribute('data-pick') === n) i.checked = ev.target.checked; });
      refreshMsg();
    }
  });
  out.addEventListener('toggle', function (ev) { if (cur && ev.target.matches && ev.target.matches('details.r-more')) cur.open[ev.target.getAttribute('data-k')] = ev.target.open; }, true);
  out.addEventListener('click', function (ev) {
    var b = ev.target.closest('.r-sort button'); if (!b || !cur) return;
    cur.sort = b.getAttribute('data-sort'); drawGroups();
  });

  function render(s, focusSlug) {
    var list = DATA.programs.map(function (p) { return evaluate(p, s); });
    var wantKR = s.goal === 'kr';
    var recFn = function (a, b) { return RANK[b.st] - RANK[a.st] || (a.over - b.over) || (b.p.mohw - a.p.mohw) || a.p.total - b.p.total; };
    var ok = list.filter(function (r) { return r.st === 'ok' && (!wantKR || r.p.mohw); });
    var chk = list.filter(function (r) { return r.st === 'check' && (!wantKR || r.p.mohw); });
    var abroad = wantKR ? list.filter(function (r) { return r.st !== 'no' && !r.p.mohw; }) : [];
    var no = list.filter(function (r) { return r.st === 'no'; });
    var prevSort = cur ? cur.sort : 'rec', prevPicks = cur ? cur.picks : new Set();
    var focusName = (DATA.programs.filter(function (p) { return p.slug === focusSlug; })[0] || {}).name;
    if (focusName && !cur) prevPicks.add(focusName);
    cur = { s: s, focus: focusSlug, recFn: recFn, ok: ok, chk: chk, abroad: abroad, no: no, sort: prevSort, picks: prevPicks, open: {} };
    var html = '<div class="r-summary"><p class="r-profile">' + esc(profileText(s)) + '</p><h3>' +
      (ok.length ? '지원 기준을 충족하는 과정 ' + ok.length + '곳' : '바로 충족하는 과정은 없지만, 확인해 볼 과정이 있습니다') +
      (chk.length ? ' · 조건 확인 ' + chk.length + '곳' : '') + (wantKR ? ' <small>(한국 약사 인정 약대 기준)</small>' : '') + '</h3>' +
      (s.approx ? '<p class="small">5등급제 내신은 9등급제로 근사 환산해 비교했습니다. 학교마다 환산 기준이 달라 상담 시 다시 확인합니다.</p>' : '') + '</div>';
    html += '<div class="r-sort" role="group" aria-label="결과 정렬"><span class="r-sort-label">정렬</span>' + SORTS.map(function (x) { return '<button type="button" data-sort="' + x[0] + '" aria-pressed="false">' + x[1] + '</button>'; }).join('') + '</div>';
    html += '<div id="r-groups"></div>';
    html += '<h4 class="r-group">나의 준비 일정 (' + esc(INTAKE[s.intake]) + ' 입학 기준)</h4>' + roadmap(s, ok.concat(chk));
    html += '<div class="r-send"><h4>이 결과로 신촌점 맞춤 상담 받기</h4><p>관심 학교를 체크하고 궁금한 점을 적어 카카오톡으로 보내 주세요.</p><p>영국유학 전문가가 직접 확인해 추천 학교·비용·일정을 정리한 맞춤 안내를 드립니다.<br><small>아직 아무 정보도 전송되지 않았습니다.</small></p>' +
      '<label class="field">카카오톡으로 보낼 내용 <small>직접 고칠 수 있어요</small><textarea id="r-msg" rows="8"></textarea></label>' +
      '<div class="hero-cta"><button type="button" class="button primary" id="r-copy">1. 내용 복사</button><a class="button secondary" id="r-kakao" href="' + KAKAO + '" target="_blank" rel="noopener noreferrer">2. 카카오톡 열기 ↗</a><a class="button ghost" href="/counsel/">상담 신청서로 접수</a></div>' +
      '<p class="small" id="r-copy-state" role="status"></p></div>';
    out.innerHTML = html; out.hidden = false;
    drawGroups(); refreshMsg();
    var msg = $('#r-msg');
    $('#r-copy').addEventListener('click', function () {
      var state = $('#r-copy-state');
      var done = function () { state.textContent = '복사했어요. 카카오톡 채널 대화창에 붙여넣고 직접 전송해 주세요.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(msg.value).then(done, function () { msg.select(); state.textContent = '자동 복사가 막혀 있어요. 선택된 내용을 길게 눌러 복사해 주세요.'; });
      else { msg.select(); try { document.execCommand('copy'); done(); } catch (e) { state.textContent = '선택된 내용을 복사해 주세요.'; } }
    });
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var s = readForm(), params = new URLSearchParams(location.search);
    if (!stepState()) {
      var msg = s.stage === 'ged' ? '검정고시 평균 점수를 입력해 주세요.' : s.stage === 'g2' ? '고2까지의 내신 평균 등급을 입력해 주세요.' : '내신 평균 등급이나 수능 평균 등급 중 하나는 입력해 주세요.';
      errEl.textContent = msg; errEl.hidden = false;
      var st2 = form.querySelector('.dstep[data-step="2"]'); st2.classList.add('need'); st2.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var first = st2.querySelector('input:not([type=checkbox]):not([type=hidden])'); var vis = Array.prototype.filter.call(st2.querySelectorAll('input[type=number]'), function (x) { return x.offsetParent; })[0]; if (vis) vis.focus({ preventScroll: true });
      return;
    }
    dataReady.then(function () {
      if (!DATA) { out.hidden = false; out.innerHTML = '<p class="notice">자료를 불러오지 못했습니다. 잠시 후 다시 시도하거나 <a href="' + KAKAO + '">카카오톡</a>으로 문의해 주세요.</p>'; return; }
      render(s, params.get('focus'));
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // 주소로 미리 채우기: ?stage=g3&naesin=4&suneung=5&chem=1&bio=1&focus=aston
  (function prefill() {
    var q = new URLSearchParams(location.search), set = false;
    var put = function (name, val) { var el = form.elements[name]; if (!el || val == null || val === '') return; if (el.type === 'checkbox') el.checked = val === '1'; else el.value = val; set = true; };
    var st = q.get('stage'); if (st && STAGE[st]) { var r = form.querySelector('input[name=stage][value=' + st + ']'); if (r) { r.checked = true; set = true; } }
    ['naesin', 'raw', 'raw_chem', 'raw_bio', 'raw_math', 'suneung', 'ged', 'scale', 'ielts', 'goal', 'intake', 'budget', 'chem', 'bio'].forEach(function (k) { if (/^[\w.\-]{1,12}$/.test(q.get(k) || '')) put(k, q.get(k)); });
    if (q.get('raw') || q.get('raw_chem') || q.get('focus') === 'ucl' || q.get('focus') === 'kcl') { if (form.elements.ucl) form.elements.ucl.checked = true; }
    var iq = q.get('ielts'); if (iq && form.elements.ielts_has) { var yes = form.querySelector('input[name=ielts_has][value=yes]'); if (yes) yes.checked = true; }
    toggleFields(); syncUcl(); stepState();
    if (set && (q.get('naesin') || q.get('suneung') || q.get('ged'))) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
  })();
})();
