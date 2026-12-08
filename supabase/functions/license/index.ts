// Soapy Boost — emite e renova os códigos de ativação (SB1) do app.
//  POST { action: "issue",  machine }     com o login do site (Authorization: Bearer <token do usuário>)
//  POST { action: "remove", machine }     com o login do site
//  POST { action: "refresh", token }      chamado pelo app, com o código atual
//  POST { action: "settings_put", token, settings, computer }  app guarda a configuração na conta (Pro)
//  POST { action: "settings_get", token }                      app baixa a configuração da conta
// Segredo necessário: SOAPY_PRIVATE_KEY (PEM "BEGIN PRIVATE KEY" do kit privado).
import { createClient } from "npm:@supabase/supabase-js@2";

function serviceKey() {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  try { const s = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return s.default ?? Object.values(s)[0]; } catch { return ""; }
}

const URL_ = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_, serviceKey() as string, { auth: { persistSession: false } });

const LIMIT: Record<string, number> = { monthly: 1, annual: 2, lifetime: 2, founder: 3 };
const NAMES: Record<string, string> = { monthly: "Pro Mensal", annual: "Pro Anual", lifetime: "Pro Vitalício", founder: "Fundador" };
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const enc = new TextEncoder();
const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};

let keys: { priv: CryptoKey; pub: CryptoKey } | null = null;
async function getKeys() {
  if (keys) return keys;
  const pem = (Deno.env.get("SOAPY_PRIVATE_KEY") ?? "").replace(/\\n/g, "\n");
  const body = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  if (!body) throw new Error("SOAPY_PRIVATE_KEY não configurado");
  const der = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  const alg = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const priv = await crypto.subtle.importKey("pkcs8", der, alg, true, ["sign"]);
  const jwk = await crypto.subtle.exportKey("jwk", priv);
  const pub = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, alg, false, ["verify"]);
  keys = { priv, pub };
  return keys;
}

const day = (d: Date) => d.toISOString().slice(0, 10);

async function sign(plan: string, email: string, mid: string, expires: string | null) {
  const { priv } = await getKeys();
  const today = new Date();
  const p: Record<string, unknown> = {
    v: 1, id: crypto.randomUUID().replace(/-/g, "").slice(0, 12), plan, email, mid, iat: day(today),
  };
  if ((plan === "monthly" || plan === "annual") && expires) {
    p.exp = day(new Date(new Date(expires).getTime() + 3 * 864e5)); // 3 dias de folga
  }
  const data = enc.encode(JSON.stringify(p));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", priv, data));
  return { token: `SB1.${b64u(data)}.${b64u(sig)}`, exp: (p.exp as string) ?? null };
}

function activePlan(pr: { plan: string; plan_expires: string | null } | null) {
  if (!pr || pr.plan === "free") return null;
  if ((pr.plan === "monthly" || pr.plan === "annual") && pr.plan_expires && new Date(pr.plan_expires).getTime() < Date.now()) return null;
  return pr.plan;
}

