// Soapy Boost — liga a conta do site ao Discord e mantém os cargos (Pro / Fundador) em dia.
//  POST { action: "start" }   (logado)  -> { url } para autorizar no Discord
//  GET  ?code=&state=                    -> volta do Discord: entra no servidor, ganha o cargo, volta ao site
//  POST { action: "status" }  (logado)  -> { linked, name } e acerta os cargos
//  POST { action: "unlink" }  (logado)  -> tira os cargos e desliga a conta
//  POST { action: "sync", email }        (chave de servidor) -> acerta os cargos de um e-mail (usado pelo webhook)
// Segredos: DISCORD_CLIENT_SECRET, DISCORD_BOT_TOKEN. Variáveis: DISCORD_CLIENT_ID, DISCORD_GUILD_ID.
import { createClient } from "npm:@supabase/supabase-js@2";

function serviceKey() {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  try { const s = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return s.default ?? Object.values(s)[0]; } catch { return ""; }
}
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SKEY = serviceKey() as string;
const db = createClient(SB_URL, SKEY, { auth: { persistSession: false } });

const CLIENT_ID = Deno.env.get("DISCORD_CLIENT_ID") ?? "1579697504004341833";
const CLIENT_SECRET = Deno.env.get("DISCORD_CLIENT_SECRET") ?? "";
const BOT = Deno.env.get("DISCORD_BOT_TOKEN") ?? "";
const GUILD = Deno.env.get("DISCORD_GUILD_ID") ?? "1579324945991868539";
const SITE = "https://soapy-boost-site.henriquemarcelo1124.workers.dev";
const REDIRECT = `${SB_URL}/functions/v1/discord`;
const API = "https://discord.com/api/v10";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const back = (q: string) => new Response(null, { status: 302, headers: { Location: `${SITE}/conta?discord=${q}#discord` } });

const enc = new TextEncoder();
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function hmac(text: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(CLIENT_SECRET + SKEY.slice(0, 16)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(text))));
}

