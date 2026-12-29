// 과정별 수속 순서. 학생마다 어디까지 끝났고 다음에 무엇이 필요한지, 언제 다시 연락할지를 여기서 계산한다.
// who: s 학생이 준비, u 우리가 할 일, c 대학 답변. proof: 증빙을 적어야 확인이 끝나는 일. say: 학생에게 보내는 문구에 쓰는 말.
export const STAGES=['','상담','학교 선정','서류 준비','지원 완료','오퍼 받음','등록과 송금','CAS','비자','출국 준비','입학'];
const S={
 goal:['상담','u','희망 과정, 시기, 예산 확인'],
 pick:['학교 선정','s','지원할 대학과 과정 결정',{say:'지원할 대학과 과정 결정'}],
 agree:['학교 선정','u','협력 유학원 지원이면 설명하고 학생 동의 받기',{proof:1}],
 guide:['학교 선정','u','학교별 조건과 필요 서류 안내 메일 보내기'],
 now:['학교 선정','s','지금 과정의 성적과 진학 조건 확인',{say:'지금 다니는 과정의 최근 성적표'}],
 plan:['서류 준비','s','연구계획서 받기',{say:'연구계획서'}],
 prof:['서류 준비','s','지도교수 연락과 답변 확인',{say:'지도교수님께 연락한 결과'}],
 pass:['서류 준비','s','여권 사본 받고 유효기간 확인',{say:'여권 사본'}],
 grade:['서류 준비','s','성적증명서와 졸업(재학)증명서 받기',{say:'영문 성적증명서와 졸업(재학)증명서'}],
 eng:['서류 준비','s','영어 성적 확인',{say:'영어 성적표 (준비 중이면 시험 예정일)'}],
 minor:['서류 준비','s','만 18세 미만이면 부모 동의와 가디언 확인',{say:'만 18세 미만이면 부모님 동의서와 가디언 정보'}],
 ps:['서류 준비','s','자기소개서와 이력서 초안 받기',{say:'자기소개서와 이력서 초안'}],
 pf:['서류 준비','s','포트폴리오가 필요한 전공이면 받기',{say:'포트폴리오 (필요한 전공만)'}],
 edit:['서류 준비','u','자기소개서와 이력서 점검, 감수'],
 ref:['서류 준비','s','추천서 받기',{say:'추천서'}],
 send:['서류 준비','u','지원서 확인하고 제출',{proof:1}],
 ucas:['서류 준비','u','UCAS 지원서 확인하고 제출',{proof:1}],
 tag:['지원 완료','u','에이전트 태깅 확인 자료 받기',{proof:1}],
 result:['지원 완료','c','심사 결과 확인',{say:'대학의 심사 결과'}],
 cond:['오퍼 받음','u','오퍼 조건, 디파짓 기한, 환불 조건 확인해 안내'],
 yes:['오퍼 받음','s','오퍼 수락',{say:'오퍼 수락 여부 결정'}],
 firm:['오퍼 받음','s','UCAS에서 1순위와 2순위 대학 선택',{say:'UCAS에서 1순위(Firm)와 2순위(Insurance) 대학 선택'}],
 dep:['오퍼 받음','s','디파짓 납부 확인',{proof:1,say:'디파짓 납부와 영수증'}],
 visaguide:['오퍼 받음','u','학생비자 준비 안내 보내기 (재정, 결핵 검사)'],
 rest:['오퍼 받음','s','남은 조건 서류 제출',{say:'오퍼 조건에 남은 서류'}],
 final:['오퍼 받음','s','지금 과정의 최종 성적 확인',{say:'지금 다니는 과정의 최종 성적표'}],
 casask:['CAS','s','CAS 발급에 필요한 자료 제출',{say:'CAS 발급에 필요한 자료'}],
 cas:['CAS','c','CAS 받기',{say:'대학의 CAS 발급'}],
 cascheck:['CAS','u','CAS의 이름, 여권번호, 과정, 날짜 대조',{proof:1}],
 fund:['비자','s','재정 서류 확인',{proof:1,say:'비자용 재정 서류'}],
 tb:['비자','s','결핵 검사 필요 여부와 결과 확인',{say:'결핵 검사 결과 (필요한 경우)'}],
 visawhere:['비자','u','영국에서 연장할지 한국에서 신청할지 확인'],
 visacheck:['비자','u','비자 신청 전 서류 최종 확인 (사람이 직접)',{proof:1}],
 visa:['비자','s','비자 신청과 센터 방문',{say:'비자 신청과 비자센터 방문'}],
 visaok:['비자','u','비자 결과와 eVisa 날짜 대조',{proof:1,say:''}],
 home:['출국 준비','s','숙소 확인',{say:'숙소 예약 내용'}],
 fly:['출국 준비','s','항공권과 픽업 확인',{say:'항공권과 픽업 여부'}],
 ot:['출국 준비','u','출국 OT'],
 enrol:['입학','s','입학 증빙 받기',{proof:1,say:'입학(등록) 확인 자료'}],
 refund:['입학','u','보증금 환급 조건 확인하고 처리',{proof:1}],
 lgoal:['학교 선정','s','어학원, 코스, 기간, 숙소 결정',{say:'어학원, 코스, 기간, 숙소 결정'}],
 lform:['서류 준비','u','등록 지원서 제출',{proof:1}],
 inv:['서류 준비','c','등록 서류와 인보이스 받기',{say:'어학원의 등록 서류와 인보이스'}],
 bill:['등록과 송금','u','할인을 반영한 학비정산서 보내기'],
 paid:['등록과 송금','s','학비 입금 확인',{proof:1,say:'학비 입금'}],
 remit:['등록과 송금','u','어학원 송금 확인 (송금은 사람이 직접)',{proof:1}],
 letter:['등록과 송금','c','완납된 최종 등록레터 받기',{proof:1,say:'어학원의 최종 등록레터'}],
 eta:['비자','s','비자 또는 ETA 필요 여부 확인하고 신청',{proof:1,say:'비자 또는 ETA 신청'}],
 start:['입학','s','첫 등교 확인',{say:'첫 등교 소식'}]};
