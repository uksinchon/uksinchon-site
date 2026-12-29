/** Two-step sign-in: fictional accounts on a local SQLite stand-in for D1, with a fake mail binding. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pbkdf2Sync} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {SCHEMA} from '../cms/server/schema.js';
import {handleCMS} from '../cms/server/api.js';
import {onRequest} from '../functions/admin/[[path]].js';
import {buildMail} from '../workers/login-mail/mime.js';
const sql=new DatabaseSync(':memory:');
const wrap=q=>{let a=[];const st={bind(...x){a=x;return st;},async run(){sql.prepare(q).run(...a);return {};},async all(){return {results:sql.prepare(q).all(...a)};},async first(){return sql.prepare(q).get(...a)??null;}};return st;};
const db={prepare:wrap,async batch(l){for(const s of l)await s.run();return [];}};
for(const q of SCHEMA)sql.exec(q);
const stamp=new Date().toISOString(),PASS='fictional-password-1';
sql.prepare('INSERT INTO cms_bootstrap(id,created_at) VALUES(1,?)').run(stamp);
const pw=(p,s)=>pbkdf2Sync(p,s,100000,32,'sha256').toString('base64');
for(const [id,role] of [['owner','admin'],['second','admin'],['staff','author']])sql.prepare('INSERT INTO cms_users(id,email,name,role,password_salt,password_hash,created_at) VALUES(?,?,?,?,?,?,?)').run(id,id+'@example.test',id,role,'salt-'+id,pw(PASS,'salt-'+id),stamp);
let box=[],down=false;
const LOGIN_MAIL={fetch:async(_u,o)=>{if(down)return new Response('',{status:502});box.push(JSON.parse(o.body));return new Response('sent');}};
const O='https://site.example.test',env={CMS_DB:db,OWNER_LINK_EMAIL:'owner@example.test',LOGIN_MAIL};
const call=async(path,{method='POST',body={},cookie='',e=env,h={}}={})=>{const r=await handleCMS({request:new Request(O+'/api/cms/'+path,{method,headers:{Origin:O,'User-Agent':'Mozilla/5.0 (Windows NT 10.0) Chrome/140','CF-IPCountry':'KR',...h,...(cookie?{Cookie:cookie}:{}),...(method==='POST'?{'Content-Type':'application/json'}:{})},body:method==='POST'?JSON.stringify(body):undefined}),env:e});return {status:r.status,body:await r.json(),set:r.headers.getSetCookie()};};
const jar=r=>r.set.map(c=>c.split(';')[0]).join('; ');
const login=(id,cookie='',e=env)=>call('login',{body:{email:id+'@example.test',password:PASS},cookie,e});
const codeOf=()=>box.at(-1).text.match(/^[a-z2-9]{16}$/m)[0];
const wrong=c=>c.slice(0,15)+(c[15]==='a'?'b':'a');
const calm=()=>sql.exec('DELETE FROM cms_attempts');
// 켜기 전에는 지금과 똑같다
let r=await login('owner');assert.equal(r.status,200);assert.equal(r.body.user.name,'owner');const boss=jar(r);
r=await login('staff');const staff=jar(r);
for(const c of [staff,jar(await login('second')),'']){for(const [m,p] of [['GET','security'],['POST','security/recovery'],['POST','security/owner/off']]){const x=await call(p,{method:m,cookie:c,body:{password:PASS}});assert([401,403].includes(x.status));}}
const page=async c=>(await onRequest({request:new Request(O+'/admin/security.html',{headers:c?{Cookie:c}:{}}),env,next:async()=>new Response('SHELL')})).status;
assert.equal(await page(boss),200);assert.equal(await page(staff),302);assert.equal(await page(''),302);
console.log('PASS nothing changes until it is turned on, and only the owner can open the settings');
// 켜기: 비밀번호 확인, 복구 번호, 메일 도착이 먼저다
assert.equal((await call('security/staff/on',{cookie:boss,body:{password:'wrong-password-1'}})).status,400);
assert.equal((await call('security/owner/on',{cookie:boss,body:{password:PASS}})).status,400);
const recovery=(await call('security/recovery',{cookie:boss,body:{password:PASS}})).body.codes;assert.equal(new Set(recovery).size,10);assert(recovery.every(c=>/^\d{4}(-\d{4}){3}$/.test(c)));
for(const e of [env,{...env,LOGIN_MAIL:undefined}]){down=true;const x=await call('security/owner/on',{cookie:boss,body:{password:PASS},e});assert.equal(x.status,409);assert.match(x.body.error,/확인 메일/);down=false;}
assert.equal((await login('owner')).body.user.name,'owner');
for(const id of ['owner','staff'])assert.equal((await call(`security/${id}/on`,{cookie:boss,body:{password:PASS}})).status,200);
assert.equal((await call('me',{method:'GET',cookie:staff})).status,401);assert.equal((await call('me',{method:'GET',cookie:boss})).status,200);
console.log('PASS turning it on needs the password, recovery codes and a mail that really goes out');
// 메일이 아직 가지 않는 직원: 대기로 두고, 메일이 처음 나갈 때 켜진다
const row=async()=>(await call('security',{method:'GET',cookie:boss})).body.users.find(u=>u.id==='second'),two={email:'second@example.test',password:PASS};
let w=await login('second');const before=jar(w);assert.equal(w.body.mailWaiting,undefined);
down=true;w=await call('security/second/on',{cookie:boss,body:{password:PASS}});assert.equal(w.status,200);assert.equal(w.body.waiting,true);
assert.equal((await call('me',{method:'GET',cookie:before})).status,401);w=await row();assert(w.waiting&&!w.enabled_at);
for(let i=0;i<10;i++){calm();w=await login('second');assert.equal(w.body.user.name,'second');assert.equal(w.body.mailWaiting,true);}
const inside=jar(w);assert.equal((await call('login',{body:{...two,phone:true}})).status,403);
assert.equal((await call('login',{body:{...two,password:'wrong-password-1'}})).status,401);assert((await row()).waiting);
down=false;calm();w=await login('second');assert.equal(w.body.step,'code');assert.equal(w.body.user,undefined);assert.deepEqual(w.set,[]);assert.equal((await call('me',{method:'GET',cookie:inside})).status,401);
assert.equal((await call('login/code',{body:{challenge:w.body.challenge,code:codeOf()}})).body.user.name,'second');w=await row();assert(w.enabled_at&&!w.waiting);
down=true;w=await login('second');assert.equal(w.body.step,'code');assert.equal(w.body.user,undefined);assert.deepEqual(w.set,[]);
w=await call('security/second/on',{cookie:boss,body:{password:PASS}});assert.equal(w.body.waiting,undefined);assert(!(await row()).waiting);
await call('security/second/off',{cookie:boss,body:{password:PASS}});await call('security/second/on',{cookie:boss,body:{password:PASS}});assert((await row()).waiting);await call('security/second/off',{cookie:boss,body:{password:PASS}});down=false;
w=await row();assert(!w.waiting&&!w.enabled_at);assert.equal((await login('second')).body.mailWaiting,undefined);calm();
console.log('PASS an account whose mail is not ready waits without a lockout, turns on with the first mail and never falls back');
// 로그인
r=await login('staff');assert.equal(r.status,200);assert.equal(r.body.step,'code');assert.deepEqual(r.set,[]);assert.equal(r.body.user,undefined);assert.equal(r.body.sentTo,'st***@example.test');
const code=codeOf();assert.equal(box.at(-1).to,'staff@example.test');assert(!box.at(-1).subject.includes(code));assert(!JSON.stringify(r.body).includes(code));
assert(!JSON.stringify(sql.prepare('SELECT * FROM cms_login_codes').all()).includes(code));assert(!JSON.stringify(sql.prepare('SELECT * FROM cms_login_codes').all()).includes(r.body.challenge));
let c=r.body.challenge;assert.equal((await call('login/code',{body:{challenge:c,code:wrong(code)}})).status,401);
let ok=await call('login/code',{body:{challenge:c,code:` ${code.slice(0,4).toUpperCase()} ${code.slice(4)} `}});assert.equal(ok.status,200);assert.equal(ok.set.length,1);assert.equal((await call('me',{method:'GET',cookie:jar(ok)})).body.user.name,'staff');
assert.equal((await call('login/code',{body:{challenge:c,code}})).status,401);
console.log('PASS the password alone gives no session, and a code works once');
// 추측, 시간 지남, 다시 받기, 남의 번호
calm();r=await login('staff');c=r.body.challenge;const good=codeOf();const many=await Promise.all(Array.from({length:12},()=>call('login/code',{body:{challenge:c,code:wrong(good)}})));assert(many.every(x=>x.status===401));assert.equal((await call('login/code',{body:{challenge:c,code:good}})).status,401);
r=await login('staff');c=r.body.challenge;const first=codeOf();sql.exec("UPDATE cms_login_codes SET expires_at='2020-01-01T00:00:00.000Z'");assert.equal((await call('login/code',{body:{challenge:c,code:first}})).status,401);assert.equal((await call('login/resend',{body:{challenge:c}})).status,401);
r=await login('staff');c=r.body.challenge;const old=codeOf();assert.equal((await call('login/resend',{body:{challenge:c}})).body.sent,true);const fresh=codeOf();if(old!==fresh)assert.equal((await call('login/code',{body:{challenge:c,code:old}})).status,401);assert.equal((await call('login/code',{body:{challenge:c,code:fresh}})).status,200);
calm();r=await login('staff');const staffCode=codeOf();const o=await login('owner');if(codeOf()!==staffCode)assert.equal((await call('login/code',{body:{challenge:o.body.challenge,code:staffCode}})).status,401);
for(const b of [{},{challenge:'x',code:'000000'},{challenge:r.body.challenge},{challenge:r.body.challenge,code:'0'.repeat(500)},{challenge:{},code:[]}])assert.equal((await call('login/code',{body:b})).status,401);
calm();let last;for(let i=0;i<9;i++)last=await login('staff');assert.equal(last.status,429);
console.log('PASS guessing, late, replaced, foreign and malformed codes fail, and mails are limited');
// 기기 기억: 비밀번호가 바뀌면 풀린다
calm();r=await login('staff');ok=await call('login/code',{body:{challenge:r.body.challenge,code:codeOf(),remember:true}});assert.equal(ok.set.length,2);assert(ok.set.every(x=>/HttpOnly/.test(x)&&/Secure/.test(x)&&/SameSite=Lax/.test(x)&&x.startsWith('__Host-')));
const kept=ok.set.find(x=>x.includes('cms_device')).split(';')[0];let sent=box.length;assert.equal((await login('staff',kept)).body.user.name,'staff');assert.equal(box.length,sent);
assert.equal((await login('owner',kept)).body.step,'code');
assert.equal((await call('login',{body:{email:'staff@example.test',password:'wrong-password-1'},cookie:kept})).status,401);
sql.prepare("UPDATE cms_users SET password_salt='new',password_hash=? WHERE id='staff'").run(pw(PASS,'new'));assert.equal((await login('staff',kept)).body.step,'code');
calm();r=await login('staff');ok=await call('login/code',{body:{challenge:r.body.challenge,code:codeOf(),remember:true}});const kept2=ok.set.find(x=>x.includes('cms_device')).split(';')[0];assert.equal((await call('security/staff/forget',{cookie:boss,body:{password:PASS}})).status,200);assert.equal((await login('staff',kept2)).body.step,'code');
console.log('PASS a remembered device skips the code only for its own account and until the password changes');
// 휴대폰은 막고, 켜지 않은 계정은 그대로 둔다
calm();sent=box.length;const good2={email:'staff@example.test',password:PASS};
for(const [h,x] of [[{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Mobile/15E148 Safari/604.1'}],[{'User-Agent':'Mozilla/5.0 (Linux; Android 16; SM-S931N) Chrome/140 Mobile'}],[{'Sec-CH-UA-Mobile':'?1'}],[{'Sec-CH-UA-Platform':'"Android"'}],[{},{phone:true}]]){const p=await call('login',{body:{...good2,...x},h});assert.equal(p.status,403);assert.deepEqual(p.set,[]);assert.equal((await call('login',{body:{...good2,...x,password:'wrong-password-1'},h})).status,401);}
assert.equal(box.length,sent);calm();r=await login('staff');assert.equal((await call('login/code',{body:{challenge:r.body.challenge,code:codeOf(),phone:true}})).status,403);assert.equal((await call('login/code',{body:{challenge:r.body.challenge,code:codeOf()}})).status,200);
assert.equal((await call('login',{body:{email:'second@example.test',password:PASS,phone:true}})).body.user.name,'second');
const codes=[];for(let i=0;i<40;i++){calm();await login('staff');codes.push(codeOf());}assert.equal(new Set(codes).size,40);assert(codes.every(c=>/[a-z]/.test(c)&&/\d/.test(c)&&!/[01ilo]/.test(c)));
console.log('PASS phones are refused without sending mail, and every code mixes letters and digits');
// 메일이 안 될 때: 복구 번호, 끄기
calm();down=true;r=await login('owner');assert.equal(r.body.sent,false);assert.equal((await call('login/code',{body:{challenge:r.body.challenge,code:recovery[0].replaceAll('-',' ')}})).status,200);
r=await login('owner');assert.equal((await call('login/code',{body:{challenge:r.body.challenge,code:recovery[0]}})).status,401);
calm();r=await login('staff');assert.equal((await call('login/code',{body:{challenge:r.body.challenge,code:recovery[1]}})).status,401);down=false;
assert.equal((await call('security/staff/off',{cookie:boss,body:{password:PASS}})).status,200);assert.equal((await login('staff')).body.user.name,'staff');
sql.prepare("UPDATE cms_users SET active=0 WHERE id='owner'").run();calm();assert.equal((await login('owner')).status,401);sql.prepare("UPDATE cms_users SET active=1 WHERE id='owner'").run();
const seen=(await call('security',{method:'GET',cookie:boss})).body;assert.equal(seen.recoveryLeft,9);const how=new Set(seen.log.map(l=>l.how));for(const h of ['password','code','wrong','device','recovery','phone','waiting'])assert(how.has(h),h);assert.equal(seen.log[0].device,'윈도우 크롬');
const dump=JSON.stringify(['codes','devices','recovery','log'].map(t=>sql.prepare('SELECT * FROM cms_login_'+t).all()));for(const x of [...recovery.map(x=>x.replaceAll('-','')),kept.split('=')[1],kept2.split('=')[1]])assert(!dump.includes(x));
console.log('PASS recovery codes work once for the owner, staff can be switched off, and no secret is stored as is');
const routes=JSON.parse(readFileSync(new URL('../_routes.json',import.meta.url),'utf8'));for(const p of ['/admin/security','/admin/security/','/admin/security.html'])assert(routes.include.includes(p));
assert.throws(()=>buildMail({from:'login@example.test',to:'a@b.test\r\nBcc: x@y.test',subject:'s',text:'t'}));assert(!buildMail({from:'login@example.test',to:'a@b.test',subject:'s\r\nBcc: x@y.test',text:'t'}).includes('Bcc'));
console.log('PASS every address goes through the owner check and mail headers cannot be injected');
