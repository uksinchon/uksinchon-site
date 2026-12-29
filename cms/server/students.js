// 수속 관리. 담당자는 자기가 맡은 학생만, 대표 계정은 모두 읽고 쓴다. 이 저장소는 공개이므로 고객과 직원 이름은 코드에 적지 않고 CMS_DB에만 둔다.
export const STUDENT_SCHEMA=[
 'CREATE TABLE IF NOT EXISTS cms_students (id TEXT PRIMARY KEY, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_student_log (student_id TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(student_id,rev))',
 'CREATE TABLE IF NOT EXISTS cms_student_staff (user_id TEXT PRIMARY KEY, handler TEXT NOT NULL UNIQUE)'];
export const STATUS=['active','hold','leave','closed'];
export const STAGES=['','상담','학교 선정','서류 준비','지원 완료','오퍼 받음','CAS','비자','출국 준비','입학'];
export const TASK=['todo','done','ok'];
export const APP=['prep','sent','cond','uncond','accepted','reject','drop'];
export const ROUTE=['','direct','partner','none'];
const TEXT={name:60,course:40,consult:20,handler:20,school:200,wish:1500,now:300,route:200,fee:500,note:3000,check:500};
const bad=(m,s=400)=>{throw Object.assign(new Error(m),{status:s});};
const text=(v,max)=>{const t=String(v??'').replace(/\r\n?/g,'\n').trim();if(t.length>max)bad('입력한 내용이 너무 깁니다. 줄여서 저장해 주세요.');return t;};
const date=(v,label)=>{const t=String(v??'').trim();if(t&&(!/^20\d\d-\d\d-\d\d$/.test(t)||new Date(t+'T00:00:00Z').toJSON()?.slice(0,10)!==t))bad(label+' 날짜를 확인해 주세요.');return t;};
const list=(v,max)=>{if(v===undefined||v===null)return [];if(!Array.isArray(v)||v.length>max)bad('항목이 너무 많습니다. 끝난 항목을 지운 뒤 저장해 주세요.');return v;};
const pick=(v,all,m)=>all.includes(v)?v:bad(m);
export function cleanStudent(b){
 const out={};for(const [k,max] of Object.entries(TEXT))out[k]=text(b?.[k],max);
 if(!out.name)bad('학생 이름을 적어 주세요.');
 out.intake=String(b.intake??'').trim();if(out.intake&&!/^20\d\d-(0[1-9]|1[0-2])$/.test(out.intake))bad('입학 시기를 연도와 월로 골라 주세요.');
 out.status=pick(b.status,STATUS,'상태를 골라 주세요.');out.stage=pick(b.stage??'',STAGES,'진행 단계를 골라 주세요.');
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
const view=r=>{const {next,due,...d}=JSON.parse(r.data);const tasks=d.tasks||(next?[{text:next,due:due||'',state:'todo',proof:''}]:[]);return {...d,tasks,apps:d.apps||[],id:r.id,rev:r.rev,updatedAt:r.updated_at,updatedBy:r.updated_by};};
// 누가 어디까지 볼 수 있는지. 연결되지 않은 계정은 null.
export async function studentScope(db,user,owner){
 if(!user||user.must_change)return null;
 let row=null;try{row=await db.prepare('SELECT handler FROM cms_student_staff WHERE user_id=?').bind(user.id).first();}catch(e){if(!String(e).includes('no such table'))throw e;}
 return owner?{all:true,me:row?.handler||''}:row?{all:false,me:row.handler}:null;
}
export async function studentsAdmin(db,parts,method,body,user,scope){
 await db.batch(STUDENT_SCHEMA.map(q=>db.prepare(q)));
 const by=scope.me||user.name,mine=s=>scope.all||s.handler===scope.me;
 const handlers=(await db.prepare('SELECT handler FROM cms_student_staff ORDER BY handler').all()).results.map(r=>r.handler);
 const checked=(b,old)=>{const d=cleanStudent(b);if(!scope.all){d.handler=scope.me;if(old)d.consult=old.consult;}else if(d.handler&&d.handler!==old?.handler&&!handlers.includes(d.handler))bad('수속 담당을 목록에서 골라 주세요.');return JSON.stringify(d);};
 const log=(id,rev,data,at)=>db.prepare('INSERT INTO cms_student_log(student_id,rev,data,updated_at,updated_by) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cms_students WHERE id=? AND rev=? AND updated_at=? AND data=?)').bind(id,rev,data,at,by,id,rev,at,data);
 if(parts.length===1&&method==='GET')return {all:scope.all,me:scope.me,handlers,stages:STAGES,students:(await db.prepare('SELECT * FROM cms_students').all()).results.map(view).filter(mine)};
 if(parts.length===1&&method==='POST'){
  const id=crypto.randomUUID(),data=checked(body),at=new Date().toISOString();
  await db.batch([db.prepare('INSERT INTO cms_students(id,data,rev,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,data,at,by),log(id,1,data,at)]);
  return view({id,data,rev:1,updated_at:at,updated_by:by});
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
  return view(row);
 }
 bad('요청을 찾을 수 없습니다.',404);
}
