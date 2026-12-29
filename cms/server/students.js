// 수속 고객 관리. 대표 계정만 읽고 쓴다. 이 저장소는 공개이므로 고객과 직원 이름은 코드에 적지 않고 CMS_DB에만 둔다.
export const STUDENT_SCHEMA=[
 'CREATE TABLE IF NOT EXISTS cms_students (id TEXT PRIMARY KEY, data TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL)',
 'CREATE TABLE IF NOT EXISTS cms_student_log (student_id TEXT NOT NULL, rev INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, PRIMARY KEY(student_id,rev))'];
export const STATUS=['active','hold','leave','closed'];
export const STAGES=['','상담','학교 선정','서류 준비','지원 완료','오퍼 받음','CAS','비자','출국 준비','입학'];
const TEXT={name:60,course:40,consult:20,handler:20,school:200,wish:1500,now:300,route:200,fee:500,next:300,note:3000,check:500};
const bad=(m,s=400)=>{throw Object.assign(new Error(m),{status:s});};
export function cleanStudent(b){
 const out={};
 for(const [k,max] of Object.entries(TEXT)){const v=String(b?.[k]??'').replace(/\r\n?/g,'\n').trim();if(v.length>max)bad('입력한 내용이 너무 깁니다. 줄여서 저장해 주세요.');out[k]=v;}
 if(!out.name)bad('학생 이름을 적어 주세요.');
 out.intake=String(b.intake??'').trim();if(out.intake&&!/^20\d\d-(0[1-9]|1[0-2])$/.test(out.intake))bad('입학 시기를 연도와 월로 골라 주세요.');
 out.due=String(b.due??'').trim();if(out.due&&(!/^20\d\d-\d\d-\d\d$/.test(out.due)||new Date(out.due+'T00:00:00Z').toJSON()?.slice(0,10)!==out.due))bad('기한 날짜를 확인해 주세요.');
 out.status=STATUS.includes(b.status)?b.status:bad('상태를 골라 주세요.');
 out.stage=STAGES.includes(b.stage??'')?b.stage??'':bad('진행 단계를 골라 주세요.');
 return out;
}
const view=r=>({...JSON.parse(r.data),id:r.id,rev:r.rev,updatedAt:r.updated_at,updatedBy:r.updated_by});
export async function studentsAdmin(db,parts,method,body,user){
 await db.batch(STUDENT_SCHEMA.map(q=>db.prepare(q)));
 const log=(id,rev,data,at)=>db.prepare('INSERT INTO cms_student_log(student_id,rev,data,updated_at,updated_by) SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM cms_students WHERE id=? AND rev=? AND updated_at=? AND data=?)').bind(id,rev,data,at,user.name,id,rev,at,data);
 if(parts.length===1&&method==='GET')return {stages:STAGES,students:(await db.prepare('SELECT * FROM cms_students').all()).results.map(view)};
 if(parts.length===1&&method==='POST'){
  const id=crypto.randomUUID(),data=JSON.stringify(cleanStudent(body)),at=new Date().toISOString();
  await db.batch([db.prepare('INSERT INTO cms_students(id,data,rev,updated_at,updated_by) VALUES(?,?,1,?,?)').bind(id,data,at,user.name),log(id,1,data,at)]);
  return view({id,data,rev:1,updated_at:at,updated_by:user.name});
 }
 if(parts.length===2&&method==='PUT'){
  const id=parts[1],rev=Number(body.rev),data=JSON.stringify(cleanStudent(body)),at=new Date().toISOString();
  if(!Number.isInteger(rev))bad('화면을 새로고침한 뒤 다시 저장해 주세요.');
  if(!await db.prepare('SELECT id FROM cms_students WHERE id=?').bind(id).first())bad('학생을 찾을 수 없습니다.',404);
  await db.batch([db.prepare('UPDATE cms_students SET data=?,rev=rev+1,updated_at=?,updated_by=? WHERE id=? AND rev=?').bind(data,at,user.name,id,rev),log(id,rev+1,data,at)]);
  const row=await db.prepare('SELECT * FROM cms_students WHERE id=?').bind(id).first();
  if(row.rev!==rev+1||row.updated_at!==at||row.data!==data)bad('다른 창에서 먼저 고친 내용이 있습니다. 새로고침한 뒤 다시 저장해 주세요.',409);
  return view(row);
 }
 bad('요청을 찾을 수 없습니다.',404);
}
