#!/usr/bin/env python3
"""신촌점 약대 정리 엑셀 → data/uk-pharmacy/programs.json (공개 페이지 표시용 문구).

사용법:  python3 scripts/uk_pharmacy/import_xlsx.py <엑셀 경로>
- 판정 규칙(rules.json)은 손으로 관리하고, 여기서는 표시 문구만 가져온다.
- 공식 공지 전 '담당자 사전 안내' 문구는 공개 데이터에서 뺀다.
- 엑셀 원본 파일은 저장소에 넣지 않는다.
"""
import json, re, sys
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parents[2]
RULES = json.loads((ROOT / 'data/uk-pharmacy/rules.json').read_text(encoding='utf-8'))

FIELDS = {
    '대학/약대 역사, 연도': 'history', '대학/약대랭킹 QS27': 'qs', '약대랭킹 영국 내': 'uk_rank',
    '도시, 환경': 'city_text', '강점': 'strength_short', '과정명': None,  # 과정명은 두 번 나온다(파운데이션/본과)
    '개강월': 'intakes_text', '영어 성적': 'fdn_english', '학력(고2) 이수시': 'req_g2', '학력(고3) 이수시': 'req_g3',
    '수능 요건 검정고시 요건': 'req_sn_ged', '필수과목': 'req_subjects', '인터뷰': None, '연령. 정원제한': 'age',
    '필수모듈': 'fdn_core', '선택모듈': 'fdn_options', '인증': 'accreditation', '학업성적': 'prog_academic',
    '영어성적': 'prog_english', '추가서류': 'prog_docs', '파운데이션 학비': 'fdn_fee_text',
    '파운데이션장학금': 'fdn_scholarship', '본과학비(1학년) 2027년 기준': 'mpharm_fee_text',
    '학비인상, 장학금정보': 'scholarship_info', '본과장학금(1회)': 'mpharm_sch_once', '본과장학금(매년)': 'mpharm_sch_yearly',
    '총액(전)': 'total_text', '총액(장학금)': 'total_sch_text', '주당비용': 'accom_text', '위치': 'accom_location',
    '런던 대비': 'living_vs_london', '시작시기': 'placement_start', '특징': 'placement', '시험합격률': 'pass_rate',
    '취업': 'careers', '주요 강점': 'key_strengths', '추천대상': 'recommended_for',
}
TWICE = {'과정명': ('fdn_name', 'mpharm_name'), '인터뷰': ('fdn_interview_text', 'prog_interview')}

# 오탈자·표현 정리 (공개 문구)
FIXES = [('영략', '역량'), ('장원 15명', '정원 15명'), ('평군', '평균'), ('Biilogy', 'Biology'), ('Etended', 'Extended'),
         ('Soicety', 'Society'), ('acdemic', 'academic'), ('세부 영역 가 65%', '세부 영역 각 65%'), ('internactive', 'Interactive'),
         ('두번재', '두 번째'), ('왕립 석사 교수보유', '왕립 석좌교수(Regius Professor) 보유'), ('왕립 석좌 교수보유', '왕립 석좌교수(Regius Professor) 보유'),
         ('벨파스트의 생활을 견딜수있는학생', '북아일랜드 벨파스트 생활에 잘 맞는 학생'), ('파데', '파운데이션'),
         ('- 아래 과목이 맞는지 확인', ''), ('￡', '£'), ('수학 70% 60% 또는', '수학 60% 또는'), ('Mpharm', 'MPharm')]
HIDE_LINE = re.compile(r'사전 안내|담당자에게|담당자 요청|공식 공지 후')


def norm(s):
    return re.sub(r'\s+', ' ', str(s)).strip()


def clean(v):
    if v is None:
        return ''
    if isinstance(v, (int, float)):
        return '' if v == 0 else f'£{int(v):,}' if v >= 100 else str(v)
    s = str(v).replace('\r', '').replace('\t', ' ')
    for a, b in FIXES:
        s = s.replace(a, b)
    lines = [l.strip(' ·') for l in s.split('\n')]
    lines = [l for l in lines if l and not HIDE_LINE.search(l)]
    return '\n'.join(lines).strip()


def main(path):
    ws = openpyxl.load_workbook(path, data_only=True).active
    rows = list(ws.iter_rows(values_only=True))
    header = [norm(c) if c else '' for c in rows[2]]
    cols = {name: i for i, name in enumerate(header) if name}
    seen = {}
    data = {p['slug']: {} for p in RULES['programs']}
    for r in rows[3:]:
        label = norm(r[1]) if r[1] else ''
        if not label:
            continue
        if label in TWICE:
            n = seen.get(label, 0); seen[label] = n + 1
            key = TWICE[label][min(n, 1)]
        else:
            key = FIELDS.get(label)
        if not key:
            continue
        for p in RULES['programs']:
            data[p['slug']][key] = clean(r[cols[p['col']]])
    # 열 밀림 보정: KICL 경로는 버밍엄대 학위이므로 대학 정보는 UBP-FP 열을 쓴다
    for p in RULES['programs']:
        if p.get('borrow_from'):
            src = next(q for q in RULES['programs'] if q['col'] == p['borrow_from'])
            for k in ('history', 'qs', 'uk_rank', 'strength_short'):
                data[p['slug']][k] = data[src['slug']][k]
    data['cardiff']['accreditation'] = 'GPhC 인증 · 보건복지부 인정'
    data['birmingham-kicl']['city_text'] = '버밍엄 (파운데이션은 런던 KICL)'
    out = ROOT / 'data/uk-pharmacy/programs.json'
    out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf-8')
    print('wrote', out, len(data), 'programs')


if __name__ == '__main__':
    main(sys.argv[1])