const END=['casask','cas','cascheck','fund','tb','visacheck','visa','visaok','home','fly','ot','enrol','refund'];
const T=[
 ['lang','어학연수',['어학'],['goal','lgoal','lform','inv','bill','paid','remit','letter','eta','home','fly','ot','start','refund']],
 ['phd','박사',['박사','phd'],['goal','pick','agree','guide','prof','plan','pass','grade','eng','ps','edit','ref','send','tag','result','cond','yes','dep','visaguide','rest',...END]],
 ['foc','재학 중 진학 (FOC)',['foc','재학 중'],['goal','now','pick','agree','guide','pass','grade','eng','ps','edit','ref','send','tag','result','cond','yes','dep','visaguide','final','rest','casask','cas','cascheck','visawhere','fund','tb','visacheck','visa','visaok','home','fly','ot','enrol','refund']],
 ['found','파운데이션, 프리마스터',['파운데이션','프리마스터','파데'],['goal','pick','agree','guide','pass','grade','eng','minor','send','tag','result','cond','yes','dep','visaguide','rest',...END]],
 ['master','석사',['석사'],['goal','pick','agree','guide','pass','grade','eng','ps','edit','ref','pf','send','tag','result','cond','yes','dep','visaguide','rest',...END]],
 ['ug','학사 (UCAS)',['학사'],['goal','pick','agree','guide','pass','grade','eng','ps','edit','ref','pf','ucas','tag','result','cond','firm','dep','visaguide','rest',...END]],
 ['etc','그 밖의 과정',[],['goal','pick','agree','guide','pass','grade','eng','minor','send','tag','result','cond','yes','dep','visaguide','rest',...END]]];
export const TRACKS=T.map(([id,label,words,keys])=>({id,label,words,steps:keys.map(k=>{const [stage,who,text,x={}]=S[k];return {k,stage,who,text,proof:!!x.proof,say:x.say||''};})}));
export const STEP_KEYS=Object.keys(S);
export const trackOf=d=>TRACKS.find(t=>t.id===d.track)||TRACKS.find(t=>t.words.some(w=>String(d.course||'').toLowerCase().includes(w)))||TRACKS.at(-1);
export const finished=x=>['done','ok','past'].includes(x?.s);
// 단계만 골라 둔 예전 자료: 그 앞 단계의 일은 이미 끝난 것으로 본다.
export function stepsFromStage(d){const i=STAGES.indexOf(d.stage||'');return Object.fromEntries(i<1?[]:trackOf(d).steps.filter(x=>STAGES.indexOf(x.stage)<i).map(x=>[x.k,{s:'past',at:'',due:'',proof:''}]));}
// 지금 단계: 마지막으로 끝낸 일이 있는 단계. 그 단계에 남은 일이 없으면 다음에 할 일이 있는 단계.
export function progress(d){
 const list=trackOf(d).steps,st=d.steps||{},left=x=>!st[x.k]?.s,total=list.filter(x=>st[x.k]?.s!=='na'),done=total.filter(x=>finished(st[x.k])).length;
 const last=list.findLastIndex(x=>finished(st[x.k]));
 if(last<0)return {stage:d.stage==='상담'?'상담':'',done:0,total:total.length,next:d.stage==='상담'?list.filter(x=>x.stage==='상담'&&left(x)).map(x=>x.k):[]};
 const open=list.filter(left),here=list[last].stage,stage=open.some(x=>x.stage===here)?here:open.find(x=>list.indexOf(x)>last)?.stage||here;
 return {stage,done,total:total.length,next:open.filter(x=>STAGES.indexOf(x.stage)<=STAGES.indexOf(stage)).map(x=>x.k)};
}
// 마지막 연락 뒤 며칠이 지나면 다시 연락할지(대표가 화면에서 바꿀 수 있다)
export const WAIT={'':30,'상담':7,'학교 선정':14,'서류 준비':14,'지원 완료':21,'오퍼 받음':14,'등록과 송금':7,'CAS':7,'비자':7,'출국 준비':7,'입학':30};
export const HOW=['kakao','phone','mail','meet','miss','plan'];
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
export const plus=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
// 연락 기록(오래된 것부터)에서 마지막 연락과 다음에 연락할 날을 구한다. 부재중과 일정만 정한 기록은 연락한 것으로 세지 않는다.
export function contactState(rows,stage,status,wait){
 const real=rows.filter(r=>!['miss','plan'].includes(r.how)).sort((a,b)=>a.at.localeCompare(b.at)),last=real.at(-1),newest=rows.at(-1);
 const due=status==='closed'?'':newest?.next||(status==='active'&&last?plus(last.at,wait[stage]??30):'');
 return {last:last?{at:last.at,how:last.how,note:last.note}:null,due,promised:!!newest?.next,count:rows.length};
}
