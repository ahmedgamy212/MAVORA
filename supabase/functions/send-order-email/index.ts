
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

const esc = (v: unknown) =>
  String(v).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!)
  );

const egp = (n: number) =>
  `EGP ${n.toLocaleString("en-EG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  let order_number = "";

  try {
    const body = await req.json();
    order_number = String(body.order_number ?? "").trim().slice(0, 64);
  } catch {
    return json({ error: "Invalid request" }, 400);
  }

  if (!order_number) {
    return json({ error: "Order number is required" }, 400);
  }

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  // 1. Find the order
  const { data: order, error: orderError } = await sb
    .from("orders")
    .select("order_id, order_number, customer_id, total_amount")
    .eq("order_number", order_number)
    .maybeSingle();

  if (orderError || !order) {
    return json({ error: "Order not found" }, 404);
  }

  // 2. Get customer information from database
  const { data: customer, error: customerError } = await sb
    .from("customers")
    .select("full_name, email")
    .eq("customer_id", order.customer_id)
    .maybeSingle();

  if (customerError || !customer?.email) {
    return json({ error: "Customer not found" }, 404);
  }

  // 3. Get order items
  const { data: items, error: itemsError } = await sb
    .from("order_items")
    .select("product_id, quantity, unit_price")
    .eq("order_id", order.order_id);

  if (itemsError || !items?.length) {
    return json({ error: "Order items not found" }, 404);
  }

  // 4. Get product names
  const ids = [...new Set(items.map((i) => i.product_id))];

  const { data: products, error: productsError } = await sb
    .from("products")
    .select("product_id, product_name")
    .in("product_id", ids);

  if (productsError) {
    return json({ error: "Could not load products" }, 500);
  }

  const productMap = new Map(
    (products ?? []).map((p) => [String(p.product_id), p.product_name])
  );

  const rows = items.map((item) => {
    const name =
      productMap.get(String(item.product_id)) ?? "Product";

    const quantity = Number(item.quantity);
    const price = Number(item.unit_price);
    const lineTotal = quantity * price;

    return {
      name,
      quantity,
      lineTotal,
      html: `<tr>
        <td style="padding:8px 0;border-bottom:1px solid #e1e5ef">
          ${esc(name)} × ${quantity}
        </td>
        <td style="padding:8px 0;text-align:right;border-bottom:1px solid #e1e5ef">
          ${egp(lineTotal)}
        </td>
      </tr>`,
    };
  });

  // 5. Prevent duplicate confirmation emails
  const { error: lockError } = await sb
    .from("order_emails")
    .insert({ order_number });

  if (lockError) {
    return json({ error: "Confirmation already sent or processing" }, 409);
  }

  // 6. Prepare email
  const total = Number(order.total_amount);

  const html = `
  <div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#0e1424">
    <div style="background:#101a3a;color:#fff;padding:20px 24px;font-size:20px;letter-spacing:2px">
      <b>MAVORA</b>
    </div>

    <div style="padding:24px;border:1px solid #e1e5ef">
      <h2>Hi ${esc(customer.full_name)}, your order was placed successfully!</h2>

      <p>Order number: <b>${esc(order_number)}</b></p>

      <table style="width:100%;border-collapse:collapse;font-size:14px">
        ${rows.map((r) => r.html).join("")}
        <tr>
          <td style="padding-top:12px"><b>Total</b></td>
          <td style="padding-top:12px;text-align:right">
            <b>${egp(total)}</b>
          </td>
        </tr>
      </table>

      <p style="margin-top:20px;font-size:12px;color:#5b6478">
        MAVORA is a demo store. No payment was taken and nothing will be delivered.
      </p>
    </div>
  </div>`;

  // 7. Send through Brevo
  try {
    const response = await fetch(
      "https://api.brevo.com/v3/smtp/email",
      {
        method: "POST",
        headers: {
          "api-key": Deno.env.get("BREVO_API_KEY")!,
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          sender: {
            name: Deno.env.get("SENDER_NAME") ?? "MAVORA",
            email: Deno.env.get("SENDER_EMAIL"),
          },
          to: [{
            email: customer.email,
            name: customer.full_name,
          }],
          subject: `Your MAVORA order ${order_number} was placed successfully`,
          htmlContent: html,
        }),
      }
    );

    if (!response.ok) {
      console.error("Brevo error:", response.status, await response.text());

      await sb
        .from("order_emails")
        .delete()
        .eq("order_number", order_number);

      return json({ error: "Email provider error" }, 502);
    }

    return json({ ok: true, message: "Confirmation email sent" });

  } catch (error) {
    console.error("Email error:", error);

    await sb
      .from("order_emails")
      .delete()
      .eq("order_number", order_number);

    return json({ error: "Email sending failed" }, 502);
  }
});
