import { randomUUID } from "node:crypto";

export function isAdmin(user, env = process.env) {
  return Boolean(user?.email && (env.ADMIN_EMAILS || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean).includes(user.email.toLowerCase()));
}
export function createAnalytics({env = process.env, request = fetch, now = Date.now, sessionStore} = {}) {
  const sessions = sessionStore || new Map();
  const reply = (res, status, data) => { res.writeHead(status, {"content-type":"application/json", "cache-control":"no-store"});res.end(JSON.stringify(data)); };
  async function db(path, body, method = "POST") {
    if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Not configured");
    const r = await request(`${env.SUPABASE_URL}/rest/v1/${path}`, {method, headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY, authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type":"application/json", prefer:"return=minimal"}, body:body ? JSON.stringify(body) : undefined, signal:AbortSignal.timeout(10000)});
    if (!r.ok) throw new Error("Analytics unavailable");
    const text = await r.text();return text ? JSON.parse(text) : null;
  }
  return { async handle(req, res, path, user, readEvents) {
    try {
      if (path === "/api/admin/analytics") {
        if (!isAdmin(user,env)) return reply(res,403,{error:"관리자만 접근할 수 있습니다."});
        if (req.method !== "GET") return reply(res,405,{});
        return reply(res,200,await db("rpc/analytics_summary",{}));
      }
      let sameOrigin = false;
      try { sameOrigin = new URL(req.headers.origin).host === req.headers.host; } catch {}
      if (req.method !== "POST" || !sameOrigin || !req.headers["content-type"]?.startsWith("application/json")) return reply(res,403,{});
      let raw = "";
      for await (const chunk of req) { raw += chunk; if (Buffer.byteLength(raw)>2048) return reply(res,413,{}); }
      let input;try { input=JSON.parse(raw); } catch {return reply(res,400,{});}
      if (!input || typeof input !== "object" || Array.isArray(input)) return reply(res,400,{});
      if (!sessionStore) for (const [id,s] of sessions) if (s.expires < now()) sessions.delete(id);
      const token = (req.headers.cookie || "").split(";").map(x=>x.trim()).find(x=>x.startsWith("basketball_analytics="))?.slice(21);
      const session = token ? await sessions.get(token) : null;
      const cookie = value => `basketball_analytics=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${value?86400:0}${env.NODE_ENV==="production"?"; Secure":""}`;
      if (path === "/api/analytics/consent") {
        if (input.accepted !== true) { if(token) await sessions.delete(token);res.setHeader("Set-Cookie",cookie(""));return reply(res,200,{}); }
        if (session) return reply(res,200,{});
        if ((sessionStore ? await sessions.count() : sessions.size) >= 5000) return reply(res,429,{});
        await db(`usage_events?created_at=lt.${new Date(now()-30*86400000).toISOString()}`,null,"DELETE");
        const id = randomUUID();
        await db("usage_events",{session_id:id,kind:"visit",member:Boolean(user)});
        await sessions.set(id,{expires:now()+86400000,last:now(),count:0,window:now(),seen:new Set()});
        res.setHeader("Set-Cookie",cookie(id));return reply(res,200,{});
      }
      if (path !== "/api/analytics/event") return reply(res,404,{});
      if (!session) return reply(res,401,{});
      if (now()-session.window>=60000) {session.count=0;session.window=now();session.seen.clear();}
      if (++session.count > 60) return reply(res,429,{});
      if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(input.id || "") || !["click","active"].includes(input.kind)) return reply(res,400,{});
      if (session.seen.has(input.id)) return reply(res,200,{});
      const row={id:input.id,session_id:token,kind:input.kind,member:Boolean(user)};
      if (input.kind === "click") {
        const event=(await readEvents()).find(e=>e.id===input.eventId && e.accessMode === "public");
        if (!event) return reply(res,400,{});
        Object.assign(row,{event_id:event.id,title:event.title,area:event.area,game_type:event.type});
      } else {
        row.seconds=Math.min(30, Math.floor((now()-session.last)/1000),Math.max(0,Math.floor(Number(input.seconds)||0)));
        session.last=now();if (!row.seconds) return reply(res,200,{});
      }
      session.seen.add(input.id);
      await db("usage_events",row);await sessions.set(token,session);return reply(res,200,{});
    } catch { reply(res,503,{error:"분석 저장소가 준비되지 않았거나 일시적으로 연결할 수 없습니다."}); }
  }};
}