const MID = /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ error: "JSON inválido" }, 400); }
  const action = String(b.action ?? "");

  try {
    // ---------- configuração na conta (app, com o código de ativação) ----------
    if (action === "settings_put" || action === "settings_get") {
      const parts = String(b.token ?? "").trim().split(".");
      if (parts.length !== 3 || parts[0] !== "SB1") return json({ error: "código inválido" }, 400);
      const data = unb64u(parts[1]);
      const { pub } = await getKeys();
      if (!(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pub, unb64u(parts[2]), data))) return json({ error: "assinatura inválida" }, 400);
      const tk = JSON.parse(new TextDecoder().decode(data));
      const { data: pr } = await db.from("profiles").select("id, email, plan, plan_expires").ilike("email", String(tk.email ?? "")).maybeSingle();
      if (!pr || !activePlan(pr)) return json({ error: "Sua conta não tem um plano Pro ativo." }, 402);
      const { data: lic } = await db.from("licenses").select("id").eq("user_id", pr.id).eq("machine_id", String(tk.mid ?? "")).maybeSingle();
      if (!lic) return json({ error: "Este PC foi removido da sua conta." }, 403);
      if (action === "settings_get") {
        const { data: st } = await db.from("user_settings").select("data, computer, updated_at").eq("user_id", pr.id).maybeSingle();
        return json({ ok: true, found: !!st, settings: st?.data ?? null, computer: st?.computer ?? null, updated_at: st?.updated_at ?? null });
      }
      const raw = JSON.stringify(b.settings ?? null);
      if (!b.settings || typeof b.settings !== "object") return json({ error: "configuração vazia" }, 400);
      if (raw.length > 300000) return json({ error: "configuração grande demais" }, 413);
      const { error: we } = await db.from("user_settings").upsert({
        user_id: pr.id, data: b.settings, computer: String(b.computer ?? "").slice(0, 80), updated_at: new Date().toISOString(),
      });
      if (we) return json({ error: we.message }, 500);
      return json({ ok: true });
    }

    // ---------- renovação automática pelo app ----------
    if (action === "refresh") {
      const parts = String(b.token ?? "").trim().split(".");
      if (parts.length !== 3 || parts[0] !== "SB1") return json({ error: "código inválido" }, 400);
      const data = unb64u(parts[1]);
      const { pub } = await getKeys();
      const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pub, unb64u(parts[2]), data);
      if (!ok) return json({ error: "assinatura inválida" }, 400);
      const old = JSON.parse(new TextDecoder().decode(data));
      const email = String(old.email ?? "").toLowerCase();
      const mid = String(old.mid ?? "");
      const { data: pr } = await db.from("profiles").select("id, email, plan, plan_expires").ilike("email", email).maybeSingle();
      const plan = activePlan(pr);
      if (!pr || !plan) return json({ ok: false, plan: "free", message: "Sem plano ativo nesta conta." });
      const { data: lic } = await db.from("licenses").select("id").eq("user_id", pr.id).eq("machine_id", mid).maybeSingle();
      if (!lic) return json({ ok: false, plan, message: "Este PC foi removido da conta." });
      await db.from("licenses").update({ last_issued_at: new Date().toISOString() }).eq("id", lic.id);
      const t = await sign(plan, pr.email, mid, pr.plan_expires);
      return json({ ok: true, plan, planName: NAMES[plan], ...t });
    }

    // ---------- ações do site (precisa estar logado) ----------
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u, error: ue } = await db.auth.getUser(jwt);
    if (ue || !u?.user) return json({ error: "Entre na sua conta de novo." }, 401);
    const { data: pr } = await db.from("profiles").select("id, email, plan, plan_expires").eq("id", u.user.id).maybeSingle();
    const plan = activePlan(pr);

    if (action === "list") {
      const { data: l } = await db.from("licenses").select("machine_id, created_at, last_issued_at").eq("user_id", u.user.id).order("created_at");
      return json({ ok: true, plan: plan ?? "free", limit: plan ? LIMIT[plan] : 0, machines: l ?? [] });
    }

    const mid = String(b.machine ?? "").trim().toUpperCase();
    if (!MID.test(mid)) return json({ error: "Código do PC inválido. Ele tem o formato XXXX-XXXX-XXXX-XXXX e aparece no app, em Conta." }, 400);

    if (action === "remove") {
      await db.from("licenses").delete().eq("user_id", u.user.id).eq("machine_id", mid);
      return json({ ok: true });
    }

    if (action === "issue") {
      if (!plan || !pr) return json({ error: "Sua conta não tem um plano Pro ativo." }, 402);
      const { data: l } = await db.from("licenses").select("machine_id").eq("user_id", u.user.id);
      const known = (l ?? []).some((x) => x.machine_id === mid);
      if (!known && (l?.length ?? 0) >= LIMIT[plan]) {
        return json({ error: `Seu plano permite ${LIMIT[plan]} PC(s). Remova um PC da lista para ativar este.` }, 409);
      }
      if (known) await db.from("licenses").update({ last_issued_at: new Date().toISOString() }).eq("user_id", u.user.id).eq("machine_id", mid);
      else await db.from("licenses").insert({ user_id: u.user.id, machine_id: mid });
      const t = await sign(plan, pr.email, mid, pr.plan_expires);
      return json({ ok: true, plan, planName: NAMES[plan], ...t });
    }

    return json({ error: "ação desconhecida" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
