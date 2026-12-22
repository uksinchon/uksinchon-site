#!/usr/bin/env python3
"""영국 약대 허브(/uk-pharmacy/)와 대학별 상세 페이지를 생성한다.

입력: data/uk-pharmacy/rules.json (판정 규칙·숫자), data/uk-pharmacy/programs.json (엑셀 표시 문구)
출력: uk-pharmacy/index.html, uk-pharmacy/<slug>/index.html, uk-pharmacy/data.json
사용법: python3 scripts/uk_pharmacy/build.py
"""
import json, re
from html import escape as e
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
R = json.loads((ROOT / 'data/uk-pharmacy/rules.json').read_text(encoding='utf-8'))
D = json.loads((ROOT / 'data/uk-pharmacy/programs.json').read_text(encoding='utf-8'))
P = R['programs']
FX = R['fx']
ORIGIN = 'https://uksinchon.com'
UPDATED = R['updated']
UPDATED_KO = '2026년 12월 8일'
KAKAO = 'https://pf.kakao.com/_VNmTxd'
VER = "20261222d"
MONTHS = {1: '1월', 3: '3월', 4: '4월', 9: '9월', 10: '10월'}

# ---------- 판정 (assets/uk-pharmacy.js 와 같은 규칙) ----------

def g_rule(rule, g, raw=None):
    if rule is None: return 'no'
    if rule == 'unknown': return 'check'
    if rule.get('max') is not None and g is not None and g <= rule['max']: return 'ok'
    if rule.get('soft') is not None and g is not None and g <= rule['soft']: return 'check'
    if rule.get('raw') is not None and raw is not None and raw >= rule['raw']: return 'ok'
    if rule.get('max') is None and rule.get('raw') is not None and raw is None: return 'check'
    return 'no'

def sn_rule(rule, s):
    if rule == 'no': return 'no'
    if rule in ('yes', 'case', 'unknown'): return 'check'
    if s is not None and s <= rule['max']: return 'check' if rule.get('refer') else 'ok'
    return 'no'

def subj_ok(p, chem, bio, stage='g3'):
    need = p.get('subj_g2', p['subj']) if stage == 'g2' else p['subj']
    for t in need:
        if t in ('chem', 'chem_plus') and not chem: return False
        if t == 'chem_or_bio' and not (chem or bio): return False
        if t == 'chem_and_bio' and not (chem and bio): return False
    return True

RANK = {'ok': 2, 'check': 1, 'no': 0}

def evaluate(p, stage, g=None, raw=None, sn=None, chem=True, bio=True):
    if stage == 'g2': st = g_rule(p['g2'], g, raw)
    else:
        a = g_rule(p['g3'], g, raw); b = sn_rule(p['sn'], sn) if sn is not None else 'no'
        st = a if RANK[a] >= RANK[b] else b
    if st != 'no' and not subj_ok(p, chem, bio, stage): st = 'no'
    return st

# ---------- 문구 도우미 ----------

def g_text(rule, kind='g3'):
    if rule is None: return '지원 경로 없음'
    if rule == 'unknown': return '안내 없음(상담 확인)'
    parts = []
    if rule.get('max') is not None:
        if rule['max'] >= 9: parts.append('고교 졸업(평균 등급 제한 없음)')
        elif rule.get('soft'): parts.append(f"{rule['max']}~{rule['soft']}등급")
        else: parts.append(f"{rule['max']}등급 이내")
    if rule.get('raw') is not None: parts.append(f"원점수 평균 {rule['raw']}%")
    return ' 또는 '.join(parts)

def sn_text(rule):
    if rule == 'no': return '불가(내신 기준)'
    if rule == 'yes': return '수능으로 대체 가능'
    if rule == 'case': return '개별 심사'
    if rule == 'unknown': return '안내 없음(상담 확인)'
    return f"{rule['max']}등급 이내" + (' (재량 심사)' if rule.get('refer') else '')

def ged_text(rule, subj=None):
    if rule == 'unknown': return '안내 없음(상담 확인)'
    KO = {'math': '수학', 'sci': '과학'}
    extra = ' · '.join(f"{KO[k]} {v}점 이상" for k, v in (subj or {}).items())
    return f"평균 {rule['min']}점 이상" + (f" ({extra})" if extra else '')

SUBJ = {'chem': '화학', 'chem_or_bio': '화학 또는 생명과학', 'chem_and_bio': '화학·생명과학', 'chem_plus': '화학 + (생명과학 또는 수학)', 'math': '수학', 'science': '과학'}

def subj_text(p):
    if not p['subj'] and not p.get('subj_g2'): return '별도 지정 없음'
    if not p['subj']: return '고2 수료 시 공통과학'
    return ' · '.join(SUBJ[t] for t in p['subj'])

def intakes(p):
    return ' · '.join(MONTHS[m] for m in p['intakes'])

def gbp(n): return f'£{n:,}'

def krw(n):
    won = n * FX / 1e8
    return f'약 {won:.1f}억 원'

def lines(s):
    return '<br>'.join(e(x) for x in s.split('\n') if x.strip()) if s else '—'

def tidy_rank(s):
    s = re.sub(r'[()]', ' ', s or ''); s = re.sub(r'(\d+~?)\s*위', r'\1위', s); s = re.sub(r'\s+', ' ', s).replace(' / ', ' · ').strip()
    return s.replace('Com', 'CUG').replace('Guard', 'Guardian')

def living(s):
    s = (s or '').strip()
    try:
        v = float(s); return f'{round(v*100)}%' if v <= 1.5 else s
    except ValueError: return s or '—'

def mohw_badge(p):
    return '<span class="badge ok">보건복지부 인정</span>' if p['mohw'] else '<span class="badge review">인정심사 필요</span>'

def gphc(p):
    return 'GPhC 인증' if p['gphc'] == 'full' else 'GPhC 잠정 인증(신설 약대)'

# ---------- 공통 레이아웃 ----------

def head(title, desc, path, schema, og_type='article'):
    ld = ''.join(f'<script type="application/ld+json">{json.dumps(s, ensure_ascii=False).replace("</", "<\\/")}</script>' for s in schema)
    return f'''<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta property="og:site_name" content="영국유학센터 신촌점">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{ORIGIN}{path}">
<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-icon.png">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:type" content="{og_type}">
<meta property="og:url" content="{ORIGIN}{path}">
<meta property="og:locale" content="ko_KR">
<meta property="og:image" content="{ORIGIN}/assets/home/team-banner-1600.webp">
<meta property="article:modified_time" content="{UPDATED}">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="/assets/home.css?v=20261119i">
<link rel="stylesheet" href="/assets/uk-pharmacy.css?v={VER}">
<script src="/assets/home.js?v=20261208a" defer></script>
<script src="/assets/ga.js?v=20261214" defer></script><script src="/assets/meta-pixel-config.js" defer></script>
<script src="/assets/meta-pixel.js" defer></script>
{ld}
</head>
<body class="ukp">
<a class="skip-link" href="#main">본문 바로가기</a>
<header class="site-header"><div class="container header-inner">
<a class="brand" href="/" aria-label="영국유학센터 신촌점 홈"><img src="/logo.png" alt="" width="54" height="43"><span><strong>영국유학센터 신촌점</strong><small>UK EDU CENTRE SINCHON OFFICE</small></span></a>
<nav class="desktop-nav" aria-label="주요 메뉴"><a href="/#season">지금 시즌</a><a href="/#diagnosis">유학 진단</a><a href="/blog/">신촌 UK 노트</a><a href="/uk-pharmacy/" aria-current="page">영국 약대</a><a href="/team/">신촌점 소개</a><a class="nav-cta" href="/counsel/">상담 예약 <span aria-hidden="true">↗</span></a></nav>
<details class="mobile-menu"><summary>메뉴 <span aria-hidden="true">☰</span></summary><nav aria-label="모바일 주요 메뉴"><a href="/#season">지금 시즌</a><a href="/#diagnosis">유학 진단</a><a href="/blog/">신촌 UK 노트</a><a href="/uk-pharmacy/">영국 약대 가이드</a><a href="/uk-pharmacy/#diagnosis">약대 자가진단</a><a href="/team/">신촌점 소개</a><a href="/#visit">오시는 길</a><a href="/counsel/">상담 예약 ↗</a></nav></details>
</div></header>
<main id="main">
'''

