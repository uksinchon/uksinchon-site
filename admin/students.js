(()=>{
const $=id=>document.getElementById(id);
const STATUS={active:'진행 중',hold:'보류',leave:'휴학',closed:'종료'};
const FIELDS=[
 ['name','이름'],['intake','입학 시기','month'],['course','과정'],
 ['status','상태','status'],['stage','진행 단계','stage'],['due','다음 할 일 기한','date'],
 ['next','다음 할 일','full'],['consult','상담 담당','who'],['handler','수속 담당','who'],['route','지원 경로, 기관'],
 ['school','대학 (확정 또는 1순위)','full'],['wish','희망 학교와 전공','area'],['now','지금 다니는 과정','full'],['fee','비용과 환급 조건','area'],['note','메모','area'],['check','확인할 점 (해결되면 지우기)','full']];
let students=[],stages=[],tab='all',current=null,before='';
const notice=(t,e=false)=>{$('notice').textContent=t;$('notice').classList.toggle('error',e);};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
async function api(path,options={}){
 const r=await fetch('/api/cms/'+path,{credentials:'same-origin',...options,headers:options.body?{'Content-Type':'application/json'}:{}});
 let d={};try{d=await r.json();}catch{}
 if(!r.ok)throw Object.assign(new Error(d.error||'처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),{status:r.status});
 return d;
}
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
const month=v=>v?`${v.slice(0,4)}년 ${+v.slice(5)}월 입학`:'입학 시기 미정';
const day=v=>`${+v.slice(5,7)}월 ${+v.slice(8)}일`;
const uniq=k=>[...new Set(students.flatMap(s=>k.map(x=>s[x])).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
const TABS=()=>[['all','전체',()=>true],...[...new Set(students.map(s=>s.intake.slice(0,4)).filter(Boolean))].sort().map(y=>[y,y+'년 입학',s=>s.intake.startsWith(y)]),['check','확인할 점',s=>!!s.check],['off','보류, 휴학, 종료',s=>s.status!=='active']];
function options(sel,first,list){const v=sel.value;sel.replaceChildren(new Option(first,''),...list.map(x=>new Option(x,x)));sel.value=list.includes(v)?v:'';}
function render(){
 const tabs=TABS();if(!tabs.some(t=>t[0]===tab))tab='all';
 $('tabs').replaceChildren(...tabs.map(([k,label,f])=>{const b=el('button',label+' ');b.type='button';b.setAttribute('aria-pressed',k===tab);b.append(el('span',students.filter(f).length));b.onclick=()=>{tab=k;render();};return b;}));
 options($('f-who'),'담당자 전체',uniq(['consult','handler']));options($('f-course'),'과정 전체',uniq(['course']));
 const q=$('q').value.trim().toLowerCase(),who=$('f-who').value,course=$('f-course').value,on=tabs.find(t=>t[0]===tab)[2];
 const rows=students.filter(s=>on(s)&&(!who||s.consult===who||s.handler===who)&&(!course||s.course===course)&&(!q||FIELDS.some(([k])=>String(s[k]||'').toLowerCase().includes(q))));
 const order=Object.keys(STATUS);rows.sort((a,b)=>(a.intake||'9999').localeCompare(b.intake||'9999')||order.indexOf(a.status)-order.indexOf(b.status)||(a.due||'9999').localeCompare(b.due||'9999')||a.name.localeCompare(b.name,'ko'));
 $('count').textContent=rows.length+'명';$('empty').hidden=!!rows.length;$('list').hidden=!rows.length;
 const out=[];let group;
 for(const s of rows){
  if(s.intake!==group){group=s.intake;const h=el('h2',month(s.intake));h.append(el('small',rows.filter(x=>x.intake===group).length+'명'));out.push(h);}
  out.push(row(s));
 }
 $('list').replaceChildren(...out);
}
function row(s){
 const b=el('button',undefined,'s-row'+(s.status==='active'?'':' off'));b.type='button';b.onclick=()=>open(s);
 const name=el('span');name.append(el('b',s.name));if(s.status!=='active')name.append(el('span',STATUS[s.status],'c-badge '+s.status));
 const who=el('span',s.handler||'담당 미정');if(s.consult&&s.consult!==s.handler)who.append(el('small','상담 '+s.consult));
 const school=el('span',undefined,'wide');if(s.school)school.append(el('b',s.school));if(s.wish)school.append(el('span',s.wish,'clip'));if(s.now)school.append(el('small','지금: '+s.now));if(s.check)school.append(el('small','확인할 점: '+s.check,'s-check'));
 const next=el('span',undefined,'wide');if(s.stage)next.append(el('span',s.stage,'c-badge'));if(s.next)next.append(el('span',(s.stage?' ':'')+s.next));if(s.due)next.append(el('small',day(s.due)+'까지',s.due<today()&&s.status==='active'?'s-late':''));
 if(!next.childNodes.length&&s.status==='active')next.append(el('small','할 일 미입력'));
 b.append(name,el('span',s.course||'과정 미정'),who,school,next);return b;
}
const values=()=>Object.fromEntries(FIELDS.map(([k])=>[k,$('d-'+k).value]));
function open(s){
 current=s;const v=s||{status:'active'};$('d-title').textContent=s?s.name:'학생 추가';const people=el('datalist');people.id='people';people.append(...uniq(['consult','handler']).map(x=>new Option(x,x)));
 $('form').replaceChildren(people,...FIELDS.map(([k,label,type])=>{
  const l=el('label',label,['full','area'].includes(type)?'full':'');let i;
  if(type==='status'){i=el('select');i.append(...Object.entries(STATUS).map(([a,b])=>new Option(b,a)));}
  else if(type==='stage'){i=el('select');i.append(...stages.map(x=>new Option(x||'아직 안 적음',x)));}
  else if(type==='area'){i=el('textarea');i.rows=2;}
  else{i=el('input');i.type=['date','month'].includes(type)?type:'text';if(type==='month')i.placeholder='2027-09';if(type==='who')i.setAttribute('list','people');}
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
 catch(x){$('d-error').textContent=x.status===401?'로그인이 끝났습니다. 적은 내용을 복사해 두고 새 창에서 다시 로그인해 주세요.':x.message;$('d-error').scrollIntoView({block:'nearest'});}
 finally{b.disabled=false;}
});
$('add').onclick=()=>open(null);$('q').oninput=render;$('f-who').onchange=render;$('f-course').onchange=render;
(async()=>{try{const [me,d]=await Promise.all([api('me'),api('students')]);$('account-name').textContent=me.user.name;students=d.students;stages=d.stages;$('board').hidden=false;notice('');render();}
 catch(e){if(e.status===401){location.replace('/admin/');return;}notice(e.message,true);}})();
})();
