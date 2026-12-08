// Soapy Boost — recebe os webhooks da Kiwify e atualiza o plano da conta.
// URL configurada na Kiwify: https://<projeto>.supabase.co/functions/v1/kiwify-webhook
// Segredo necessário: KIWIFY_TOKEN (o "token" mostrado no webhook da Kiwify).
import { createClient } from "npm:@supabase/supabase-js@2";

function serviceKey() {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  try { const s = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return s.default ?? Object.values(s)[0]; } catch { return ""; }
}

const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  serviceKey() as string,
  { auth: { persistSession: false } },
);

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function hmacSha1(key: string, body: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(body)));
}
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

const STATUS: Record<string, string> = {
  order_approved: "active",
  subscription_renewed: "active",
  subscription_canceled: "canceled",
  subscription_late: "late",
  order_refunded: "refunded",
  chargeback: "chargedback",
};
const DAYS: Record<string, number> = { monthly: 35, annual: 370 };

async function log(event: string | null, email: string | null, ok: boolean, note: string, body: unknown) {
  const { error } = await db.from("webhook_log").insert({ event, email, ok, note, body });
  if (error) console.error("webhook_log:", error.message);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    // diagnóstico simples (não mostra nenhum segredo)
    const t = await db.from("kiwify_products").select("product_id", { count: "exact", head: true });
    return json({
      ok: true, info: "Soapy Boost — webhook Kiwify",
      env: { serviceRole: !!Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), secretKeys: !!Deno.env.get("SUPABASE_SECRET_KEYS"), kiwifyToken: !!Deno.env.get("KIWIFY_TOKEN") },
      db: t.error ? "erro: " + t.error.message : `ok (${t.count} produtos)`,
    });
  }

  const raw = await req.text();
  const token = Deno.env.get("KIWIFY_TOKEN") ?? "";
  const sig = (new URL(req.url).searchParams.get("signature") ?? "").toLowerCase();
  if (!token) return json({ error: "KIWIFY_TOKEN não configurado" }, 500);
  if (!sig || !sameText(sig, await hmacSha1(token, raw))) {
    await log(null, null, false, "assinatura inválida", null);
    return json({ error: "assinatura inválida" }, 401);
  }

  let b: any;
  try { b = JSON.parse(raw); } catch { return json({ error: "JSON inválido" }, 400); }

  const event: string = b.webhook_event_type ?? "";
  const email: string = String(b.Customer?.email ?? b.customer?.email ?? "").trim().toLowerCase();
  const productId: string = String(b.Product?.product_id ?? b.product?.id ?? "");
  const productName: string = String(b.Product?.product_name ?? "");
  const sub = b.Subscription ?? null;
  const status = STATUS[event];

  if (!status) { await log(event, email, true, "evento ignorado", b); return json({ ok: true, ignored: event }); }
  if (!email) { await log(event, null, false, "sem e-mail do cliente", b); return json({ ok: true, note: "sem e-mail" }); }

  // Qual plano este produto libera
  let plan: string | null = null;
  if (productId) {
    const { data } = await db.from("kiwify_products").select("plan").eq("product_id", productId).maybeSingle();
    plan = data?.plan ?? null;
  }
  // Sem mapeamento: só aceita produtos com "Soapy" no nome (outros produtos da conta são ignorados)
  if (!plan && /soapy/i.test(productName)) {
    const f = sub?.plan?.frequency;
    if (f === "annually") plan = "annual";
    else if (f === "monthly") plan = "monthly";
    else if (/vital/i.test(productName)) plan = "lifetime";
    else if (/anual/i.test(productName)) plan = "annual";
    else if (/mensal/i.test(productName)) plan = "monthly";
  }
  if (!plan) { await log(event, email, true, `outro produto ignorado: ${productName || productId}`, null); return json({ ok: true, ignored: "outro produto" }); }

  // Até quando o acesso vale
  let until: string | null = null;
  if (plan !== "lifetime") {
    const a = sub?.customer_access?.access_until ?? sub?.next_payment ?? null;
    const d = a ? new Date(a) : null;
    if (d && !isNaN(d.getTime())) until = d.toISOString();
    else if (status === "active") until = new Date(Date.now() + DAYS[plan] * 864e5).toISOString();
  }

  const key = String(b.subscription_id ?? sub?.id ?? b.order_id ?? `${email}:${productId}`);
  const row: Record<string, unknown> = {
    key, email, plan, status, order_id: b.order_id ?? null, product_id: productId || null,
    last_event: event, raw: b, updated_at: new Date().toISOString(),
  };
  if (until !== null || plan === "lifetime") row.access_until = until;

  const { error } = await db.from("purchases").upsert(row, { onConflict: "key" });
  if (error) { await log(event, email, false, "erro ao gravar: " + error.message, b); return json({ error: error.message }, 500); }

  const r = await db.rpc("recompute_plan", { p_email: email });
  await log(event, email, !r.error, r.error ? "erro ao recalcular: " + r.error.message : `${plan} → ${status}`, b);

  // Discord: acerta o cargo de quem já conectou a conta (não trava a resposta se falhar)
  try {
    await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/discord`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${serviceKey()}` },
      body: JSON.stringify({ action: "sync", email }),
    });
  } catch (e) { console.error("discord sync", e); }
  return json({ ok: true, plan, status });
});
