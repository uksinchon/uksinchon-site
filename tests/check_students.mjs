/** Student board (owner sees all, each handler sees only their own students): fictional accounts and students on a local SQLite stand-in for D1. */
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
const kid={name:'가상학생',intake:'2027-09',status:'active',stage:'CAS',wish:'가상대학',tasks:[{text:'CAS 대조',due:'2027-01-08',state:'todo'}]};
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
for(const b of [{name:' '},{intake:'2027'},{intake:'2027-13'},{tasks:[{text:'가',due:'2027-02-30'}]},{tasks:[{text:'가',due:'내일'}]},{tasks:[{text:' '}]},{tasks:[{text:'가',state:'x'}]},{tasks:[{text:'가',state:'ok'}]},{tasks:'가'},{tasks:Array(81).fill({text:'가'})},{apps:[{school:''}]},{apps:[{school:'가',state:'x'}]},{apps:[{school:'가',route:'partner',state:'sent'}]},{status:'x'},{stage:'x'},{wish:'가'.repeat(1501)}])assert.equal((await call('owner','POST','students',{...kid,...b})).status,400,JSON.stringify(b).slice(0,40));
assert.equal((await call('owner','PUT','students/none',{...kid,rev:1})).status,404);assert.equal((await call('owner','DELETE','students/'+id,kid)).status,405);
// 담당자: 자기 학생만 읽고 고친다
sql.prepare("INSERT INTO cms_student_staff VALUES('owner','담당가'),('staff','담당나')").run();add('third','author');sql.prepare("INSERT INTO cms_student_staff VALUES('third','담당다')").run();
const give=async(name,handler)=>(await call('owner','POST','students',{...kid,name,handler,consult:'담당가'})).body;
const mine=await give('나의학생','담당나'),other=await give('남의학생','담당다');
let list=(await call('staff')).body;assert.equal(list.all,false);assert.equal(list.me,'담당나');assert.deepEqual(list.students.map(s=>s.name),['나의학생']);assert(!JSON.stringify(list).includes('남의학생'));
assert.equal((await call('owner')).body.students.length,3);assert.equal((await call('second')).status,403);
assert.equal((await page('staff','/admin/students')).body,'SHELL');assert.equal((await page('second','/admin/students')).status,302);assert.deepEqual((await call('staff','GET','students/menu')).body,{show:true});
const steal=await call('staff','PUT','students/'+other.id,{...kid,name:'바꿈',rev:1});assert.equal(steal.status,404);assert(!JSON.stringify(steal.body).includes('남의학생'));
assert.equal((await call('staff','PUT','students/'+id,{...kid,rev:2})).status,404);
const saved=(await call('staff','PUT','students/'+mine.id,{...kid,name:'나의학생',handler:'담당다',consult:'바꿈',rev:1})).body;assert.equal(saved.handler,'담당나');assert.equal(saved.consult,'담당가');assert.equal(saved.updatedBy,'담당나');
assert.equal((await call('staff','POST','students',{...kid,name:'새학생',handler:'담당다'})).body.handler,'담당나');
assert.equal((await call('owner','POST','students',{...kid,handler:'없는사람'})).status,400);
const moved=(await call('owner','PUT','students/'+mine.id,{...saved,handler:'담당다',rev:2})).body;assert.equal(moved.handler,'담당다');assert(!(await call('staff')).body.students.some(s=>s.id===mine.id));assert.equal((await call('third')).body.students.length,2);
assert.equal((await call('staff','PUT','students/'+mine.id,{...kid,rev:3})).status,404);
sql.prepare("UPDATE cms_users SET must_change=1 WHERE id='staff'").run();assert.equal((await call('staff')).status,403);assert.equal((await page('staff','/admin/students')).status,302);sql.prepare("UPDATE cms_users SET must_change=0 WHERE id='staff'").run();
sql.prepare("UPDATE cms_users SET active=0 WHERE id='staff'").run();assert.equal((await call('staff')).status,401);
console.log('PASS a handler reads and edits only their own students and cannot reassign them');
// 할 일과 지원 학교, 예전 자료
const rich=(await call('owner','POST','students',{...kid,tasks:[{text:'접수',state:'ok',proof:'접수 메일'},{text:'둘',due:'2027-02-01',state:'done'}],apps:[{school:'가상대',route:'partner',state:'sent',consent:'2026-12-01',tag:'포털'},{school:'나대',route:'partner',state:'prep'}]})).body;
assert.equal(rich.tasks[0].proof,'접수 메일');assert.equal(rich.apps[0].consent,'2026-12-01');
sql.prepare("INSERT INTO cms_students VALUES('old',?,1,?,'엑셀')").run(JSON.stringify({name:'예전',intake:'',status:'active',stage:'',next:'전화',due:'2027-01-05',handler:'퇴사자'}),stamp);
const old=(await call('owner')).body.students.find(s=>s.id==='old');assert.deepEqual(old.tasks,[{text:'전화',due:'2027-01-05',state:'todo',proof:''}]);assert.deepEqual(old.apps,[]);
assert.equal((await call('owner','PUT','students/old',old)).body.handler,'퇴사자');
console.log('PASS tasks need proof, partner applications need consent and older rows still open');
const routes=JSON.parse(readFileSync(new URL('../_routes.json',import.meta.url),'utf8'));for(const p of ['/admin/students','/admin/students/','/admin/students.html'])assert(routes.include.includes(p));
console.log('PASS wrong values are refused and every address goes through the owner check');