_team = (ROOT / 'team/index.html').read_text(encoding='utf-8')
MOBILE_CONTACT = re.search(r'<nav class="mobile-contact".*?</nav>', _team, re.S).group(0).replace('href="/#diagnosis"', 'href="/uk-pharmacy/#diagnosis"').replace('나의 유학진단', '약대 자가진단')
FOOT = f'''</main>
<footer class="site-footer"><div class="container footer-inner"><div><strong>영국유학센터 신촌점</strong><p>서울특별시 서대문구 신촌로 127, 신촌르메이르타운 3차 307호<br><a href="tel:+8223931030">02-393-1030</a></p><p class="biz-info"><small>대표 이정민 · 사업자등록번호 110-16-49543 · 통신판매업신고 제2019-서울서대문-1141호 · <a href="https://www.ftc.go.kr/bizCommPop.do?wrkr_no=1101649543" target="_blank" rel="noopener noreferrer">사업자정보 확인</a><br>이메일 info@uksinchon.com</small></p></div><nav aria-label="하단 메뉴"><a href="https://www.ukcentre.co.kr/" target="_blank" rel="noopener noreferrer">주식회사 영국유학센터 홈페이지 ↗</a><a href="https://ukvisa.kr" target="_blank" rel="noopener noreferrer">영국 학생비자 안내 ↗</a><a href="/counsel/privacy.html">개인정보 처리방침</a></nav></div></footer>
{MOBILE_CONTACT}
<script src="/assets/uk-pharmacy-engine.js?v={VER}" defer></script>
<script src="/assets/uk-pharmacy.js?v={VER}" defer></script>
</body>
</html>
'''

ORG = {"@type": "EducationalOrganization", "@id": ORIGIN + "/#org", "name": "영국유학센터 신촌점", "alternateName": "UK Edu Centre Sinchon Office",
       "url": ORIGIN + "/", "telephone": "+82-2-393-1030", "foundingDate": "2010",
       "address": {"@type": "PostalAddress", "streetAddress": "신촌로 127, 신촌르메이르타운 3차 307호", "addressLocality": "서대문구", "addressRegion": "서울특별시", "addressCountry": "KR"},
       "sameAs": ["https://blog.naver.com/pedu2"]}
AUTHOR = {"@type": "EducationalOrganization", "@id": ORIGIN + "/#org", "name": "영국유학센터 신촌점", "url": ORIGIN + "/"}

