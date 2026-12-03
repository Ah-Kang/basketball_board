import { koreaToday } from './event-cleanup.js';
import { decodeHtml, normalizeDigits, inferDate, inferTime, inferArea, inferType, inferVenue, inferFee, inferSpots, stableId, boardKey } from './cafe-fields.js';

export const PUBLIC_BOARDS = [
  {name:'BDR 동아리농구방',provider:'daum',url:'https://m.cafe.daum.net/dongarry/Dilr?boardType='},
  {name:'NSB 농심 교류전',provider:'naver',url:'https://cafe.naver.com/f-e/cafes/10586238/menus/428'},
  {name:'NSB 농심 게스트',provider:'naver',url:'https://cafe.naver.com/f-e/cafes/10586238/menus/34'}
];
const keywords=['픽업','게스트','용병','연습게임','연습 게임','교류전','친선전','초청','대관','모집','모십니다','팀 구합니다','팀구합니다'];
export function decodeTitle(value) {
  return decodeHtml(String(value)).replace(/&nbsp;/g,' ').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,code)=>{
    const number=code[0].toLowerCase()==='x'?parseInt(code.slice(1),16):Number(code);
    return number>0&&number<=0x10ffff?String.fromCodePoint(number):'';
  }).replace(/\s+/g,' ').trim();
}
export function parseTitlePost(row,board,now=new Date(),today=koreaToday(now)) {
  const title=normalizeDigits(decodeTitle(row.title)).replace(/[ㅡ～–—]/g,'~').replace(/\bpm\s*/gi,'오후 ').replace(/\bam\s*/gi,'오전 ');
  const reference=row.publishedAt?koreaToday(new Date(row.publishedAt)):today;
  const date=inferDate(title,reference) || (/내일/.test(title)?new Date(Date.parse(`${reference}T00:00:00Z`)+86400000).toISOString().slice(0,10):/오늘|금일/.test(title)?reference:null);
  if(!date)return null;
  const time=inferTime(title)||{startTime:'00:00',endTime:'00:00'};
  const area=inferArea(title,'미정');
  return {id:stableId(row.url,board.provider),title,type:inferType(title),date,...time,area,venue:inferVenue(title,area),fee:inferFee(title),spots:inferSpots(title),status:/마감|완료|취소/.test(title)?'closed':'open',level:'확인 필요',contact:null,bodyText:'',summary:'',sourceCafe:board.provider==='daum'?'BDR 동아리농구방':'NSB 농심',sourceBoardKey:boardKey(board),sourceUrl:row.url,collectedByUserId:'default',accessMode:'public',collectedAt:now.toISOString()};
}
export function boardRequest(board) {
  const url=new URL(board.url);
  if(board.provider==='daum'&&url.hostname==='m.cafe.daum.net'&&/^\/dongarry\/[A-Za-z0-9]+$/.test(url.pathname)) return url.href;
  if(board.provider==='naver'&&url.hostname==='cafe.naver.com') {
    const ids=url.pathname.match(/^\/f-e\/cafes\/(\d+)\/menus\/(\d+)$/);
    if(ids)return `https://apis.naver.com/cafe-web/cafe-boardlist-api/v1/cafes/${ids[1]}/menus/${ids[2]}/articles?page=1&pageSize=20`;
  }
  throw new Error('지원하지 않는 공개 게시판 주소입니다.');
}
export function extractDaumTitles(html,board) {
  const [,group,field]=new URL(board.url).pathname.split('/');
  const rows=[];
  for(const match of html.matchAll(/articles\.push\(\s*\{([\s\S]*?)\}\s*\);/g)) {
    const block=match[1];
    const id=block.match(/\bdataid:\s*(\d+)/)?.[1];
    const fld=block.match(/\bfldid:\s*"([^"]+)"/)?.[1];
    const raw=block.match(/\btitle:\s*"((?:\\.|[^"\\])*)"/)?.[1];
    const head=block.match(/\bheadCont:\s*"((?:\\.|[^"\\])*)"/)?.[1]||'';
    if(!id||fld!==field||raw===undefined)continue;
    // Parse string literals as data, never execute scripts embedded by the cafe.
    const title=decodeTitle(JSON.parse(`"${raw}"`));
    const category=decodeTitle(JSON.parse(`"${head}"`));
    rows.push({title:category?`[${category}] ${title}`:title,url:`https://m.cafe.daum.net/${group}/${fld}/${id}?`});
  }
  if(!rows.length)throw new Error('다음 공개 목록에서 제목을 확인하지 못했습니다.');
  return rows;
}
export function extractNaverTitles(data,board) {
  if(!Array.isArray(data?.result?.articleList))throw new Error('네이버 공개 목록 응답을 확인하지 못했습니다.');
  const ids=new URL(board.url).pathname.match(/cafes\/(\d+)\/menus\/(\d+)/);
  return data.result.articleList.filter(a=>a.type==='ARTICLE'&&a.item&&!a.item.blindArticle&&!a.item.delParent).map(({item})=>{
    if(!Number.isSafeInteger(item.articleId)||typeof item.subject!=='string')throw new Error('네이버 제목 형식이 변경됐습니다.');
    const category=item.headName?`[${decodeTitle(item.headName)}] `:'';
    return {title:category+decodeTitle(item.subject),url:`https://cafe.naver.com/f-e/cafes/${ids[1]}/articles/${item.articleId}?menuid=${ids[2]}&referrerAllArticles=false`,...(Number.isFinite(item.writeDateTimestamp)?{publishedAt:new Date(item.writeDateTimestamp).toISOString()}:{})};
  });
}
export async function collectPublicBoard(board,{request=fetch,now=new Date()}={}) {
  const url=boardRequest(board);
  // Workers supports manual/follow, not redirect:error. Reject 3xx below without following a login redirect.
  const response=await request(url,{redirect:'manual',credentials:'omit',headers:{accept:board.provider==='naver'?'application/json':'text/html'},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error(`공개 목록 요청 실패: HTTP ${response.status}`);
  // Bound the response even if an upstream proxy returns an unexpected document.
  const reader=response.body.getReader();const decoder=new TextDecoder();let body='',size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>512000){await reader.cancel();throw new Error('공개 목록 응답이 너무 큽니다.');}body+=decoder.decode(value,{stream:true});}body+=decoder.decode();
  const rows=board.provider==='naver'?extractNaverTitles(JSON.parse(body),board):extractDaumTitles(body,board);
  const today=koreaToday(now);const seen=new Set();
  const events=rows.filter(row=>{
    if(seen.has(row.url))return false;seen.add(row.url);
    return !(board.excludeKeywords||[]).some(word=>row.title.includes(word))&&!/필독|이용지침|^공지\s/.test(row.title)&&(board.keywords||keywords).some(word=>row.title.includes(word));
  }).map(row=>parseTitlePost(row,board,now,today)).filter(event=>event&&event.date>=today);
  return {events,report:{provider:board.provider,board:boardKey(board),titles:rows.length,events:events.length,bytes:size}};
}
export async function collectPublicBoards(boards=PUBLIC_BOARDS,options={}) {
  const events=[],reports=[];
  // Sequential requests keep load low and remain below the Workers connection limit.
  for(const board of boards){try{const result=await collectPublicBoard(board,options);events.push(...result.events);reports.push({...result.report,ok:true});}catch{reports.push({board:boardKey(board),provider:board.provider,ok:false});}}
  return {events:[...new Map(events.map(e=>[e.id,e])).values()],reports};
}
