// Supabase Edge Function: sends an order confirmation email through Brevo.
// Secrets needed: BREVO_API_KEY, SENDER_EMAIL, SENDER_NAME
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const egp = (n: number) => `EGP ${n.toLocaleString("en-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let order_number = "", full_name = "", email = "";
  let items: { product_id: string; quantity: number }[] = [];
  try {
    const b = await req.json();
    order_number = String(b.order_number ?? "").slice(0, 64);
    full_name = String(b.full_name ?? "").trim().slice(0, 120);
    email = String(b.email ?? "").trim().slice(0, 254);
    items = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  if (!order_number || !full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !items.length) {
    return json({ error: "Missing or invalid fields" }, 400);
  }

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // 1) The order must exist. (Assumes orders.order_number. Change here if your column name differs.)
  const { data: order } = await sb.from("orders").select("order_number").eq("order_number", order_number).maybeSingle();
  if (!order) return json({ error: "Order not found" }, 404);

  // 2) Only one email per order.
  const { error: lockError } = await sb.from("order_emails").insert({ order_number });
  if (lockError) return json({ error: "Confirmation already sent" }, 409);

  // 3) Names and prices come from the database, not from the browser.
  const ids = items.map((i) => String(i.product_id));
  const { data: prods } = await sb.from("products").select("product_id, product_name, price_egp").in("product_id", ids);
  const byId = new Map((prods ?? []).map((p) => [p.product_id, p]));
  let total = 0;
  const rows = items.flatMap((i) => {
    const p = byId.get(String(i.product_id));
    const qty = Math.max(1, Math.min(99, Number(i.quantity) || 1));
    if (!p) return [];
    const line = Number(p.price_egp) * qty;
    total += line;
    return [`<tr><td style="padding:8px 0;border-bottom:1px solid #e1e5ef">${esc(p.product_name)} × ${qty}</td><td style="padding:8px 0;border-bottom:1px solid #e1e5ef;text-align:right">${egp(line)}</td></tr>`];
  });

  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0e1424">
  <div style="background:#101a3a;color:#fff;padding:20px 24px;font-size:20px;letter-spacing:2px"><b>MAVORA</b></div>
  <div style="padding:24px;border:1px solid #e1e5ef;border-top:0">
    <h2 style="margin:0 0 12px">Hi ${esc(full_name)}, your order was placed successfully</h2>
    <p style="margin:0 0 16px">Order number: <b>${esc(order_number)}</b></p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">${rows.join("")}
      <tr><td style="padding-top:12px"><b>Total</b></td><td style="padding-top:12px;text-align:right"><b>${egp(total)}</b></td></tr></table>
    <p style="margin:20px 0 0;font-size:12px;color:#5b6478">MAVORA is a demo store. No payment was taken and nothing will be delivered.</p>
  </div></div>`;

  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": Deno.env.get("BREVO_API_KEY")!, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: Deno.env.get("SENDER_NAME") ?? "MAVORA", email: Deno.env.get("SENDER_EMAIL") },
      to: [{ email, name: full_name }],
      subject: `Your MAVORA order ${order_number} was placed successfully`,
      htmlContent: html,
    }),
  });

  if (!res.ok) {
    console.error("Brevo error", res.status, await res.text());
    await sb.from("order_emails").delete().eq("order_number", order_number); // allow a retry
    return json({ error: "Email provider error" }, 502);
  }
  return json({ ok: true });
});
