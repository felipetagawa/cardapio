# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Customers of Japa Pastel**, a family pastelaria in José Bonifácio-SP. They get the order link on WhatsApp and open it on a phone (mostly iPhone), usually in the evening, deciding what to eat for the household. They browse the menu, put pastéis and drinks in the cart, add extras ("turbinar"), fill in name, phone, address and payment, and send the order.
- **The shop staff** use a separate panel (`app/admin`), which is out of scope for the customer link.

## Product Purpose

The public link is the menu and the ordering channel. An order placed here goes straight into the shop's order queue and is printed automatically. It should be faster and clearer than typing the order on WhatsApp. Success: customers place orders on their own, with the right items and extras, without getting lost.

Owner's words on what the customer page lacks (2026-12-03): "poderia ser um menu mais interativo e visual".

## Positioning

The shop's own menu, priced and run by the family, matching the printed menu customers already know. It is not a marketplace app with commissions or third-party branding.

## Operating Context

- Open Thursday to Sunday, 18:00–23:00 (`lib/domain/storeHours.ts`). Outside these hours the link still shows the menu but ordering is paused ("Fechado agora").
- Delivery fee R$ 5 for orders under R$ 30. Shop WhatsApp (17) 99608-0208.
- Savory pastéis (salgados) form a grid: one filling per row (Carne moída, Carne desfiada, Frango, Calabresa, Palmito, Queijo) × four versions (puro, c/ Mussarela, c/ Cheddar, c/ Catupiry), stored as `gridRow`/`gridCol`. The Queijo row is Mussarela, Pizza, Bauru, Portuguesa. Other categories: Especiais, Gourmet (named pastéis with descriptions), Doces, Bebidas. Extras are chosen in the cart.

## Capabilities and Constraints

- Next.js 13.5 app router, Tailwind 3, Vercel + Neon Postgres. Prices and products come from the database; pricing is recalculated on the server.
- Order logic, validation and API routes stay as they are; design work is visual and UX only.
- Address suggestions use Google Maps (not available in local development).

## Brand Commitments

- Name "Japa Pastel" / logo "JapaPastel" in red script on black (`public/assets/pastelLogo.jpg`).
- Printed menu (photo: `docs/superpowers/notes/cardapio-impresso-2026-12.jpg`): black background, red script logo, gold prices, red category pills. This is the identity starting point, not a flyer to copy.
- Voice: short, plain Brazilian Portuguese.

## Evidence on Hand

- No real food photos yet; the owner will send photos of their own pastéis later. Never use AI-generated or stock food photos: they would mislead customers about what they receive. The layout must look complete without photos and leave a slot per flavor.
- Product names, descriptions and prices are real and live in the database.

## Product Principles

1. Ordering beats browsing: every screen should move the customer one step closer to a correct order.
2. Look like this shop, not a generic delivery app.
3. Show only what is true: real prices, real hours, real food.
4. Built for a phone in one hand, opened from WhatsApp.

## Accessibility & Inclusion

Customers of all ages, many not tech-savvy. Large tap targets, readable text sizes, strong contrast on the dark ground, no information carried by color alone.
