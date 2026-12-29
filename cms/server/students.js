// 수속 관리. 담당자는 자기가 맡은 학생만, 대표 계정은 모두 읽고 쓴다. 이 저장소는 공개이므로 고객과 직원 이름은 코드에 적지 않고 CMS_DB에만 둔다.
import {STAGES,TRACKS,STEP_KEYS,HOW,WAIT,trackOf,stepsFromStage,progress,contactState,today,plus} from './student-steps.js';
export {STAGES};
export const STUDENT_SCHEMA=[
 'CREATE TABLE IF NOT EXISTS cms_students (id TEXT PRIMARY KEY, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_student_log (student_id TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(student_id,rev))',
 'CREATE TABLE IF NOT EXISTS cms_student_staff (user_id TEXT PRIMARY KEY, handler TEXT NOT NULL UNIQUE)',
 'CREATE TABLE IF NOT EXISTS cms_student_contacts (id TEXT PRIMARY KEY, student_id TEXT NOT NULL, at TEXT NOT NULL, how TEXT NOT NULL, note TEXT NOT NULL, next TEXT NOT NULL, by_name TEXT NOT NULL, created_at TEXT NOT NULL, void INTEGER NOT NULL DEFAULT 0)',
 'CREATE INDEX IF NOT EXISTS cms_student_contacts_student ON cms_student_contacts(student_id,created_at)',
 'CREATE TABLE IF NOT EXISTS cms_student_wait (stage TEXT PRIMARY KEY, days INTEGER NOT NULL)'];
