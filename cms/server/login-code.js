// 2단계 로그인. 비밀번호가 맞으면 메일로 영문과 숫자가 섞인 16자리 보안코드를 보내고, 코드까지 맞아야 로그인된다. 켜진 계정은 PC에서만 로그인된다.
// 보안코드, 기억한 기기, 복구 번호는 원래 값을 저장하지 않고 해시만 저장한다.
const SCHEMA=[
 'CREATE TABLE IF NOT EXISTS cms_login_2step (user_id TEXT PRIMARY KEY, enabled_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_login_waiting (user_id TEXT PRIMARY KEY, since TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_login_codes (user_id TEXT PRIMARY KEY, id_hash TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL, tries INTEGER NOT NULL, expires_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_login_devices (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, password_salt TEXT NOT NULL, expires_at TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_login_recovery (code_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, used_at TEXT)',
 'CREATE TABLE IF NOT EXISTS cms_login_log (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, at TEXT NOT NULL, how TEXT NOT NULL, device TEXT NOT NULL, country TEXT NOT NULL)'];
const MINUTES=10,TRIES=5,DAYS=30,KEEP=90;
const bad=(s,m)=>{throw Object.assign(new Error(m),{status:s});};
const later=ms=>new Date(Date.now()+ms).toISOString();
const sha=async t=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))));
const secret=()=>[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('');
function digits(){const n=new Uint32Array(1);do crypto.getRandomValues(n);while(n[0]>=4294000000);return String(n[0]%1000000).padStart(6,'0');}
// 헷갈리는 글자(0과 o, 1과 l과 i)는 쓰지 않고, 영문과 숫자가 모두 들어가게 한다. 복구 번호는 숫자뿐이라 서로 겹치지 않는다.
const LETTERS='abcdefghjkmnpqrstuvwxyz23456789';
function mixed(){for(;;){let s='';while(s.length<16){const b=crypto.getRandomValues(new Uint8Array(1))[0];if(b<248)s+=LETTERS[b%31];}if(/[a-z]/.test(s)&&/\d/.test(s))return s;}}
// 휴대폰과 태블릿. "PC 버전으로 보기"를 켠 경우는 화면이 보내는 표시(b.phone)로 알아낸다.
const isPhone=(request,b)=>b?.phone===true||/Mobi|Android|iPhone|iPad|iPod/i.test(request.headers.get('User-Agent')||'')||request.headers.get('Sec-CH-UA-Mobile')==='?1'||/android|ios/i.test(request.headers.get('Sec-CH-UA-Platform')||'');
async function onlyPC(db,request,user,b){if(isPhone(request,b)){await log(db,request,user,'phone');bad(403,'휴대폰과 태블릿에서는 로그인할 수 없습니다. PC에서 로그인해 주세요.');}}
// 숫자 자판으로도 넣을 수 있게 숫자 16자리로 만든다.
const recovery=()=>digits()+digits()+digits().slice(2);
export const masked=e=>{const [a,d]=String(e).split('@');return a.slice(0,2)+'***@'+d;};
const ensure=db=>db.batch(SCHEMA.map(q=>db.prepare(q)));
const on=async(db,id)=>!!await db.prepare('SELECT user_id FROM cms_login_2step WHERE user_id=?').bind(id).first();
function device(request){const a=request.headers.get('User-Agent')||'';const os=/iPhone|iPad/.test(a)?'아이폰/아이패드':/Android/.test(a)?'안드로이드':/Windows/.test(a)?'윈도우':/Mac OS/.test(a)?'맥':'기타 기기';const br=/Edg\//.test(a)?'엣지':/SamsungBrowser/.test(a)?'삼성 인터넷':/Whale\//.test(a)?'웨일':/Chrome\/|CriOS/.test(a)?'크롬':/Firefox\/|FxiOS/.test(a)?'파이어폭스':/Safari\//.test(a)?'사파리':'기타 브라우저';return os+' '+br;}
const country=request=>/^[A-Z]{2}$/.test(request.headers.get('CF-IPCountry')||'')?request.headers.get('CF-IPCountry'):'';
async function log(db,request,user,how){await db.batch([db.prepare('DELETE FROM cms_login_log WHERE at<?').bind(later(-KEEP*864e5)),db.prepare('INSERT INTO cms_login_log(id,user_id,at,how,device,country) VALUES(?,?,?,?,?,?)').bind(crypto.randomUUID(),user.id,later(0),how,device(request),country(request))]);}
async function mail(env,to,subject,text){
 if(!env.LOGIN_MAIL?.fetch)return false;
 try{const r=await env.LOGIN_MAIL.fetch('https://login-mail/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({to,subject,text}),signal:AbortSignal.timeout(15000)});if(!r.ok)console.log('login mail failed',r.status);return r.ok;}
 catch(e){console.log('login mail failed',e.name);return false;}
}
async function sendCode(env,db,request,user,idHash){
 const code=mixed();
 await db.prepare('INSERT INTO cms_login_codes(user_id,id_hash,code_hash,tries,expires_at) VALUES(?,?,?,0,?) ON CONFLICT(user_id) DO UPDATE SET id_hash=excluded.id_hash,code_hash=excluded.code_hash,tries=0,expires_at=excluded.expires_at').bind(user.id,idHash,await sha(idHash+':'+code),later(MINUTES*6e4)).run();
 return mail(env,user.email,'[영국유학센터 신촌점] 로그인 보안코드',['로그인 보안코드입니다. 복사해서 로그인 화면에 붙여 넣어 주세요.','',code,'',MINUTES+'분 안에 한 번만 쓸 수 있습니다.','요청한 기기: '+device(request),'','직접 로그인하지 않았다면 비밀번호가 새어 나갔을 수 있습니다. 이 코드를 아무에게도 알려 주지 말고, 바로 비밀번호를 바꾼 뒤 대표님께 알려 주세요.'].join('\n'));
}
const codeStep=(user,id,sent)=>({step:'code',challenge:id,sentTo:masked(user.email),sent,minutes:MINUTES,days:DAYS});
// 켜면서 그 계정의 다른 로그인을 모두 끊는다. keep은 지금 쓰는 대표의 로그인.
const cutOff=(db,id,keep)=>db.prepare('DELETE FROM cms_sessions WHERE user_id=? AND token_hash<>?').bind(id,keep);
const turnOn=(db,id,keep)=>db.batch([db.prepare('INSERT OR IGNORE INTO cms_login_2step(user_id,enabled_at) VALUES(?,?)').bind(id,later(0)),db.prepare('DELETE FROM cms_login_waiting WHERE user_id=?').bind(id),cutOff(db,id,keep)]);
// 비밀번호가 맞은 다음에 부른다. 로그인시켜도 되면 null(메일을 기다리는 계정은 mailWaiting), 보안코드가 필요하면 화면에 줄 내용을 돌려준다.
export async function beginLogin(env,db,request,user,deviceToken,limit,b){
 await ensure(db);
 if(!await on(db,user.id)){
  // 대표가 켰지만 아직 메일이 가지 않는 계정. 로그인할 때마다 보내 보고, 처음 나간 때부터 보안코드를 요구한다.
  // 한 번 켜진 뒤에는 메일이 실패해도 비밀번호만으로 들어올 수 없다.
  if(!await db.prepare('SELECT user_id FROM cms_login_waiting WHERE user_id=?').bind(user.id).first()){await log(db,request,user,'password');return null;}
  await onlyPC(db,request,user,b);
  const id=secret();
  if(!await sendCode(env,db,request,user,await sha(id))){await log(db,request,user,'waiting');return {mailWaiting:true};}
  await turnOn(db,user.id,'');
  return codeStep(user,id,true);
 }
 await onlyPC(db,request,user,b);
 if(deviceToken&&deviceToken.length<=128&&await db.prepare('SELECT user_id FROM cms_login_devices WHERE token_hash=? AND user_id=? AND password_salt=? AND expires_at>?').bind(await sha(deviceToken),user.id,user.password_salt,later(0)).first()){await log(db,request,user,'device');return null;}
 await limit('login-mail:'+user.id,8);
 const id=secret(),sent=await sendCode(env,db,request,user,await sha(id));
 return codeStep(user,id,sent);
}
const waiting=async(db,b)=>{const id=String(b.challenge||'');const row=id.length===64?await db.prepare('SELECT u.*,c.id_hash FROM cms_login_codes c JOIN cms_users u ON u.id=c.user_id WHERE c.id_hash=? AND c.expires_at>? AND u.active=1').bind(await sha(id),later(0)).first():null;return row||bad(401,'인증 시간이 지났습니다. 처음부터 다시 로그인해 주세요.');};
export async function resendCode(env,db,request,b,limit){
 await ensure(db);const user=await waiting(db,b);await limit('login-mail:'+user.id,8);
 return {sent:await sendCode(env,db,request,user,user.id_hash)};
}
export async function finishLogin(db,request,b){
 await ensure(db);const user=await waiting(db,b),given=String(b.code||'').toLowerCase().replace(/[\s-]/g,'');
 await onlyPC(db,request,user,b);
 // 확인하기 전에 횟수부터 올려 동시에 여러 번 넣어도 정해진 횟수를 넘지 못하게 한다.
 if(!await db.prepare('UPDATE cms_login_codes SET tries=tries+1 WHERE id_hash=? AND tries<? RETURNING tries').bind(user.id_hash,TRIES).first())bad(401,'코드를 여러 번 잘못 넣었습니다. 처음부터 다시 로그인해 주세요.');
 let how='';
 if(given.length===16&&/[a-z]/.test(given)){if(await db.prepare('DELETE FROM cms_login_codes WHERE id_hash=? AND code_hash=? RETURNING user_id').bind(user.id_hash,await sha(user.id_hash+':'+given)).first())how='code';}
 else if(/^\d{16}$/.test(given)){if(await db.prepare('UPDATE cms_login_recovery SET used_at=? WHERE code_hash=? AND user_id=? AND used_at IS NULL RETURNING user_id').bind(later(0),await sha(user.id+':'+given),user.id).first()){how='recovery';await db.prepare('DELETE FROM cms_login_codes WHERE id_hash=?').bind(user.id_hash).run();}}
 if(!how){await log(db,request,user,'wrong');bad(401,'보안코드가 맞지 않습니다. 가장 나중에 온 메일의 코드를 넣어 주세요.');}
 await log(db,request,user,how);
 let token='';
 if(b.remember===true){token=secret();await db.batch([db.prepare('DELETE FROM cms_login_devices WHERE expires_at<?').bind(later(0)),db.prepare('INSERT INTO cms_login_devices(token_hash,user_id,password_salt,expires_at) VALUES(?,?,?,?)').bind(await sha(token),user.id,user.password_salt,later(DAYS*864e5))]);}
 return {user,token,maxAge:DAYS*86400};
}
// 대표 계정 전용 설정. checkPassword는 바꾸기 전에 대표의 비밀번호를 다시 확인한다.
export async function loginSecurity(env,db,parts,method,b,owner,tokenHash,checkPassword){
 await ensure(db);
 if(parts.length===1&&method==='GET'){
  const users=(await db.prepare('SELECT u.id,u.name,u.email,u.role,u.active,t.enabled_at,w.since waiting,(SELECT count(*) FROM cms_login_devices d WHERE d.user_id=u.id AND d.password_salt=u.password_salt AND d.expires_at>?) devices FROM cms_users u LEFT JOIN cms_login_2step t ON t.user_id=u.id LEFT JOIN cms_login_waiting w ON w.user_id=u.id ORDER BY u.created_at').bind(later(0)).all()).results;
  return {me:owner.id,users,recoveryLeft:(await db.prepare('SELECT count(*) n FROM cms_login_recovery WHERE user_id=? AND used_at IS NULL').bind(owner.id).first()).n,log:(await db.prepare('SELECT l.at,l.how,l.device,l.country,u.name FROM cms_login_log l JOIN cms_users u ON u.id=l.user_id ORDER BY l.at DESC LIMIT 60').all()).results};
 }
 if(method!=='POST')bad(404,'요청을 찾을 수 없습니다.');
 await checkPassword(b.password);
 if(parts.length===2&&parts[1]==='recovery'){
  const codes=Array.from({length:10},recovery);
  await db.batch([db.prepare('DELETE FROM cms_login_recovery WHERE user_id=?').bind(owner.id),...await Promise.all(codes.map(async c=>db.prepare('INSERT INTO cms_login_recovery(code_hash,user_id) VALUES(?,?)').bind(await sha(owner.id+':'+c),owner.id)))]);
  return {codes:codes.map(c=>c.match(/.{4}/g).join('-'))};
 }
 const target=parts.length===3?await db.prepare('SELECT * FROM cms_users WHERE id=?').bind(parts[1]).first():null;if(!target)bad(404,'계정을 찾을 수 없습니다.');
 const forget=db.prepare('DELETE FROM cms_login_devices WHERE user_id=?').bind(target.id);
 if(parts[2]==='on'){
  if(target.id===owner.id&&!(await db.prepare('SELECT count(*) n FROM cms_login_recovery WHERE user_id=? AND used_at IS NULL').bind(owner.id).first()).n)bad(400,'복구 번호를 먼저 만들어 안전한 곳에 보관해 주세요.');
  // 502로 답하면 Cloudflare가 안내 문구 대신 자기 오류 화면을 보낼 수 있어 409를 쓴다.
  // 메일이 가지 않는 주소로 켜면 로그인할 수 없게 된다. 대표 계정은 켜지 않고, 다른 계정은 메일이 갈 때까지 기다리게 한다.
  if(!await mail(env,target.email,'[영국유학센터 신촌점] 2단계 로그인을 시작합니다','다음 로그인부터 비밀번호를 넣은 뒤 이 메일 주소로 온 16자리 보안코드를 넣어야 합니다. 휴대폰과 태블릿에서는 로그인할 수 없고 PC에서만 됩니다.\n\n자주 쓰는 컴퓨터에서는 "이 기기 '+DAYS+'일 기억"을 고르면 그동안 코드를 넣지 않아도 됩니다.')){
   if(target.id===owner.id)bad(409,'이 주소로 메일을 보내지 못해 켜지 않았습니다. 이 메일로 간 Cloudflare 확인 메일의 버튼을 눌렀는지 확인한 뒤 다시 켜 주세요.');
   if(await on(db,target.id))return {ok:true};
   await db.batch([db.prepare('INSERT OR IGNORE INTO cms_login_waiting(user_id,since) VALUES(?,?)').bind(target.id,later(0)),cutOff(db,target.id,tokenHash)]);return {ok:true,waiting:true};
  }
  await turnOn(db,target.id,tokenHash);return {ok:true};
 }
 if(parts[2]==='off'){await db.batch([db.prepare('DELETE FROM cms_login_2step WHERE user_id=?').bind(target.id),db.prepare('DELETE FROM cms_login_waiting WHERE user_id=?').bind(target.id),db.prepare('DELETE FROM cms_login_codes WHERE user_id=?').bind(target.id),forget]);return {ok:true};}
 if(parts[2]==='forget'){await db.batch([forget,db.prepare('DELETE FROM cms_sessions WHERE user_id=? AND token_hash<>?').bind(target.id,tokenHash)]);return {ok:true};}
 bad(404,'요청을 찾을 수 없습니다.');
}