def crumbs(items):
    return {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": n, "item": ORIGIN + u} for i, (n, u) in enumerate(items)]}

def faq_ld(faqs):
    return {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": re.sub('<[^>]+>', '', a)}} for q, a in faqs]}

def faq_html(faqs, hid='faq'):
    items = ''.join(f'<details class="faq-item"><summary><h3>{e(q)}</h3></summary><div class="faq-a"><p>{a}</p></div></details>' for q, a in faqs)
    return items

def author_box():
    return f'''<aside class="author-box" aria-label="작성자와 자료 기준">
<div><p class="author-name">작성 <strong>영국유학센터 신촌점</strong></p>
<p>상담사 전원이 영국문화원 교육훈련을 이수한 영국유학 전문 상담팀입니다. <a href="/team/">상담팀 소개</a></p>
<p class="meta">자료 기준일 {UPDATED_KO} · 각 대학·파운데이션 운영기관(Kaplan, INTO, CEG, Study Group 등) 안내 자료를 신촌점이 정리 · 입학 조건과 학비는 바뀔 수 있어 지원 전 최신 자료로 다시 확인합니다.</p></div>
</aside>'''

# ---------- 허브 페이지 ----------

def build_hub():
    ex_ok = [p for p in P if evaluate(p, 'g3', 4, None, 5) == 'ok']
    ex_mohw = [p for p in ex_ok if p['mohw']]
    ex_check = [p for p in P if evaluate(p, 'g3', 4, None, 5) == 'check']
    g2_ok = [p for p in P if isinstance(p['g2'], dict)]
    no_chem = [p for p in P if subj_ok(p, False, True)]
    mohw = [p for p in P if p['mohw']]
    totals = sorted(p['total'] for p in P)
    mtot = sorted(p['total'] for p in mohw)
    cheapest_mohw = sorted(mohw, key=lambda p: p['total'])[:3]
    jan = [p for p in P if 1 in p['intakes']]
    ielts = sorted({p['ielts'] for p in P})
    names = lambda L: ', '.join(p['name'] for p in L)

    answer = (f"국내 약대는 2022학년도부터 통합 6년제로 신입생을 뽑고 자연계 최상위권이 몰리는 모집단위라, 내신 4등급·수능 5등급대라면 이번 입시에서 합격을 기대하기는 현실적으로 어렵습니다. "
              f"선택지는 재수, 약학 인접 학과 진학, 또는 해외 약대 세 가지입니다. 영국은 1년 파운데이션을 거쳐 4년제 약대(MPharm)에 진학하는 경로가 있고, 신촌점이 정리한 {len(P)}개 과정 가운데 "
              f"{len(ex_ok)}곳이 고3 내신 4등급 또는 수능 5등급으로 파운데이션 입학 기준을 충족합니다. 이 중 {len(ex_mohw)}곳은 보건복지부 장관이 인정한 영국 약대로 이어져, "
              f"영국 약사가 된 뒤 예비시험과 국가시험을 거쳐 한국 약사 면허에도 도전할 수 있습니다.")

    faqs = [
        ('내신 4등급, 수능 5등급인데 영국 약대에 갈 수 있나요?',
         f"네, 파운데이션을 거치는 경로가 있습니다. 화학·생명과학을 이수했다면 신촌점이 정리한 {len(P)}개 과정 중 {len(ex_ok)}곳({names(ex_ok)})이 고3 내신 4등급 또는 수능 5등급으로 지원 기준을 충족하고, "
         f"{len(ex_check)}곳은 조건을 확인해 볼 수 있습니다. 다만 파운데이션 수료 후 약대 본과 진학은 파운데이션 성적과 인터뷰로 결정됩니다. <a href=\"#diagnosis\">자가진단</a>에서 내 조건으로 바로 확인해 보세요."),
        ('수능을 보지 않았거나 망쳤어도 지원할 수 있나요?',
         f"대부분의 과정은 고등학교 내신으로 지원합니다. 수능 성적을 따로 받는 곳도 있지만(예: 수능 평균 6~8등급 이내), UCL·KCL·버밍엄 UBP-FP처럼 수능을 받지 않고 내신 또는 원점수만 보는 곳도 있습니다. 검정고시 출신도 평균 50~85점 기준으로 지원할 수 있는 곳이 많습니다."),
        ('고2만 마치고 바로 영국 약대 파운데이션에 갈 수 있나요?',
         f"일부 과정은 고2 수료로 지원할 수 있습니다. 신촌점 정리 기준 {len(g2_ok)}곳({names(g2_ok)})이 고2 수료 경로를 안내하며, 내신 기준은 3~6등급 이내로 학교마다 다릅니다. 입학 시점의 나이 조건(만 16~18세)도 함께 확인해야 합니다."),
        ('화학을 배우지 않았는데 지원할 수 있나요?',
         f"화학을 필수로 보는 과정(UCL, KCL, 버밍엄 등)은 어렵지만, 생명과학만 이수했거나 과학 과목 전반을 보는 과정도 있습니다. 화학 미이수 시에도 지원 기준상 가능한 곳은 {len(no_chem)}곳({names(no_chem)})입니다. 파운데이션에서 화학을 다시 배우지만, 본과 진학 시 화학 성적 기준이 높게 걸리는 경우가 많아 미리 준비하는 것이 좋습니다."),
        ('영국 약대를 졸업하면 한국 약사가 될 수 있나요?',
         f"보건복지부 장관이 인정한 외국 약대를 졸업하고 그 나라 약사 면허를 받은 사람은 한국 약사 예비시험에 응시할 수 있고, 예비시험에 합격하면 약사 국가시험을 볼 수 있습니다. 영국은 {R['mohw_date'].replace('-', '.')} 기준 16개 대학이 인정 목록에 있고, 목록에 없는 대학도 국시원 외국학교 인정심사를 통과하면 같은 시험에 응시할 수 있습니다. 영국 약사 면허는 약대 4년 졸업 후 1년간의 현지 수련(Foundation training)과 GPhC 등록시험 합격으로 받습니다. <a href=\"#license\">단계별 경로 보기</a>"),
        ('보건복지부 인정 목록에 없는 영국 약대를 나오면 한국 약사가 될 수 없나요?',
         "될 수 있습니다. 목록에 없는 대학을 졸업했더라도 영국 약사 면허를 받은 뒤 한국보건의료인국가시험원(국시원)에 '외국학교 인정심사'를 신청해 인정을 받으면 약사 예비시험과 국가시험에 응시할 수 있습니다. 인정심사는 매년 국시원 공지에 따라 신청하며, 학위증·성적증명서·면허증(아포스티유 후 번역공증), 교육과정 자료 등을 냅니다. 목록에 있는 대학은 이 심사가 면제되어 바로 예비시험을 준비할 수 있다는 점이 차이입니다. <a href=\"#recognition\">인정심사 절차 보기</a>"),
        ('영국 약대 유학 비용은 총 얼마나 드나요?',
         f"파운데이션 1년과 본과 4년 학비를 합하면 과정에 따라 {gbp(totals[0])}~{gbp(totals[-1])}({krw(totals[0])}~{krw(totals[-1])}, 1파운드=1,800원 가정)입니다. 보건복지부 인정 약대로 이어지는 과정만 보면 {krw(mtot[0])}~{krw(mtot[-1])}이며, 생활비와 기숙사비(주 £85~£405)는 별도입니다. 장학금은 과정에 따라 연 £2,000~£10,000 수준까지 있습니다."),
        ('영어 점수가 없는데 지원할 수 있나요?',
         f"지원은 먼저 하고 영어 점수는 나중에 맞출 수 있습니다. 파운데이션 입학 영어 기준은 UKVI IELTS {ielts[0]}~{ielts[-1]}이며, 과정에 따라 토플·듀오링고를 받거나 점수가 조금 부족할 때 사전 영어과정(Pre-sessional)을 붙여 주는 곳도 있습니다. 본과 진학 때는 보통 IELTS 7.0 수준 또는 파운데이션 영어 모듈 성적이 필요합니다."),
        ('언제 지원하고 언제 개강하나요?',
         f"대부분 9월에 개강하고, {len(jan)}곳은 1월 개강도 있습니다(1월 개강은 지원·비자 일정이 촉박합니다). Kaplan 과정은 9·10·1·3·4월 등 개강이 다양합니다. 9월 입학이라면 12~2월에 학교를 정하고 지원, 봄에 영어 점수, 6~7월에 학생비자를 준비하는 일정이 일반적입니다."),
    ]

    # 비교표
    rows = []
    for p in sorted(P, key=lambda p: (not p['mohw'], p['total'])):
        rows.append(f'''<tr data-mohw="{int(p['mohw'])}" data-jan="{int(1 in p['intakes'])}" data-g2="{int(isinstance(p['g2'], dict))}" data-total="{p['total']}" data-g3="{(p['g3'] or {}).get('soft') or (p['g3'] or {}).get('max') or 0}" data-name="{e(p['name'])}">
<th scope="row"><a href="/uk-pharmacy/{p['slug']}/">{e(p['uni_ko'])}</a><small>{e(p['provider'])} · {e(p['city'])}</small></th>
<td>{mohw_badge(p)}<small>{gphc(p)}</small></td>
<td>{intakes(p)}</td>
<td>{e(g_text(p['g3']))}</td>
<td>{e(sn_text(p['sn']))}</td>
<td>{e(g_text(p['g2'], 'g2'))}</td>
<td>{e(subj_text(p))}</td>
<td>IELTS {p['ielts']}</td>
<td><strong>{gbp(p['total'])}</strong><small>{krw(p['total'])}</small></td>
</tr>''')
    table = '\n'.join(rows)

    course_list = {"@context": "https://schema.org", "@type": "ItemList", "name": "영국 약대 파운데이션 과정 비교 (2027 입학)", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "url": f"{ORIGIN}/uk-pharmacy/{p['slug']}/", "name": f"{p['uni_ko']} 약대 파운데이션"} for i, p in enumerate(P)]}
    article = {"@context": "https://schema.org", "@type": "Article", "headline": "내신 4등급·수능 5등급, 약대에 갈 수 있을까? 국내 현실과 영국 약대 파운데이션 비교",
               "description": answer[:300], "datePublished": UPDATED, "dateModified": UPDATED, "inLanguage": "ko-KR",
               "author": AUTHOR, "publisher": ORG, "mainEntityOfPage": ORIGIN + "/uk-pharmacy/",
               "about": ["영국 약대", "약학 파운데이션", "MPharm", "한국 약사 면허 예비시험"]}

    title = '수능 망쳤을 때 약대 가는 길: 영국 약대 파운데이션 19곳 비교 (2027) | 영국유학센터 신촌점'
    desc = f'내신 4~5등급·수능 5등급이라면? 국내 약대 현실, 재수와 대안 비교, 영국 약대 파운데이션 {len(P)}곳의 입학 조건·학비·한국 약사 면허 인정 여부를 한눈에. 내 성적으로 바로 확인하는 자가진단.'
    out = head(title, desc, '/uk-pharmacy/', [article, ORG | {"@context": "https://schema.org"}, faq_ld(faqs), crumbs([('홈', '/'), ('영국 약대 가이드', '/uk-pharmacy/')]), course_list], 'article')
    mohw_items = ''.join(f'<li>{e(n)}</li>' for n in R['mohw_list'])
    cheap = ', '.join(f"<a href=\"/uk-pharmacy/{p['slug']}/\">{e(p['name'])}</a>({krw(p['total'])})" for p in cheapest_mohw)
    out += f'''
<nav class="container crumbs" aria-label="현재 위치"><a href="/">홈</a> › <span>영국 약대 가이드</span></nav>
<section class="ukp-hero"><div class="container">
<div class="ad-bar" id="ad-bar" hidden><p class="ad-bar-text"><strong>바로 시작하기</strong> 카카오톡으로 바로 상담하거나, 내 성적으로 갈 수 있는 과정부터 확인해 보세요.<span class="ad-bar-note" id="ad-bar-note" hidden>Study Group 콘텐츠를 보고 오셨다면, 광고에서 본 과정명도 함께 알려주세요.</span></p><div class="ad-bar-cta"><a class="button primary" href="{KAKAO}" target="_blank" rel="noopener noreferrer">카카오톡 바로 상담</a><a class="button secondary" href="#diagnosis">내 성적 진단</a><a class="ad-bar-tel" href="tel:02-393-1030">전화 02-393-1030</a></div></div>
<p class="eyebrow">UK PHARMACY GUIDE · 2027 입학</p>
<h1>내신 4등급·수능 5등급,<br class="desktop-break"> 약대에 갈 수 있을까?</h1>
<p class="hero-sub">국내 약대 입시의 현실과, 영국 약대 파운데이션 {len(P)}곳을 한국 학생 기준으로 비교했습니다.</p>
<div class="answer-box" id="answer"><p class="answer-label">요약</p><p>{e(answer)}</p></div>
<div class="hero-cta"><a class="button primary" href="#diagnosis">내 성적으로 확인하기</a><a class="button secondary" href="#compare">19곳 비교표 보기</a><a class="hero-quick" href="/uk-pharmacy/finder/"><span class="hero-quick-pill" aria-hidden="true"></span>30초 약대 찾기 →</a></div>
<p class="hero-note">자료 기준일 {UPDATED_KO} · 작성 영국유학센터 신촌점 · 학비는 1파운드=1,800원 가정</p>
</div></section>

<section class="section" id="reality" aria-labelledby="reality-title"><div class="container narrow">
<p class="eyebrow">국내 약대 입시</p>
<h2 id="reality-title">국내 약대, 지금은 어떤 구조인가요?</h2>
<ul class="fact-list">
<li><strong>학부 6년제로 신입생 선발</strong> — 약대는 2022학년도부터 기존 2+4년제(PEET 편입)에서 통합 6년제로 바뀌어 수능·학생부로 1학년을 뽑습니다. PEET 편입은 2023학년도까지만 병행됐습니다.</li>
<li><strong>자연계 최상위권 모집단위</strong> — 의·치·한의대와 함께 상위권이 몰리는 모집단위라, 수시도 높은 수능 최저 기준을 거는 경우가 많습니다.</li>
<li><strong>내 성적의 위치는 공식 입결로 확인</strong> — 대학별 전년도 입시 결과는 대교협 <a href="https://www.adiga.kr/" target="_blank" rel="noopener noreferrer">대입정보포털 어디가</a>에서 확인할 수 있습니다.</li>
</ul>
<p class="source">출처: <a href="https://www.dailypharm.com/user/news/63271" target="_blank" rel="noopener noreferrer">데일리팜, 2022학년도 통합 6년제 첫 신입생 모집</a> · <a href="https://www.dailypharm.com/user/news/53023" target="_blank" rel="noopener noreferrer">데일리팜, PEET 사실상 폐지</a></p>
</div></section>

<section class="section soft" id="options" aria-labelledby="options-title"><div class="container">
<p class="eyebrow">선택지 비교</p>
<h2 id="options-title">수능 이후 약사를 목표로 할 때의 세 가지 길</h2>
<div class="table-wrap"><table class="compare options">
<thead><tr><th scope="col">선택지</th><th scope="col">기간</th><th scope="col">비용</th><th scope="col">한국 약사 면허</th><th scope="col">이런 경우에 맞습니다</th></tr></thead>
<tbody>
<tr><th scope="row">재수 후 국내 약대</th><td>1년 + 약대 6년</td><td>재수 비용 + 국내 학비</td><td>국가시험 응시</td><td>성적을 크게 올릴 자신과 시간이 있을 때. 결과는 다음 수능에 달려 있습니다.</td></tr>
<tr><th scope="row">국내 약학 인접 학과</th><td>4년</td><td>국내 학비</td><td>불가</td><td>생명과학·화학·제약공학 등으로 제약·바이오 분야 진로를 원할 때.</td></tr>
<tr><th scope="row">영국 약대 파운데이션</th><td>파운데이션 1년 + 약대 4년 + 영국 수련 1년</td><td>학비 {krw(totals[0])}~{krw(totals[-1])} + 생활비</td><td>인정 대학 졸업 + 영국 약사 면허 → 예비시험 → 국가시험</td><td>지금 성적으로 약학 공부를 시작하고, 영국 또는 한국 약사를 목표로 할 때.</td></tr>
</tbody></table></div>
</div></section>

<section class="section" id="diagnosis" aria-labelledby="diag-title"><div class="container">
<p class="eyebrow">자가진단 · 1분</p>
<h2 id="diag-title">내 성적으로 갈 수 있는 영국 약대 찾기</h2>
<p class="section-lead">입력한 내용은 이 화면에서만 계산하며 저장하거나 전송하지 않습니다. 결과는 각 과정의 공개 입학 기준과 비교한 참고용이며, 최종 판단은 학교 심사로 정해집니다.</p>
<form class="diag steps-form" id="diag-form" novalidate>
<section class="dstep" data-step="1" aria-labelledby="ds1">
<header class="dstep-head"><span class="dstep-no" aria-hidden="true">1</span><div><h3 id="ds1">지금 어떤 상황인가요?</h3><p>상황에 따라 지원에 쓰는 성적이 달라집니다.</p></div></header>
<div class="stage-cards" role="radiogroup" aria-labelledby="ds1">
<label class="stage-card"><input type="radio" name="stage" value="g3" checked><span class="sc-title">고3 · 졸업생</span><span class="sc-sub">재수생 포함 · 내신 또는 수능으로 지원</span></label>
<label class="stage-card"><input type="radio" name="stage" value="g2"><span class="sc-title">고2 수료 예정</span><span class="sc-sub">고3 없이 바로 지원 · 고2까지 내신</span></label>
<label class="stage-card"><input type="radio" name="stage" value="ged"><span class="sc-title">검정고시</span><span class="sc-sub">검정고시 평균 점수로 지원</span></label>
</div>
</section>

<section class="dstep" data-step="2" aria-labelledby="ds2">
<header class="dstep-head"><span class="dstep-no" aria-hidden="true">2</span><div><h3 id="ds2">학력 조건 <small>Academic requirement</small></h3>
<p data-for="g3">내신과 수능 중 <strong>하나만 입력해도 됩니다.</strong> 둘 다 입력하면 더 유리한 기준으로 판정합니다.</p>
<p data-for="g2" hidden>고2까지의 내신 평균 등급을 입력해 주세요.</p>
<p data-for="ged" hidden>검정고시 전 과목 평균 점수를 입력해 주세요.</p></div></header>
<div class="acad" data-for="school">
<div class="acad-card"><p class="acad-label">내신</p>
<label class="field">내신 등급제<select name="scale"><option value="9">9등급제 (2024년 이전 고1 입학)</option><option value="5">5등급제 (2025년 이후 고1 입학)</option></select></label>
<label class="field">내신 평균 등급<input name="naesin" type="number" inputmode="decimal" min="1" max="9" step="0.1" placeholder="예: 4.2"></label>
</div>
<div class="acad-or" data-for="g3" aria-hidden="true"><span>또는</span></div>
<div class="acad-card" data-for="g3"><p class="acad-label">수능</p>
<label class="field">수능 평균 등급 <small>국어·수학·탐구 평균</small><input name="suneung" type="number" inputmode="decimal" min="1" max="9" step="0.1" placeholder="예: 5"></label>
<p class="small">수능을 보지 않았다면 비워 두세요.</p>
</div>
</div>
<div class="acad" data-for="ged" hidden>
<div class="acad-card"><p class="acad-label">검정고시</p>
<label class="field">검정고시 평균 점수<input name="ged" type="number" inputmode="numeric" min="0" max="100" step="1" placeholder="예: 75"></label>
<div class="grid ged-subj">
<label class="field">과학 점수(선택)<input name="ged_sci" type="number" inputmode="numeric" min="0" max="100" step="1" placeholder="예: 80"></label>
<label class="field">수학 점수(선택)<input name="ged_math" type="number" inputmode="numeric" min="0" max="100" step="1" placeholder="예: 75"></label>
</div>
<p class="small">UCL·KCL·맨체스터 등 일부 학교는 평균과 별도로 과학·수학 점수 기준이 있어요. 넣으면 함께 확인합니다.</p>
</div>
</div>
<div class="ucl-box" data-for="g3">
<div class="ucl-q"><div><strong>UCL·KCL도 검토하고 싶나요?</strong><p>두 학교는 등급 대신 <strong>원점수 평균 70% 이상</strong>과 화학·생명과학 등 관련 과목 70% 이상을 봅니다.</p></div>
<label class="switch"><input type="checkbox" name="ucl"><span class="switch-ui" aria-hidden="true"></span><span class="switch-txt">원점수로 확인하기</span></label></div>
<div class="raw-panel" id="raw-panel" hidden>
<p class="raw-intro">학생부 PDF나 성적표 사진을 올리면 원점수 평균을 계산해 드립니다. 알고 있다면 아래에 바로 입력해도 됩니다.</p>
<div class="raw-upload"><label class="button secondary file-btn">학생부 PDF·사진 올리기<input type="file" id="raw-file" accept="application/pdf,.pdf,image/*" multiple></label><span>나이스·정부24 PDF가 가장 정확합니다. 스캔 PDF나 성적표 사진(JPG·PNG, 여러 장 가능)도 읽을 수 있어요.</span></div>
<p class="privacy"><strong>개인정보 안심</strong> — 파일을 올려도 바로 전송되지 않습니다. 성적이 있는 쪽만 골라, 동의한 경우에만 AI로 보내 읽고 저장하지 않습니다. "이 기기에서만 읽기"를 고르면 아무것도 전송되지 않습니다.</p>
<div id="raw-picker" class="raw-picker" hidden></div>
<div id="raw-status" class="raw-status" role="status" hidden></div>
<div id="raw-result" hidden></div>
<div class="grid raw-fields">
<label class="field">전체 원점수 평균 %<input name="raw" type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="예: 72"></label>
<label class="field">화학 평균 %<input name="raw_chem" type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="예: 75"></label>
<label class="field">생명과학 평균 %<input name="raw_bio" type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="예: 78"></label>
<label class="field">수학 평균 %<input name="raw_math" type="number" inputmode="decimal" min="0" max="100" step="0.1" placeholder="예: 70"></label>
</div>
<p class="small">PDF가 없으면 직접 입력해도 됩니다. 계산된 값은 자동으로 채워집니다.</p>
</div>
</div>
<p class="diag-error" id="diag-error" role="alert" hidden></p>
</section>

<section class="dstep" data-step="3" aria-labelledby="ds3">
<header class="dstep-head"><span class="dstep-no" aria-hidden="true">3</span><div><h3 id="ds3">고등학교에서 배운 과학 과목</h3><p data-for="school">화학Ⅰ·생명과학Ⅰ 등 이수한 과목을 모두 골라 주세요. 학교마다 필수 과목이 다릅니다.</p><p data-for="ged" hidden>검정고시에서 <strong>과학</strong>을 응시했다면 화학·생명과학을 이수한 것으로 봅니다. 따로 고르지 않아도 됩니다.</p></div></header>
<div data-for="school">
<div class="chips">
<label class="chip big"><input type="checkbox" name="chem" checked><span>화학</span></label>
<label class="chip big"><input type="checkbox" name="bio" checked><span>생명과학</span></label>
</div>
<p class="small">둘 다 배우지 않았다면 모두 해제해 주세요.</p>
</div>
</section>

<section class="dstep" data-step="4" aria-labelledby="ds4">
<header class="dstep-head"><span class="dstep-no" aria-hidden="true">4</span><div><h3 id="ds4">IELTS 점수가 있나요?</h3><p>없어도 지원할 수 있습니다. 점수가 있으면 학교별 기준과 비교해 드려요.</p></div></header>
<div class="chips" role="radiogroup" aria-labelledby="ds4">
<label class="chip big"><input type="radio" name="ielts_has" value="no" checked><span>아직 없어요</span></label>
<label class="chip big"><input type="radio" name="ielts_has" value="yes"><span>있어요</span></label>
</div>
<label class="field ielts-score" hidden>IELTS 전체 점수 (Overall)<select name="ielts"><option value="">선택해 주세요</option><option>4.5</option><option>5.0</option><option>5.5</option><option>6.0</option><option>6.5</option><option>7.0</option><option>7.5</option></select></label>
</section>

<section class="dstep" data-step="5" aria-labelledby="ds5">
<header class="dstep-head"><span class="dstep-no" aria-hidden="true">5</span><div><h3 id="ds5">목표와 희망 조건</h3><p>결과를 내 상황에 맞게 정렬합니다.</p></div></header>
<div class="grid">
<label class="field">약사 목표<select name="goal"><option value="kr">한국 약사 면허까지</option><option value="uk">영국 등 해외 약사</option><option value="any">아직 모르겠어요</option></select></label>
<label class="field">희망 입학<select name="intake"><option value="2027-09">2027년 9월</option><option value="2027-01">2027년 1월</option><option value="2028">2028년 이후</option></select></label>
<label class="field">학비 총액 예산 <small>생활비 제외</small><select name="budget"><option value="">상관없음</option><option value="200000000">2억 원 이하</option><option value="250000000">2.5억 원 이하</option><option value="300000000">3억 원 이하</option></select></label>
</div>
</section>

<div class="diag-submit"><button class="button primary" type="submit">내 조건으로 확인하기</button><p class="small">입력한 내용은 이 화면에서만 계산하며 저장하지 않습니다.</p></div>
</form>
<noscript><p class="notice">자가진단은 JavaScript를 켜면 사용할 수 있습니다. 지금 바로 <a href="{KAKAO}">카카오톡</a> 또는 02-393-1030으로 문의하셔도 됩니다.</p></noscript>
<div id="diag-result" class="diag-result" aria-live="polite" hidden></div>
</div></section>

<section class="section soft" id="license" aria-labelledby="license-title"><div class="container narrow">
<p class="eyebrow">약사 면허</p>
<h2 id="license-title">영국 약대에서 영국 약사, 그리고 한국 약사까지</h2>
<ol class="steps">
<li><strong>파운데이션 1년</strong><span>영어와 화학·생물 등 약학 기초를 공부합니다. 정해진 성적·영어·인터뷰 기준을 충족하면 약대 본과로 진학합니다.</span></li>
<li><strong>약대 MPharm 4년</strong><span>GPhC(영국 약사 규제기관)가 인증한 4년제 약학 석사 통합 과정입니다.</span></li>
<li><strong>영국 현지 수련(Foundation training) 52주</strong><span>졸업 후 약국·병원에서 1년간 유급 수련을 합니다. 수련처는 지원·선발로 정해지며, 졸업 후 체류 비자 조건도 함께 확인해야 합니다.</span></li>
<li><strong>GPhC 등록시험 합격 → 영국 약사 등록</strong><span>여기까지 마치면 영국에서 약사로 일할 수 있습니다.</span></li>
<li><strong>한국 약사 예비시험</strong><span>보건복지부 장관이 인정한 외국 약대를 졸업하고 그 나라 약사 면허를 받은 사람이 응시합니다. 인정 목록에 없는 대학이면 이 전에 국시원 외국학교 인정심사를 먼저 통과해야 합니다(아래 참고). 약학 기초 과목 시험으로, 만점의 60% 이상 득점해야 합격합니다(한국보건의료인국가시험원 시행).</span></li>
<li><strong>한국 약사 국가시험</strong><span>예비시험 합격 후 국가시험에 합격하면 한국 약사 면허를 받습니다.</span></li>
</ol>
<div class="mohw"><h3>보건복지부 인정 영국 약대 ({R['mohw_date'].replace('-', '.')} 기준, 16곳)</h3>
<ul class="mohw-list">{mohw_items}</ul>
<p class="small">인정 여부는 바뀔 수 있어 입학 전 최신 목록으로 다시 확인합니다. 이 페이지의 {len(P)}개 과정 중 {len(mohw)}곳이 인정 대학으로 이어지고, 나머지 {len(P)-len(mohw)}곳은 졸업 후 외국학교 인정심사를 거쳐 응시할 수 있습니다.</p></div>
<div class="mohw recog" id="recognition"><h3>인정 목록에 없는 영국 약대라면? — 외국학교 인정심사</h3>
<p>목록에 없다고 한국 약사가 될 수 없는 것은 아닙니다. 졸업한 대학이 「보건의료인국가시험 응시자격 관련 외국 학교 등 인정기준」(보건복지부 고시)에 맞는지 국시원이 심사하고, 인정을 받으면 목록 대학 졸업자와 똑같이 예비시험과 국가시험에 응시합니다.</p>
<ol class="recog-steps">
<li><strong>신청</strong> 영국 약사 면허 취득 후 국시원에 외국학교 인정심사를 개별 신청합니다. 신청 기간은 매년 국시원 공지로 안내되며(2026년도 안내는 1월 26일 공지), 마감일은 해마다 달라질 수 있습니다.</li>
<li><strong>심사·승인</strong> 국시원 외국학교 인정심사위원회가 심의해 보건복지부에 보고하고, 보건복지부가 결과를 승인합니다.</li>
<li><strong>결과 통보</strong> 불인정 통보를 받으면 30일 이내에 반증 서류를 갖춰 재심의를 신청할 수 있습니다.</li>
<li><strong>예비시험 → 국가시험 → 면허</strong> 인정 후에는 목록 대학 졸업자와 같은 절차입니다.</li>
</ol>
<p><strong>주요 제출 서류</strong> — 학위증, 성적증명서, 면허증(이 세 가지는 아포스티유 확인 후 우리말 번역공증), 교육과정·교수요목, 학칙·학교 안내서, 면허제도 관련 증빙, 출입국사실증명서, 국시원 서식(외국학교 인정신청서, 기초현황표 등).</p>
<p class="small">인정 목록은 이렇게 심사를 통과한 대학이 더해지며 늘어납니다. 언론 보도(2024년)에 따르면 국시원 관계자는 영국 약대가 인정심사에서 탈락한 사례는 없었다고 밝혔지만, 과거 결과가 앞으로의 인정을 보장하지는 않습니다. 인정 유효기간, 심사 비용 등 세부 기준은 최신 고시와 국시원 공지로 확인합니다(문의 국시원 1544-4244).</p>
</div>
<p class="source">출처: <a href="https://www.law.go.kr/법령/약사법" target="_blank" rel="noopener noreferrer">약사법 제3조(약사 면허)</a> · <a href="https://www.kuksiwon.or.kr/" target="_blank" rel="noopener noreferrer">한국보건의료인국가시험원</a> · <a href="https://www.pharmacyregulation.org/pharmacists/registering-pharmacist/uk-qualified-pharmacist-registration" target="_blank" rel="noopener noreferrer">GPhC, UK qualified pharmacist registration</a> · <a href="https://www.prospects.ac.uk/jobs-and-work-experience/job-sectors/science-and-pharmaceuticals/pharmacy-courses/" target="_blank" rel="noopener noreferrer">Prospects, Pharmacy courses</a> · 보건복지부 인정 외국대학 현황({R['mohw_date'].replace('-', '.')}) · <a href="https://www.mohw.go.kr/menu.es?mid=a10702020300" target="_blank" rel="noopener noreferrer">보건복지부, 외국학교 졸업자의 보건의료인국가시험 응시절차</a> · <a href="https://www.kuksiwon.or.kr/subcnt/c_2009/6/view.do?seq=7" target="_blank" rel="noopener noreferrer">국시원, 약사 외국학교 졸업자 안내</a> · <a href="https://mohw.go.kr/board.es?act=view&amp;bid=0026&amp;list_no=1486337&amp;mid=a10409020000" target="_blank" rel="noopener noreferrer">보건복지부 고시 제2025-99호</a> · <a href="https://www.dizzotv.com/site/data/html_dir/2024/08/05/2024080580094.html" target="_blank" rel="noopener noreferrer">디지틀조선TV(2024.8.5)</a></p>
</div></section>

<section class="section" id="compare" aria-labelledby="compare-title"><div class="container">
<p class="eyebrow">{len(P)}개 과정 비교</p>
<h2 id="compare-title">영국 약대 파운데이션 한눈에 비교 (2027 입학)</h2>
<p class="section-lead">등급은 9등급제 평균 기준입니다. 학비 총액은 파운데이션 1년 + 본과 4년 학비(장학금 전, 생활비 제외)이며 1파운드=1,800원으로 환산했습니다.</p>
<div class="filters" id="compare-filters" hidden>
<label class="chip"><input type="checkbox" data-filter="mohw"><span>보건복지부 인정만</span></label>
<label class="chip"><input type="checkbox" data-filter="jan"><span>1월 개강</span></label>
<label class="chip"><input type="checkbox" data-filter="g2"><span>고2 수료 지원</span></label>
<label class="sort">정렬 <select id="compare-sort"><option value="default">인정 대학 → 학비 순</option><option value="total">학비 낮은 순</option><option value="g3">내신 기준 넓은 순</option></select></label>
</div>
<div class="table-wrap"><table class="compare programs" id="compare-table">
<thead><tr><th scope="col">대학 · 운영</th><th scope="col">한국 약사 경로</th><th scope="col">개강</th><th scope="col">고3 내신</th><th scope="col">수능</th><th scope="col">고2 수료</th><th scope="col">필수 과목</th><th scope="col">입학 영어</th><th scope="col">학비 총액</th></tr></thead>
<tbody>
{table}
</tbody></table></div>
</div></section>

<section class="section soft" id="costs" aria-labelledby="costs-title"><div class="container narrow">
<p class="eyebrow">비용</p>
<h2 id="costs-title">총비용은 얼마나 생각해야 하나요?</h2>
<ul class="fact-list">
<li><strong>학비 총액(파운데이션 + 본과 4년)</strong> — {gbp(totals[0])}~{gbp(totals[-1])}, {krw(totals[0])}~{krw(totals[-1])}입니다.</li>
<li><strong>한국 약사 인정 대학만 보면</strong> — {krw(mtot[0])}~{krw(mtot[-1])}. 학비가 낮은 쪽은 {cheap}입니다.</li>
<li><strong>장학금</strong> — 파운데이션 입학 장학금(최대 £2,000~£7,000)과 본과 진학 장학금(1회 £2,500~£7,500 또는 매년 £2,000~£10,000)이 과정별로 다르며, 대부분 성적·기한 조건이 붙습니다.</li>
<li><strong>생활비</strong> — 기숙사는 주 £85~£405로 도시에 따라 차이가 큽니다. 런던 외 지역은 생활비가 런던의 약 60~85% 수준입니다.</li>
<li><strong>환율</strong> — 1파운드=1,800원으로 계산했습니다. 최근 원·파운드 환율은 1,700원대 후반~1,800원 안팎에서 움직였으며, 환율이 오르면 원화 부담도 함께 커집니다.</li>
</ul>
</div></section>

<section class="section" id="not-for" aria-labelledby="notfor-title"><div class="container narrow">
<p class="eyebrow">솔직한 체크</p>
<h2 id="notfor-title">이런 경우라면 영국 약대가 맞지 않을 수 있습니다</h2>
<ul class="fact-list cross">
<li>1년 안에 성적을 크게 올릴 자신이 있고, 국내 약대 재도전 의지가 분명한 경우 — 재수가 더 맞을 수 있습니다.</li>
<li>생활비를 빼고도 학비만 {krw(totals[0])} 이상이 드는 부담이 큰 경우.</li>
<li>영어로 화학·생물을 배우는 환경이 부담스러운 경우 — 파운데이션부터 모든 수업이 영어입니다.</li>
<li>한국 약사 면허가 목표인데 파운데이션부터 예비시험·국가시험까지 7년 이상 걸리는 과정을 감당하기 어려운 경우.</li>
<li>파운데이션만 마치면 약대에 자동으로 들어간다고 생각하는 경우 — 본과 진학은 파운데이션 성적(보통 60~70%)과 인터뷰로 결정됩니다.</li>
</ul>
</div></section>

<section class="section soft" id="faq" aria-labelledby="faq-title"><div class="container narrow">
<p class="eyebrow">자주 묻는 질문</p>
<h2 id="faq-title">영국 약대 파운데이션, 자주 묻는 질문</h2>
{faq_html(faqs)}
</div></section>

<section class="section" id="consult" aria-labelledby="consult-title"><div class="container narrow">
{author_box()}
<div class="consult-box"><h2 id="consult-title">내 조건에 맞는 학교를 함께 좁혀 드립니다</h2>
<p>자가진단 결과를 카카오톡으로 보내주시면 신촌점 상담팀이 직접 확인해, 추천 학교·비용·일정을 정리한 맞춤 안내를 드립니다. 지원부터 학생비자(<a href="https://ukvisa.kr" target="_blank" rel="noopener noreferrer">ukvisa.kr</a> 무료 대행), 출국 전 예습까지 함께합니다.</p>
<div class="hero-cta"><a class="button primary" href="#diagnosis">자가진단 먼저 하기</a><a class="button secondary" href="{KAKAO}" target="_blank" rel="noopener noreferrer">카카오톡으로 바로 문의</a></div></div>
</div></section>
'''
    out += FOOT.replace('</body>', f'<script src="/assets/uk-pharmacy-transcript.js?v={VER}" defer></script>\n</body>')
    return out

