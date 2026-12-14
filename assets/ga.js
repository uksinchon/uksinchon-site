/* 구글 애널리틱스 4 (uksinchon.com 방문 분석)
   - 페이지 조회는 GA4가 자동 기록하고, 아래에서 메뉴·상담 버튼 클릭만 이름표를 붙여 추가로 보냅니다.
   - 상담 신청서·체크인에 입력한 이름·연락처·성적 같은 내용은 절대 보내지 않습니다.
   - 직원 관리자 화면(/admin)과 미리보기 주소에서는 동작하지 않습니다. */
(() => {
  'use strict';
  const ID = 'G-FBLBDLHWR4';
  const hosts = ['uksinchon.com', 'www.uksinchon.com'];
  if (!hosts.includes(location.hostname) || location.pathname.startsWith('/admin')) {
    window.ukTrack = () => {};
    return;
  }

  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', ID);

  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
  document.head.appendChild(s);

  // 다른 스크립트(상담 신청 완료 등)에서 부르는 공통 함수. 값은 짧은 이름표만 보낸다.
  const clean = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  window.ukTrack = (name, params) => {
    try { window.gtag('event', name, params || {}); } catch (e) { /* 분석 실패는 화면에 영향 없음 */ }
  };

  // 메뉴·상담 버튼 클릭: 링크 주소 종류만 보고 이름표를 정한다 (입력값은 읽지 않음).
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    const label = clean(a.textContent);
    const where = a.closest('header, .site-top, .top, nav') ? 'menu'
      : a.closest('footer, .site-footer, .footer') ? 'footer'
      : a.closest('.mobile-contact') ? 'bottom_bar'
      : a.closest('.promo-banner') ? 'note_banner'
      : 'content';
    if (href.startsWith('tel:')) return window.ukTrack('phone_click', { link_location: where });
    if (/pf\.kakao\.com/.test(href)) return window.ukTrack('kakao_click', { link_location: where });
    if (/\/counsel\/?($|[?#])/.test(href)) return window.ukTrack('consult_click', { link_location: where, link_text: label });
    if (/\/(black-friday|hello-uk|study-path|uk-pharmacy\/finder)\/?/.test(href)) {
      return window.ukTrack('checkin_click', { link_location: where, link_url: href.split('?')[0], link_text: label });
    }
    if (where === 'menu' || where === 'footer' || where === 'bottom_bar') {
      window.ukTrack('menu_click', { link_location: where, link_url: href.split('?')[0], link_text: label });
    }
  }, true);
})();
