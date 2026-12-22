/* 영국 약대 찾기 (/uk-pharmacy/finder/)
   - 판정은 /assets/uk-pharmacy-engine.js (가이드 페이지와 같은 기준)
   - 입력한 성적은 이 기기 안에서만 계산하고 어디에도 저장·전송하지 않는다.
   - Meta 픽셀에는 "카카오 상담 버튼 클릭"(Contact)만 매개변수 없이 보낸다. */
(function () {
  'use strict';
  var E = window.UKPEngine;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  var ORDER = ['intro', 'stage', 'grade', 'subj', 'goal', 'mixing', 'result'];
  var STEP = { stage: 1, grade: 2, subj: 3, goal: 4 };
  var STAGE = { g3: '고3·졸업생', g2: '고2 수료 예정', ged: '검정고시' };
  var GOAL = { kr: '한국 약사 면허까지', uk: '영국 등 해외 약사', any: '아직 미정' };
  var st = { stage: null, scale: '9', naesinOn: true, g: 4.0, snOn: false, sn: 5.0, ged: 85, gsciOn: false, gsci: 85, gmathOn: false, gmath: 85, chem: false, bio: false, none: false, goal: null, budget: null };
  var DATA = null, FX = 1800, current = 'intro';

  var dataReady = fetch('/uk-pharmacy/data.json', { credentials: 'same-origin' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { DATA = d; FX = d.fx || FX; }).catch(function () { DATA = null; });

  /* ---------- 유입 경로 (가이드 페이지와 같은 저장 키) ---------- */
  var SRC = (function () {
    var saved = null; try { saved = JSON.parse(sessionStorage.getItem('ukp_src') || 'null'); } catch (e) { }
    var utm = {}; try { var q = new URLSearchParams(location.search); ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach(function (k) { var v = q.get(k); if (v && /^[\w.\-]{1,80}$/.test(v)) utm[k] = v; }); } catch (e) { }
    if (!utm.utm_source && saved && saved.label) return saved;
    var label = '';
    if (utm.utm_source) { var x = [utm.utm_medium, utm.utm_campaign, utm.utm_content].filter(Boolean); label = utm.utm_source + (x.length ? ' (' + x.join(' · ') + ')' : ''); }
    else { try { if (document.referrer) { var h = new URL(document.referrer).hostname; if (h !== location.hostname) label = h; } } catch (e) { } }
    var src = { label: label || '직접 방문', ad: !!utm.utm_source, studygroup: /^study_?group$/i.test(utm.utm_source || '') };
    try { sessionStorage.setItem('ukp_src', JSON.stringify(src)); } catch (e) { }
    return src;
  })();

  /* ---------- 화면 전환 ---------- */
  function show(name, back) {
    current = name;
    $$('.rx-screen').forEach(function (s) { var on = s.dataset.screen === name; s.classList.toggle('is-on', on); s.classList.toggle('back', on && !!back); });
    var step = STEP[name];
    $('#rx-progress').hidden = !step;
    $$('#rx-progress i').forEach(function (i, n) { i.classList.toggle('done', !!step && n < step); });
    $('#rx-back').hidden = !(step || name === 'result');
    $('#rx-dock').hidden = name !== 'result';
    if (name === 'grade') setupGrade();
    pad();
    window.scrollTo(0, 0);
    var h = $('.rx-screen.is-on h1, .rx-screen.is-on h2'); if (h && name !== 'intro') { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }
  function go(name) { history.pushState({ rx: name }, ''); show(name); }
  history.replaceState({ rx: 'intro' }, '');
  window.addEventListener('popstate', function (ev) {
    var name = ev.state && ev.state.rx;
    if (!name || ORDER.indexOf(name) < 0) name = 'intro';
    if (name === 'mixing') { history.back(); return; }
    if (name === 'result' && !lastResult) name = 'goal';
    show(name, true);
  });
  $('#rx-back').addEventListener('click', function () { history.back(); });
  $('#rx-start').addEventListener('click', function () { go('stage'); });

  /* ---------- 객관식: 고르면 자동으로 다음 ---------- */
  var NEXT = { stage: 'grade', goal: 'mixing' };
  $$('.rx-opt[data-q]').forEach(function (b) {
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', function () {
      var q = b.dataset.q, v = b.dataset.v;
      st[q] = q === 'budget' ? (v ? +v : null) : v;
      $$('.rx-opt[data-q="' + q + '"]').forEach(function (o) { var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      pad();
      setTimeout(function () { if (NEXT[q] === 'mixing') mix(); else go(NEXT[q]); }, 260);
    });
  });

  /* ---------- 성적 다이얼 ---------- */
  var fmt = function (kind, v) { return kind === 'ged' || kind === 'gsci' || kind === 'gmath' ? String(Math.round(v)) : v.toFixed(1); };
  function dialSet(kind, v) {
    var input = $('#in-' + kind), min = +input.min, max = +input.max;
    v = Math.min(max, Math.max(min, Math.round(v * 10) / 10));
    input.value = v; $('#out-' + kind).textContent = fmt(kind, v);
    if (kind === 'naesin') st.g = v; else if (kind === 'suneung') st.sn = v; else if (kind === 'gsci') st.gsci = v; else if (kind === 'gmath') st.gmath = v; else st.ged = v;
    $('#grade-error').hidden = true;
  }
  $$('.rx-dial').forEach(function (d) {
    var kind = d.dataset.kind;
    $('#in-' + kind).addEventListener('input', function (e) { dialSet(kind, +e.target.value); });
    $$('.rx-pm', d).forEach(function (b) { b.addEventListener('click', function () { dialSet(kind, +$('#in-' + kind).value + (+b.dataset.step)); }); });
  });
  $$('#dial-naesin .rx-seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      st.scale = b.dataset.scale;
      $$('#dial-naesin .rx-seg button').forEach(function (o) { var on = o === b; o.classList.toggle('on', on); o.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      var input = $('#in-naesin'); input.max = st.scale; $('#dial-naesin .rx-scale span:last-child').textContent = st.scale;
      dialSet('naesin', Math.min(+input.value, +st.scale));
    });
  });
  $('#no-naesin').addEventListener('change', function (e) { st.naesinOn = !e.target.checked; $('#dial-naesin').classList.toggle('is-off', !st.naesinOn); $('#grade-error').hidden = true; });
  $('#has-suneung').addEventListener('change', function (e) {
    st.snOn = e.target.checked; $('#suneung-on').hidden = !st.snOn; $('#suneung-off').hidden = st.snOn; $('#grade-error').hidden = true;
  });
  function setupGrade() {
    var g3 = st.stage === 'g3', g2 = st.stage === 'g2', ged = st.stage === 'ged';
    $('#dial-naesin').hidden = ged; $('#dial-suneung').hidden = !g3; $('#dial-ged').hidden = !ged;
    $('#no-naesin').closest('.rx-skip').hidden = !g3;
    if (!g3) { st.naesinOn = true; $('#no-naesin').checked = false; $('#dial-naesin').classList.remove('is-off'); }
    $('#dial-naesin .rx-dial-head > label').textContent = g2 ? '고2까지 내신 평균 등급' : '내신 평균 등급';
    $('#q2-help').textContent = ged ? '여러 과목 평균 점수예요.' : g2 ? '고1~고2 전체 평균이에요. 대략적인 값이어도 괜찮아요.' : '내신과 수능 중 하나만 넣어도 돼요. 대략적인 평균이어도 괜찮아요.';
  }
  $('[data-next="subj"]').addEventListener('click', function () {
    if (st.stage === 'g3' && !st.naesinOn && !st.snOn) { var e = $('#grade-error'); e.textContent = '내신이나 수능 중 하나는 넣어 주세요.'; e.hidden = false; return; }
    setupSubj(); go('subj');
  });
  ['gsci', 'gmath'].forEach(function (k) {
    $('#has-' + k).addEventListener('change', function (e) { st[k + 'On'] = e.target.checked; $('#' + k + '-on').hidden = !e.target.checked; });
  });
  function setupSubj() {
    var ged = st.stage === 'ged';
    $('#subj-school').hidden = ged; $('#subj-ged').hidden = !ged;
    $('#q3-help').textContent = ged ? 'UCL·KCL·맨체스터 등 일부 학교는 평균과 별도로 과학·수학 점수 기준이 있어요. 알고 있다면 넣어 주세요.' : '이수 예정인 과목도 포함해서 골라 주세요. 약대는 화학이 핵심이에요.';
    syncSubj();
  }

  /* ---------- 과목 ---------- */
  var subjNext = $('[data-next="goal"]');
  function syncSubj() {
    $$('.rx-opt[data-subj]').forEach(function (b) { var on = !!st[b.dataset.subj]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    subjNext.disabled = st.stage !== 'ged' && !(st.chem || st.bio || st.none);
  }
  $$('.rx-opt[data-subj]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.subj;
      if (k === 'none') { st.none = !st.none; if (st.none) { st.chem = false; st.bio = false; } }
      else { st[k] = !st[k]; if (st[k]) st.none = false; }
      syncSubj();
    });
  });
  syncSubj();
  subjNext.addEventListener('click', function () { if (!subjNext.disabled) go('goal'); });

  /* ---------- PC: 왼쪽 처방전 실시간 채우기 ---------- */
  var d0 = new Date(); $('#pad-date').textContent = d0.getFullYear() + '.' + (d0.getMonth() + 1) + '.' + d0.getDate();
  function pad() {
    var idx = STEP[current] || 0, done = function (k) { return STEP[k] < idx || current === 'mixing' || current === 'result'; };
    var val = {
      stage: st.stage ? STAGE[st.stage] : '',
      grade: done('grade') ? (function () { var s = profile(), a = []; if (s.g5 != null) a.push('내신 ' + s.g5.toFixed(1) + (s.scale === '5' ? '(5등급제)' : '')); if (s.sn != null) a.push('수능 ' + s.sn.toFixed(1)); if (s.ged != null) a.push('검정고시 ' + s.ged + '점'); return a.join(' · '); })() : '',
      subj: done('subj') ? (st.stage === 'ged' ? ['검정고시 과학', st.gsciOn && '과학 ' + st.gsci + '점', st.gmathOn && '수학 ' + st.gmath + '점'].filter(Boolean).join(' · ') : ([st.chem && '화학', st.bio && '생명과학'].filter(Boolean).join(' · ') || '아직 없음')) : '',
      goal: st.goal ? GOAL[st.goal] : ''
    };
    $$('.rx-pad-list li').forEach(function (li) {
      var k = li.dataset.pad, v = val[k];
      li.classList.toggle('now', STEP[k] === idx); li.classList.toggle('filled', !!v);
      var b = $('b', li); if (b.textContent !== (v || '—')) { b.textContent = v || '—'; if (v) { li.classList.remove('pop'); void li.offsetWidth; li.classList.add('pop'); } }
    });
    var r = $('#pad-result'), pc = $('.rx-kakao-pc');
    if (current === 'result' && lastResult) {
      r.innerHTML = '<span>처방 결과</span><b>' + lastResult.ok.length + '곳</b> 지원 기준 충족' + (lastResult.chk.length ? '<br><small>조건 확인 ' + lastResult.chk.length + '곳' + (lastResult.abroad.length ? ' · 인정심사 경로 ' + lastResult.abroad.length + '곳' : '') + '</small>' : '');
      r.hidden = false; pc.hidden = false; $('.rx-cta-pc').hidden = false;
    } else { r.hidden = true; pc.hidden = true; $('.rx-cta-pc').hidden = true; }
  }

  /* ---------- 조제 중 → 결과 ---------- */
  var lastResult = null;
  function profile() {
    var ged = st.stage === 'ged';
    var s = { stage: st.stage, scale: st.scale, intake: '2027-09', goal: st.goal, budget: st.budget, chem: ged || st.chem, bio: ged || st.bio, gedSci: ged && st.gsciOn ? st.gsci : null, gedMath: ged && st.gmathOn ? st.gmath : null, ielts: null, raw: null, ucl: false, rawChem: null, rawBio: null, rawMath: null, rawLast: null };
    var useN = st.stage !== 'ged' && st.naesinOn;
    s.g5 = useN ? st.g : null; s.approx = useN && st.scale === '5'; s.g = useN ? (s.approx ? E.g5to9(st.g) : st.g) : null;
    s.sn = st.stage === 'g3' && st.snOn ? st.sn : null; s.ged = st.stage === 'ged' ? st.ged : null;
    return s;
  }
  function profileText(s) {
    var a = [STAGE[s.stage]];
    if (s.g5 != null) a.push('내신 ' + s.g5.toFixed(1) + '등급(' + s.scale + '등급제)');
    if (s.sn != null) a.push('수능 ' + s.sn.toFixed(1) + '등급');
    if (s.ged != null) a.push('검정고시 ' + s.ged + '점' + (s.gedSci != null ? ' · 과학 ' + s.gedSci + '점' : '') + (s.gedMath != null ? ' · 수학 ' + s.gedMath + '점' : ''));
    if (s.stage !== 'ged') a.push('화학\u00a0' + (s.chem ? 'O' : 'X') + ' · 생명과학\u00a0' + (s.bio ? 'O' : 'X'));
    return a.join(' · ');
  }
  function mix() {
    go('mixing');
    var lis = $$('.rx-checks li'); lis.forEach(function (l) { l.classList.remove('done'); });
    lis.forEach(function (l, i) { setTimeout(function () { l.classList.add('done'); }, 380 + i * 420); });
    var wait = new Promise(function (r) { setTimeout(r, 1750); });
    Promise.all([dataReady, wait]).then(function () {
      if (current !== 'mixing') return;
      render();
      history.replaceState({ rx: 'result' }, ''); show('result');
      countUp();
    });
  }

  var won = function (g) { return (g * FX / 1e8).toFixed(1) + '억'; };
  var man = function (g) { return Math.round(g * FX / 1e4).toLocaleString() + '만 원'; };
  function recFn(a, b) { return E.RANK[b.st] - E.RANK[a.st] || (a.over - b.over) || (b.p.mohw - a.p.mohw) || a.p.total - b.p.total; }
  function firstWhy(r, want) { var x = r.reasons.filter(function (z) { return z.st === want; })[0] || r.reasons[0]; return x ? x.msg : ''; }
  var picks = [];
  function card(r, kind, i, wantKR, pick) {
    var p = r.p, main, extra = [];
    if (p.mohw) main = '<span class="rx-tag kr">복지부 인정 목록</span>';
    else main = wantKR ? '<span class="rx-tag review">개별 인정심사 후 가능</span>' : '<span class="rx-tag">영국 약사 경로</span>';
    if (p.ph_avg != null) extra.push('<span class="rx-tag">영국 약대 평균 ' + Math.round(p.ph_avg) + '위</span>');
    if (p.qs != null && p.qs <= 300) extra.push('<span class="rx-tag">QS ' + p.qs + (p.qs_plus ? '+' : '') + '위</span>');
    if (p.gphc === 'provisional') extra.push('<span class="rx-tag">신설 약대</span>');
    var why = kind === 'ok' ? firstWhy(r, 'ok') : firstWhy(r, 'check');
    var on = picks.indexOf(p.slug) >= 0;
    return '<article class="rx-card ' + kind + (pick ? ' top' : '') + '" data-slug="' + esc(p.slug) + '" data-name="' + esc(p.name) + '" style="animation-delay:' + (0.08 * i + 0.2).toFixed(2) + 's">' +
      (pick ? '<span class="rx-pick">' + pick + '</span>' : '') +
      '<div class="rx-card-top"><h3>' + esc(p.uni_ko || p.name) + '</h3>' +
      '<div class="rx-fee">' + (p.fdn ? '<b>약 ' + man(p.fdn) + '</b><small>파운데이션 1년</small>' : '<b>상담 확인</b><small>파운데이션 학비</small>') +
      '<span class="rx-fee5">5년 총액 약 ' + won(p.total) + '</span></div></div>' +
      '<div class="rx-tags">' + main + '</div>' + (why ? '<p class="rx-why">' + esc(why) + '</p>' : '') +
      '<div class="rx-act"><button type="button" class="rx-heart" aria-pressed="' + on + '"><span aria-hidden="true">' + (on ? '♥' : '♡') + '</span> 관심 학교</button>' +
      '<button type="button" class="rx-open" aria-expanded="false">자세히 <span aria-hidden="true">▾</span></button></div>' +
      '<div class="rx-detail" hidden><p>' + esc(p.city) + ' · ' + esc(p.provider) + '</p>' + (extra.length ? '<div class="rx-tags">' + extra.join('') + '</div>' : '') +
      '<p>5년 학비 총액(파운데이션 1년 + 약대 4년) 약 ' + won(p.total) + '</p>' +
      '<a href="/uk-pharmacy/' + esc(p.slug) + '/" target="_blank" rel="noopener">이 학교 입학 기준·학비 자세히 보기 →</a></div></article>';
  }
  function cards(list, kind, wantKR, start) { return list.map(function (r, i) { return card(r, kind, (start || 0) + i, wantKR); }).join(''); }
  // TOP 3: 학비 부담이 가장 적은 곳 · 약대 순위가 가장 높은 곳 · 둘의 균형
  function top3(list) {
    if (list.length <= 3) return list.map(function (r) { return { r: r, why: '' }; });
    var byFee = list.slice().sort(function (a, b) { return a.p.total - b.p.total; });
    var ranked = list.filter(function (r) { return r.p.ph_avg != null; }).sort(function (a, b) { return a.p.ph_avg - b.p.ph_avg; });
    var out = [], used = {};
    var add = function (r, why) { if (r && !used[r.p.slug]) { used[r.p.slug] = 1; out.push({ r: r, why: why }); } };
    add(byFee[0], '학비 부담 가장 적음');
    add(ranked.filter(function (r) { return !used[r.p.slug]; })[0], '약대 순위 가장 높음');
    var score = function (r) { var a = byFee.indexOf(r), b = ranked.indexOf(r); return a + (b < 0 ? list.length : b); };
    add(list.filter(function (r) { return !used[r.p.slug]; }).sort(function (a, b) { return score(a) - score(b); })[0], '학비·순위 균형');
    return out;
  }
  function render() {
    var out = $('#rx-result');
    if (!DATA || !E) {
      out.innerHTML = '<div class="rx-empty"><b>자료를 불러오지 못했어요.</b><br>잠시 후 다시 시도하거나 아래 카카오톡 버튼으로 바로 문의해 주세요.</div>';
      lastResult = { s: profile(), ok: [], chk: [], abroad: [] }; return;
    }
    var s = profile(), wantKR = s.goal === 'kr';
    var list = DATA.programs.map(function (p) { return E.evaluate(p, s, FX); }).sort(recFn);
    var ok = list.filter(function (r) { return r.st === 'ok' && (!wantKR || r.p.mohw); });
    var chk = list.filter(function (r) { return r.st === 'check' && (!wantKR || r.p.mohw); });
    var abroad = wantKR ? list.filter(function (r) { return r.st !== 'no' && !r.p.mohw; }) : [];
    lastResult = { s: s, ok: ok, chk: chk, abroad: abroad };
    picks = []; updateCta();
    var d = new Date(), today = d.getFullYear() + '.' + (d.getMonth() + 1) + '.' + d.getDate();
    var lead = ok.length ? ok : chk;
    var html = '<div class="rx-ticket"><div class="rx-ticket-head"><span class="rx-ticket-title"><b>Rx</b> 처방 결과</span><span>' + today + '</span></div>' +
      '<p class="rx-profile">' + esc(profileText(s)) + ' · ' + esc(GOAL[s.goal]) + '</p>';
    if (ok.length) {
      html += '<div class="rx-count"><strong data-to="' + ok.length + '">0</strong><span>곳에 지금 성적으로<br>지원할 수 있어요</span></div>' +
        '<h2 id="result-title" class="rx-sub">' + (wantKR ? '한국 약사 면허 경로 기준' : '영국 약대 파운데이션 ' + DATA.programs.length + '곳 기준') + ' · 마음에 드는 학교에 <b>♡</b>를 눌러 보세요.</h2>';
    } else if (chk.length || abroad.length) {
      html += '<div class="rx-count"><strong data-to="' + (chk.length || abroad.length) + '">0</strong><span>곳은 조건을 확인하면<br>도전해 볼 수 있어요</span></div>' +
        '<h2 id="result-title" class="rx-sub">바로 충족하는 곳은 없지만 길이 닫힌 건 아니에요. 조건은 상담에서 함께 확인해요.</h2>';
    } else {
      html += '<h2 id="result-title" class="rx-sub" style="font-size:18px;color:var(--deep);font-weight:800;margin-top:14px">지금 입력한 기준으로는 바로 지원 가능한 곳이 없어요.</h2>' +
        '<p class="rx-sub">' + (!(s.chem || s.bio) ? '영국 약대는 대부분 <b>화학</b> 이수를 요구해요. 남은 학기에 이수 계획이 있다면 다시 확인해 보세요. ' : '') + '성적 향상, 다른 입학 시기, 인접 학과 경로 등 상담에서 다른 길을 같이 찾아볼 수 있어요.</p>';
    }
    if (s.approx) html += '<p class="rx-note">5등급제 내신은 9등급제로 근사 환산해 비교했어요. 학교마다 환산 기준이 달라 상담에서 다시 확인해요.</p>';
    html += '</div>';
    if (lead.length) {
      var kind = ok.length ? 'ok' : 'check', t = top3(lead), tops = {};
      t.forEach(function (x) { tops[x.r.p.slug] = 1; });
      var rest = lead.filter(function (r) { return !tops[r.p.slug]; });
      html += '<div class="rx-group-head"><h3 class="rx-group"><i></i>' + (lead.length > 3 ? '내 처방 TOP 3' : '지원 가능한 학교') + '</h3>' +
        '<button type="button" class="rx-total-toggle" aria-pressed="false">5년 총액 보기</button></div>' +
        '<div class="rx-cards">' + t.map(function (x, i) { return card(x.r, kind, i, wantKR, x.why); }).join('') + '</div>';
      if (rest.length) html += '<div class="rx-cards" hidden>' + cards(rest, kind, wantKR) + '</div><button type="button" class="rx-more">나머지 ' + rest.length + '곳 더 보기</button>';
    }
    var wider = (ok.length ? chk : []).length + abroad.length;
    if (wider) {
      html += '<details class="rx-wider"><summary>더 넓게 보기 <small>' + [ok.length && chk.length ? '조건 확인 ' + chk.length + '곳' : '', abroad.length ? '인정심사 경로 ' + abroad.length + '곳' : ''].filter(Boolean).join(' · ') + '</small></summary>';
      if (ok.length && chk.length) html += '<h3 class="rx-group chk"><i></i>조건 확인이 필요한 곳 <small>' + chk.length + '곳</small></h3><div class="rx-cards">' + cards(chk, 'check', wantKR) + '</div>';
      if (abroad.length) html += '<h3 class="rx-group abroad"><i></i>졸업 후 인정심사를 거치면 한국 약사 도전 가능 <small>' + abroad.length + '곳</small></h3><div class="rx-cards">' + cards(abroad, 'abroad', wantKR) + '</div>';
      html += '</details>';
    }
    html += '<div class="rx-links"><a href="/uk-pharmacy/#compare" target="_blank" rel="noopener">19곳 전체 비교표 보기 <span>→</span></a><a href="/uk-pharmacy/#license" target="_blank" rel="noopener">한국 약사 면허 받는 과정 <span>→</span></a><button type="button" id="rx-again">처음부터 다시 하기 <span>↺</span></button></div>' +
      '<p class="rx-disclaimer">지원 기준 충족은 합격을 뜻하지 않아요. 파운데이션 입학 인터뷰·시험, 영어 성적(대부분 IELTS 5.5~6.0), 정원과 일정에 따라 결과가 달라질 수 있어요. 학비는 1파운드=' + FX.toLocaleString() + '원으로 계산한 파운데이션 1년 학비이고, 5년 총액은 파운데이션 1년+약대 4년 학비 합계예요(장학금·생활비 제외). 자료 기준일 ' + esc(DATA.updated) + ' · 영국유학센터 신촌점</p>';
    out.innerHTML = html;
    $$('.rx-more', out).forEach(function (b) { b.addEventListener('click', function () { b.previousElementSibling.hidden = false; b.remove(); }); });
    var tg = $('.rx-total-toggle', out);
    if (tg) tg.addEventListener('click', function () { var on = out.classList.toggle('show5'); tg.setAttribute('aria-pressed', on ? 'true' : 'false'); tg.textContent = on ? '5년 총액 숨기기' : '5년 총액 보기'; });
    out.addEventListener('click', function (ev) {
      var h = ev.target.closest('.rx-heart'), o = ev.target.closest('.rx-open');
      if (h) {
        var c = h.closest('.rx-card'), slug = c.dataset.slug, k = picks.indexOf(slug);
        if (k >= 0) picks.splice(k, 1); else picks.push(slug);
        var on = k < 0;
        $$('.rx-card[data-slug="' + slug + '"] .rx-heart', out).forEach(function (x) { x.setAttribute('aria-pressed', on); x.firstChild.textContent = on ? '♥' : '♡'; });
        updateCta(true);
      } else if (o) {
        var dd = o.closest('.rx-card').querySelector('.rx-detail'), open = dd.hidden;
        dd.hidden = !open; o.setAttribute('aria-expanded', open); o.lastChild.textContent = open ? '▴' : '▾';
      }
    });
    $('#rx-again').addEventListener('click', function () { location.replace(location.pathname + location.search); });
  }
  function updateCta(bump) {
    var n = picks.length;
    $$('.rx-kakao').forEach(function (a) {
      $('b', a).textContent = n ? '관심 ' + n + '곳 맞춤 상담받기' : '결과 보내고 무료 상담받기';
      if (bump) { a.classList.remove('bump'); void a.offsetWidth; a.classList.add('bump'); }
    });
  }
  function countUp() {
    var el = $('.rx-count strong'); if (!el) return;
    var to = +el.dataset.to, t0 = null, dur = 900;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to; return; }
    function f(t) { if (!t0) t0 = t; var k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }
    setTimeout(function () { requestAnimationFrame(f); }, 450);
  }

  /* ---------- 카카오 상담: 결과 복사 + 픽셀 Contact ---------- */
  function message() {
    var r = lastResult || { s: profile(), ok: [], chk: [], abroad: [] }, s = r.s;
    var names = function (arr) { return arr.length ? arr.slice(0, 6).map(function (x) { return x.p.name; }).join(', ') + (arr.length > 6 ? ' 외 ' + (arr.length - 6) + '곳' : '') : '없음'; };
    var lines = ['[영국 약대 찾기 결과로 상담 요청]', '· 현재: ' + profileText(s), '· 목표: ' + GOAL[s.goal] + (s.budget ? ' / 학비 예산: ' + (s.budget / 1e8) + '억 원 이하' : ''),
      '· 지원 기준 충족: ' + names(r.ok), '· 조건 확인: ' + names(r.chk)];
    if (picks.length) {
      var all = r.ok.concat(r.chk, r.abroad), nm = {};
      all.forEach(function (x) { nm[x.p.slug] = x.p.name; });
      lines.splice(1, 0, '· 관심 학교: ' + picks.map(function (k) { return nm[k] || k; }).join(', '));
    }
    if (r.abroad.length) lines.push('· 인정심사 경로: ' + names(r.abroad));
    if (SRC.studygroup) lines.push('· 광고에서 본 과정명: ');
    lines.push('· 연락처(선택): ', '· 궁금한 점: ', '', '(uksinchon.com 약대 찾기 · 유입: ' + SRC.label + ')');
    return lines.join('\n');
  }
  var toastTimer;
  function toast(t) { var el = $('#rx-toast'); el.textContent = t; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, 5200); }
  $$('.rx-kakao').forEach(function (btn) { btn.addEventListener('click', onKakao); });
  function onKakao() {
    var text = message();
    var ok = function () { toast('결과를 복사했어요. 카카오톡 채널 대화창에 붙여넣어 보내 주세요.'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { fallbackCopy(text) ? ok() : toast('카카오톡에서 "약대 찾기 결과 상담"이라고 남겨 주세요.'); });
      else fallbackCopy(text) ? ok() : toast('카카오톡에서 "약대 찾기 결과 상담"이라고 남겨 주세요.');
    } catch (e) { }
    if (typeof window.ukMetaTrack === 'function') window.ukMetaTrack('Contact');
  }
  function fallbackCopy(text) {
    var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    var done = false; try { done = document.execCommand('copy'); } catch (e) { } ta.remove(); return done;
  }
})();
