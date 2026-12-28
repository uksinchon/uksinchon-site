/** Staff-only internal pages: fictional accounts and content on a local SQLite stand-in for D1. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {SCHEMA} from '../cms/server/schema.js';
import {handleCMS} from '../cms/server/api.js';
import {INTERNAL_SCHEMA} from '../cms/server/internal-pages.js';
import {onRequest} from '../functions/admin/[[path]].js';
const sql=new DatabaseSync(':memory:');
const wrap=q=>{let a=[];const st={bind(...x){a=x;return st;},async run(){sql.prepare(q).run(...a);return {};},async all(){return {results:sql.prepare(q).all(...a)};},async first(){return sql.prepare(q).get(...a)??null;}};return st;};
const db={prepare:wrap,async batch(l){for(const s of l)await s.run();return [];}};
for(const q of SCHEMA)sql.exec(q);
const stamp=new Date().toISOString(),later=new Date(Date.now()+3600000).toISOString(),past=new Date(Date.now()-1000).toISOString();
sql.prepare('INSERT INTO cms_bootstrap(id,created_at) VALUES(1,?)').run(stamp);
const add=(id,role,{must=0,active=1,until=later,name=id}={})=>{
 sql.prepare('INSERT INTO cms_users(id,email,name,role,password_salt,password_hash,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,id+'@example.test',name,role,'s','h',active,must,stamp);
 sql.prepare('INSERT INTO cms_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update('tok-'+id).digest('base64'),id,until);
};
add('boss','admin');add('staff','author',{name:'<b>$& 직원</b>'});add('fresh','author',{must:1});add('left','author',{active:0});add('stale','author',{until:past});
const env={CMS_DB:db},cookie=id=>id?{Cookie:'__Host-cms_session=tok-'+id}:{};
const list=async id=>{const r=await handleCMS({request:new Request('https://site.example.test/api/cms/internal-pages',{headers:cookie(id)}),env});return {status:r.status,body:await r.text()};};
const page=async(id,path='/admin/internal/guide',method='GET')=>{const r=await onRequest({request:new Request('https://site.example.test'+path,{method,headers:cookie(id)}),env,next(){throw new Error('must not fall through to static files');}});return {status:r.status,headers:r.headers,body:await r.text()};};
assert.equal((await list('staff')).body,'{"pages":[]}');assert.equal((await page('staff')).status,404);
console.log('PASS nothing breaks before the table exists');
sql.exec(INTERNAL_SCHEMA);
const put=(slug,title,html,sort)=>sql.prepare('INSERT INTO cms_internal_pages(slug,title,html,sort,updated_at) VALUES(?,?,?,?,?)').run(slug,title,html,sort,stamp);
put('guide','가상 안내','<p>SECRET-CONTENT</p><input value="{{STAFF_NAME}}">',1);put('../bad','나쁜 주소','x',0);
for(const id of ['boss','staff']){
 assert.equal((await list(id)).body,'{"pages":[{"slug":"guide","title":"가상 안내"}]}');
 const r=await page(id);assert.equal(r.status,200);assert(r.body.includes('SECRET-CONTENT'));
 assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert(/connect-src 'none'/.test(r.headers.get('Content-Security-Policy')));assert(/noindex/.test(r.headers.get('X-Robots-Tag')));
}
assert((await page('staff')).body.includes('value="&#60;b&#62;$&#38; 직원&#60;/b&#62;"'));
console.log('PASS administrators and staff see the menu and the page, with their own name escaped');
for(const id of [null,'fresh','left','stale','nobody'])for(const path of ['/admin/internal/guide','/admin/internal/guide/','/admin/internal','/admin/internal/none']){
 const r=await page(id,path);assert.equal(r.status,302,id+path);assert.equal(r.headers.get('Location'),'/admin/');assert.equal(r.body,'');
}
for(const id of [null,'fresh','left','stale']){const r=await list(id);assert([401,403].includes(r.status));assert(!r.body.includes('가상 안내'));}
console.log('PASS signed-out, expired, disabled and temporary-password accounts receive neither');
for(const path of ['/admin/internal','/admin/internal/none','/admin/internal/a/b','/admin/internal/..%2Fbad'])assert.equal((await page('staff',path)).status,404,path);
assert.equal((await page('staff','/admin/internal/guide','POST')).status,404);
const routes=JSON.parse(readFileSync(new URL('../_routes.json',import.meta.url),'utf8'));for(const p of ['/admin/internal','/admin/internal/*'])assert(routes.include.includes(p));
console.log('PASS unknown addresses return 404 and every internal address goes through the login check');
