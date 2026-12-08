# 영국 약대 가이드 허브 (/uk-pharmacy/)

기준일: 2026-12-08 · 브랜치 `uk-pharmacy-hub`에서 미리보기 후 지사장 확인을 거쳐 `main`에 반영한다.

## 목적

AI 검색(ChatGPT·Claude·Gemini·Perplexity)과 네이버·구글에서 "수능 4~5등급, 약대 갈 수 있을까" 같은 질문이 들어왔을 때 인용될 수 있는 정보형 허브. 방문자는 자가진단으로 내 조건에 맞는 과정을 확인하고, 결과를 카카오톡으로 보내 맞춤 상담으로 이어진다. 기존 광고 랜딩 `/pharmacy/`는 그대로 두고 서로 연결한다.

## 구성

- `/uk-pharmacy/` 허브: 짧은 답 → 국내 약대 구조 → 세 가지 선택지 비교 → 자가진단 → 영국 약사·한국 약사 경로 → 19개 과정 비교표(필터) → 비용 → 맞지 않는 경우 → FAQ 8개 → 작성자·상담
- `/uk-pharmacy/<slug>/` 대학별 상세 19개: 요약, 한눈에 보기, 파운데이션 입학 조건, 본과 진학 조건, 학비·장학금, 생활·성과, 한국 약사 면허, FAQ 3개, 비슷한 과정
- 구조화 데이터: Article(작성자 이정민 지사장), EducationalOrganization, FAQPage, BreadcrumbList, ItemList, 상세는 Course
- `robots.txt` AI 검색 크롤러 허용, `llms.txt`, 사이트맵에 20개 주소 추가

## 자료를 고칠 때

1. 엑셀(신촌점 약대 정리)을 수정한다. 엑셀 원본은 저장소에 올리지 않는다.
2. `python3 scripts/uk_pharmacy/import_xlsx.py <엑셀 경로>` → `data/uk-pharmacy/programs.json`(표시 문구)
3. 입학 등급·학비 숫자가 바뀌었으면 `data/uk-pharmacy/rules.json`(판정 규칙)도 함께 고친다.
4. `python3 scripts/uk_pharmacy/build.py` → HTML·`uk-pharmacy/data.json`·사이트맵 경로 재생성
5. `rules.json`의 `updated`와 `build.py`의 `UPDATED_KO`를 새 기준일로 바꾼다.

가져오기 규칙: '공식 공지 전·담당자 사전 안내' 문구는 공개 데이터에서 제외한다. KICL 경로는 버밍엄대 학위이므로 대학 연혁·순위는 UBP-FP 열을 쓴다. 카디프는 보건복지부 인정으로 고정(2026-08-31 목록).

## 자가진단 판정

- 브라우저에서만 계산하고 입력값을 저장·전송하지 않는다. 카카오톡 메시지는 학생이 직접 복사해 보낸다.
- 등급 규칙은 9등급제 평균 기준. 5등급제 내신은 애스턴대 공개 환산(4→2.6, 6→3.9)을 기준으로 근사 환산하고 결과에 참고용이라고 표시한다.
- 과목별 세부 등급 조건(예: 수학 4등급)은 판정하지 않고 상세 페이지에 원문으로 보여준다.
- 주소로 미리 채우기: `/uk-pharmacy/?stage=g3&naesin=4&suneung=5&focus=aston#diagnosis`
- 유입 경로(ChatGPT·네이버 등)는 referrer/utm으로 판별해 상담 메시지 끝에만 적는다.

## 확인 대기

- 실제 배포 후 구글 서치콘솔·빙 웹마스터·네이버 서치어드바이저 등록과 사이트맵 제출
- Cloudflare의 AI 크롤러 차단(봇 관리) 설정이 꺼져 있는지 운영자 확인
- 상세 페이지 학교별 공식 페이지 링크는 아직 넣지 않았다(검증된 URL만 추가)
