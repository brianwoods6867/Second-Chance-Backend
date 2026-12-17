# Second Chance Backend — ALL businesses, one place
"I give God all the glory and I couldn't do it without him" — Brian J Woods, Second Chance

## Plain steps (Render, NO Vercel)
1. GitHub: New repository, name `second-chance-backend`, Public.
2. Upload these files (server.js, package.json, render.yaml, README.md).
3. Render: New Web Service → pick that repository.
4. Name: second-chance-backend. Start command: `npm start`. Plan: Free.
5. Add env var OWNER_CODE = a code only Brian knows (type in Render only, never chat).
6. Deploy. Open your Render link + `/health` — should say ok:true.
7. Send Hana that Render link. Hana wires Delivery + all stores to it, same public links, Brian share tap each.

## Honest limits
- Free Render sleeps when idle (first open slow) and disk resets on redeploy — orders in memory/file only until Render Postgres added.
- No SSN, license numbers, or bank numbers ever stored here. Paperwork = status only; documents go through a secure provider.
- Payments stay Venmo/Stripe/Square; this backend records orders, it does not hold bank money.

## Routes
/health, /api/stores, POST/GET /api/orders, POST /api/orders/:id/pickup, POST /api/drivers/checkin, GET /api/drivers, POST /api/employees/paperwork, GET /api/employees
