(()=>{
const $=id=>document.getElementById(id);
const HOW={password:'비밀번호만',waiting:'비밀번호만 (메일 확인 대기)',device:'기억한 기기',code:'메일 보안코드',recovery:'복구 번호 사용',wrong:'보안코드 틀림',phone:'휴대폰에서 시도 (막음)'};
let data,job;
const notice=(t,e=false)=>{$('notice').textContent=t;$('notice').classList.toggle('error',e);};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const when=v=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
async function api(path,body){
 const r=await fetch('/api/cms/'+path,{credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 let d={};try{d=await r.json();}catch{}
 if(!r.ok)throw Object.assign(new Error(d.error||'처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),{status:r.status});return d;
}
function ask(title,text,go,path,done){job={path,done};$('ask-title').textContent=title;$('ask-text').textContent=text;$('ask-go').textContent=go;$('ask-password').value='';$('ask-error').textContent='';$('ask').showModal();}
const act=(label,...a)=>{const b=el('button',label);b.type='button';b.onclick=()=>ask(...a);return b;};
function render(){
 $('users').replaceChildren(...data.users.filter(u=>u.active).map(u=>{
  const row=el('div',undefined,'l-user'),who=el('div'),state=el('div'),buttons=el('div',undefined,'l-act'),mine=u.id===data.me;
  who.append(el('b',u.name+(mine?' (대표)':'')),el('small',u.email));state.append(el('span',u.enabled_at?'켜짐':u.waiting?'켜기 대기':'꺼짐',u.enabled_at?'on':'off'));
  const off=()=>act('끄기',u.name+' 계정의 2단계 로그인 끄기','비밀번호만으로 로그인할 수 있게 됩니다. 메일을 받을 수 없을 때만 잠시 꺼 주세요.','끄기',`security/${u.id}/off`,'2단계 로그인을 껐습니다.');
  if(u.enabled_at){state.append(el('small',` 기억한 기기 ${u.devices}대`));
   if(u.devices)buttons.append(act('기억한 기기 지우기',u.name+' 계정의 기기 지우기','다른 기기에서 로그아웃되고, 다음 로그인부터 보안코드를 다시 넣어야 합니다.','지우기',`security/${u.id}/forget`,'기억한 기기를 지웠습니다.'));
   buttons.append(off());}
  else if(u.waiting){state.append(el('small',' 직원이 Cloudflare 확인 버튼을 누르면 다음 로그인부터 보안코드가 필요합니다. 그때까지는 PC에서 비밀번호만으로 로그인됩니다.'));buttons.append(off());}
  else buttons.append(act('켜기',u.name+' 계정의 2단계 로그인 켜기',u.email+' 주소로 안내 메일을 보내고 켭니다. '+(mine?'':'이 계정은 바로 로그아웃됩니다. ')+'다음 로그인부터 보안코드가 필요하고, 휴대폰에서는 로그인할 수 없습니다.','켜기',`security/${u.id}/on`,d=>d.waiting?u.name+' 계정은 아직 메일을 받을 수 없어 "켜기 대기"로 두었습니다. 직원이 Cloudflare 확인 버튼을 누르면 다음 로그인 때 저절로 켜집니다.':'2단계 로그인을 켰습니다. 안내 메일이 도착했는지 확인해 주세요.'));
  row.append(who,state,buttons);return row;}));
 $('recovery-info').textContent=`메일을 받을 수 없을 때 보안코드 대신 넣는 번호입니다. 하나를 한 번만 쓸 수 있습니다. 남은 번호: ${data.recoveryLeft}개`;
 $('log').replaceChildren(...data.log.map(l=>{const r=el('div',undefined,'l-log');r.append(el('span',when(l.at)),el('b',l.name),el('span',HOW[l.how]||l.how,['wrong','phone'].includes(l.how)?'wrong':''),el('span',l.device+(l.country&&l.country!=='KR'?` (접속 국가 ${l.country})`:'')));return r;}));
 if(!data.log.length)$('log').append(el('p','아직 기록이 없습니다.','empty'));
}
const load=async()=>{data=await api('security');$('board').hidden=false;render();};
$('recovery').onclick=()=>ask('복구 번호 새로 만들기','새로 만들면 전에 만든 번호는 쓸 수 없습니다. 번호는 이번 한 번만 보입니다.','만들기','security/recovery',d=>{$('codes').replaceChildren(...d.codes.map(c=>el('li',c)));$('codes').hidden=$('copy').hidden=false;return '복구 번호를 만들었습니다. 이 화면을 닫기 전에 인쇄하거나 안전한 곳에 적어 두세요.';});
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText([...$('codes').children].map(x=>x.textContent).join('\n'));notice('복구 번호를 복사했습니다.');}catch{notice('복사하지 못했습니다. 번호를 직접 적어 주세요.',true);}};
$('ask-close').onclick=()=>$('ask').close();
$('ask-form').onsubmit=async e=>{e.preventDefault();$('ask-go').disabled=true;$('ask-error').textContent='';
 try{const d=await api(job.path,{password:$('ask-password').value});$('ask').close();await load();notice(typeof job.done==='string'?job.done:job.done(d));}
 catch(x){$('ask-error').textContent=x.message;}finally{$('ask-password').value='';$('ask-go').disabled=false;}};
load().then(()=>notice('')).catch(e=>{if(e.status===401)location.replace('/admin/');else notice(e.message,true);});
})();
