/** Student board (owner sees all, each handler sees only their own students): fictional accounts and students on a local SQLite stand-in for D1. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {SCHEMA} from '../cms/server/schema.js';
import {handleCMS} from '../cms/server/api.js';
import {TRACKS,STAGES,progress,trackOf,stepsFromStage,contactState,today,plus} from '../cms/server/student-steps.js';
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
assert.equal((await call('owner')).body.students[0].name,'가상학생');assert.deepEqual((await call('owner','GET','students/menu')).body,{show:true,waiting:0});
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
assert.equal((await page('staff','/admin/students')).body,'SHELL');assert.equal((await page('second','/admin/students')).status,302);assert.deepEqual((await call('staff','GET','students/menu')).body,{show:true,waiting:0});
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

// 과정별 순서와 지금 단계
for(const t of TRACKS){const at=t.steps.map(x=>STAGES.indexOf(x.stage));assert(at.every((n,i)=>n>0&&(!i||n>=at[i-1])),t.id+' order');assert.equal(new Set(t.steps.map(x=>x.k)).size,t.steps.length);assert(t.steps.filter(x=>x.who==='s').every(x=>x.say),t.id+' say');}
for(const [c,id] of [['석사','master'],['학사','ug'],['박사','phd'],['파운데이션','found'],['FOC','foc'],['어학연수','lang'],['Prep','etc'],['','etc']])assert.equal(trackOf({course:c}).id,id);
assert.equal(trackOf({course:'석사',track:'lang'}).id,'lang');
const P=(steps,x={})=>progress({course:'석사',steps,...x}),d1={s:'done'};
assert.deepEqual([P({}).stage,P({}).next.length],['',0]);assert.equal(P({},{stage:'상담'}).next[0],'goal');assert.equal(P({goal:d1}).stage,'학교 선정');
let g=P({goal:d1,pick:d1,agree:{s:'na'},guide:d1,pass:d1});assert.equal(g.stage,'서류 준비');assert.equal(g.next[0],'grade');assert.equal(g.total,TRACKS.find(t=>t.id==='master').steps.length-1);
g=P({...stepsFromStage({course:'석사',stage:'CAS'}),tag:undefined});assert.equal(g.stage,'CAS');assert.equal(g.next[0],'tag');
for(const st of STAGES.slice(2))if(st!=='등록과 송금')assert.equal(P(stepsFromStage({course:'석사',stage:st})).stage,st);
const every=Object.fromEntries(trackOf({course:'석사'}).steps.map(x=>[x.k,d1]));assert.equal(P(every).stage,'입학');assert.equal(P(every).next.length,0);assert.equal(P(every).done,P(every).total);
const S1=async(b,who='owner')=>call(who,'POST','students',{name:'단계학생',intake:'2027-09',course:'석사',status:'active',handler:'담당다',tasks:[],apps:[],...b});
let k=(await S1({steps:{goal:{s:'done',at:'2026-12-01'},send:{s:'done',at:'2026-12-02',proof:'접수 메일'},dep:{s:'done'},pass:{s:'ok'},ref:{due:'2027-01-05'},eng:{s:'na'},ghost:{s:'done'}}})).body;
assert.deepEqual([k.steps.goal.s,k.steps.send.s,k.steps.dep.s,k.steps.pass.s,k.steps.ref.s,k.steps.eng.s,k.steps.ghost],['done','ok','done','done','','na',undefined]);assert.equal(k.stage,'오퍼 받음');
const {steps:_s,go:_g,...oldPage}=k;const kept=(await call('owner','PUT','students/'+k.id,{...oldPage,rev:1})).body;assert.deepEqual(kept.steps,k.steps);assert.equal(kept.stage,k.stage);
for(const steps of [[],'가',{goal:{s:'x'}},{goal:{s:'done',at:'2027-02-30'}},{goal:{due:'내일'}}])assert.equal((await S1({steps})).status,400);assert.equal((await S1({track:'x'})).status,400);
console.log('PASS every course has its own order, and the stage and next steps follow from what is finished');
// 연락 기록과 다시 연락할 날
const T0=today(),talk=(who,id,b,x='')=>call(who,'POST',`students/${id}/contacts${x}`,b),get=async id=>(await call('owner')).body.students.find(s=>s.id===id).contact;
assert.deepEqual(await get(k.id),{last:null,due:'',promised:false,count:0});
let c=await talk('third',k.id,{at:plus(T0,-20),how:'kakao',note:'서류 안내'});assert.equal(c.status,200);assert.equal(c.body.student.contact.due,plus(T0,-6));assert.equal(c.body.contacts[0].by_name,'담당다');
assert.equal((await call('third','GET','students/menu')).body.waiting,1);
c=await talk('third',k.id,{at:T0,how:'miss'});assert.equal(c.body.student.contact.last.at,plus(T0,-20));assert.equal(c.body.student.contact.due,plus(T0,3));
c=await talk('third',k.id,{at:T0,how:'phone',note:'통화',next:plus(T0,40)});assert.deepEqual([c.body.student.contact.last.at,c.body.student.contact.due,c.body.student.contact.promised],[T0,plus(T0,40),true]);
c=await talk('third',k.id,{},'/'+c.body.contacts[0].id);assert.equal(c.body.contacts[0].void,1);assert.equal(c.body.student.contact.due,plus(T0,3));assert.equal(c.body.contacts.length,3);
assert.equal((await call('owner')).body.students.find(s=>s.id===k.id).rev,2);
for(const b of [{},{at:plus(T0,1),how:'kakao'},{at:T0,how:'x'},{at:T0,how:'plan'},{at:T0,how:'mail',next:plus(T0,-1)},{at:'2027-02-30',how:'mail'},{at:T0,how:'mail',note:'가'.repeat(1001)}])assert.equal((await talk('owner',k.id,b)).status,400);
sql.prepare("UPDATE cms_users SET active=1 WHERE id='staff'").run();
for(const who of ['staff','second',null])for(const [m,x,b] of [['GET','',null],['POST','',{at:T0,how:'mail'}],['POST','/'+c.body.contacts[1].id,{}]]){const r=await call(who,m,`students/${k.id}/contacts${x}`,b);assert([401,403,404].includes(r.status));assert(!JSON.stringify(r.body).includes('서류 안내'));}
assert.equal((await call('owner','GET',`students/${k.id}/contacts`)).body.contacts.filter(x=>x.void).length,1);
assert.equal((await call('staff','POST','students/wait',{days:{'상담':3}})).status,403);for(const days of [{x:3},{'상담':0},{'상담':1.5},{'상담':181}])assert.equal((await call('owner','POST','students/wait',{days})).status,400);
assert.equal((await call('owner','POST','students/wait',{days:{'오퍼 받음':2,'':9}})).body.wait['오퍼 받음'],2);assert.equal((await call('third')).body.wait[''],9);
const R=(rows,st='CAS',status='active')=>contactState(rows,st,status,{CAS:7}),one={at:'2026-12-01',how:'mail',note:'',next:''};
assert.equal(R([one]).due,'2026-12-08');assert.equal(R([one],'CAS','hold').due,'');assert.equal(R([{...one,next:'2027-03-01'}],'CAS','hold').due,'2027-03-01');assert.equal(R([{...one,next:'2027-03-01'}],'CAS','closed').due,'');
assert.equal(R([{...one,at:'2026-12-10'},one]).last.at,'2026-12-10');
console.log('PASS contacts stay with the right handler, set the next reminder and are cancelled, not deleted');
