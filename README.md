# MAVORA demo storefront

A static storefront built with HTML, CSS, JavaScript, and Supabase. It is designed for GitHub Pages.

## Demo and privacy notice
MAVORA is a fictional portfolio project. There are no real payments, deliveries, or fulfilment. Use fictional names and email addresses only. Do not enter real personal, payment, or sensitive information.

## Files
- `index.html` — storefront, cart, and checkout markup
- `assets/products/` — product images (SVG, named by `product_id`)
- `styles.css` — responsive styling
- `app.js` — Supabase connection, product loading, search/sort/filter, cart (saved in the browser), and order RPC

## Supabase configuration
The project URL and publishable key are configured in `app.js`. A publishable key is intended for browser use. Never place a `service_role` key, secret key, or database password in frontend code or GitHub.

The frontend expects these tables and fields:
- `categories(category_id, category_name)`
- `products(product_id, category_id, product_name, price_egp, is_active)`
- `inventory(product_id, stock_quantity)`
- RPC function `place_order(p_full_name text, p_email text, p_items jsonb)`

The browser needs public `SELECT` access to categories, products, and inventory. The `place_order` RPC should be executable by `anon` and `authenticated`; direct writes to order and inventory tables should remain blocked.

## Run locally
Open `index.html` using VS Code Live Server, or serve the folder with any static web server. Internet access is needed for the Supabase JS CDN and Google Fonts.

## Deploy with GitHub Pages
1. Create or open your GitHub repository.
2. Upload `index.html`, `styles.css`, `app.js`, and this README to the repository root.
3. In GitHub, open **Settings → Pages**.
4. Select **Deploy from a branch**, choose `main` and `/ (root)`, then Save.
5. Wait for GitHub Pages to publish the site.

## Important security note
This is a demo configuration. Before making a public production store, add proper abuse protection (rate limits / CAPTCHA), authentication and authorization for administration, order validation and monitoring, and review the database function and RLS policies. A public order RPC can be abused to create unwanted demo orders, even though it cannot set its own prices or bypass stock checks.

## Product photos
The store shows real photos when they exist and falls back to the SVG drawings when they do not.
- Put product photos in `assets/photos/` named by product id, e.g. `PRD001.jpg` (see `assets/photos/PHOTOS-LIST.txt` for all 50 names).
- Hero photos: `assets/photos/hero-1.jpg` (large) and `assets/photos/hero-2.jpg` (small).
- Use square photos around 800x800 px, compressed (under 150 KB each). Only use photos you own or that are free for commercial use (Unsplash, Pexels).

## Order confirmation email
Buyers who enter an email get a confirmation with their name, items and total. See `EMAIL-SETUP.md` (Brevo + Supabase Edge Function in `supabase/`).
