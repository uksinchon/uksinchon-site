// 직원용 사용 안내 페이지는 로그인한 직원만 볼 수 있게 한다. 나머지 /admin 파일은 그대로 내보낸다.
import {getSession,isOwner} from '../../cms/server/api.js';
import {studentScope} from '../../cms/server/students.js';
import {internalPage,PAGE_HEADERS} from '../../cms/server/internal-pages.js';
const PRIVATE=/^\/admin\/(help|naver-help|reels-help|blog-analysis)(\.html)?\/?$/;
const STUDENTS=/^\/admin\/students(\.html)?\/?$/;
const SECURITY=/^\/admin\/security(\.html)?\/?$/;
const INTERNAL=/^\/admin\/internal\/([^/]+)\/?$/;
export async function onRequest(context){
 const {request,env}=context;const url=new URL(request.url);
 if(url.pathname.startsWith('/admin/internal')){
  const user=env.CMS_DB?await getSession(request,env):null;
  if(!user||user.must_change)return new Response(null,{status:302,headers:{Location:'/admin/','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
  const html=['GET','HEAD'].includes(request.method)?await internalPage(env.CMS_DB,url.pathname.match(INTERNAL)?.[1]||'',user):null;
  return html===null?new Response('페이지를 찾을 수 없습니다.',{status:404,headers:{...PAGE_HEADERS,'Content-Type':'text/plain; charset=utf-8'}}):new Response(html,{headers:PAGE_HEADERS});
 }
 const students=STUDENTS.test(url.pathname);
 const security=SECURITY.test(url.pathname);
 if(!students&&!security&&!PRIVATE.test(url.pathname))return context.next();
 const user=env.CMS_DB?await getSession(request,env):null;
 if(!user||(security&&!isOwner(user,env))||(students&&!await studentScope(env.CMS_DB,user,isOwner(user,env))))return new Response(null,{status:302,headers:{Location:'/admin/','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
 const res=await context.next();const out=new Response(res.body,res);
 out.headers.set('Cache-Control','private, no-store');out.headers.set('X-Robots-Tag','noindex, nofollow');
 return out;
}
