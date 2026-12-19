/** Blog analysis: fictional RSS feeds, a local SQLite stand-in for D1 and a fake AI. Nothing leaves this machine. */
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {parseRss,classify,collect,stats,runDaily,blogAnalysisAdmin,BLOGS,mailText} from '../cms/server/blog-analysis.js';
import {buildMail} from '../workers/blog-analysis-scheduler/mime.js';
const pass=n=>console.log('PASS',n);
function d1(){const sql=new DatabaseSync(':memory:');const wrap=q=>{let args=[];const st={bind(...a){args=a;return st;},
 async run(){sql.prepare(q).run(...args);return {};},async all(){return {results:sql.prepare(q).all(...args)};},async first(){return sql.prepare(q).get(...args)??null;},_exec(){if(/^\s*(CREATE|INSERT|UPDATE|DELETE)/i.test(q))sql.prepare(q).run(...args);}};return st;};
 return {prepare:wrap,async batch(list){for(const st of list)st._exec();return [];}};}
const NOW=Date.parse('2026-12-17T22:00:00Z');
const hoursAgo=h=>new Date(NOW-h*3600000).toUTCString();
const item=(blog,n,title,h,desc='')=>`<item><title><![CDATA[${title}]]></title><link>https://blog.naver.com/${blog}/22400${n}?fromRss=true&amp;trackingCode=rss</link><description><![CDATA[${desc}]]></description><pubDate>${hoursAgo(h)}</pubDate></item>`;
const feeds={
 pedu2:[item('pedu2',1,'브리스톨 석사 지원 마감 안내',5)],
 ukcentre:[item('ukcentre',2,'영국 학생비자 변경 정리',30)],
 ukenkorea:[item('ukenkorea',3,'영국대학 장학금 총정리',3),item('ukenkorea',4,'IELTS 점수 올리는 법',40),item('pedu22',5,'다른 블로그 링크는 버림',2)],
 edmedu:[item('edmedu',6,'영국 장학금 마감 임박',8),item('edmedu',7,'캐나다 어학연수 후기',9)],
 idp_uk:[item('idp_uk',8,'UCAS 지원 팁 &amp; 일정',12,'<b>입학</b> 원서')],
 uhakbooking:[item('uhakbooking',9,'영국 대학 장학금 신청 방법',20)]
};
const fakeFetch=async(url,opts={})=>{
 if(url.startsWith('https://rss.blog.naver.com/')){const id=url.split('/').pop().replace('.xml','');if(id==='theukcom')return new Response('busy',{status:503});return new Response(`<rss><channel><title>t</title>${(feeds[id]||[]).join('')}</channel></rss>`,{status:200});}
 if(url==='https://api.anthropic.com/v1/messages'){const body=JSON.parse(opts.body);fakeFetch.ai=body;return new Response(JSON.stringify({model:body.model,stop_reason:'end_turn',content:[{type:'thinking',thinking:''},{type:'text',text:'## 1. 오늘의 핵심 요약\n장학금 글이 많았습니다.'}]}),{status:200});}
 throw new Error('unexpected fetch '+url);
};

const parsed=parseRss(`<rss>${feeds.ukenkorea.join('')}<item><title>x</title><link>javascript:alert(1)</link><pubDate>${hoursAgo(1)}</pubDate></item></rss>`,'ukenkorea');
assert.deepEqual(parsed.map(p=>p.url),['https://blog.naver.com/ukenkorea/224003','https://blog.naver.com/ukenkorea/224004']);
assert.equal(parseRss(feeds.idp_uk[0],'idp_uk')[0].title,'UCAS 지원 팁 & 일정');
assert.equal(parseRss(feeds.idp_uk[0],'idp_uk')[0].summary,'입학 원서');
pass('RSS items are read with entities decoded; links to other blogs or non-web links are dropped');

assert.deepEqual(classify('영국대학 장학금 총정리').topics,['영국대학','장학금']);
assert.equal(classify('캐나다 어학연수 후기').non_uk,true);assert.equal(classify('영국·캐나다 비교').non_uk,false);
assert.deepEqual(classify('안녕하세요').topics,['기타']);
pass('posts get the twelve old topic categories, and posts only about other countries are marked');

