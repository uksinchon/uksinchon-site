/** Owner-only student board: fictional accounts and students on a local SQLite stand-in for D1. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {SCHEMA} from '../cms/server/schema.js';
import {handleCMS} from '../cms/server/api.js';
import {onRequest} from '../functions/admin/[[path]].js';
const sql=new DatabaseSync(':memory:');
const wrap=q=>{let a=[];const st={bind(...x){a=x;return st;},async run(){sql.prepare(q).run(...a);return {};},async all(){return {results:sql.prepare(q).all(...a)};},async first(){return sql.prepare(q).get(...a)??null;}};return st;};
const db={prepare:wrap,async batch(l){for(const s of l)await s.run();return [];}};
for(const q of SCHEMA)sql.exec(q);
const stamp=new Date().toISOString(),later=new Date(Date.now()+3600000).toISOString();
sql.prepare('INSERT INTO cms_bootstrap(id,created_at) VALUES(1,?)').run(stamp);
const add=(id,role,must=0)=>{
 sql.prepare('INSERT INTO cms_users(id,email,name,role,password_salt,password_hash,must_change,created_at) VALUES(?,?,?,?,?,?,?,?)').run(id,id+'@example.test',id,role,'s','h',must,stamp);
 sql.prepare('INSERT INTO cms_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(createHash('sha256').update('tok-'+id).digest('base64'),id,later);
};
add('owner','admin');add('second','admin');add('staff','author');
const O='https://site.example.test',full={OWNER_LINK_EMAIL:' Owner@Example.test '};
const headers=(id,body)=>({...(id?{Cookie:'__Host-cms_session=tok-'+id}:{}),...(body?{Origin:O,'Content-Type':'application/json'}:{})});
const call=async(id,method='GET',path='students',body,env=full)=>{const r=await handleCMS({request:new Request(O+'/api/cms/'+path,{method,headers:headers(id,body),body:body&&JSON.stringify(body)}),env:{CMS_DB:db,...env}});return {status:r.status,body:await r.json()};};
const page=async(id,path,env=full)=>{const r=await onRequest({request:new Request(O+path,{headers:headers(id)}),env:{CMS_DB:db,...env},next:async()=>new Response('SHELL')});return {status:r.status,body:await r.text(),h:r.headers};};
const kid={name:'가상학생',intake:'2027-09',status:'active',stage:'CAS',due:'2027-01-08',wish:'가상대학'};
const made=await call('owner','POST','students',kid);assert.equal(made.status,200);assert.equal(made.body.rev,1);
assert.equal((await call('owner')).body.students[0].name,'가상학생');assert.deepEqual((await call('owner','GET','students/menu')).body,{show:true});
for(const p of ['/admin/students','/admin/students/','/admin/students.html']){const r=await page('owner',p);assert.equal(r.body,'SHELL');assert.equal(r.h.get('Cache-Control'),'private, no-store');}
console.log('PASS the owner can open, add and read students');
for(const id of ['second','staff',null]){
 for(const [m,p,b] of [['GET','students'],['POST','students',kid],['PUT','students/'+made.body.id,{...kid,rev:1}]]){const r=await call(id,m,p,b);assert([401,403].includes(r.status),id+m);assert(!JSON.stringify(r.body).includes('가상'));}
 const menu=await call(id,'GET','students/menu');assert(menu.status===401||menu.body.show===false);
 for(const p of ['/admin/students','/admin/students/','/admin/students.html']){const r=await page(id,p);assert.equal(r.status,302);assert.equal(r.body,'');}
}
for(const env of [{},{OWNER_LINK_EMAIL:''}]){assert.equal((await call('owner','GET','students',null,env)).status,403);assert.equal((await page('owner','/admin/students',env)).status,302);}
sql.prepare("UPDATE cms_users SET must_change=1 WHERE id='owner'").run();assert.equal((await call('owner')).status,403);assert.equal((await page('owner','/admin/students')).status,302);sql.prepare("UPDATE cms_users SET must_change=0 WHERE id='owner'").run();
assert.equal(sql.prepare('SELECT count(*) n FROM cms_students').get().n,1);
console.log('PASS another administrator, staff, signed-out visitors and missing settings receive nothing');
const id=made.body.id,up=await call('owner','PUT','students/'+id,{...kid,name:'가상학생 둘',rev:1});assert.equal(up.body.rev,2);
const stale=await call('owner','PUT','students/'+id,{...kid,name:'늦은 저장',rev:1});assert.equal(stale.status,409);
assert.equal((await call('owner')).body.students[0].name,'가상학생 둘');
assert.deepEqual(sql.prepare('SELECT rev,json_extract(data,\'$.name\') n FROM cms_student_log ORDER BY rev').all().map(r=>[r.rev,r.n]),[[1,'가상학생'],[2,'가상학생 둘']]);
console.log('PASS edits keep a history and a stale window cannot overwrite');
for(const b of [{name:' '},{intake:'2027'},{intake:'2027-13'},{due:'2027-02-30'},{due:'내일'},{status:'x'},{stage:'x'},{wish:'가'.repeat(1501)}])assert.equal((await call('owner','POST','students',{...kid,...b})).status,400,JSON.stringify(b).slice(0,40));
assert.equal((await call('owner','PUT','students/none',{...kid,rev:1})).status,404);assert.equal((await call('owner','DELETE','students/'+id,kid)).status,405);
const routes=JSON.parse(readFileSync(new URL('../_routes.json',import.meta.url),'utf8'));for(const p of ['/admin/students','/admin/students/','/admin/students.html'])assert(routes.include.includes(p));
console.log('PASS wrong values are refused and every address goes through the owner check');
