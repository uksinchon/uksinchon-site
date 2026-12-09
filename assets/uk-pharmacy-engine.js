/* 영국 약대 지원 기준 판정 엔진 — 가이드(/uk-pharmacy/)와 약대 찾기(/uk-pharmacy/finder/)가 함께 쓴다. */
(function () {
  'use strict';
  var FX = 1800;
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
    if (s.stage === 'ged') return null; // 검정고시 '과학' 응시 = 화학·생명과학 이수로 간주
    var need = s.stage === 'g2' && p.subj_g2 ? p.subj_g2 : p.subj, miss = [];
    need.forEach(function (t) {
      if ((t === 'chem' || t === 'chem_plus') && !s.chem) miss.push(SUBJ[t]);
      if (t === 'chem_or_bio' && !(s.chem || s.bio)) miss.push(SUBJ[t]);
      if (t === 'chem_and_bio' && !(s.chem && s.bio)) miss.push(SUBJ[t]);
    });
    return miss.length ? { st: 'no', msg: miss.join(', ') + ' 이수 필요' } : null;
  }
  // 검정고시 과목별 점수 기준(학교에 따라 과학·수학 점수를 따로 봄)
  function gedSubjCheck(rule, s) {
    var KO = { sci: '과학', math: '수학' }, have = { sci: s.gedSci, math: s.gedMath }, fails = [], unknown = [];
    Object.keys(rule).forEach(function (k) {
      var t = KO[k] + ' ' + rule[k] + '점';
      if (have[k] == null) unknown.push(t); else if (have[k] < rule[k]) fails.push(t);
    });
    var all = Object.keys(rule).map(function (k) { return KO[k] + ' ' + rule[k] + '점'; }).join('·');
    if (fails.length) return { st: 'no', msg: '검정고시 ' + fails.join('·') + ' 이상 필요' };
    if (unknown.length) return { st: 'check', msg: '검정고시 ' + unknown.join('·') + ' 이상도 필요 — 과목 점수를 넣으면 확인돼요' };
    return { st: 'ok', msg: '검정고시 ' + all + ' 이상 충족' };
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
    if (s.stage === 'ged' && p.ged_subj && st !== 'no') {
      var gs = gedSubjCheck(p.ged_subj, s); reasons.push(gs);
      if (gs.st === 'no') st = 'no'; else if (gs.st === 'check' && st === 'ok') st = 'check';
    }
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
    var over = !!(s.budget && p.total * FX > s.budget);
    return { p: p, st: st, reasons: reasons, notes: notes, over: over };
  }
  window.UKPEngine = {
    g5to9: g5to9, gtxt: gtxt, RANK: RANK, SUBJ: SUBJ,
    evaluate: function (p, s, fx) { FX = fx || 1800; return evaluate(p, s); }
  };
})();
