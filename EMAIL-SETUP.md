# Order confirmation email: setup

After a demo order, the buyer gets an email: "Hi <name>, your order was placed successfully", with the items and total.
The browser never holds a secret key. The email is sent by a Supabase Edge Function through Brevo (free plan).

## 1. Brevo (email provider)
1. Create a free account at brevo.com.
2. Senders & IP > Senders > add the email you want to send from, then verify it by clicking the link Brevo emails you.
3. SMTP & API > API keys > create a key. Copy it.

## 2. Supabase database
Open SQL Editor and run `supabase/setup.sql`. It creates the small `order_emails` table (one email per order).

## 3. Deploy the function
With the Supabase CLI (logged in and linked to your project):

    supabase secrets set BREVO_API_KEY=your_key SENDER_EMAIL=you@example.com SENDER_NAME=MAVORA
    supabase functions deploy send-order-email --no-verify-jwt

`--no-verify-jwt` is needed because the site uses a publishable key, not a JWT.
No CLI? Dashboard > Edge Functions > create `send-order-email`, paste `supabase/functions/send-order-email/index.ts`, add the 3 secrets, and turn off "Verify JWT".

## 4. Check
Place a demo order with your own email. Look in Inbox and Spam. If it fails, open Edge Functions > send-order-email > Logs.

## Notes
- The function assumes your `orders` table has a column named `order_number`. If it is named differently, change that one line in `index.ts`.
- Do not put the Brevo key in `app.js` or GitHub.
- Demo store: anyone can place an order, so anyone can trigger one email per order. Do not use this unchanged in production.
