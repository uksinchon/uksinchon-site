# 대표 전용 메뉴

글쓰기 관리(`/admin/`) 위쪽 메뉴에 대표 계정에만 보이는 링크 하나를 추가한다.

- 서버의 `GET /api/cms/owner-link`가 로그인 계정을 확인한다. 관리자이면서 이메일이 `OWNER_LINK_EMAIL`과 같을 때만 주소를 돌려준다.
- 다른 계정과 로그인하지 않은 사람에게는 메뉴도 주소도 전달하지 않는다.
- 이 저장소는 공개이므로 이메일과 주소를 코드나 문서에 적지 않는다. Cloudflare Pages Production의 Secret 두 개로만 관리한다.
  - `OWNER_LINK_EMAIL`: 메뉴를 볼 계정의 이메일
  - `OWNER_LINK_URL`: 열 주소. `https://claude.ai/`로 시작해야 한다.
- Secret을 바꾸면 다음 배포부터 적용된다. 둘 중 하나를 지우면 메뉴가 사라진다.
- 연결된 화면의 열람 권한은 claude.ai에서 따로 확인한다. 주소를 알아도 권한이 없으면 열 수 없다.

검증: `node tests/check_owner_link.mjs`