export const STATUS=['active','hold','leave','closed'];
export const TASK=['todo','done','ok'];
export const APP=['prep','sent','cond','uncond','accepted','reject','drop'];
export const ROUTE=['','direct','partner','none'];
const TEXT={name:60,course:40,consult:20,handler:20,school:200,wish:1500,now:300,route:200,fee:500,note:3000,check:500};
const bad=(m,s=400)=>{throw Object.assign(new Error(m),{status:s});};
const text=(v,max)=>{const t=String(v??'').replace(/\r\n?/g,'\n').trim();if(t.length>max)bad('입력한 내용이 너무 깁니다. 줄여서 저장해 주세요.');return t;};
const date=(v,label)=>{const t=String(v??'').trim();if(t&&(!/^20\d\d-\d\d-\d\d$/.test(t)||new Date(t+'T00:00:00Z').toJSON()?.slice(0,10)!==t))bad(label+' 날짜를 확인해 주세요.');return t;};
const list=(v,max)=>{if(v===undefined||v===null)return [];if(!Array.isArray(v)||v.length>max)bad('항목이 너무 많습니다. 끝난 항목을 지운 뒤 저장해 주세요.');return v;};
const pick=(v,all,m)=>all.includes(v)?v:bad(m);
function cleanSteps(v){
 if(!v||typeof v!=='object'||Array.isArray(v))bad('수속 단계를 확인해 주세요.');
 const proof=new Set(TRACKS.flatMap(t=>t.steps).filter(x=>x.proof).map(x=>x.k)),out={};
 for(const k of STEP_KEYS){const x=v[k];if(!x)continue;
  const y={s:pick(x.s||'',['','done','ok','past','na'],'수속 단계의 상태를 확인해 주세요.'),at:date(x.at,'끝낸'),due:date(x.due,'수속 단계 기한'),proof:text(x.proof,300)};
  if(['done','ok'].includes(y.s))y.s=proof.has(k)&&y.proof?'ok':'done';
  if(y.s||y.due||y.proof)out[k]=y;}
 return out;
}
export function cleanStudent(b,old){
 const out={};for(const [k,max] of Object.entries(TEXT))out[k]=text(b?.[k],max);
 if(!out.name)bad('학생 이름을 적어 주세요.');
 out.intake=String(b.intake??'').trim();if(out.intake&&!/^20\d\d-(0[1-9]|1[0-2])$/.test(out.intake))bad('입학 시기를 연도와 월로 골라 주세요.');
 out.status=pick(b.status,STATUS,'상태를 골라 주세요.');out.stage=pick(b.stage??'',STAGES,'진행 단계를 골라 주세요.');
 out.track=pick(b.track??old?.track??'',['',...TRACKS.map(t=>t.id)],'수속 순서를 골라 주세요.');
 // 예전 화면은 단계별 기록(steps)을 보내지 않는다. 그때는 저장된 기록을 지우지 않는다.
 out.steps=b.steps===undefined?old?.steps||stepsFromStage(out):cleanSteps(b.steps);out.stage=progress(out).stage;
 out.tasks=list(b.tasks,80).map(t=>{
  const x={text:text(t?.text,300),due:date(t?.due,'할 일 기한'),state:pick(t?.state??'todo',TASK,'할 일의 진행 상태를 골라 주세요.'),proof:text(t?.proof,300)};
  if(!x.text)bad('할 일 내용을 적거나 빈 줄을 지워 주세요.');
  if(x.state==='ok'&&!x.proof)bad(`"${x.text}"을(를) 확인됨으로 바꾸려면 증빙을 적어 주세요.`);
  return x;});
 out.apps=list(b.apps,20).map(a=>{
  const x={school:text(a?.school,120),course:text(a?.course,160),due:date(a?.due,'지원 마감'),state:pick(a?.state??'prep',APP,'지원 결과를 골라 주세요.'),route:pick(a?.route??'',ROUTE,'지원 경로를 골라 주세요.'),consent:date(a?.consent,'학생 동의'),tag:text(a?.tag,200)};
  if(!x.school)bad('지원 학교 이름을 적거나 빈 줄을 지워 주세요.');
  if(x.route==='partner'&&!x.consent&&!['prep','drop'].includes(x.state))bad(`${x.school}: 협력 유학원을 통한 지원은 학생 동의를 받은 날짜를 먼저 적어 주세요.`);
  return x;});
 return out;
}
const view=r=>{const {next,due,...d}=JSON.parse(r.data);d.track||='';d.steps||=stepsFromStage(d);const go=progress(d);d.stage=go.stage;const tasks=d.tasks||(next?[{text:next,due:due||'',state:'todo',proof:''}]:[]);return {...d,tasks,apps:d.apps||[],go,id:r.id,rev:r.rev,updatedAt:r.updated_at,updatedBy:r.updated_by};};
// 누가 어디까지 볼 수 있는지. 연결되지 않은 계정은 null.
export async function studentScope(db,user,owner){
 if(!user||user.must_change)return null;
 let row=null;try{row=await db.prepare('SELECT handler FROM cms_student_staff WHERE user_id=?').bind(user.id).first();}catch(e){if(!String(e).includes('no such table'))throw e;}
 return owner?{all:true,me:row?.handler||''}:row?{all:false,me:row.handler}:null;
}
const waits=async db=>({...WAIT,...Object.fromEntries((await db.prepare('SELECT stage,days FROM cms_student_wait').all()).results.map(r=>[r.stage,r.days]))});
const contactsOf=async(db,id)=>(await db.prepare('SELECT id,at,how,note,next,by_name,created_at,void FROM cms_student_contacts WHERE student_id=? ORDER BY created_at,rowid').bind(id).all()).results;
// 메뉴에 보일 숫자: 기한이 지난 일이 있거나 연락할 날이 된 학생 수
export async function studentsWaiting(db,scope){
 await db.batch(STUDENT_SCHEMA.map(q=>db.prepare(q)));const now=today();
 return (await everyone(db)).filter(s=>(scope.all||s.handler===scope.me)&&s.status!=='closed'&&((s.contact.due&&s.contact.due<=now)||(s.status==='active'&&[...s.tasks.filter(t=>t.state==='todo'),...s.apps.filter(a=>a.state==='prep'),...trackOf(s).steps.map(x=>s.steps[x.k]).filter(x=>x&&!x.s)].some(x=>x.due&&x.due<now)))).length;
}
async function everyone(db){
 const wait=await waits(db),by={};for(const c of (await db.prepare('SELECT student_id,at,how,note,next FROM cms_student_contacts WHERE void=0 ORDER BY created_at,rowid').all()).results)(by[c.student_id]||=[]).push(c);
 return (await db.prepare('SELECT * FROM cms_students').all()).results.map(view).map(s=>({...s,contact:contactState(by[s.id]||[],s.stage,s.status,wait)}));
}
export async function studentsAdmin(db,parts,method,body,user,scope){
 await db.batch(STUDENT_SCHEMA.map(q=>db.prepare(q)));
 const by=scope.me||user.name,mine=s=>scope.all||s.handler===scope.me;
 const handlers=(await db.prepare('SELECT handler FROM cms_student_staff ORDER BY handler').all()).results.map(r=>r.handler);
 const checked=(b,old)=>{const d=cleanStudent(b,old);if(!scope.all){d.handler=scope.me;if(old)d.consult=old.consult;}else if(d.handler&&d.handler!==old?.handler&&!handlers.includes(d.handler))bad('수속 담당을 목록에서 골라 주세요.');return JSON.stringify(d);};
 const withContact=async s=>({...s,contact:contactState((await contactsOf(db,s.id)).filter(c=>!c.void),s.stage,s.status,await waits(db))});
 const log=(id,rev,data,at)=>db.prepare('INSERT INTO cms_student_log(student_id,rev,data,updated_at,updated_by) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cms_students WHERE id=? AND rev=? AND updated_at=? AND data=?)').bind(id,rev,data,at,by,id,rev,at,data);
 if(parts.length===1&&method==='GET')return {all:scope.all,me:scope.me,handlers,stages:STAGES,tracks:TRACKS,wait:await waits(db),students:(await everyone(db)).filter(mine)};
 if(parts.length===1&&method==='POST'){
  const id=crypto.randomUUID(),data=checked(body),at=new Date().toISOString();
  await db.batch([db.prepare('INSERT INTO cms_students(id,data,rev,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,data,at,by),log(id,1,data,at)]);
  return withContact(view({id,data,rev:1,updated_at:at,updated_by:by}));
 }
 if(parts.length===2&&method==='PUT'){
  const id=parts[1],rev=Number(body.rev),at=new Date().toISOString();
  if(!Number.isInteger(rev))bad('화면을 새로고침한 뒤 다시 저장해 주세요.');
  const was=await db.prepare('SELECT * FROM cms_students WHERE id=?').bind(id).first();
  if(!was||!mine(view(was)))bad('학생을 찾을 수 없습니다.',404);
  const data=checked(body,view(was));
  await db.batch([db.prepare('UPDATE cms_students SET data=?,rev=rev+1,updated_at=?,updated_by=? WHERE id=? AND rev=?').bind(data,at,by,id,rev),log(id,rev+1,data,at)]);
  const row=await db.prepare('SELECT * FROM cms_students WHERE id=?').bind(id).first();
  if(row.rev!==rev+1||row.updated_at!==at||row.data!==data)bad('다른 창에서 먼저 고친 내용이 있습니다. 새로고침한 뒤 다시 저장해 주세요.',409);
  return withContact(view(row));
 }
 if(parts.length===2&&parts[1]==='wait'&&method==='POST'){
  if(!scope.all)bad('대표 계정만 바꿀 수 있습니다.',403);
  const days=Object.entries(body?.days||{});
  for(const [k,n] of days)if(!STAGES.includes(k)||!Number.isInteger(n)||n<1||n>180)bad('연락 주기는 1일부터 180일 사이로 적어 주세요.');
  if(days.length)await db.batch(days.map(([k,n])=>db.prepare('INSERT INTO cms_student_wait(stage,days) VALUES(?,?) ON CONFLICT(stage) DO UPDATE SET days=excluded.days').bind(k,n)));
  return {wait:await waits(db),students:(await everyone(db)).filter(mine)};
 }
 if(parts[2]==='contacts'&&parts.length<=4){
  const row=await db.prepare('SELECT * FROM cms_students WHERE id=?').bind(parts[1]).first(),s=row&&view(row);if(!s||!mine(s))bad('학생을 찾을 수 없습니다.',404);
  const answer=async()=>({student:await withContact(s),contacts:(await contactsOf(db,s.id)).reverse()});
  if(method==='GET'&&parts.length===3)return answer();
  if(method==='POST'&&parts.length===3){
   const c={at:date(body?.at,'연락한'),how:pick(body?.how,HOW,'연락 방법을 골라 주세요.'),note:text(body?.note,1000),next:date(body?.next,'다음 연락')};
   if(!c.at||c.at>today())bad('연락한 날짜를 오늘이나 지난 날짜로 적어 주세요.');
   if(c.next&&c.next<today())bad('다음 연락할 날은 오늘이나 앞으로의 날짜로 적어 주세요.');
   if(c.how==='plan'&&!c.next)bad('다음 연락할 날을 적어 주세요.');
   if(c.how==='miss'&&!c.next)c.next=plus(today(),3);
   await db.prepare('INSERT INTO cms_student_contacts(id,student_id,at,how,note,next,by_name,created_at) VALUES(?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),s.id,c.at,c.how,c.note,c.next,by,new Date().toISOString()).run();
   return answer();
  }
  // 잘못 적은 기록은 지우지 않고 취소 표시만 한다.
  if(method==='POST'&&parts.length===4){await db.prepare('UPDATE cms_student_contacts SET void=1 WHERE id=? AND student_id=?').bind(parts[3],s.id).run();return answer();}
 }
 bad('요청을 찾을 수 없습니다.',404);
}
