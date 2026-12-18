// 리포트 메일 한 통을 MIME 텍스트로 만든다(한글 제목·본문은 UTF-8 base64).
const b64=s=>{const bytes=new TextEncoder().encode(s);let bin='';for(const b of bytes)bin+=String.fromCharCode(b);return btoa(bin);};
const wrap=s=>s.replace(/.{1,76}/g,'$&\r\n');
const addr=/^[^\s@<>"\r\n,]+@[^\s@<>"\r\n,]+\.[^\s@<>"\r\n,]+$/;
export function buildMail({from,to,subject,text,date=new Date(),id=crypto.randomUUID()}){
 if(!addr.test(from)||!addr.test(to))throw new Error('메일 주소 형식이 올바르지 않습니다.');
 const domain=from.split('@')[1];
 return ['From: =?UTF-8?B?'+b64('신촌 영국유학센터 블로그 분석')+'?= <'+from+'>','To: '+to,'Subject: =?UTF-8?B?'+b64(String(subject).replace(/[\r\n]+/g,' ').slice(0,200))+'?=','Date: '+date.toUTCString(),'Message-ID: <'+id+'@'+domain+'>','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',wrap(b64(String(text)))].join('\r\n');
}
