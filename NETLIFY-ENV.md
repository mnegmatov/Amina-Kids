# Netlify production variables

Use test-only values in preview. Set production values only after the isolated preview passes and production rollout is approved.
Do not put secret values in `.env`, `VITE_*`, Git, screenshots, or chat.

## Build variables — public in the browser bundle

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project URL for the Amina Kids Supabase project |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Project publishable key; never the service-role key |
| `VITE_TURNSTILE_SITE_KEY` | Public sitekey for the Cloudflare Turnstile widget |
| `VITE_SITE_URL` | Public canonical site URL for SEO metadata. The primary domain is `https://aminakids.netlify.app`; use the same value on Netlify and Cloudflare Workers. |

## Netlify Function variables — server-only secrets

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Same project URL as `VITE_SUPABASE_URL` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role secret; Functions scope only |
| `TURNSTILE_SECRET` | Secret paired with the Turnstile sitekey |
| `TURNSTILE_HOSTNAMES` | Comma-separated exact hostnames, without scheme or path; production context lists only approved production hostnames; test context lists only the test hostname |
| `ORDER_RATE_LIMIT_SECRET` | Random 32-byte HMAC secret, generated locally and stored only in Netlify |

Create the Turnstile widget in **Managed** mode and allow visibility `interaction-only`. The client already requests this appearance: ordinary customers do not see a widget, while Turnstile can prompt suspicious traffic. Use a separate test widget/sitekey for preview where possible, and remove temporary preview hostnames after testing.

The build key and Turnstile sitekey are public values. Never expose the three server-only secrets to the frontend. The function refuses checkout when any required secret, hostname, or Netlify client IP is missing.

## Safe setup order

1. Configure a test Turnstile widget and local/test-only Netlify context first. Do not copy production secrets into a preview.
2. Set build variables in Netlify's build environment and server-only values in the Functions environment.
3. Use the exact hostname(s) in both `TURNSTILE_HOSTNAMES` and the Turnstile widget configuration.
4. Verify the function, privacy-policy version, rate limit, and browser behavior on a deploy preview before setting production values.
5. After approval, set production secrets directly in Netlify's encrypted environment settings; do not commit a populated `.env` file.
