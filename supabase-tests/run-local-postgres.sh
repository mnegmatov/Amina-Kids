#!/usr/bin/env bash
# Requires PostgreSQL 16 binaries. No Supabase project, credentials or TCP socket.
set -euo pipefail
cd "$(dirname "$0")/.."
pgbin="${AMINA_PG_BIN:-$(pg_config --bindir)}"
qa="$(mktemp -d /tmp/amina-pg.XXXXXXXX)"
chmod 700 "$qa"
trap '"$pgbin/pg_ctl" -D "$qa/data" -m fast stop >/dev/null 2>&1 || true; rm -rf -- "$qa"' EXIT
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD PGPASSFILE PGCLIENTENCODING PGSSLMODE
"$pgbin/initdb" -D "$qa/data" -U amina_qa --encoding=UTF8 --locale=C --auth=trust >/dev/null
"$pgbin/pg_ctl" -D "$qa/data" -l "$qa/server.log" -o "-h '' -k $qa -c max_connections=12 -c shared_buffers=16MB" -w start
# Only extension installation is substituted. No notification job is executed.
sed '/^create extension if not exists /d' supabase-checkout-retries-and-total.sql > "$qa/retries.sql"
"$pgbin/psql" -X -h "$qa" -U amina_qa -d postgres -v ON_ERROR_STOP=1 \
  -f supabase-tests/local-baseline.sql -f supabase-tests/local-cron-stub.sql \
  -f supabase-promo-codes.sql -f supabase-secure-checkout-rpc.sql -f "$qa/retries.sql" \
  -f supabase-store-upgrades.sql -f supabase-admin-catalog-atomic.sql -f supabase-order-expiry-isolation.sql \
  -f supabase-product-reviews-migration.sql -f supabase-admin-catalog-lockdown.sql \
  -f supabase-product-archive.sql -f supabase-product-collections.sql -f supabase-catalog-details.sql -f supabase-tests/product-collections.sql -f supabase-tests/admin-catalog.sql -f supabase-tests/store-upgrades.sql \
  -f supabase-admin-quick-stock.sql -f supabase-tests/admin-quick-stock.sql -f supabase-verified-reviews.sql -f supabase-tests/verified-reviews.sql \
  -f supabase-purchase-ratings.sql -f supabase-tests/purchase-ratings.sql -f supabase-home-collection-carousel.sql \
  -f supabase-admin-history.sql -f supabase-tests/admin-history.sql \
  -f supabase-collections-management.sql -f supabase-shop-looks.sql -f supabase-admin-delete-hardening.sql -f supabase-tests/collections-and-looks.sql -f supabase-tests/admin-delete-hardening.sql \
  -f supabase-tests/promo-roles.sql -f supabase-checkout-lockdown.sql -f supabase-tests/lockdown.sql \
  -f supabase-audit-hardening-2026-12-15.sql \
  -f supabase-tests/staff-baseline.sql -f supabase/migrations/20261216132228_staff_management.sql -f supabase/migrations/20261216135140_owner_staff_access.sql -f supabase/migrations/20261216193500_remove_staff.sql -f supabase/migrations/20261216210000_staff_password_login.sql -f supabase-tests/staff-management.sql \
  -f supabase-delivery-settings.sql -f supabase-tests/delivery-settings.sql -f supabase-order-insights.sql -f supabase-tests/order-insights.sql
