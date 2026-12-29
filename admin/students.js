(()=>{
const $=id=>document.getElementById(id);
const STATUS={active:'진행 중',hold:'보류',leave:'휴학',closed:'종료'};
const TASK={todo:'할 일',done:'처리함',ok:'확인됨'};
const APP={prep:'지원 준비',sent:'지원함',cond:'조건부 오퍼',uncond:'무조건부 오퍼',accepted:'오퍼 수락',reject:'불합격',drop:'지원 안 함'};
const ROUTE={'':'아직 안 적음',direct:'직접 지원',partner:'협력 유학원',none:'태깅 없음'};
const HOW={kakao:'카카오톡',phone:'전화',mail:'메일',meet:'방문, 화상 상담',miss:'연락했지만 답 없음',plan:'연락 안 함, 다음 날짜만 정함'};
const WHO={s:'학생',u:'우리',c:'대학'};
const FIELDS=[
 ['name','이름'],['intake','입학 시기','month'],['course','과정'],
 ['status','상태','status'],['track','수속 순서','track'],['handler','수속 담당','handler'],
 ['steps','','steps'],['contacts','','contacts'],['tasks','','tasks'],['apps','','apps'],
 ['consult','상담 담당'],['route','지원 경로, 기관'],['now','지금 다니는 과정'],
 ['school','대학 (확정 또는 1순위)','full'],['wish','희망 학교와 전공','area'],['fee','비용과 환급 조건','area'],['note','메모','area'],['check','확인할 점 (해결되면 지우기)','full']];
let students=[],stages=[],handlers=[],tracks=[],wait={},steps={},moreCall=false,all=false,me='',view='on',stage=null,more=false,current=null,before='';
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
const trackOf=d=>tracks.find(t=>t.id===d.track)||tracks.find(t=>t.words.some(w=>(d.course||'').toLowerCase().includes(w)))||tracks.at(-1);
const nextSteps=s=>{const l=trackOf(s).steps;return s.go.next.map(k=>l.find(x=>x.k===k)).filter(Boolean);};
const ago=n=>n<=0?'오늘':n+'일 전';
// 연락할 날이 된 학생. 연락 기록이 하나도 없으면 따로 센다.
const callDue=s=>s.contact.due&&away(s.contact.due)<=0;
const noCall=s=>s.status==='active'&&!s.contact.last&&!s.contact.due;
const lastCall=s=>s.contact.last?`마지막 연락 ${ago(-away(s.contact.last.at))}`:'연락 기록 없음';
// 날짜가 있는 일: 끝나지 않은 단계와 할 일, 아직 내지 않은 지원의 마감
const dated=s=>s.status!=='active'?[]:[
 ...trackOf(s).steps.filter(x=>s.steps[x.k]?.due&&!s.steps[x.k].s).map(x=>({s,n:away(s.steps[x.k].due),due:s.steps[x.k].due,text:x.text})),
 ...s.tasks.filter(t=>t.state==='todo'&&t.due).map(t=>({s,n:away(t.due),due:t.due,text:t.text})),
 ...s.apps.filter(a=>a.state==='prep'&&a.due).map(a=>({s,n:away(a.due),due:a.due,text:`${a.school} 지원 마감`}))];
// 입학이 90일 안인데 CAS 단계 전이거나, 입학 달이 지났는데 입학으로 바뀌지 않은 학생
const near=s=>{if(s.status!=='active'||!s.intake)return null;const n=away(s.intake+'-01'),i=stages.indexOf(s.stage),at=s.stage||'미입력';
 return n<-31&&s.stage!=='입학'?{s,n:-1,tag:'입학 시기 지남',text:`진행 단계: ${at}. 입학했는지 확인`}:n<=90&&n>=-31&&i<stages.indexOf('CAS')?{s,n:Math.max(n,0),tag:+s.intake.slice(5)+'월 입학',text:s.stage?`입학이 가까운데 아직 "${at}" 단계입니다`:'입학이 가까운데 진행 단계가 비어 있습니다'}:null;};
const isLate=s=>dated(s).some(x=>x.n<0),isSoon=s=>dated(s).some(x=>x.n>=0&&x.n<=7);
const isBlank=s=>s.status==='active'&&!s.stage;
const proofs=s=>s.status!=='active'?[]:[...trackOf(s).steps.filter(x=>x.proof&&s.steps[x.k]?.s==='done').map(x=>x.text),...s.tasks.filter(t=>t.state==='done').map(t=>t.text)];
const VIEWS=[['on','진행 중',s=>s.status==='active'],['late','기한 지난 학생',isLate,1],['soon','7일 안 마감',isSoon],['call','연락할 학생',callDue,1],['blank','단계 미입력',isBlank],['check','확인할 점',s=>!!s.check],['off','보류, 휴학, 종료',s=>s.status!=='active']];
function fill(sel,first,list){const v=sel.value;sel.replaceChildren(new Option(first,''),...list.map(x=>new Option(...[].concat(x))));sel.value=v;if(sel.selectedIndex<0)sel.value='';}
function render(){
 const pickWho=$('f-who').value,base=all&&pickWho?students.filter(s=>who(s)===pickWho):students;
 $('title').textContent=all?(pickWho?pickWho+' 담당 학생':'수속 관리 전체'):`${me} 담당 학생`;
 $('kpi').replaceChildren(...VIEWS.map(([k,label,f,bad])=>{const n=base.filter(f).length,b=btn('',bad&&n?'bad':'',()=>{view=k;stage=null;render();});b.append(el('b',n),el('span',label));b.setAttribute('aria-pressed',view===k);b.dataset.view=k;return b;}));
 team(pickWho);todo(base);calls(base);
 const now=VIEWS.find(v=>v[0]===view)||['none','연락 기록이 없는 학생',noCall],on=now[2],shown=base.filter(on);
 $('flow').replaceChildren(...stages.filter(x=>x!=='등록과 송금'||shown.some(s=>s.stage===x)).map(x=>{const n=shown.filter(s=>s.stage===x).length,b=btn(x||'단계 미입력',n?'':'zero',()=>{stage=stage===x?null:x;render();});b.append(el('b',n));b.setAttribute('aria-pressed',stage===x);return b;}));
 fill($('f-year'),'입학 연도 전체',[...new Set(base.map(s=>s.intake.slice(0,4)).filter(Boolean))].sort().map(y=>[y+'년 입학',y]));fill($('f-course'),'과정 전체',uniq('course',base));
 const q=$('q').value.trim().toLowerCase(),year=$('f-year').value,course=$('f-course').value;
 const hay=s=>[...FIELDS.map(([k])=>typeof s[k]==='string'?s[k]:''),...s.tasks.map(t=>t.text),...s.apps.map(a=>a.school+' '+a.course)].join('\n').toLowerCase();
 const rows=shown.filter(s=>(stage===null||s.stage===stage)&&(!year||s.intake.startsWith(year))&&(!course||s.course===course)&&(!q||hay(s).includes(q)));
 const order=Object.keys(STATUS),first=s=>dated(s).map(x=>x.due).sort()[0]||'9999';
 rows.sort((a,b)=>(a.intake||'9999').localeCompare(b.intake||'9999')||order.indexOf(a.status)-order.indexOf(b.status)||first(a).localeCompare(first(b))||a.name.localeCompare(b.name,'ko'));
 $('count').textContent=`${now[1]}${stage===null?'':', '+(stage||'단계 미입력')}: ${rows.length}명`;$('empty').hidden=!!rows.length;$('list').hidden=!rows.length;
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
  b.append(el('b',n===me?n+' (나)':n),cell(c(VIEWS[0][2]),'진행 중'),cell(c(isLate),'기한 지남',1),cell(c(isSoon),'7일 안'),cell(c(callDue),'연락할 학생',1),cell(c(isBlank),'단계 미입력'));return b;}));
}
function todo(base){
 const items=[...base.flatMap(dated).filter(x=>x.n<=14).map(x=>({...x,tag:left(x.n),sub:day(x.due)})),...base.map(near).filter(Boolean),
  ...base.flatMap(s=>proofs(s).map(text=>({s,n:15,tag:'증빙 확인',text})))].sort((a,b)=>a.n-b.n||a.s.name.localeCompare(b.s.name,'ko'));
 const h=el('h2','지금 챙길 일');h.append(el('small',items.length+'건'));
 const rows=(more?items:items.slice(0,8)).map(x=>{const b=btn('','s-todo',()=>open(x.s)),t=el('span',undefined,'what');t.append(el('span',x.text));if(x.sub)t.append(el('small',' '+x.sub));b.append(el('span',x.tag,x.n<0?'s-late':''),el('b',x.s.name),t,el('small',all?who(x.s):x.s.stage));return b;});
 if(!items.length)rows.push(el('p','14일 안에 챙길 일이 없습니다. 학생을 눌러 수속 단계나 할 일에 기한을 적으면 여기에 나옵니다.','s-none'));
 if(items.length>8)rows.push(btn(more?'접기':`나머지 ${items.length-8}건 더 보기`,'s-more',()=>{more=!more;render();}));
 $('todo').replaceChildren(h,...rows);
}
function calls(base){
 const due=base.filter(callDue).sort((a,b)=>a.contact.due.localeCompare(b.contact.due)||a.name.localeCompare(b.name,'ko')),none=base.filter(noCall).length;
 const h=el('h2','연락할 학생');h.append(el('small',due.length+'명'));if(all)h.append(btn('연락 주기 바꾸기','s-link',openWait));
 const rows=(moreCall?due:due.slice(0,8)).map(s=>{
  const d=el('div',undefined,'s-call'),n=btn('','s-name',()=>open(s)),w=el('span',undefined,'what'),x=nextSteps(s),late=-away(s.contact.due);n.append(el('b',s.name),el('small',[s.stage||'단계 미입력',all?who(s):''].filter(Boolean).join(', ')));
  w.append(el('span',x.length?'다음: '+x[0].text:s.stage?'남은 단계 없음':'지금 단계를 먼저 골라 주세요'));w.append(el('small',[lastCall(s),s.contact.promised?`${day(s.contact.due)}에 연락하기로 함`:''].filter(Boolean).join(', ')));
  d.append(el('span',late?`${late}일 지남`:'오늘',late?'s-late':'s-now'),n,w,btn('연락하기','',()=>openCall(s)));return d;});
 if(!due.length)rows.push(el('p',none===base.filter(s=>s.status==='active').length?'아직 연락 기록이 없습니다. 학생을 눌러 마지막 연락일을 적으면, 연락할 때가 된 학생이 여기에 나옵니다.':'지금 연락할 때가 된 학생이 없습니다.','s-none'));
 if(due.length>8)rows.push(btn(moreCall?'접기':`나머지 ${due.length-8}명 더 보기`,'s-more',()=>{moreCall=!moreCall;render();}));
 if(none)rows.push(btn(`연락 기록이 없는 학생 ${none}명 보기`,'s-more',()=>{view='none';stage=null;render();$('count').scrollIntoView({block:'start'});}));
 $('calls').replaceChildren(h,...rows);
}
function row(s){
 const b=btn('','s-row'+(s.status==='active'?'':' off'),()=>open(s));
 const name=el('span');name.append(el('b',s.name));if(s.status!=='active')name.append(el('span',STATUS[s.status],'c-badge '+s.status));
 const w=el('span',s.handler||'담당 미정');if(s.consult&&s.consult!==s.handler)w.append(el('small','상담 '+s.consult));
 const school=el('span',undefined,'wide');if(s.school)school.append(el('b',s.school));
 if(s.apps.length)school.append(...s.apps.slice(0,5).map(a=>el('small',`${a.school}: ${APP[a.state]}`)));else if(s.wish)school.append(el('span',s.wish,'clip'));
 if(s.apps.length>5)school.append(el('small',`외 ${s.apps.length-5}곳`));if(s.now)school.append(el('small','지금: '+s.now));if(s.check)school.append(el('small','확인할 점: '+s.check,'s-check'));
 const next=el('span',undefined,'wide'),x=nextSteps(s),open1=s.tasks.filter(t=>t.state==='todo').sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999'));
 if(s.stage){next.append(el('span',s.stage,'c-badge'),bar(s.go));
  const n=x.length+open1.length;if(x.length)next.append(el('span',`다음: ${x[0].text}`));next.append(el('small',x.length?[`${WHO[x[0].who]} 차례`,n>1?`외 ${n-1}건`:''].filter(Boolean).join(', '):'남은 단계 없음. 끝났으면 상태를 종료로 바꿔 주세요'));}
 else if(s.status==='active')next.append(el('small','단계 미입력. 눌러서 어디까지 끝났는지 골라 주세요','s-check'));
 if(open1.length&&!x.length)next.append(el('span','할 일: '+open1[0].text));
 if(s.status!=='closed')next.append(el('small',lastCall(s)+(callDue(s)?', 다시 연락할 때입니다':s.contact.due?`, 다음 ${day(s.contact.due)}`:''),callDue(s)?'s-late':''));
 b.append(name,el('span',s.course||'과정 미정'),w,school,next);return b;
}
const bar=g=>{const b=el('span',undefined,'s-bar'),i=el('i');i.style.width=Math.round(g.done/g.total*100)+'%';b.append(i);b.title=`${g.total}개 중 ${g.done}개 끝남`;return b;};
const read=box=>Object.fromEntries([...box.querySelectorAll('[data-k]')].map(i=>[i.dataset.k,i.value]));
const values=()=>({...Object.fromEntries(FIELDS.filter(([k])=>k!=='contacts'&&k!=='steps').map(([k])=>[k,k==='tasks'||k==='apps'?[...$('d-'+k).children].map(read):$('d-'+k).value])),steps,stage:current?current.stage:'상담'});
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
function group(k,title,help,items,make){
 const f=el('fieldset'),box=el('div'),bar=el('div',undefined,'s-add');box.id='d-'+k;box.append(...items.map(make));
 bar.append(btn(k==='tasks'?'할 일 추가':'지원 학교 추가','',()=>{const n=make();box.append(n);n.querySelector('input').focus();}));
 f.append(el('legend',title),el('p',help),box,bar);return f;
}
// 수속 단계: 과정에 맞는 순서를 보여 주고, 끝난 일을 표시한다. 저장을 눌러야 반영된다.
const doneAt=k=>['done','ok','past'].includes(steps[k]?.s);
function drawSteps(){
 const box=$('d-steps'),list=trackOf({track:$('d-track').value,course:$('d-course').value}).steps,openNow=new Set([...box.querySelectorAll('details[open]')].map(d=>d.dataset.stage)),first=!box.children.length;
 $('d-track').options[0].textContent=`과정에 맞춰 자동 (${trackOf({course:$('d-course').value}).label})`;
 const lastDone=list.findLastIndex(x=>doneAt(x.k)),names=[...new Set(list.map(x=>x.stage))],left=x=>!steps[x.k]?.s;
 const here=lastDone<0?names[0]:list.some(x=>x.stage===list[lastDone].stage&&left(x))?list[lastDone].stage:(list.find((x,i)=>i>lastDone&&left(x))||list[lastDone]).stage;
 const missed=list.filter(x=>left(x)&&names.indexOf(x.stage)<names.indexOf(here)),next=list.filter(x=>left(x)&&x.stage===here);
 const sum=el('p',undefined,'s-sum');
 if(lastDone<0)sum.append(el('b','아직 끝난 일이 없습니다.'),el('span',' 이미 진행 중인 학생이면, 끝난 단계에서 "여기까지 모두 끝남"을 누르세요.'));
 else{sum.append(el('b','지금: '+here));if(missed.length)sum.append(el('span',' 앞 단계에 남은 일: '+missed.map(x=>x.text).join(' / '),'s-check'));sum.append(el('span',next.length?' 다음: '+next.slice(0,3).map(x=>`${x.text} (${WHO[x.who]})`).join(' / '):missed.length?'':' 모든 단계가 끝났습니다.'));}
 box.replaceChildren(sum,...names.map(name=>{
  const mine=list.filter(x=>x.stage===name),n=mine.filter(x=>!left(x)).length,d=el('details'),head=el('summary');d.dataset.stage=name;d.open=first?name===here:openNow.has(name);
  head.append(el('b',name),el('span',n===mine.length?'끝남':`${mine.length}개 중 ${n}개`,n===mine.length?'c-badge':'muted'));if(name===here&&n<mine.length)head.append(el('span','지금 여기','c-badge s-here'));d.append(head);
  if(mine.some(left))d.append(btn('여기까지 모두 끝남','s-upto',()=>{const to=list.findLastIndex(x=>x.stage===name);list.forEach((x,i)=>{if(i<=to&&left(x))steps[x.k]={s:'past',at:'',due:'',proof:steps[x.k]?.proof||''};});const i=names.indexOf(name);box.querySelectorAll('details').forEach(q=>{q.open=names.indexOf(q.dataset.stage)===i+1;});drawSteps();}));
  d.append(...mine.map(stepItem));return d;}));
}
function stepItem(x){
 const v=steps[x.k]||{},done=doneAt(x.k),na=v.s==='na',d=el('div',undefined,'s-step'+(done?' done':na?' na':'')),l=el('label'),c=el('input');c.type='checkbox';c.checked=done;c.disabled=na;c.id='st-'+x.k;
 const set=o=>{steps[x.k]={s:'',at:'',due:'',proof:'',...steps[x.k],...o};if(!Object.values(steps[x.k]).some(Boolean))delete steps[x.k];};
 const again=id=>{drawSteps();$(id)?.focus();};
 c.onchange=()=>{set(c.checked?{s:'done',at:kst(new Date())}:{s:'',at:''});again(c.id);};
 l.append(c,el('span',x.text),el('small',WHO[x.who],'s-who '+x.who));d.append(l);
 if(!done&&!na){const i=el('input');i.type='date';i.value=v.due||'';i.setAttribute('aria-label',x.text+' 기한');i.onchange=()=>set({due:i.value});const w=el('label','기한','s-due');w.append(i);d.append(w);}
 else d.append(el('small',na?'해당 없음':v.at?day(v.at)+' 끝남':'이전에 끝남','s-due'));
 if(!done){const b=btn(na?'되돌리기':'해당 없음','s-na',()=>{set({s:na?'':'na',at:'',due:''});again('st-'+x.k);});b.setAttribute('aria-label',`${x.text} ${b.textContent}`);d.append(b);}
 if(x.proof&&done){const p=el('label',v.proof?'증빙':'증빙 (적어야 확인이 끝납니다)','s-proof'),i=el('input');i.type='text';i.maxLength=300;i.value=v.proof||'';i.placeholder='확인 메일, 접수 화면, 영수증 등과 보관 위치';i.oninput=()=>set({proof:i.value});p.append(i);d.append(p);}
 return d;
}
// 연락 기록: 적는 즉시 저장된다.
function drawContacts(list){
 const box=$('d-contacts');if(!box)return;
 if(!current){box.replaceChildren(el('p','학생을 저장한 뒤에 연락을 기록할 수 있습니다.'));return;}
 const c=current.contact,info=el('p',undefined,'s-sum');info.append(el('b',lastCall(current)),el('span',c.due?` 다음 연락: ${day(c.due)}${callDue(current)?' (연락할 때입니다)':''}`:' 연락을 한 번 기록하면 다음에 연락할 날을 알려 드립니다.',callDue(current)?'s-late':''));
 const rows=(list||[]).map(x=>{const d=el('div',undefined,'s-log'+(x.void?' void':''));d.append(el('b',day(x.at)),el('span',HOW[x.how]||x.how),el('span',x.note||'내용 없음','what'),el('small',[x.by_name,x.next?`다음 ${day(x.next)}`:'',x.void?'취소함':''].filter(Boolean).join(', ')));
  if(!x.void)d.append(btn('취소','',async e=>{if(!confirm('이 연락 기록을 취소할까요? 줄을 그어 남겨 둡니다.'))return;e.target.disabled=true;try{took(await api(`students/${current.id}/contacts/${x.id}`,{method:'POST',body:'{}'}));}catch(y){$('d-error').textContent=y.message;e.target.disabled=false;}}));return d;});
 box.replaceChildren(info,btn('연락하기, 연락 기록하기','button',()=>openCall(current)),...rows);
}
function took(d){const old=students.find(x=>x.id===d.student.id);if(old)Object.assign(old,{contact:d.student.contact});if(current&&current.id===d.student.id){current.contact=d.student.contact;drawContacts(d.contacts);}render();}
let calling=null;
function message(s){
 const x=nextSteps(s).filter(y=>y.say),need=x.filter(y=>y.who!=='c').slice(0,4),wait1=x.filter(y=>y.who==='c');
 const by=y=>s.steps[y.k]?.due&&away(s.steps[y.k].due)>=0?` (${day(s.steps[y.k].due)}까지)`:'';
 return [`안녕하세요, ${s.name}님. 영국유학센터 신촌점입니다.`,s.stage?`지금 수속은 "${s.stage}" 단계입니다.`:'수속 진행 상황을 확인하려고 연락드립니다.',
  ...(need.length?['','준비해 주실 것',...need.map(y=>'- '+y.say+by(y))]:[]),...(wait1.length?['','기다리고 있는 것',...wait1.map(y=>'- '+y.say)]:[]),'','준비 상황이나 궁금한 점을 편하게 답장해 주세요.'].join('\n');
}
function openCall(s){
 calling=s;$('c-title').textContent=s.name+' 연락하기';$('c-info').textContent=[s.stage||'단계 미입력',lastCall(s),s.contact.last?.note?`지난 내용: ${s.contact.last.note}`:''].filter(Boolean).join(' / ');
 $('c-text').value=message(s);$('c-copied').textContent='';$('c-at').value=$('c-at').max=$('c-next').min=kst(new Date());$('c-how').value='kakao';$('c-note').value='';$('c-next').value='';$('c-error').textContent='';
 $('c-hint').textContent=`비워 두면 ${wait[s.stage]??30}일 뒤에 다시 알려 줍니다. 답이 없었으면 3일 뒤에 알려 줍니다.`;$('call').showModal();$('call').scrollTop=0;
}
function openWait(){$('w-list').replaceChildren(...stages.map(x=>{const l=el('label',x||'단계 미입력'),i=el('input');i.type='number';i.min=1;i.max=180;i.required=true;i.value=wait[x]??30;i.dataset.stage=x;l.append(i);return l;}));$('w-error').textContent='';$('wait').showModal();}
function open(s){
 current=s;const v=s||{status:'active',handler:me,tasks:[],apps:[],steps:{}};steps=JSON.parse(JSON.stringify(v.steps));$('d-title').textContent=s?s.name:'학생 추가';
 $('form').replaceChildren(...FIELDS.map(([k,label,type])=>{
  if(k==='steps'||k==='contacts'){const f=el('fieldset'),box=el('div');box.id='d-'+k;f.append(el('legend',k==='steps'?'수속 단계':'연락 기록'),el('p',k==='steps'?'끝난 일에 표시하면 지금 단계와 다음에 필요한 것이 저절로 바뀝니다. 필요 없는 일은 "해당 없음"을 누릅니다.':'연락할 때마다 한 줄씩 적습니다. 여권번호와 계좌번호는 적지 않습니다.'),box);return f;}
  if(k==='tasks')return group(k,'그 밖의 할 일','위 단계에 없는 일만 적습니다. 끝냈으면 "처리함", 증빙까지 확인했으면 "확인됨"으로 바꿉니다.',v.tasks,taskItem);
  if(k==='apps')return group(k,'지원 학교','협력 유학원으로 지원할 때는 먼저 설명하고 학생 동의를 받은 날짜를 적습니다.',v.apps,appItem);
  const l=el('label',label,['full','area'].includes(type)?'full':'');let i;
  if(type==='status'){i=el('select');i.append(...Object.entries(STATUS).map(([a,b])=>new Option(b,a)));}
  else if(type==='track'){i=el('select');i.append(new Option('과정에 맞춰 자동',''),...tracks.map(t=>new Option(t.label,t.id)));}
  else if(type==='handler'){i=el('select');i.append(new Option('담당 미정',''),...[...new Set([...handlers,v.handler].filter(Boolean))].map(x=>new Option(x,x)));i.disabled=!all;}
  else if(type==='area'){i=el('textarea');i.rows=2;}
  else{i=el('input');i.type=type==='month'?'month':'text';if(type==='month')i.placeholder='2027-09';}
  if(k==='consult'&&s&&!all)i.disabled=true;
  i.id='d-'+k;i.value=v[k]||'';l.append(i);return l;}));
 const err=el('p','','notice error');err.id='d-error';err.setAttribute('role','alert');
 const act=el('div',undefined,'c-actions');act.append(el('span',s?`마지막 저장 ${new Date(s.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',dateStyle:'medium',timeStyle:'short'})} ${s.updatedBy}`:'','muted'));
 const save=el('button','저장','button');save.type='submit';save.id='d-save';act.append(save);$('form').append(err,act);
 drawSteps();$('d-track').onchange=$('d-course').onchange=drawSteps;drawContacts();if(s)api(`students/${s.id}/contacts`).then(d=>{if(current===s)took(d);}).catch(x=>{if(current===s)$('d-error').textContent='연락 기록을 불러오지 못했습니다. '+x.message;});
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
$('c-close').onclick=()=>$('call').close();$('w-close').onclick=()=>$('wait').close();
$('c-copy').onclick=async()=>{try{await navigator.clipboard.writeText($('c-text').value);$('c-copied').textContent='복사했습니다. 카카오톡이나 메일에 붙여 넣으세요.';}catch{$('c-text').select();$('c-copied').textContent='글자를 선택해 두었습니다. Ctrl+C로 복사해 주세요.';}};
$('c-form').addEventListener('submit',async e=>{e.preventDefault();const s=calling;$('c-save').disabled=true;$('c-error').textContent='';
 try{took(await api(`students/${s.id}/contacts`,{method:'POST',body:JSON.stringify({at:$('c-at').value,how:$('c-how').value,note:$('c-note').value,next:$('c-next').value})}));$('call').close();notice(s.name+' 학생의 연락을 기록했습니다.');}
 catch(x){$('c-error').textContent=x.status===401?'로그인이 끝났습니다. 적은 내용을 복사해 두고 새 창에서 다시 로그인해 주세요.':x.message;}finally{$('c-save').disabled=false;}});
$('w-form').addEventListener('submit',async e=>{e.preventDefault();$('w-save').disabled=true;$('w-error').textContent='';
 try{const d=await api('students/wait',{method:'POST',body:JSON.stringify({days:Object.fromEntries([...$('w-list').querySelectorAll('input')].map(i=>[i.dataset.stage,+i.value]))})});({wait,students}=d);$('wait').close();render();notice('연락 주기를 바꿨습니다.');}
 catch(x){$('w-error').textContent=x.message;}finally{$('w-save').disabled=false;}});
$('add').onclick=()=>open(null);$('q').oninput=render;for(const i of ['f-who','f-year','f-course'])$(i).onchange=render;
(async()=>{try{const [a,d]=await Promise.all([api('me'),api('students')]);({students,stages,handlers,tracks,wait,all,me}=d);$('c-how').append(...Object.entries(HOW).map(([a,b])=>new Option(b,a)));$('account-name').textContent=me||a.user.name;
 $('f-who').hidden=!all;$('find').classList.toggle('boss',all);if(all)fill($('f-who'),'수속 담당 전체',[...new Set([...handlers,...students.map(who)])]);
 $('board').hidden=false;notice('');render();}
 catch(e){if(e.status===401){location.replace('/admin/');return;}notice(e.message,true);}})();
})();
