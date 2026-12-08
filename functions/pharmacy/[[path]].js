// 옛 약대 상담 페이지(/pharmacy/)는 영국 약대 가이드(/uk-pharmacy/)로 통합했다.
// 기존 광고·블로그 링크가 끊기지 않도록 영구 이동(301)하고, utm 등 쿼리는 그대로 넘긴다.
export function onRequest({request}) {
 const url=new URL(request.url);
 return new Response(null,{status:301,headers:{Location:'/uk-pharmacy/'+url.search,'Cache-Control':'public, max-age=3600'}});
}