# ---------- 대학별 상세 ----------

def build_detail(p):
    d = D[p['slug']]
    others = sorted([q for q in P if q['slug'] != p['slug']], key=lambda q: (q['mohw'] != p['mohw'], abs(q['total'] - p['total'])))[:3]
    lic = (f"{p['full']}는 보건복지부 장관 인정 외국대학 목록({R['mohw_date'].replace('-', '.')} 기준)에 포함되어 있어, 졸업 후 영국 약사 면허를 받으면 한국 약사 예비시험에 응시할 수 있습니다."
           if p['mohw'] else
           f"{p['full']}는 보건복지부 장관 인정 외국대학 목록({R['mohw_date'].replace('-', '.')} 기준)에 아직 없습니다. 목록에 없는 대학도 졸업 후 영국 약사 면허를 받고 한국보건의료인국가시험원(국시원)에 '외국학교 인정심사'를 신청해 인정을 받으면 약사 예비시험과 국가시험에 응시할 수 있습니다. 다만 인정심사는 매년 국시원 공지에 따라 정해진 기간에 신청하고, 서류 준비와 심사 기간이 추가로 들며, 결과가 보장되지는 않습니다.")
    if p['gphc'] == 'provisional':
        lic += ' 또한 신설 약대로 GPhC 잠정 인증 단계이므로, 졸업 시점의 인증 완료 여부를 확인해야 합니다.'
    g2 = g_text(p['g2'], 'g2')
    answer = (f"{p['uni_ko']} 약대(MPharm)는 {p['provider']} 파운데이션 과정 '{d.get('fdn_name','').lstrip('* ').split(chr(10))[0]}'(1년)을 거쳐 진학할 수 있습니다. "
              f"한국 학생은 고3 내신 기준 {g_text(p['g3'])}, 수능 {sn_text(p['sn'])}, 고2 수료 {g2}로 지원할 수 있고, 파운데이션 입학 영어는 IELTS {p['ielts']} 이상입니다. "
              f"학비 총액(파운데이션 1년 + 본과 4년, 생활비 제외)은 약 {gbp(p['total'])}({krw(p['total'])}, 1파운드=1,800원 가정)입니다. ")
    answer += '보건복지부 인정 약대로, 한국 약사 면허 경로가 열려 있습니다.' if p['mohw'] else '보건복지부 인정 목록에는 아직 없어, 한국 약사 면허를 원하면 졸업 후 국시원 외국학교 인정심사를 먼저 거쳐야 합니다.'
    faqs = [
        (f"{p['name']} 약대 파운데이션은 내신 몇 등급까지 지원할 수 있나요?",
         f"신촌점 정리 기준 고3(졸업) 내신은 {g_text(p['g3'])}, 고2 수료는 {g2}입니다. 필수 과목은 {subj_text(p)}입니다. 세부 조건: {e(d.get('req_g3','').replace(chr(10),' '))}"),
        (f"{p['name']} 약대 파운데이션은 수능이나 검정고시로도 지원할 수 있나요?",
         f"수능은 {sn_text(p['sn'])}, 검정고시는 {ged_text(p['ged'], p.get('ged_subj'))}입니다. 검정고시에서 과학을 응시했다면 화학·생명과학을 이수한 것으로 봅니다. 세부 조건: {e(d.get('req_sn_ged','').replace(chr(10),' '))}"),
        (f"{p['name']} 약대를 졸업하면 한국 약사가 될 수 있나요?", e(lic)),
    ]
    course = {"@context": "https://schema.org", "@type": "Course", "name": f"{p['full']} — 약대 진학 파운데이션 ({d.get('fdn_name','').lstrip('* ').split(chr(10))[0]})",
              "description": answer, "inLanguage": "en",
              "provider": {"@type": "CollegeOrUniversity", "name": p['full']},
              "offers": {"@type": "Offer", "category": "Paid", "price": p['fdn_fee'], "priceCurrency": "GBP"},
              "hasCourseInstance": {"@type": "CourseInstance", "courseMode": "Onsite", "location": p['city'], "courseWorkload": "P1Y"}}
    page_ld = {"@context": "https://schema.org", "@type": "WebPage", "name": f"{p['uni_ko']} 약대 파운데이션 가이드", "dateModified": UPDATED, "author": AUTHOR, "publisher": ORG, "inLanguage": "ko-KR"}
    path = f"/uk-pharmacy/{p['slug']}/"
    title = f"{p['uni_ko']} 약대 파운데이션: 한국 학생 입학 조건·학비·약사 면허 (2027) | 영국유학센터 신촌점"
    desc = f"{p['uni_ko']} 약대 진학 파운데이션 — 고3 내신 {g_text(p['g3'])}, 수능 {sn_text(p['sn'])}, IELTS {p['ielts']}, 학비 총액 {krw(p['total'])}. " + ('보건복지부 인정 약대.' if p['mohw'] else '보건복지부 인정 목록 외 — 한국 약사는 졸업 후 외국학교 인정심사 필요.')
    out = head(title, desc, path, [page_ld, course, faq_ld(faqs), crumbs([('홈', '/'), ('영국 약대 가이드', '/uk-pharmacy/'), (p['uni_ko'], path)])])
    note = f"<p class=\"notice\">{e(p['intake_note'])}</p>" if p.get('intake_note') else ''
    rows = lambda pairs: ''.join(f'<tr><th scope="row">{e(k)}</th><td>{v}</td></tr>' for k, v in pairs)
    sims = ''.join(f"<li><a href=\"/uk-pharmacy/{q['slug']}/\"><strong>{e(q['uni_ko'])}</strong><span>{'인정 약대' if q['mohw'] else '인정심사 필요'} · 학비 {krw(q['total'])} · 고3 {e(g_text(q['g3']))}</span></a></li>" for q in others)
    out += f'''
<nav class="container crumbs" aria-label="현재 위치"><a href="/">홈</a> › <a href="/uk-pharmacy/">영국 약대 가이드</a> › <span>{e(p['name'])}</span></nav>
<section class="ukp-hero detail"><div class="container">
<p class="eyebrow">{e(p['provider'])} · {e(p['city'])}</p>
<h1>{e(p['uni_ko'])} 약대 파운데이션</h1>
<p class="hero-sub">한국 학생 입학 조건 · 학비 · 약사 면허 (2027 입학)</p>
<div class="badges">{mohw_badge(p)}<span class="badge">{gphc(p)}</span><span class="badge">개강 {intakes(p)}</span></div>
<div class="answer-box"><p class="answer-label">요약</p><p>{e(answer)}</p></div>
{note}
<div class="hero-cta"><a class="button primary" href="/uk-pharmacy/?focus={p['slug']}#diagnosis">내 조건으로 확인하기</a><a class="button secondary" href="/uk-pharmacy/#compare">다른 대학과 비교</a></div>
</div></section>

<section class="section"><div class="container narrow">
<h2>한눈에 보기</h2>
<div class="table-wrap"><table class="kv"><tbody>
{rows([('고3·졸업생 내신', e(g_text(p['g3']))), ('수능', e(sn_text(p['sn']))), ('고2 수료', e(g2)), ('검정고시', e(ged_text(p['ged'], p.get('ged_subj')))), ('필수 과목', e(subj_text(p))), ('파운데이션 입학 영어', f"IELTS {p['ielts']} 이상"), ('개강', intakes(p)), ('파운데이션 학비', f"{gbp(p['fdn_fee'])}" + (f" <small>({e(p['fdn_fee_note'])})</small>" if p.get('fdn_fee_note') else '')), ('본과 1학년 학비', gbp(p['mpharm_fee'])), ('학비 총액(장학금 전)', f"<strong>{gbp(p['total'])}</strong> · {krw(p['total'])}"), ('한국 약사 면허', '보건복지부 인정 약대' if p['mohw'] else '인정 목록 외 — 졸업 후 외국학교 인정심사 거쳐 응시 가능'), ('영국 약사 인증', gphc(p))])}
</tbody></table></div>
<h2>이런 학생에게 맞습니다</h2>
<p class="lead-box">{lines(d.get('recommended_for'))}</p>
<p><strong>주요 강점</strong> — {lines(d.get('key_strengths'))}</p>
</div></section>

<section class="section soft"><div class="container narrow">
<h2>파운데이션 입학 조건</h2>
<div class="table-wrap"><table class="kv"><tbody>
{rows([('과정명', lines(d.get('fdn_name','').lstrip('* '))), ('개강', lines(d.get('intakes_text'))), ('고2 수료 시', lines(d.get('req_g2'))), ('고3 이수·졸업 시', lines(d.get('req_g3'))), ('수능 · 검정고시', lines(d.get('req_sn_ged'))), ('필수 과목', lines(d.get('req_subjects'))), ('영어', lines(d.get('fdn_english'))), ('입학 인터뷰', lines(d.get('fdn_interview_text'))), ('나이 · 정원', lines(d.get('age')))])}
</tbody></table></div>
<h3>파운데이션에서 배우는 과목</h3>
<p>{lines(d.get('fdn_core'))}</p>
{('<p><strong>선택 과목</strong> — ' + lines(d.get('fdn_options')) + '</p>') if d.get('fdn_options') and d.get('fdn_options') != '없음' else ''}
</div></section>

<section class="section"><div class="container narrow">
<h2>약대 본과(MPharm) 진학 조건</h2>
<p>파운데이션을 마친 뒤 아래 기준을 충족하고 인터뷰를 통과해야 본과에 진학합니다.</p>
<div class="table-wrap"><table class="kv"><tbody>
{rows([('본과 과정', lines(d.get('mpharm_name'))), ('파운데이션 성적', lines(d.get('prog_academic'))), ('영어', lines(d.get('prog_english'))), ('인터뷰', lines(d.get('prog_interview'))), ('추가 서류', lines(d.get('prog_docs')))])}
</tbody></table></div>
</div></section>

<section class="section soft"><div class="container narrow">
<h2>학비와 장학금</h2>
<div class="table-wrap"><table class="kv"><tbody>
{rows([('파운데이션 학비', lines(d.get('fdn_fee_text'))), ('파운데이션 장학금', lines(d.get('fdn_scholarship')) if d.get('fdn_scholarship') else '없음 또는 상담 시 안내'), ('본과 학비(1학년)', lines(d.get('mpharm_fee_text'))), ('장학금 정보', lines('\n'.join(x for x in [d.get('scholarship_info',''), ('1회: ' + d['mpharm_sch_once']) if d.get('mpharm_sch_once') else '', ('매년: ' + d['mpharm_sch_yearly']) if d.get('mpharm_sch_yearly') else ''] if x))), ('학비 총액(장학금 전)', lines(d.get('total_text'))), ('장학금 반영 시(조건부)', lines(d.get('total_sch_text')))])}
</tbody></table></div>
<p class="small">총액은 파운데이션 1년과 본과 4년 학비의 합계이며 생활비·기숙사비는 포함하지 않습니다. 원화는 1파운드=1,800원 기준입니다. 장학금은 기한·성적·인원 조건에 따라 달라집니다.</p>
</div></section>

<section class="section"><div class="container narrow">
<h2>생활과 약대 성과</h2>
<div class="table-wrap"><table class="kv"><tbody>
{rows([('도시', e(d.get('city_text') or p['city'])), ('기숙사(주당)', lines(d.get('accom_text'))), ('기숙사 위치', lines(d.get('accom_location'))), ('생활비(런던 대비)', e(living(d.get('living_vs_london')))), ('GPhC 등록시험 합격률', lines(d.get('pass_rate'))), ('실습', lines(d.get('placement')) + (f" <small>(시작: {e(d['placement_start'])})</small>" if d.get('placement_start') else '')), ('진로 · 취업', lines(d.get('careers'))), ('QS 2027', e(tidy_rank(d.get('qs')))), ('영국 내 약학 순위', ph_rank_html(p['slug'])), ('설립', e(tidy_rank(d.get('history'))))])}
</tbody></table></div>
<p class="small">영국 내 순위: CUG(Complete University Guide), Guardian, Times. 합격률은 GPhC 등록시험 학교별 결과 기준입니다.</p>
</div></section>

<section class="section soft"><div class="container narrow">
<h2>한국 약사 면허와의 관계</h2>
<p>{e(lic)}</p>
<p><a href="/uk-pharmacy/#license">영국 약사 → 한국 약사 단계별 경로 보기</a></p>
<h2>자주 묻는 질문</h2>
{faq_html(faqs)}
</div></section>

<section class="section"><div class="container narrow">
<h2>비슷한 조건의 다른 과정</h2>
<ul class="sim-list">{sims}</ul>
{author_box()}
<div class="consult-box"><h2>{e(p['name'])}이 나에게 맞는지 궁금하다면</h2>
<p>현재 학년, 내신·수능 등급, 이수 과목을 알려주시면 {e(p['name'])}과 비슷한 조건의 학교를 함께 비교해 맞춤 안내를 드립니다.</p>
<div class="hero-cta"><a class="button primary" href="/uk-pharmacy/?focus={p['slug']}#diagnosis">자가진단으로 확인하기</a><a class="button secondary" href="{KAKAO}" target="_blank" rel="noopener noreferrer">카카오톡 문의</a></div></div>
</div></section>
'''
    out += FOOT
    return out

