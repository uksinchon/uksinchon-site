(()=>{
const $=id=>document.getElementById(id);
const notice=(t,e=false)=>{$('notice').textContent=t;$('notice').classList.toggle('error',e);};
async function api(path,options={}){
 const r=await fetch('/api/cms/'+path,{credentials:'same-origin',...options,headers:options.body?{'Content-Type':'application/json'}:{}});
 let d={};try{d=await r.json();}catch{}
 if(!r.ok)throw Object.assign(new Error(d.error||'처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),{status:r.status});
 return d;
}
const when=iso=>{const d=new Date(iso);return isNaN(d)?'':d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});};
const GROUP={own:'신촌지사',hq:'본사',competitor:'경쟁사'};
const cell=(text)=>{const td=document.createElement('td');td.textContent=text;return td;};
const safeUrl=u=>{try{const x=new URL(u);return x.protocol==='https:'&&/(^|\.)blog\.naver\.com$/.test(x.hostname)?x.toString():null;}catch{return null;}};
function renderAnalysis(text){
 const box=$('analysis');box.replaceChildren();
 for(const line of String(text||'').split('\n')){
  const h=line.match(/^#{1,4}\s+(.*)$/);
  if(h){const el=document.createElement('h3');el.textContent=h[1];box.append(el);}
  else box.append(document.createTextNode(line.replace(/\*\*/g,'')+'\n'));
 }
}
function renderReport(r,week){
 $('k-date').textContent=r?r.report_date:'-';
 $('k-day').textContent=r?.stats?.day?.total??'-';
 const wk=r?.stats?.week||week;
 $('k-week').textContent=wk?.total??'-';$('k-gaps').textContent=wk?.gaps?.length??'-';
 const note=[];if(r?.error)note.push(r.error);
 const failed=(r?.stats?.sources||[]).filter(s=>!s.ok).map(s=>s.id);if(failed.length)note.push('이번에 못 읽은 블로그: '+failed.join(', '));
 if(r)note.push('만든 시각: '+when(r.created_at)+(r.model?' · '+r.model:''));
 $('ai-note').hidden=!note.length;$('ai-note').textContent=note.join(' · ');
 if(r?.analysis)renderAnalysis(r.analysis);else{$('analysis').replaceChildren();$('analysis').append(document.createTextNode(r?'이 날짜에는 AI 분석이 없습니다. 아래 집계를 참고해 주세요.':'아직 만들어진 리포트가 없습니다. 첫 예약 실행 뒤에 나타납니다.'));}
 const topics=$('topics');topics.replaceChildren();const max=Math.max(1,...(wk?.topics||[]).map(t=>Math.max(t.ours,t.competitor)));
 for(const t of wk?.topics||[]){
  const tr=document.createElement('tr');tr.style.cursor='default';
  const gap=(wk.gaps||[]).some(g=>g.topic===t.topic);
  const name=cell(t.topic);if(gap){const b=document.createElement('span');b.className='c-badge new';b.textContent='놓친 주제';name.append(' ',b);}
  const bars=document.createElement('td');for(const [cls,n] of [['ba-own',t.ours],['ba-comp',t.competitor]]){const s=document.createElement('span');s.className='ba-bar '+cls;s.style.width=Math.round(n/max*120)+'px';s.title=n+'건';bars.append(s,document.createElement('br'));}
  tr.append(name,cell(t.own),cell(t.hq),cell(t.competitor),bars);topics.append(tr);
 }
 const blogs=$('blogs');blogs.replaceChildren();
 for(const b of wk?.blogs||[]){const tr=document.createElement('tr');tr.style.cursor='default';tr.append(cell(b.name+(b.note?' ('+b.note+')':'')),cell(GROUP[b.group]||b.group),cell(b.posts),cell(b.last?when(b.last):'-'));blogs.append(tr);}
 const posts=$('posts');posts.replaceChildren();const list=r?.stats?.day?.posts||[];
 for(const p of list){const tr=document.createElement('tr');tr.style.cursor='default';const t=document.createElement('td');t.style.whiteSpace='normal';const u=safeUrl(p.url);if(u){const a=document.createElement('a');a.href=u;a.target='_blank';a.rel='noopener noreferrer';a.textContent=p.title;t.append(a);}else t.textContent=p.title;if(p.non_uk)t.append(' (영국 외)');tr.append(cell(when(p.published_at)),cell(p.blog+' · '+(GROUP[p.group]||'')),t);posts.append(tr);}
 $('no-posts').hidden=list.length>0;
}
async function load(){
 try{
  const data=await api('blog-analysis');notice('');$('board').hidden=false;
  const pick=$('pick');pick.replaceChildren();for(const r of data.reports){const o=document.createElement('option');o.value=r.report_date;o.textContent=r.report_date;pick.append(o);}
  pick.hidden=!data.reports.length;
  renderReport(data.latest,data.week);
 }catch(e){
  $('board').hidden=true;
  notice(e.status===401?'로그인이 필요합니다. 글쓰기 관리 화면에서 로그인한 뒤 다시 들어와 주세요.':e.message,true);
 }
}
$('pick').addEventListener('change',async()=>{try{const d=await api('blog-analysis/'+$('pick').value);renderReport(d.report);}catch(e){notice(e.message,true);}});
$('run').addEventListener('click',async()=>{$('run').disabled=true;notice('블로그를 다시 모으고 분석하는 중입니다. 1~3분 걸릴 수 있습니다.');try{await api('blog-analysis/run',{method:'POST',body:'{}'});await load();notice('새 리포트를 만들었습니다.');}catch(e){notice(e.message,true);}finally{$('run').disabled=false;}});
api('me').then(d=>{$('account-name').textContent=d.user.name;$('run').hidden=d.user.role!=='admin';}).catch(()=>{});
load();
})();
