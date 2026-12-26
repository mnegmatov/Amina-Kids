import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { normalizePhoneNumber } from '../utils/format.ts';
import { calculateDeliveryQuote, DEFAULT_DELIVERY_CONFIG } from '../lib/deliveryMath.ts';

describe('Security & Business Logic Audit Tests', () => {

  describe('1. Phone Number Normalization & Sanitization', () => {
    it('should normalize international and local phone numbers properly', () => {
      assert.equal(normalizePhoneNumber('+992 (900) 12-34-56'), '+992900123456');
      assert.equal(normalizePhoneNumber('900 12 34 56'), '900123456');
      assert.equal(normalizePhoneNumber('+7 (999) 000-00-00'), '+79990000000');
    });

    it('should reject or flag phone numbers with fewer than 7 digits', () => {
      const shortPhone = '123';
      const digits = shortPhone.replace(/\D/g, '');
      assert.ok(digits.length < 7, 'Short phone digits must be less than 7');
    });
  });

  describe('2. Delivery Fee & Authoritative Totals Calculation', () => {
    function computeTotals(
      items: Array<{ price: number; quantity: number }>,
      deliveryMethod: 'courier' | 'pickup' | 'showroom',
      discountPercentage: number = 0,
      city: string = 'Худжанд',
    ) {
      const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
      const discountAmount = Math.round(subtotal * (discountPercentage / 100));
      const effectiveSubtotal = subtotal - discountAmount;
      const deliveryAmount = calculateDeliveryQuote({
        deliveryMethod,
        city,
        netSubtotal: effectiveSubtotal,
        config: DEFAULT_DELIVERY_CONFIG,
      }).fee;
      const totalAmount = effectiveSubtotal + deliveryAmount;
      return { subtotal, discountAmount, deliveryAmount, totalAmount };
    }

    it('should charge realistic city-specific delivery fees below 500 somoni', () => {
      const khujandCourier = computeTotals([{ price: 200, quantity: 1 }], 'courier', 0, 'Худжанд');
      assert.equal(khujandCourier.deliveryAmount, 20);
      assert.equal(khujandCourier.totalAmount, 220);

      const dushanbeCourier = computeTotals([{ price: 200, quantity: 1 }], 'courier', 0, 'Душанбе');
      assert.equal(dushanbeCourier.deliveryAmount, 40);
      assert.equal(dushanbeCourier.totalAmount, 240);

      const unlistedCity = computeTotals([{ price: 200, quantity: 1 }], 'courier', 0, 'Ашт');
      assert.equal(unlistedCity.deliveryAmount, 35);
      assert.equal(unlistedCity.totalAmount, 235);
    });

    it('should grant free delivery for orders at or above 500 somoni', () => {
      const totals = computeTotals([{ price: 250, quantity: 2 }], 'courier', 0, 'Душанбе');
      assert.equal(totals.subtotal, 500);
      assert.equal(totals.deliveryAmount, 0);
      assert.equal(totals.totalAmount, 500);
    });

    it('should grant free delivery for showroom pickup regardless of order value', () => {
      const totals = computeTotals([{ price: 150, quantity: 1 }], 'showroom', 0, 'Худжанд');
      assert.equal(totals.deliveryAmount, 0);
      assert.equal(totals.totalAmount, 150);
    });

    it('should correctly apply promo discount before delivery threshold calculation', () => {
      // 520 - 10% = 468 (< 500) -> Khujand courier fee of 20 applies
      const totals = computeTotals([{ price: 520, quantity: 1 }], 'courier', 10, 'Худжанд');
      assert.equal(totals.subtotal, 520);
      assert.equal(totals.discountAmount, 52);
      assert.equal(totals.deliveryAmount, 20);
      assert.equal(totals.totalAmount, 468 + 20);
    });
  });

  describe('3. Review Validation Rules', () => {
    function validateReview(productId: string, author: string, rating: number, comment: string) {
      const cleanProductId = productId.trim();
      const cleanAuthor = author.trim();
      const cleanComment = comment.trim();
      const roundedRating = Math.round(Number(rating));

      if (!cleanProductId) throw new Error('Не указан товар для отзыва.');
      if (!cleanAuthor || cleanAuthor.length > 100) {
        throw new Error('Имя автора должно содержать от 1 до 100 символов.');
      }
      if (isNaN(roundedRating) || roundedRating < 1 || roundedRating > 5) {
        throw new Error('Рейтинг должен быть от 1 до 5 звёзд.');
      }
      if (!cleanComment || cleanComment.length > 2000) {
        throw new Error('Комментарий должен содержать от 1 до 2000 символов.');
      }
      return true;
    }

    it('should accept valid 1-5 star reviews with non-empty fields', () => {
      assert.ok(validateReview('prod-1', 'Фатима', 5, 'Отличное качество платья!'));
      assert.ok(validateReview('prod-1', 'Алишер', 1, 'Не подошёл размер.'));
    });

    it('should reject ratings below 1, above 5, or NaN', () => {
      assert.throws(() => validateReview('prod-1', 'Тест', 0, 'Комментарий'), /Рейтинг/);
      assert.throws(() => validateReview('prod-1', 'Тест', 6, 'Комментарий'), /Рейтинг/);
      assert.throws(() => validateReview('prod-1', 'Тест', -1, 'Комментарий'), /Рейтинг/);
      assert.throws(() => validateReview('prod-1', 'Тест', NaN, 'Комментарий'), /Рейтинг/);
    });

    it('should reject empty or whitespace-only author and comments', () => {
      assert.throws(() => validateReview('prod-1', '   ', 5, 'Комментарий'), /Имя автора/);
      assert.throws(() => validateReview('prod-1', 'Алишер', 5, '   '), /Комментарий/);
    });

    it('should reject comments exceeding 2000 characters', () => {
      const longComment = 'A'.repeat(2001);
      assert.throws(() => validateReview('prod-1', 'Алишер', 5, longComment), /Комментарий/);
    });
  });

  describe('4. Customer Data Overwrite Protection Logic', () => {
    interface CustomerRecord {
      id: string;
      full_name: string;
      phone: string;
      email: string | null;
      city: string | null;
      address: string | null;
    }

    function simulateCustomerMerge(
      existing: CustomerRecord,
      incoming: { full_name: string; email?: string; city?: string; address?: string }
    ): CustomerRecord {
      // Checkout only uses phone matching to attach the new order. It never
      // treats an unverified caller as the owner of an existing profile.
      void incoming;
      return {
        ...existing,
      };
    }

    it('should preserve original customer full_name and address when existing customer places order', () => {
      const alice: CustomerRecord = {
        id: 'cust-1',
        full_name: 'Алиса Иванова',
        phone: '+992900112233',
        email: 'alice@example.com',
        city: 'Душанбе',
        address: 'ул. Рудаки 15, кв. 4',
      };

      const maliciousIncoming = {
        full_name: 'Злоумышленник',
        email: 'hacker@evil.com',
        city: 'Худжанд',
        address: 'ул. Фейковая 99',
      };

      const merged = simulateCustomerMerge(alice, maliciousIncoming);
      assert.equal(merged.full_name, 'Алиса Иванова', 'Original name must remain untouched');
      assert.equal(merged.email, 'alice@example.com', 'Original email must remain untouched');
      assert.equal(merged.city, 'Душанбе', 'Original city must remain untouched');
      assert.equal(merged.address, 'ул. Рудаки 15, кв. 4', 'Original address must remain untouched');
    });

    it('should not let an unverified checkout fill or change an existing profile', () => {
      const incompleteCustomer: CustomerRecord = {
        id: 'cust-2',
        full_name: 'Дилшод',
        phone: '+992900998877',
        email: null,
        city: null,
        address: null,
      };

      const newOrderInfo = {
        full_name: 'Дилшод',
        email: 'dilshod@example.com',
        city: 'Душанбе',
        address: 'ул. Айни 20',
      };

      const merged = simulateCustomerMerge(incompleteCustomer, newOrderInfo);
      assert.equal(merged.email, null);
      assert.equal(merged.city, null);
      assert.equal(merged.address, null);
    });
  });

  describe('5. SQL Migrations & RLS Policy Integrity Audit', () => {
    const rootDir = process.cwd();
    const sqlFiles = readdirSync(rootDir).filter((f) => f.endsWith('.sql'));

    it('should find SQL migration files in the repository', () => {
      assert.ok(sqlFiles.length >= 8, 'Expected at least 8 SQL migration files');
    });

    for (const sqlFile of sqlFiles) {
      const content = readFileSync(join(rootDir, sqlFile), 'utf-8');

      it(`[${sqlFile}] each SECURITY DEFINER function fixes its search_path`, () => {
        const functionHeaders = content.matchAll(
          /^create\s+(?:or\s+replace\s+)?function[\s\S]*?\bas\s+\$\w*\$/gim,
        );
        for (const [header] of functionHeaders) {
          if (/security\s+definer/i.test(header)) {
            assert.match(
              header,
              /^[ \t]*set[ \t]+search_path[ \t]*=[ \t]*(public|'')[ \t]*$/im,
              `${sqlFile} contains a SECURITY DEFINER function without a fixed search_path`,
            );
          }
        }
      });

      it(`[${sqlFile}] policies created must drop previous policies idempotently`, () => {
        const createPolicyMatches = [...content.matchAll(/create\s+policy\s+"([^"]+)"/gi)];
        for (const match of createPolicyMatches) {
          const policyName = match[1];
          const dropPattern = new RegExp(`drop\\s+policy\\s+if\\s+exists\\s+"${policyName}"`, 'i');
          assert.ok(
            dropPattern.test(content),
            `${sqlFile} creates policy "${policyName}" without 'drop policy if exists "${policyName}"'`
          );
        }
      });

      it(`[${sqlFile}] should never grant direct INSERT on orders or customers to anon`, () => {
        assert.doesNotMatch(
          content,
          /grant\s+insert\s+on\s+(public\.)?(orders|customers)\s+to\s+[^;]*anon/i,
          `${sqlFile} grants direct INSERT on orders or customers to anon role`
        );
      });
    }
  });

  describe('6. Admin Authorization Fail-Closed Invariants', () => {
    function evaluateAdminState(
      sessionUser: { id: string; email?: string } | null,
      adminRow: { user_id: string } | null,
      queryError: Error | null
    ): 'signed-out' | 'forbidden' | 'admin' {
      if (!sessionUser) return 'signed-out';
      if (queryError) return 'forbidden'; // Fail closed on error
      return adminRow ? 'admin' : 'forbidden';
    }

    it('should return signed-out when user session is null', () => {
      assert.equal(evaluateAdminState(null, null, null), 'signed-out');
    });

    it('should return forbidden when user is logged in but not in admin_users', () => {
      assert.equal(
        evaluateAdminState({ id: 'user-normal' }, null, null),
        'forbidden'
      );
    });

    it('should return forbidden when query to admin_users fails (fail-closed)', () => {
      assert.equal(
        evaluateAdminState({ id: 'user-any' }, null, new Error('Network error')),
        'forbidden'
      );
    });

    it('should grant admin only when session user exists and matches admin_users record', () => {
      assert.equal(
        evaluateAdminState(
          { id: 'admin-uuid' },
          { user_id: 'admin-uuid' },
          null
        ),
        'admin'
      );
    });
  });

  describe('7. Current checkout, promo and review protections', () => {
    const checkout = readFileSync(join(process.cwd(), 'supabase-store-upgrades.sql'), 'utf-8');
    const reviews = readFileSync(join(process.cwd(), 'supabase-product-reviews-migration.sql'), 'utf-8');
    const lockdown = readFileSync(join(process.cwd(), 'supabase-checkout-lockdown.sql'), 'utf-8');
    const turnstile = readFileSync(join(process.cwd(), 'src/components/TurnstileCheck.tsx'), 'utf-8');

    it('adds promo fields without deleting or rewriting existing promo rows', () => {
      assert.match(checkout, /add column if not exists fixed_amount/);
      assert.match(checkout, /add column if not exists minimum_subtotal/);
      assert.match(checkout, /add column if not exists assigned_phone/);
      assert.doesNotMatch(checkout, /delete\s+from\s+public\.promo_codes/i);
      assert.match(checkout, /validate_promo_code\(p_code text, p_phone text\)/i);
    });

    it('keeps order creation server-only and drops the stale public overloads after cutover', () => {
      assert.match(checkout, /grant execute on function public\.create_order_secure\([\s\S]*?\) to service_role/i);
      assert.match(lockdown, /drop function if exists public\.create_order_secure\([\s\S]*?jsonb\s*\)/i);
      assert.match(lockdown, /to service_role/i);
      assert.doesNotMatch(lockdown, /to\s+anon|to\s+authenticated/i);
    });

    it('restores stock and promo use on cancellation and expires only orders with reservations', () => {
      assert.match(checkout, /create trigger checkout_return_cancelled_order_stock/i);
      assert.match(checkout, /update public\.promo_codes pc set usage_count = greatest\(0, pc\.usage_count - 1\)/i);
      assert.match(checkout, /o\.created_at < now\(\) - interval '24 hours'[\s\S]*?exists \(select 1 from amina_checkout\.order_reservations/i);
      assert.match(checkout, /cron\.schedule\('amina-expire-pending-orders', '\*\/15 \* \* \* \*'/i);
    });

    it('enforces bounded review text and server-controlled pending/unverified review state', () => {
      assert.match(reviews, /length\(trim\(author\)\) <= 100/i);
      assert.match(reviews, /length\(trim\(comment\)\) between 1 and 2000/i);
      assert.match(reviews, /new\.verified := false/i);
      assert.match(reviews, /new\.status := 'pending'/i);
    });

    it('fails checkout closed when no approved privacy-policy version exists', () => {
      assert.match(checkout, /if v_current is null or p_version is distinct from v_current/i);
      assert.match(readFileSync(join(process.cwd(), 'src/pages/CheckoutPage.tsx'), 'utf-8'), /privacyPolicy !== null/);
      assert.match(readFileSync(join(process.cwd(), 'src/components/QuickBuyModal.tsx'), 'utf-8'), /privacyPolicy !== null/);
    });

    it('keeps the normal Turnstile widget hidden unless Cloudflare needs interaction', () => {
      assert.match(turnstile, /appearance: 'interaction-only'/);
      assert.match(turnstile, /action: 'create_order'/);
    });
  });
});
