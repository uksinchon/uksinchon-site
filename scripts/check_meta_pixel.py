"""Browser checks with a mocked Meta library; sends no real events.

Requires Playwright and /usr/bin/chromium.
Run: python3 scripts/check_meta_pixel.py
"""
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
FAKE_ID = '123456789012345'
KEY = 'uk-sinchon-meta-consent'
checks = []


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def passed(name):
    checks.append(name)
    print('PASS', name, flush=True)


def run():
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT)))
    worker = Thread(target=server.serve_forever, daemon=True)
    worker.start()
    base = 'http://127.0.0.1:' + str(server.server_port)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])

            def context(config=None, storage_blocked=False, delayed=False, failed=False, javascript=True):
                ctx = browser.new_context(viewport={'width':390,'height':950}, java_script_enabled=javascript)
                stats = {'meta_requests': 0, 'unexpected': []}
                if config is not None:
                    ctx.route('**/assets/meta-pixel-config.js', lambda route: route.fulfill(
                        status=200, content_type='application/javascript',
                        body='window.UK_META_PIXEL_CONFIG=' + json.dumps(config)))
                mock = """window.__metaCalls=window.__metaCalls||[];
window.fbq.callMethod=function(){window.__metaCalls.push(Array.from(arguments));};"""

                def network(route):
                    url = route.request.url
                    if url == 'https://connect.facebook.net/en_US/fbevents.js':
                        stats['meta_requests'] += 1
                        if failed:
                            route.abort()
                        elif delayed:
                            stats['held_route'] = route
                            stats['held_body'] = mock
                        else:
                            route.fulfill(status=200, content_type='application/javascript', body=mock)
                    elif urlsplit(url).netloc == urlsplit(base).netloc:
                        route.fallback()
                    elif url.startswith('https://cdn.jsdelivr.net/gh/orioncactus/pretendard'):
                        route.abort()  # 글꼴 CDN: 추적과 무관
                    else:
                        stats['unexpected'].append(url)
                        route.abort()
                ctx.route('**/*', network)
                if storage_blocked:
                    ctx.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new Error('test: storage blocked');}})")
                return ctx, stats

            def calls(page, pixel_id=FAKE_ID):
                page.wait_for_function("(window.__metaCalls||[]).some(x=>x[0]==='track')")
                actual = page.evaluate('window.__metaCalls')
                assert actual == [['set','autoConfig','false',pixel_id],['init',pixel_id],['track','PageView']], actual
                assert page.locator('#uk-meta-consent, .uk-meta-panel, .uk-meta-settings').count() == 0
                assert '맞춤 광고를 위한 방문 정보 사용' not in page.locator('body').inner_text()
                return actual

            enabled = {'enabled': True, 'pixelId': FAKE_ID}
            ctx,stats=context();page=ctx.new_page();page.goto(base+'/',wait_until='networkidle')
            actual=page.evaluate('window.UK_META_PIXEL_CONFIG')
            assert actual == {'enabled':True,'pixelId':'1634770791440664'}
            calls(page, actual['pixelId']);assert stats['meta_requests']==1
            ctx.close();passed('production ID starts automatically with no banner or fabricated consent call')

            ctx,stats=context({'enabled':False,'pixelId':FAKE_ID})
            page=ctx.new_page();page.goto(base+'/uk-pharmacy/',wait_until='networkidle')
            assert stats['meta_requests']==0 and page.locator('#diag-form').is_visible()
            assert page.locator('#uk-meta-consent').count()==0
            ctx.close();passed('disabled configuration leaves consultation usable without Meta requests')

            for invalid in [{}, {'enabled':True,'pixelId':''}, {'enabled':True,'pixelId':123456789012345},
                            {'enabled':True,'pixelId':'0'*15}]:
                ctx,stats=context(invalid);page=ctx.new_page();page.goto(base+'/uk-pharmacy/',wait_until='networkidle')
                assert stats['meta_requests']==0
                ctx.close()
            passed('missing, numeric and invalid pixel IDs cannot initialize tracking')

            ctx,stats=context(enabled)
            routes = ['/', '/index.html', '/#team', '/#notes', '/#diagnosis', '/uk-pharmacy/', '/uk-pharmacy/index.html', '/seminar-2027/', '/seminar-2027/index.html#apply']
            for suffix in routes:
                page=ctx.new_page()
                page.goto(base+suffix,wait_until='networkidle');calls(page)
                assert not page.evaluate('document.documentElement.scrollWidth>innerWidth')
                if suffix.startswith('/seminar-2027/'):
                    assert page.locator('[data-registration-link]').get_attribute('href').endswith('#seminar')
                page.close()
            assert stats['meta_requests']==len(routes)
            ctx.close();passed('home, UK pharmacy guide and seminar routes initialize one PageView each without mobile overlays')

            ctx,stats=context(enabled);page=ctx.new_page();page.goto(base+'/uk-pharmacy/',wait_until='networkidle')
            expected=calls(page)
            page.locator('#diag-form input[name=naesin]').fill('4.2')
            page.locator('#diag-form input[name=suneung]').fill('5')
            page.locator('#diag-form button[type=submit]').click()
            page.wait_for_selector('#diag-result .r-send', state='attached')
            assert page.evaluate('window.__metaCalls')==expected
            assert stats['unexpected']==[]
            assert page.evaluate('localStorage.length')==0
            ctx.close();passed('self-diagnosis still works and sends no grades, Lead or extra event; no consent record is written')

            ctx,stats=context(enabled);page=ctx.new_page();page.goto(base+'/uk-pharmacy/finder/?utm_source=instagram&utm_medium=paid_social',wait_until='networkidle')
            expected=calls(page)
            page.click('#rx-start');page.click('.rx-opt[data-v=g3]');page.wait_for_selector('[data-screen=grade].is-on')
            page.click('[data-next=subj]');page.click('.rx-opt[data-subj=chem]');page.click('[data-next=goal]')
            page.click('.rx-opt[data-v=kr]');page.wait_for_selector('[data-screen=budget].is-on');page.click('.rx-opt[data-q=budget][data-v=""]')
            page.wait_for_selector('[data-screen=result].is-on',timeout=6000)
            assert page.evaluate('window.__metaCalls')==expected  # 성적 입력·결과까지 추가 이벤트 없음
            page.evaluate("document.getElementById('rx-kakao').addEventListener('click',e=>e.preventDefault())")
            page.click('#rx-kakao')
            assert page.evaluate('window.__metaCalls')==expected+[['track','Contact']]  # 매개변수 없는 Contact 한 번
            page.evaluate("window.ukMetaTrack('Lead')")
            assert page.evaluate('window.__metaCalls')==expected+[['track','Contact']]
            assert stats['unexpected']==[] and page.evaluate('localStorage.length')==0
            ctx.close()
            ctx,stats=context(enabled);page=ctx.new_page();page.goto(base+'/uk-pharmacy/',wait_until='networkidle')
            expected=calls(page);page.evaluate("window.ukMetaTrack('Contact')")
            assert page.evaluate('window.__metaCalls')==expected
            ctx.close();passed('finder sends PageView, then only a parameter-free Contact on the KakaoTalk button; no grades, and no Contact outside the finder')

            for suffix in ['/uk-pharmacy/?email=private%40example.test','/uk-pharmacy/#private-student-data',
                           '/assets/uk-pharmacy.css', '/uk-pharmacy/?utm_source=private%40example.test']:
                ctx,stats=context(enabled);page=ctx.new_page();page.goto(base+suffix,wait_until='networkidle')
                assert stats['meta_requests']==0
                ctx.close()
            passed('unexpected URL queries, hashes and paths suppress Meta requests')

            ctx,stats=context(enabled);page=ctx.new_page()
            page.goto(base+'/uk-pharmacy/finder/?utm_source=meta&utm_medium=paid&utm_content=reel_student&utm_id=120&email=private%40example.test&fbclid=test_click_id#private',wait_until='networkidle')
            calls(page);assert stats['meta_requests']==1
            assert page.url.endswith('/uk-pharmacy/finder/?utm_source=meta&utm_medium=paid&utm_content=reel_student&utm_id=120&fbclid=test_click_id'), page.url
            ctx.close();passed('finder ad landing drops unknown URL values first, then still sends PageView')

            ctx,stats=context(enabled);page=ctx.new_page()
            page.goto(base+'/uk-pharmacy/?utm_source=studygroup&utm_medium=paid_social&fbclid=test_click_id',wait_until='networkidle')
            calls(page);assert stats['meta_requests']==1
            ctx.close();passed('valid campaign tags and click identifiers support automatic PageView')

            ctx,stats=context(enabled,storage_blocked=True);page=ctx.new_page()
            page.goto(base+'/uk-pharmacy/',wait_until='networkidle');calls(page)
            assert page.locator('#diag-form').is_visible()
            ctx.close();passed('automatic initialization works with browser storage blocked')

            ctx,stats=context(enabled);page=ctx.new_page();page.goto(base+'/',wait_until='networkidle');calls(page)
            for choice in ['denied','granted']:
                saved={'version':1,'pixelId':FAKE_ID,'choice':choice,'at':1}
                page.evaluate('(x)=>localStorage.setItem(x.key,JSON.stringify(x.data))', {'key':KEY,'data':saved})
                page.reload(wait_until='networkidle');calls(page)
                assert page.evaluate('(key)=>JSON.parse(localStorage.getItem(key))',KEY)==saved
            ctx.close();passed('legacy choice records are not read or rewritten as a visitor permission')

            ctx,stats=context(enabled,delayed=True);page=ctx.new_page()
            page.goto(base+'/uk-pharmacy/',wait_until='domcontentloaded')
            page.wait_for_function("document.querySelector('script[src*=fbevents]') !== null")
            page.wait_for_timeout(100)
            assert stats.get('held_route') is not None
            page.evaluate("history.replaceState(null,'','?email=private%40example.test')")
            stats['held_route'].fulfill(status=200,content_type='application/javascript',body=stats['held_body'])
            page.wait_for_function('window.__metaCalls !== undefined')
            assert page.evaluate('window.__metaCalls')==[]
            ctx.close();passed('URL is rechecked after a delayed library download before initializing')

            ctx,stats=context(enabled,failed=True);page=ctx.new_page();errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            page.goto(base+'/uk-pharmacy/',wait_until='networkidle')
            assert page.locator('#diag-form').is_visible() and not errors
            ctx.close();passed('a blocked Meta library does not break the consultation page')

            ctx,stats=context(enabled,javascript=False);page=ctx.new_page()
            page.goto(base+'/seminar-2027/',wait_until='networkidle')
            assert stats['meta_requests']==0
            assert page.locator('[data-registration-link]').is_visible()
            assert page.locator('#uk-meta-consent').count()==0
            ctx.close();passed('JavaScript-disabled seminar retains official application link without a tracking image')
            browser.close()
    finally:
        server.shutdown();server.server_close();worker.join(timeout=5)
    print(json.dumps({'passed':len(checks),'checks':checks,'real_meta_events_sent':False},ensure_ascii=False,indent=2))


if __name__=='__main__':
    run()