async function bot(method: string, path: string, body?: unknown) {
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bot ${BOT}`, "Content-Type": "application/json", "X-Audit-Log-Reason": "Soapy Boost: plano do site" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 429) { const j = await r.json(); await new Promise((s) => setTimeout(s, (j.retry_after ?? 1) * 1000)); return bot(method, path, body); }
  return r;
}

let roleCache: { pro?: string; founder?: string } | null = null;
async function roles() {
  if (roleCache) return roleCache;
  const r = await bot("GET", `/guilds/${GUILD}/roles`);
  const list: { id: string; name: string }[] = r.ok ? await r.json() : [];
  const find = (re: RegExp) => list.find((x) => re.test(x.name))?.id;
  const c = { pro: find(/^pro$/i), founder: find(/^fundador/i) };
  if (c.pro && c.founder) roleCache = c;
  return c;
}

function activePlan(pr: { plan: string; plan_expires: string | null } | null) {
  if (!pr || pr.plan === "free") return null;
  if ((pr.plan === "monthly" || pr.plan === "annual") && pr.plan_expires && new Date(pr.plan_expires).getTime() < Date.now()) return null;
  return pr.plan;
}

// Deixa o membro com exatamente os cargos do plano (só mexe em Pro e Fundador)
async function syncMember(discordId: string, plan: string | null) {
  const r = await roles();
  const want = new Set<string>();
  if (plan === "founder" && r.founder) want.add(r.founder);
  else if (plan && r.pro) want.add(r.pro);
  for (const id of [r.pro, r.founder]) {
    if (!id) continue;
    const res = want.has(id)
      ? await bot("PUT", `/guilds/${GUILD}/members/${discordId}/roles/${id}`)
      : await bot("DELETE", `/guilds/${GUILD}/members/${discordId}/roles/${id}`);
    if (!res.ok && res.status !== 404) console.error("cargo", id, res.status, await res.text());
  }
}

async function syncEmail(email: string) {
  const { data: pr } = await db.from("profiles").select("plan, plan_expires, discord_id").ilike("email", email).maybeSingle();
  if (pr?.discord_id) await syncMember(pr.discord_id, activePlan(pr));
  return !!pr?.discord_id;
}

async function userFrom(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data } = await db.auth.getUser(jwt);
  return data?.user ?? null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);

  try {
    // ---------- volta do Discord ----------
    if (req.method === "GET") {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state") ?? "";
      if (url.searchParams.get("error")) return back("cancelado");
      if (!code) return json({ ok: true, info: "Soapy Boost — Discord", configured: !!(CLIENT_ID && CLIENT_SECRET && BOT) });
      const [payload, sig] = state.split(".");
      if (!payload || !sig || sig !== (await hmac(payload))) return back("erro");
      const [uid, ts] = atob(payload.replace(/-/g, "+").replace(/_/g, "/")).split("|");
      if (Date.now() - Number(ts) > 15 * 60e3) return back("expirado");

      const tok = await fetch(`${API}/oauth2/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, grant_type: "authorization_code", code, redirect_uri: REDIRECT }),
      }).then((r) => r.json());
      if (!tok.access_token) { console.error("token", tok); return back("erro"); }
      const me = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json());
      if (!me.id) return back("erro");

      // a mesma conta do Discord só pode estar ligada a uma conta do site
      await db.from("profiles").update({ discord_id: null, discord_name: null }).eq("discord_id", me.id).neq("id", uid);
      await db.from("profiles").update({ discord_id: me.id, discord_name: me.global_name || me.username }).eq("id", uid);
      const { data: pr } = await db.from("profiles").select("plan, plan_expires").eq("id", uid).maybeSingle();
      const plan = activePlan(pr);
      const r = await roles();
      const initial = plan === "founder" ? [r.founder] : plan ? [r.pro] : [];
      // entra no servidor (se ainda não estiver) já com o cargo
      const join = await bot("PUT", `/guilds/${GUILD}/members/${me.id}`, { access_token: tok.access_token, roles: initial.filter(Boolean) });
      if (!join.ok && join.status !== 204) console.error("join", join.status, await join.text());
      await syncMember(me.id, plan);
      return back("ok");
    }

    const b = await req.json().catch(() => ({}));
    const action = String(b.action ?? "");

    // ---------- conferência diária (agendada no banco): quem venceu perde o cargo ----------
    if (action === "sweep") {
      const { data, error } = await db.rpc("expire_plans");
      if (error) return json({ error: error.message }, 500);
      let n = 0;
      for (const row of (data ?? []) as { email: string; discord_id: string | null }[]) {
        if (row.discord_id) { await syncMember(row.discord_id, null); n++; }
      }
      return json({ ok: true, expired: (data ?? []).length, roles_removed: n });
    }

    // ---------- chamado pelo servidor (webhook de pagamento) ----------
    if (action === "sync") {
      const auth = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      if (!auth || auth !== SKEY) return json({ error: "não autorizado" }, 401);
      return json({ ok: true, linked: await syncEmail(String(b.email ?? "")) });
    }

    // ---------- ações do site ----------
    const u = await userFrom(req);
    if (!u) return json({ error: "Entre na sua conta de novo." }, 401);

    if (action === "start") {
      if (!CLIENT_ID || !CLIENT_SECRET || !BOT) return json({ error: "Discord ainda não configurado." }, 503);
      const payload = b64u(enc.encode(`${u.id}|${Date.now()}`));
      const state = `${payload}.${await hmac(payload)}`;
      const q = new URLSearchParams({ client_id: CLIENT_ID, response_type: "code", redirect_uri: REDIRECT, scope: "identify guilds.join", state, prompt: "consent" });
      return json({ ok: true, url: `https://discord.com/oauth2/authorize?${q}` });
    }

    const { data: pr } = await db.from("profiles").select("plan, plan_expires, discord_id, discord_name").eq("id", u.id).maybeSingle();

    if (action === "status") {
      if (pr?.discord_id) await syncMember(pr.discord_id, activePlan(pr));
      return json({ ok: true, linked: !!pr?.discord_id, name: pr?.discord_name ?? null, invite: "https://discord.gg/jrpAF8RjzX" });
    }

    if (action === "unlink") {
      if (pr?.discord_id) await syncMember(pr.discord_id, null);
      await db.from("profiles").update({ discord_id: null, discord_name: null }).eq("id", u.id);
      return json({ ok: true });
    }

    return json({ error: "ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