# ---------- 자가진단 데이터 ----------

def ranks(slug):
    d = D[slug]
    m = re.search(r'대학\s*\(?\s*(?:공동\s*)?(\d+)\s*(~)?', d.get('qs') or '')
    qs = {'qs': int(m.group(1)), 'qs_plus': bool(m.group(2))} if m else {'qs': None, 'qs_plus': False}
    ph = [int(x) for x, _ in re.findall(r'(\d+)\s*위\s*\(\s*(Com|CUG|Guard|Guardian|Times)', d.get('uk_rank') or '')]
    qs['ph'] = ph if len(ph) == 3 else None
    qs['ph_avg'] = round(sum(ph) / len(ph), 1) if len(ph) == 3 else None
    return qs


def ph_rank_html(slug):
    r = ranks(slug)
    if not r['ph']:
        return '영국 약학 순위표에 아직 없음' + (' (신설 약대)' if next(q for q in P if q['slug'] == slug)['gphc'] == 'provisional' else '')
    names = ['CUG', 'Guardian', 'Times']; best = min(r['ph'])
    who = '·'.join(n for n, v in zip(names, r['ph']) if v == best)
    detail = ' · '.join(f"{n} {v}위" for n, v in zip(names, r['ph']))
    return f"<strong>평균 {r['ph_avg']:g}위</strong> · 최고 <strong>{who} {best}위</strong><br><small>{detail}</small>"


