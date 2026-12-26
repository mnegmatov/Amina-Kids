import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passwordError } from '../admin/staff/passwordErrors.ts';

test('recovery distinguishes Supabase failures without exposing provider messages', () => {
  const cases = ['otp_expired', 'weak_password', 'same_password', 'user_banned', 'insufficient_aal', 'session_expired', 'validation_failed', 'over_request_rate_limit'];
  const messages = cases.map(code => passwordError({ code }));
  assert.equal(new Set(messages).size, cases.length);
  assert.match(messages[0], /войдите/);
  assert.match(messages[2], /уже установлен/);
  assert.match(passwordError({ status: 429 }), /много попыток/);
  assert.match(passwordError({ name: 'AuthRetryableFetchError' }), /соединение/);
  const unknown = { code: 'unknown', message: 'private' };
  assert.doesNotMatch(passwordError(unknown), /private|истекла/);
});
