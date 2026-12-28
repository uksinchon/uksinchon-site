// 로그인한 직원만 보는 업무 안내 페이지. 이 저장소는 공개이므로 내용은 CMS_DB의 cms_internal_pages에만 둔다.
export const INTERNAL_SCHEMA='CREATE TABLE IF NOT EXISTS cms_internal_pages (slug TEXT PRIMARY KEY, title TEXT NOT NULL, html TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL)';
export const SLUG=/^[a-z0-9][a-z0-9-]{0,39}$/;
// 연결(fetch), 외부 스크립트, 폼 전송을 모두 막는다. 페이지에 적은 고객 정보가 밖으로 나가지 않는다.
export const PAGE_HEADERS={'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"};
const missing=e=>String(e).includes('no such table');
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
export async function internalPages(db){
 try{return (await db.prepare('SELECT slug,title FROM cms_internal_pages ORDER BY sort,title').all()).results.filter(p=>SLUG.test(p.slug));}
 catch(e){if(missing(e))return [];throw e;}
}
export async function internalPage(db,slug,user){
 if(!SLUG.test(slug))return null;
 try{const row=await db.prepare('SELECT html FROM cms_internal_pages WHERE slug=?').bind(slug).first();return row?row.html.replaceAll('{{STAFF_NAME}}',()=>escape(user.name)):null;}
 catch(e){if(missing(e))return null;throw e;}
}
