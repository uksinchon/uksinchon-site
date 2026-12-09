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

## UCL·KCL 원점수 계산기 (학생부 PDF)

- 자가진단에서 "UCL·KCL도 검토하고 싶어요"를 켜면 원점수 칸과 학생부 PDF 업로드가 나타난다(평소엔 숨김, 검정고시 선택 시 숨김).
- `assets/uk-pharmacy-transcript.js`가 pdf.js(`assets/vendor/pdfjs-3.11.174/`, 한국어 cMap 포함)로 **브라우저 안에서만** PDF를 읽는다. 파일 전송·저장 없음.
- "[n학년]" 머리말과 `원점수/과목평균(표준편차)` 칸을 찾아 과목·단위(학점)수·원점수를 뽑고, 체육·예술처럼 원점수가 없는 과목과 합계 행은 뺀다. 글자 단위로 쪼개진 PDF도 붙여서 읽는다.
- 결과: 전체 단순·단위수 가중 평균, 화학·생명과학·수학 평균, 학년별 표, 수정 가능한 과목표. 자가진단에는 단순·가중 중 낮은 값을 넣는다.
- 판정: UCL은 화학·생명과학 각각 70%(전체 학년), KCL은 최종 학년 화학 + (생명과학 또는 수학) 70% (`rules.json`의 `raw_subj`).
- 시험: 가상 학생부 3종(9등급제 CID 글꼴, 5등급제 CID 글꼴, 브라우저 인쇄 PDF)에서 정답과 일치. **실제 나이스·정부24 PDF로 반드시 한 번 더 확인할 것.**

### 사진·스캔 인식 (2026-12-08 추가)

- JPG·PNG 사진(여러 장)과 글자 없는 스캔 PDF는 Tesseract.js 5.1.1(한국어 best_int, `assets/vendor/tesseract-5.1.1/`)로 **기기 안에서** 인식한다. 처음 쓸 때 엔진·언어 데이터 약 7MB를 우리 사이트에서 내려받는다.
- 전처리: 흑백 → 기울기 보정(±5°) → 적응형 이진화 → 표 선 지우기. 인식 후 숫자 맥락 오인식(구분선 '|'→'1', '/' 누락 등)을 보정하고, 보정했거나 평균과 동떨어진 줄은 노란색으로 표시해 학생이 확인하게 한다.
- 가상 시험본(기울고 흐린 휴대폰 사진 2종, 이미지 스캔 PDF)에서 과목 수·원점수·학년·평균 모두 정답과 일치, 장당 약 4~5초.
- 아이폰 HEIC는 브라우저가 못 읽는 경우가 있어 JPG·화면 캡처로 안내한다.

## AI 성적 읽기 (Claude Haiku 5.5, 2026-12-08)

- 흐름: 파일 올리기 → 쪽 미리보기(“원점수”가 있는 쪽 자동 선택, 최대 8쪽) → 국외 전송 동의 체크 → "AI로 성적 읽기". 동의 전에는 아무것도 전송하지 않는다. "AI 없이 이 기기에서만 읽기"로 기존 방식도 쓸 수 있다.
- 브라우저가 고른 쪽만 긴 변 1568px JPEG로 만들어 `/api/uk-pharmacy/transcript`(`cms/server/transcript-ai.js`)로 보낸다. 함수는 Claude Messages API에 이미지와 `record_subjects` 도구(강제 호출)를 보내 과목·원점수만 받아 정리해 돌려준다. 이미지·결과는 저장하지 않고, 내용은 로그에 남기지 않는다.
- 사용량 제한: D1 `ukp_ai_usage`에 IP 해시(6시간 6회)와 사이트 전체(하루 300회) 횟수만 기록.
- Cloudflare Pages 설정(Production·Preview 모두): `UKP_ANTHROPIC_API_KEY`(암호화, 약대 전용 키 `uksinchon-ukpharmacy`. 없으면 쇼릴용 `ANTHROPIC_API_KEY`를 씀), 선택 `UKP_AI_MODEL`·`UKP_AI_DAILY_LIMIT`·`UKP_AI_IP_LIMIT`. `CMS_DB` 바인딩이 없으면 503.
- 개인정보 처리방침에 4-1 국외 이전 항목 추가(`counsel/privacy.html#ai`). 법률 검토 권장.
- 시험: 로컬 Wrangler + 모의 Claude 서버로 동의 전 미전송, 성적 쪽 1장만 전송, 잘못된 행 제거, 같은 IP 4번째 429, 동의 없는 요청 400 확인. 실제 Claude 호출은 키 등록 후 확인 필요.

## 약대 찾기 (광고 랜딩) — `/uk-pharmacy/finder/` (2026-12-09 시안)
- 인스타 릴스·메타 광고용 랜딩. 질문 5개(학년 → 성적 → 과학 과목 → 목표 → 예산)를 한 화면에 하나씩 묻고 "처방 결과"로 지원 기준 충족 학교를 보여 준다.
- 판정은 `assets/uk-pharmacy-engine.js`(가이드 자가진단과 공용)와 `uk-pharmacy/data.json`을 쓴다. 기준을 바꾸려면 `data/uk-pharmacy/rules.json` 수정 후 `python3 scripts/uk_pharmacy/build.py`.
- 화면 원본: `scripts/uk_pharmacy/finder.html`(빌드 시 `uk-pharmacy/finder/index.html` 생성), 스타일 `assets/uk-pharmacy-finder.css`, 동작 `assets/uk-pharmacy-finder.js`.
- 검색 노출 제외(`noindex`), 사이트맵 미포함 — 가이드 허브와 검색 경쟁하지 않게.
- Meta 픽셀: PageView + 카카오 상담 버튼 클릭 시 매개변수 없는 `Contact` 한 번. 성적·결과는 보내지 않는다. 메타 광고 전환 이벤트는 `Contact`로 설정.
- 광고 주소 예시: `https://uksinchon.com/uk-pharmacy/finder/?utm_source=instagram&utm_medium=paid_social&utm_campaign=pharmacy_finder&utm_content=reel01`