def fdn_fee(slug):
    """파운데이션 1년 학비(파운드). 27년 9월 기준 금액을 우선, 없으면 첫 금액."""
    lines = [l for l in (D.get(slug, {}).get('fdn_fee_text') or '').split('\n') if re.search(r'£[\d,]+', l)]
    pick = next((l for l in lines if '9월' in l), lines[0] if lines else '')
    m = re.search(r'£([\d,]+)', pick)
    return int(m.group(1).replace(',', '')) if m else None


def build_data():
    keep = ['slug', 'name', 'uni_ko', 'provider', 'city', 'g2', 'g3', 'sn', 'ged', 'ged_subj', 'subj', 'subj_g2', 'ielts', 'intakes', 'intake_note', 'mohw', 'gphc', 'total', 'fdn_interview', 'raw_subj']
    return {'updated': UPDATED, 'fx': FX, 'programs': [dict({k: p[k] for k in keep if k in p}, fdn=fdn_fee(p['slug']), **ranks(p['slug'])) for p in P]}


def main():
    base = ROOT / 'uk-pharmacy'
    base.mkdir(exist_ok=True)
    (base / 'index.html').write_text(build_hub(), encoding='utf-8')
    for p in P:
        (base / p['slug']).mkdir(exist_ok=True)
        (base / p['slug'] / 'index.html').write_text(build_detail(p), encoding='utf-8')
    (base / 'data.json').write_text(json.dumps(build_data(), ensure_ascii=False), encoding='utf-8')
    # 약대 찾기(광고 랜딩): 검색 노출 제외(noindex), 사이트맵에도 넣지 않는다.
    finder = (ROOT / 'scripts/uk_pharmacy/finder.html').read_text(encoding='utf-8')
    for k, v in {'VER': VER, 'N': str(len(P)), 'MOHW_N': str(sum(1 for p in P if p['mohw'])), 'UPDATED': UPDATED}.items():
        finder = finder.replace('{{' + k + '}}', v)
    (base / 'finder').mkdir(exist_ok=True)
    (base / 'finder' / 'index.html').write_text(finder, encoding='utf-8')
    paths = ['/uk-pharmacy/'] + [f"/uk-pharmacy/{p['slug']}/" for p in P]
    (ROOT / 'cms/server/uk-pharmacy-paths.js').write_text('// scripts/uk_pharmacy/build.py 가 생성\nexport const UK_PHARMACY_PATHS=' + json.dumps(paths) + ';\nexport const UK_PHARMACY_UPDATED=' + json.dumps(UPDATED) + ';\n', encoding='utf-8')
    print('built hub +', len(P), 'detail pages')


if __name__ == '__main__':
    main()
