import { koreaToday } from './event-cleanup.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const provinces = ['서울','경기','인천','부산','대구','대전','광주','울산','세종','강원','충북','충남','전북','전남','경북','경남','제주'];
const columns = 'id,title,type,date,start_time,end_time,province,city,venue,fee,description,status';
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
function text(input, key, max, required = true) {
  if (typeof input[key] !== 'string') throw fail('입력 내용을 확인해 주세요.');
  const value = input[key].trim();
  if ((required && !value) || value.length > max) throw fail('필수 항목과 입력 길이를 확인해 주세요.');
  return value;
}
export function validateGame(input, now = new Date()) {
  if (!input || typeof input !== 'object') throw fail('경기 내용을 확인해 주세요.');
  const result = {};
  for (const [key,max] of Object.entries({title:100,type:20,province:10,city:30,venue:150,date:10,start_time:5,end_time:5,description:2000})) result[key] = text(input,key,max);
  if (!provinces.includes(result.province) || !['pickup','practice','rental'].includes(result.type)) throw fail('지역과 경기 종류를 확인해 주세요.');
  const date = new Date(`${result.date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result.date) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== result.date || result.date < koreaToday(now)) throw fail('오늘 이후의 올바른 날짜를 선택해 주세요.');
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!time.test(result.start_time) || !time.test(result.end_time) || result.end_time <= result.start_time) throw fail('같은 날의 시작·종료 시간을 확인해 주세요.');
  if (new Date(`${result.date}T${result.start_time}:00+09:00`) <= now) throw fail('이미 시작한 경기는 등록할 수 없습니다.');
  if (input.fee === '' || !['string','number'].includes(typeof input.fee) || !Number.isInteger(Number(input.fee)) || Number(input.fee) < 0 || Number(input.fee) > 10000000) throw fail('금액은 0~10,000,000원의 정수로 입력해 주세요.');
  result.fee = Number(input.fee);
  result.phone = text(input,'phone',30,false).replace(/[\s-]/g,'');
  if (result.phone && !/^01[016789]\d{7,8}$/.test(result.phone)) throw fail('문자 수신이 가능한 휴대폰 번호를 입력해 주세요.');
  result.kakao_url = text(input,'kakao_url',200,false);
  if (result.kakao_url) {
    let url; try { url = new URL(result.kakao_url); } catch { throw fail('카카오톡 오픈채팅 링크를 확인해 주세요.'); }
    if (url.protocol !== 'https:' || url.hostname !== 'open.kakao.com' || url.port || url.username || url.password || !/^\/o\/[a-zA-Z0-9]+$/.test(url.pathname) || url.search || url.hash) throw fail('https://open.kakao.com/o/ 형식의 오픈채팅 링크를 입력해 주세요.');
    result.kakao_url = url.href;
  }
  if (!result.phone && !result.kakao_url) throw fail('휴대폰 번호 또는 카카오톡 링크를 입력해 주세요.');
  if (input.contact_consent !== true) throw fail('로그인 이용자에게 연락처를 제공하는 데 동의해 주세요.');
  return result;
}
export function publicGame(row) {
  return {id:`native-${row.id}`,sourceKind:'native',accessMode:'public',sourceCafe:'바스켓',title:row.title,type:row.type,date:row.date,startTime:row.start_time.slice(0,5),endTime:row.end_time.slice(0,5),province:row.province,city:row.city,area:`${row.province} ${row.city}`,venue:row.venue,fee:row.fee,status:row.status,description:row.description};
}
export function createGameStore({env=process.env,request=fetch,now=()=>new Date()}={}) {
  async function db(path,method='GET',body) {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw fail('경기 등록 저장소를 준비 중입니다.',503);
    let response;
    try { response=await request(`${env.SUPABASE_URL.replace(/\/$/,'')}/rest/v1/${path}`,{method,headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,'content-type':'application/json',prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)}); }
    catch { throw fail('경기 저장소에 연결하지 못했습니다.',503); }
    if (!response.ok) {
      const error=await response.json().catch(()=>({}));
      const codes={game_missing:[404,'경기를 찾을 수 없습니다.'],not_owner:[403,'경기 등록자만 변경할 수 있습니다.'],not_open:[409,'모집이 마감되었거나 시작한 경기입니다.'],self_apply:[400,'본인 경기에는 신청할 수 없습니다.'],application_missing:[404,'신청 내역을 찾을 수 없습니다.'],invalid_transition:[409,'현재 상태에서는 변경할 수 없습니다.']};
      codes.schedule_locked=[409,'신청자가 있어 시간·장소·금액·종류를 바꿀 수 없습니다. 필요하면 경기를 취소하고 새로 등록해 주세요.'];
      const known=codes[error.message];
      throw fail(known?.[1] || '경기 저장소를 확인해 주세요. 잠시 후 다시 시도해 주세요.',known?.[0] || 503);
    }
    return response.status===204?null:response.json();
  }
  function actor(user) { if (!uuid.test(user?.id || '')) throw fail('로그인해 주세요.',401);return user.id; }
  function id(value) { if (!uuid.test(value || '')) throw fail('경기를 찾을 수 없습니다.',404);return value; }
  async function list() { return (await db(`native_games?select=${columns}&date=gte.${koreaToday(now())}&order=date.asc,start_time.asc&limit=500`)).map(publicGame); }
  async function detail(gameId,user) {
    const row=(await db(`native_games?id=eq.${id(gameId)}&select=*`))[0];
    if (!row) throw fail('경기를 찾을 수 없습니다.',404);
    const result={...publicGame(row),isOwner:row.owner_id===user?.id,application:null};
    if (user) {
      result.phone=row.phone; result.kakaoUrl=row.kakao_url;
      if (result.isOwner) result.applicants=await db(`game_applications?game_id=eq.${gameId}&select=id,display_name,message,status,created_at&order=created_at.asc`);
      else result.application=(await db(`game_applications?game_id=eq.${gameId}&user_id=eq.${actor(user)}&select=id,status,display_name,message`))[0] || null;
    }
    return result;
  }
  async function create(user,input) {
    const owner_id=actor(user);const data=validateGame(input,now());
    return publicGame((await db('native_games','POST',{...data,owner_id}))[0]);
  }
  async function change(user,gameId,action,input={}) {
    const userId=actor(user);id(gameId);
    let payload={};
    if (action==='edit') payload=validateGame(input,now());
    else if (action==='apply') payload={display_name:text(input,'display_name',40),message:text(input,'message',500,false)};
    else if (['accept','reject'].includes(action)) payload={application_id:id(input.application_id)};
    else if (!['withdraw','open','close','cancel'].includes(action)) throw fail('지원하지 않는 변경입니다.');
    return db('rpc/change_native_game','POST',{p_actor:userId,p_game:gameId,p_action:action,p_payload:payload});
  }
  async function mine(user) {
    const userId=actor(user);
    const hosted=await db(`native_games?owner_id=eq.${userId}&select=${columns}&order=date.desc&limit=100`);
    const applications=await db(`game_applications?user_id=eq.${userId}&select=id,status,game:native_games(${columns})&order=updated_at.desc&limit=100`);
    return {hosted:hosted.map(publicGame),applications:applications.filter(a=>a.game).map(a=>({id:a.id,status:a.status,game:publicGame(a.game)}))};
  }
  return {list,detail,create,change,mine};
}

export async function handleGames(req,res,path,user,store) {
  const reply=(code,data)=>{res.writeHead(code,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));};
  try {
    const match=path.match(/^\/api\/games\/([0-9a-f-]+)(?:\/(apply|withdraw|accept|reject|open|close|cancel|edit))?$/i);
    if (req.method==='GET' && path==='/api/games') return reply(200,await store.list());
    if (req.method==='GET' && match && !match[2]) return reply(200,await store.detail(match[1],user));
    if (!user?.id) return reply(401,{error:'로그인해 주세요.'});
    if (req.method==='GET' && path==='/api/me/games') return reply(200,await store.mine(user));
    if (req.method!=='POST') return reply(405,{error:'지원하지 않는 요청입니다.'});
    let sameOrigin=false;try { sameOrigin=new URL(req.headers.origin).host===req.headers.host; } catch {}
    if (!sameOrigin || !req.headers['content-type']?.startsWith('application/json')) return reply(403,{error:'잘못된 요청입니다.'});
    let raw='';for await (const chunk of req) {raw+=chunk;if(Buffer.byteLength(raw)>16384)return reply(413,{error:'입력 내용이 너무 깁니다.'});}
    const input=JSON.parse(raw);
    if (!input || typeof input!=='object' || Array.isArray(input)) return reply(400,{error:'입력 내용을 확인해 주세요.'});
    if (path==='/api/games') return reply(201,await store.create(user,input));
    if (match?.[2]) return reply(200,await store.change(user,match[1],match[2],input));
    return reply(404,{error:'요청을 찾을 수 없습니다.'});
  } catch(error) { reply(error.status || (error instanceof SyntaxError?400:503),{error:error.status?error.message:'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'}); }
}
