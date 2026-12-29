(()=>{
const $=id=>document.getElementById(id);
const STATUS={active:'진행 중',hold:'보류',leave:'휴학',closed:'종료'};
const TASK={todo:'할 일',done:'처리함',ok:'확인됨'};
const APP={prep:'지원 준비',sent:'지원함',cond:'조건부 오퍼',uncond:'무조건부 오퍼',accepted:'오퍼 수락',reject:'불합격',drop:'지원 안 함'};
const ROUTE={'':'아직 안 적음',direct:'직접 지원',partner:'협력 유학원',none:'태깅 없음'};
// 단계마다 거의 항상 하는 일. 누르면 할 일에 넣고, 필요 없는 것은 지운다.
const BASIC={
 '상담':['희망 과정, 시기, 예산 확인','학교와 과정 제안'],
 '학교 선정':['지원 학교와 전공 확정','학교별 입학조건과 지원 마감 확인','협력 유학원 지원이면 설명하고 동의 받기'],
 '서류 준비':['여권 유효기간 확인','성적증명서와 졸업(재학)증명서 받기','영어 성적 확인','자기소개서 받기','추천서 받기'],
 '지원 완료':['접수 확인 메일 보관','태깅 확인 자료 받기','심사 결과 확인'],
 '오퍼 받음':['오퍼 조건 확인','디파짓 기한과 환불 조건 확인','오퍼 수락 확인'],
 'CAS':['남은 조건 서류 제출','CAS의 이름, 여권번호, 과정, 날짜 대조'],
 '비자':['재정 서류 확인','결핵 검사 필요 여부 확인','비자 신청 전 서류 최종 확인','비자 결과와 eVisa 날짜 대조'],
 '출국 준비':['숙소 확인','항공권과 픽업 확인','출국 OT'],
 '입학':['입학 증빙 받기','보증금 환급 조건 확인']};
const FIELDS=[
 ['name','이름'],['intake','입학 시기','month'],['course','과정'],
 ['status','상태','status'],['stage','진행 단계','stage'],['handler','수속 담당','handler'],
 ['tasks','','tasks'],['apps','','apps'],
 ['consult','상담 담당'],['route','지원 경로, 기관'],['now','지금 다니는 과정'],
 ['school','대학 (확정 또는 1순위)','full'],['wish','희망 학교와 전공','area'],['fee','비용과 환급 조건','area'],['note','메모','area'],['check','확인할 점 (해결되면 지우기)','full']];
let students=[],stages=[],handlers=[],all=false,me='',view='on',stage=null,more=false,current=null,before='';
const notice=(t,e=false)=>{$('notice').textContent=t;$('notice').classList.toggle('error',e);};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,cls,go)=>{const b=el('button',text,cls);b.type='button';b.onclick=go;return b;};
async function api(path,options={}){
 const r=await fetch('/api/cms/'+path,{credentials:'same-origin',...options,headers:options.body?{'Content-Type':'application/json'}:{}});
 let d={};try{d=await r.json();}catch{}
 if(!r.ok)throw Object.assign(new Error(d.error||'처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),{status:r.status});
 return d;
}
const kst=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(d);
const away=v=>Math.round((Date.parse(v+'T00:00:00Z')-Date.parse(kst(new Date())+'T00:00:00Z'))/864e5);
const month=v=>v?`${v.slice(0,4)}년 ${+v.slice(5)}월 입학`:'입학 시기 미정';
const day=v=>`${v.slice(0,4)===kst(new Date()).slice(0,4)?'':v.slice(0,4)+'년 '}${+v.slice(5,7)}월 ${+v.slice(8)}일`;
const left=n=>n<0?`${-n}일 지남`:n===0?'오늘':`${n}일 남음`;
const uniq=(k,from=students)=>[...new Set(from.map(s=>s[k]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
const who=s=>s.handler||'담당 미정';
// 날짜가 있는 일: 끝나지 않은 할 일과 아직 내지 않은 지원의 마감
const dated=s=>s.status!=='active'?[]:[
 ...s.tasks.filter(t=>t.state==='todo'&&t.due).map(t=>({s,n:away(t.due),due:t.due,text:t.text})),
 ...s.apps.filter(a=>a.state==='prep'&&a.due).map(a=>({s,n:away(a.due),due:a.due,text:`${a.school} 지원 마감`}))];
// 입학이 90일 안인데 CAS 단계 전이거나, 입학 달이 지났는데 입학으로 바뀌지 않은 학생
const near=s=>{if(s.status!=='active'||!s.intake)return null;const n=away(s.intake+'-01'),i=stages.indexOf(s.stage),at=s.stage||'미입력';
 return n<-31&&s.stage!=='입학'?{s,n:-1,tag:'입학 시기 지남',text:`진행 단계: ${at}. 입학했는지 확인`}:n<=90&&n>=-31&&i<stages.indexOf('CAS')?{s,n:Math.max(n,0),tag:+s.intake.slice(5)+'월 입학',text:s.stage?`입학이 가까운데 아직 "${at}" 단계입니다`:'입학이 가까운데 진행 단계가 비어 있습니다'}:null;};
const isLate=s=>dated(s).some(x=>x.n<0),isSoon=s=>dated(s).some(x=>x.n>=0&&x.n<=7);
const isBlank=s=>s.status==='active'&&!s.tasks.some(t=>t.state!=='ok');
const VIEWS=[['on','진행 중',s=>s.status==='active'],['late','기한 지난 학생',isLate,1],['soon','7일 안 마감',isSoon],['blank','할 일 미입력',isBlank],['check','확인할 점',s=>!!s.check],['off','보류, 휴학, 종료',s=>s.status!=='active']];
function fill(sel,first,list){const v=sel.value;sel.replaceChildren(new Option(first,''),...list.map(x=>new Option(...[].concat(x))));sel.value=v;if(sel.selectedIndex<0)sel.value='';}
function render(){
 const pickWho=$('f-who').value,base=all&&pickWho?students.filter(s=>who(s)===pickWho):students;
 $('title').textContent=all?(pickWho?pickWho+' 담당 학생':'수속 관리 전체'):`${me} 담당 학생`;
 $('kpi').replaceChildren(...VIEWS.map(([k,label,f,bad])=>{const n=base.filter(f).length,b=btn('',bad&&n?'bad':'',()=>{view=k;stage=null;render();});b.append(el('b',n),el('span',label));b.setAttribute('aria-pressed',view===k);b.dataset.view=k;return b;}));
 team(pickWho);todo(base);
 const on=VIEWS.find(v=>v[0]===view)[2],shown=base.filter(on);
 $('flow').replaceChildren(...stages.map(x=>{const n=shown.filter(s=>s.stage===x).length,b=btn(x||'단계 미입력',n?'':'zero',()=>{stage=stage===x?null:x;render();});b.append(el('b',n));b.setAttribute('aria-pressed',stage===x);return b;}));
 fill($('f-year'),'입학 연도 전체',[...new Set(base.map(s=>s.intake.slice(0,4)).filter(Boolean))].sort().map(y=>[y+'년 입학',y]));fill($('f-course'),'과정 전체',uniq('course',base));
 const q=$('q').value.trim().toLowerCase(),year=$('f-year').value,course=$('f-course').value;
 const hay=s=>[...FIELDS.map(([k])=>typeof s[k]==='string'?s[k]:''),...s.tasks.map(t=>t.text),...s.apps.map(a=>a.school+' '+a.course)].join('\n').toLowerCase();
 const rows=shown.filter(s=>(stage===null||s.stage===stage)&&(!year||s.intake.startsWith(year))&&(!course||s.course===course)&&(!q||hay(s).includes(q)));
 const order=Object.keys(STATUS),first=s=>dated(s).map(x=>x.due).sort()[0]||'9999';
 rows.sort((a,b)=>(a.intake||'9999').localeCompare(b.intake||'9999')||order.indexOf(a.status)-order.indexOf(b.status)||first(a).localeCompare(first(b))||a.name.localeCompare(b.name,'ko'));
 $('count').textContent=`${VIEWS.find(v=>v[0]===view)[1]}${stage===null?'':', '+(stage||'단계 미입력')}: ${rows.length}명`;$('empty').hidden=!!rows.length;$('list').hidden=!rows.length;
 const out=[];let group;
 for(const s of rows){
  if(s.intake!==group){group=s.intake;const h=el('h2',month(s.intake));h.append(el('small',rows.filter(x=>x.intake===group).length+'명'));out.push(h);}
  out.push(row(s));
 }
 $('list').replaceChildren(...out);
}
function team(picked){
 $('team').hidden=!all;if(!all)return;
 const names=[...new Set([...handlers,...students.map(who)])],cell=(n,label,bad)=>{const c=el('span',String(n),bad&&n?'s-late':'');c.append(el('small',label));return c;};
 $('team').replaceChildren(el('h2','담당자별 현황'),...names.map(n=>{const l=students.filter(s=>who(s)===n),c=f=>l.filter(f).length;
  const b=btn('','',()=>{$('f-who').value=picked===n?'':n;stage=null;render();});b.setAttribute('aria-pressed',picked===n);
  b.append(el('b',n===me?n+' (나)':n),cell(c(VIEWS[0][2]),'진행 중'),cell(c(isLate),'기한 지남',1),cell(c(isSoon),'7일 안'),cell(c(isBlank),'할 일 미입력'),cell(c(s=>s.status==='active'&&!s.stage),'단계 미입력'));return b;}));
}
function todo(base){
 const items=[...base.flatMap(dated).filter(x=>x.n<=14).map(x=>({...x,tag:left(x.n),sub:day(x.due)})),...base.map(near).filter(Boolean),
  ...base.filter(s=>s.status==='active').flatMap(s=>s.tasks.filter(t=>t.state==='done').map(t=>({s,n:15,tag:'증빙 확인',text:t.text})))].sort((a,b)=>a.n-b.n||a.s.name.localeCompare(b.s.name,'ko'));
 const h=el('h2','지금 챙길 일');h.append(el('small',items.length+'건'));
 const rows=(more?items:items.slice(0,8)).map(x=>{const b=btn('','s-todo',()=>open(x.s)),t=el('span',undefined,'what');t.append(el('span',x.text));if(x.sub)t.append(el('small',' '+x.sub));b.append(el('span',x.tag,x.n<0?'s-late':''),el('b',x.s.name),t,el('small',all?who(x.s):x.s.stage));return b;});
 if(!items.length)rows.push(el('p','14일 안에 챙길 일이 없습니다. 학생을 눌러 다음 할 일과 기한을 적으면 여기에 나옵니다.','s-none'));
 if(items.length>8)rows.push(btn(more?'접기':`나머지 ${items.length-8}건 더 보기`,'s-more',()=>{more=!more;render();}));
 $('todo').replaceChildren(h,...rows);
}
function row(s){
 const b=btn('','s-row'+(s.status==='active'?'':' off'),()=>open(s));
 const name=el('span');name.append(el('b',s.name));if(s.status!=='active')name.append(el('span',STATUS[s.status],'c-badge '+s.status));
 const w=el('span',s.handler||'담당 미정');if(s.consult&&s.consult!==s.handler)w.append(el('small','상담 '+s.consult));
 const school=el('span',undefined,'wide');if(s.school)school.append(el('b',s.school));
 if(s.apps.length)school.append(...s.apps.slice(0,5).map(a=>el('small',`${a.school}: ${APP[a.state]}`)));else if(s.wish)school.append(el('span',s.wish,'clip'));
 if(s.apps.length>5)school.append(el('small',`외 ${s.apps.length-5}곳`));if(s.now)school.append(el('small','지금: '+s.now));if(s.check)school.append(el('small','확인할 점: '+s.check,'s-check'));
 const next=el('span',undefined,'wide');if(s.stage)next.append(el('span',s.stage,'c-badge'));
 const wait=s.tasks.filter(t=>t.state!=='ok').sort((a,b)=>(a.state==='done')-(b.state==='done')||(a.due||'9999').localeCompare(b.due||'9999'));
 if(wait.length){const t=wait[0];next.append(el('span',(s.stage?' ':'')+t.text));const late=t.state==='todo'&&t.due&&away(t.due)<0&&s.status==='active';
  next.append(el('small',[t.state==='done'?'처리함, 증빙 확인':t.due?`${day(t.due)}까지${late?' (지남)':''}`:'기한 없음',wait.length>1?`외 ${wait.length-1}건`:''].filter(Boolean).join(', '),late?'s-late':''));}
 else if(s.status==='active')next.append(el('small','할 일 미입력'));
 b.append(name,el('span',s.course||'과정 미정'),w,school,next);return b;
}
const read=box=>Object.fromEntries([...box.querySelectorAll('[data-k]')].map(i=>[i.dataset.k,i.value]));
const values=()=>Object.fromEntries(FIELDS.map(([k])=>[k,k==='tasks'||k==='apps'?[...$('d-'+k).children].map(read):$('d-'+k).value]));
function part(k,label,type,v,cls){const l=el('label',label,cls);let i;if(typeof type==='object'){i=el('select');i.append(...Object.entries(type).map(([a,b])=>new Option(b,a)));}else{i=el('input');i.type=type;}i.dataset.k=k;i.value=v||(typeof type==='object'?Object.keys(type)[0]:'');l.append(i);return l;}
const remove=(box,what)=>{const b=btn('지우기','',()=>box.remove());b.setAttribute('aria-label',what+' 지우기');return b;};
function taskItem(t={}){
 const d=el('div',undefined,'s-item task'),proof=part('proof','증빙 (확인 메일, 접수 화면, 입금 기록 등과 보관 위치)','text',t.proof,'wide'),st=part('state','진행',TASK,t.state);
 const sync=()=>{proof.hidden=st.lastChild.value==='todo'&&!proof.lastChild.value;};st.lastChild.onchange=sync;
 d.append(part('text','할 일','text',t.text),part('due','기한','date',t.due),st,remove(d,'할 일'),proof);sync();return d;
}
function appItem(a={}){
 const d=el('div',undefined,'s-item app'),route=part('route','지원 경로',ROUTE,a.route),consent=part('consent','학생 동의 받은 날','date',a.consent);
 const sync=()=>{consent.hidden=route.lastChild.value!=='partner'&&!consent.lastChild.value;};route.lastChild.onchange=sync;
 d.append(part('school','학교','text',a.school),part('course','전공','text',a.course),part('due','지원 마감','date',a.due),remove(d,'지원 학교'),part('state','결과',APP,a.state),route,part('tag','태깅 확인 자료','text',a.tag),consent);sync();return d;
}
function group(k,title,help,items,make,extra){
 const f=el('fieldset'),box=el('div'),bar=el('div',undefined,'s-add');box.id='d-'+k;box.append(...items.map(make));
 bar.append(btn(k==='tasks'?'할 일 추가':'지원 학교 추가','',()=>{const n=make();box.append(n);n.querySelector('input').focus();}));if(extra)bar.append(extra(box));
 f.append(el('legend',title),el('p',help),box,bar);return f;
}
const basic=box=>btn('이 단계의 기본 할 일 넣기','',()=>{
 const st=$('d-stage').value,have=[...box.children].map(x=>read(x).text),add=(BASIC[st]||[]).filter(x=>!have.includes(x));
 $('d-error').textContent=!st?'진행 단계를 먼저 골라 주세요.':add.length?'':'이 단계의 기본 할 일이 이미 모두 있습니다.';box.append(...add.map(text=>taskItem({text})));
});
function open(s){
 current=s;const v=s||{status:'active',handler:me,tasks:[],apps:[]};$('d-title').textContent=s?s.name:'학생 추가';
 $('form').replaceChildren(...FIELDS.map(([k,label,type])=>{
  if(k==='tasks')return group(k,'할 일','끝냈으면 "처리함", 증빙까지 확인했으면 "확인됨"으로 바꿉니다.',v.tasks,taskItem,basic);
  if(k==='apps')return group(k,'지원 학교','협력 유학원으로 지원할 때는 먼저 설명하고 학생 동의를 받은 날짜를 적습니다.',v.apps,appItem);
  const l=el('label',label,['full','area'].includes(type)?'full':'');let i;
  if(type==='status'){i=el('select');i.append(...Object.entries(STATUS).map(([a,b])=>new Option(b,a)));}
  else if(type==='stage'){i=el('select');i.append(...stages.map(x=>new Option(x||'아직 안 적음',x)));}
  else if(type==='handler'){i=el('select');i.append(new Option('담당 미정',''),...[...new Set([...handlers,v.handler].filter(Boolean))].map(x=>new Option(x,x)));i.disabled=!all;}
  else if(type==='area'){i=el('textarea');i.rows=2;}
  else{i=el('input');i.type=type==='month'?'month':'text';if(type==='month')i.placeholder='2027-09';}
  if(k==='consult'&&s&&!all)i.disabled=true;
  i.id='d-'+k;i.value=v[k]||'';l.append(i);return l;}));
 const err=el('p','','notice error');err.id='d-error';err.setAttribute('role','alert');
 const act=el('div',undefined,'c-actions');act.append(el('span',s?`마지막 저장 ${new Date(s.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'})} ${s.updatedBy}`:'','muted'));
 const save=el('button','저장','button');save.type='submit';save.id='d-save';act.append(save);$('form').append(err,act);
 before=JSON.stringify(values());$('detail').showModal();$('detail').scrollTop=0;
}
const mayClose=()=>JSON.stringify(values())===before||confirm('저장하지 않은 내용이 있습니다. 닫을까요?');
$('d-close').onclick=()=>{if(mayClose())$('detail').close();};
$('detail').addEventListener('cancel',e=>{if(!mayClose())e.preventDefault();});
$('form').addEventListener('submit',async e=>{
 e.preventDefault();const b=$('d-save');b.disabled=true;$('d-error').textContent='';
 try{const s=await api('students'+(current?'/'+current.id:''),{method:current?'PUT':'POST',body:JSON.stringify({...values(),rev:current?.rev})});
  students=students.filter(x=>x.id!==s.id).concat(s);$('detail').close();render();notice(s.name+' 학생을 저장했습니다.');}
 catch(x){$('d-error').textContent=x.status===401?'로그인이 끝났습니다. 적은 내용을 복사해 두고 새 창에서 다시 로그인해 주세요.':x.message;$('d-error').scrollIntoView({block:'center'});}
 finally{b.disabled=false;}
});
$('add').onclick=()=>open(null);$('q').oninput=render;for(const i of ['f-who','f-year','f-course'])$(i).onchange=render;
(async()=>{try{const [a,d]=await Promise.all([api('me'),api('students')]);({students,stages,handlers,all,me}=d);$('account-name').textContent=me||a.user.name;
 $('f-who').hidden=!all;$('find').classList.toggle('boss',all);if(all)fill($('f-who'),'수속 담당 전체',[...new Set([...handlers,...students.map(who)])]);
 $('board').hidden=false;notice('');render();}
 catch(e){if(e.status===401){location.replace('/admin/');return;}notice(e.message,true);}})();
})();
