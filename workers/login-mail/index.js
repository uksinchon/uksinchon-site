/* Sends sign-in codes for uksinchon.com. No public address: only the Pages project can call it through the LOGIN_MAIL service binding. */
import {EmailMessage} from 'cloudflare:email';
import {buildMail} from './mime.js';
export default {
 async fetch(request,env){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/send')return new Response('Not found',{status:404});
  try{const {to,subject,text}=await request.json();
   await env.EMAIL.send(new EmailMessage(env.MAIL_FROM,to,buildMail({from:env.MAIL_FROM,to,subject,text,name:'영국유학센터 신촌점'})));
   return new Response('sent');}
  catch(e){console.log('send failed',e.code||e.name);return new Response('failed',{status:502});}
 }
};