const db=d1();
const sources=await collect(db,fakeFetch,new Date(NOW).toISOString());
assert.equal(sources.length,BLOGS.length);assert.equal(sources.find(s=>s.id==='theukcom').ok,false);assert.equal(sources.find(s=>s.id==='ukenkorea').posts,2);
await collect(db,fakeFetch,new Date(NOW).toISOString());
const week=await stats(db,{days:7,until:NOW});
assert.equal(week.total,8);
const sch=week.topics.find(t=>t.topic==='장학금');assert.deepEqual([sch.ours,sch.competitor],[0,3]);
assert(week.gaps.some(g=>g.topic==='장학금'));
assert.equal(week.topics.find(t=>t.topic==='어학연수').competitor,1);
const day=await stats(db,{days:1,until:NOW});assert.equal(day.total,6);
pass('a failing blog does not stop the others, re-collecting does not double count, and gaps skip other-country posts');

const env={CMS_DB:db,ANTHROPIC_API_KEY:'sk-ant-test-key-that-is-long-enough'};
const out=await runDaily(env,fakeFetch,NOW);
assert.equal(out.report_date,'2026-12-18');assert.equal(out.analysed,true);assert.deepEqual(out.failed_sources,['theukcom']);
assert.equal(fakeFetch.ai.model,'claude-opus-5-5');assert.equal(fakeFetch.ai.fallbacks,'default');assert(!('thinking' in fakeFetch.ai));
assert(fakeFetch.ai.messages[0].content.includes('영국대학 장학금 총정리'));
assert(out.mail.text.includes('장학금 글이 많았습니다')&&out.mail.text.includes('SAUK 메인'));
pass('the daily run saves a report dated in Korean time, calls Claude Opus 5.5 with refusal fallback, and builds the mail text');

const author={id:'u2',role:'author',name:'직원'};
const list=await blogAnalysisAdmin(env,['blog-analysis'],'GET',null,author,fakeFetch);
assert.equal(list.reports.length,1);assert.equal(list.latest.analysis,'## 1. 오늘의 핵심 요약\n장학금 글이 많았습니다.');assert.equal(list.latest.stats.week.total,8);
await assert.rejects(blogAnalysisAdmin(env,['blog-analysis','run'],'POST',{},author,fakeFetch),e=>e.status===403);
await assert.rejects(blogAnalysisAdmin(env,['blog-analysis','x; drop'],'GET',null,author,fakeFetch),e=>e.status===400);
pass('every signed-in staff member can read reports; only an admin can start a new run');

const noAi=await runDaily({CMS_DB:db},fakeFetch,NOW);assert.equal(noAi.analysed,false);assert(noAi.error.includes('AI 분석 키'));
const kept=await blogAnalysisAdmin({CMS_DB:db},['blog-analysis','2026-12-18'],'GET',null,author);assert.equal(kept.report.analysis,'');assert(kept.report.stats.week.total===8);
pass('without an AI key the report still keeps the counts and says why there is no analysis');

const refusing=async(url,o)=>url.includes('anthropic')?new Response(JSON.stringify({stop_reason:'refusal',content:[]}),{status:200}):fakeFetch(url,o);
assert(( await runDaily(env,refusing,NOW)).error.includes('거절'));
pass('a refusal is reported plainly instead of saving an empty analysis');

const raw=buildMail({from:'report@uksinchon.com',to:'staff@example.com',subject:'[신촌] 리포트\r\nBcc: x@evil.test',text:'본문 한글',date:new Date(NOW),id:'fixed'});
assert(!/^Bcc:/m.test(raw));assert(raw.includes('Content-Transfer-Encoding: base64'));
const bodyB64=raw.split('\r\n\r\n')[1].replace(/\r\n/g,'');assert.equal(new TextDecoder().decode(Uint8Array.from(atob(bodyB64),c=>c.charCodeAt(0))),'본문 한글');
assert.throws(()=>buildMail({from:'a@b.c',to:'x@y.z\r\nBcc: q@r.s',subject:'s',text:'t'}));
pass('the report mail is valid UTF-8 MIME and header injection is blocked');
console.log('all blog analysis checks passed');
