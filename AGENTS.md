# Project guidance

## Security audits

- Use `.agents/skills/security-audit/SKILL.md` for security audits, vulnerability reviews, and security findings in this repository. Read the relevant linked guidance before using its workflow scripts.
- The installed upstream snapshot is Cloudflare's `security-audit-skill`, commit `b76cf16b6b6b9d386f37ca15dbc8b4d292c9a7f6`; see `.agents/skills/security-audit/UPSTREAM.md` and its `LICENSE`.
- Follow the active user's scope and approval instructions. For an explicitly authorized audit, begin immediately without asking the workflow's default approval questions. Never fix findings unless the user authorizes remediation.
- Keep audits source-first and non-destructive. Do not access production systems, query or change databases, submit forms, place orders, mutate customer data, or run exploit payloads against live services. Use static inspection and safe local checks only.
- Treat local environment files and credentials as sensitive. Do not print or copy secret values into reports, prompts, tool output, or agent packets. Report locations and names with values redacted.
- Use no more than two concurrently active subagents, the least reasoning effort that fits the review, and no paid API or extra-credit service. Preserve the existing Codex/Subagent configuration.
- Assign reviewers disjoint source areas, keep their work read-only, and independently validate each candidate against current source before calling it confirmed. If the harness cannot enforce isolation, describe that limitation and do not claim stronger guarantees.
- Dependency checks may use public advisory metadata for package names and locked versions when within the user's authorization. Do not install, execute, or fetch dependency archives as part of a static audit.
- Save the requested audit report as `SECURITY-AUDIT.md`. For each confirmed finding include severity, exact file and line, cause, concrete impact, and remediation. Separate unresolved questions from confirmed issues and state coverage gaps.
- Preserve audit skill outputs and sensitive findings in private project review materials. Do not commit or publish them unless separately requested.

## Security remediation and deployment

- Keep production Supabase read-only during local remediation. Never apply SQL, change auth settings, deploy Netlify, create orders, or publish reports without an explicit request for that production action.
- Checkout hardening uses a same-origin Netlify Function, server-side Cloudflare Turnstile verification, a server-only Supabase service key, and a database rate limit. Never place `SUPABASE_SERVICE_ROLE_KEY`, `TURNSTILE_SECRET`, or `ORDER_RATE_LIMIT_SECRET` in `VITE_*` variables or client bundles.
- The database rollout is staged: apply and verify `supabase-store-upgrades.sql`, deploy the function and frontend with the required variables, activate the approved privacy policy, verify checkout, then apply `supabase-checkout-lockdown.sql` to remove legacy public RPC overloads. Verify Supabase `pg_cron` for 24-hour expiry of orders that have never been confirmed.
- Keep public production reports private. Preserve every existing promo row and setting; the schema upgrade must be additive.
- For future checkout, promo, profile, review, or auth changes, add regression coverage for both database rules and the browser/server boundary. `@playwright/test` is pinned in devDependencies; browser tests must use an isolated build with mocked Supabase responses and never the live site. Use an isolated local database; do not probe production as a substitute.
- Admin catalog writes use `save_admin_product` and `delete_admin_product`. Preserve SKU identities, compare the variants loaded by the edit form against locked rows, and retain reserved SKUs for unfinished orders. Deploy the RPC client before `supabase-admin-catalog-lockdown.sql`; rollback must retain a compatible RPC client.
