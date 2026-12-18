/* Cron only: asks uksinchon.com to collect blog posts and build the daily analysis report.
   If the REPORT_MAIL send_email binding and REPORT_FROM / REPORT_TO are set, it also mails the report. */
import {EmailMessage} from 'cloudflare:email';
import {buildMail} from './mime.js';
export default {
 async scheduled(_controller,env,context){
  context.waitUntil((async()=>{
   if(typeof env.CMS_BLOG_ANALYSIS_CRON_TOKEN!=='string'||env.CMS_BLOG_ANALYSIS_CRON_TOKEN.length<32)throw new Error('CMS_BLOG_ANALYSIS_CRON_TOKEN is missing');
   const response=await fetch('https://uksinchon.com/api/cms/blog-analysis/cron',{method:'POST',headers:{Authorization:'Bearer '+env.CMS_BLOG_ANALYSIS_CRON_TOKEN,'Content-Type':'application/json'},body:'{}',redirect:'manual',signal:AbortSignal.timeout(600000)});
   if(!response.ok)throw new Error('Blog analysis run failed with HTTP '+response.status);
   const result=await response.json();
   console.log('Blog analysis report saved',result.report_date,'posts today',result.posts_today,'failed sources',(result.failed_sources||[]).length);
   if(!env.REPORT_MAIL||!env.REPORT_FROM||!env.REPORT_TO){console.log('Report mail not configured; skipped');return;}
   const raw=buildMail({from:env.REPORT_FROM,to:env.REPORT_TO,subject:result.mail.subject,text:result.mail.text});
   await env.REPORT_MAIL.send(new EmailMessage(env.REPORT_FROM,env.REPORT_TO,raw));
   console.log('Report mail sent');
  })());
 },
 fetch(){return new Response('Scheduled blog analysis worker. No public actions.',{status:404,headers:{'X-Robots-Tag':'noindex'}});}
};
