import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { describeAdminError } from '../lib/adminErrors.ts';

describe('Admin error descriptions', () => {
  it('keeps Russian server validation messages instead of hiding them', () => {
    const message = describeAdminError(
      { code: '22023', message: 'У товара есть незавершённые заказы' },
      'Не удалось удалить товар.',
    );
    assert.equal(message, 'У товара есть незавершённые заказы');
  });

  it('explains missing collection delete RPC with the migration to apply', () => {
    const message = describeAdminError(
      { code: 'PGRST202', message: "Could not find the function public.delete_admin_product_collection(p_id) in the schema cache" },
      'Не удалось удалить коллекцию.',
    );
    assert.match(message, /delete_admin_product_collection/);
    assert.match(message, /SQL-миграции/);
  });

  it('explains stale NOT NULL constraint on collection cover', () => {
    const message = describeAdminError(
      { code: '23502', message: 'null value in column "cover_url" of relation "product_collections" violates not-null constraint' },
      'Не удалось сохранить коллекцию.',
    );
    assert.match(message, /cover_url/);
    assert.match(message, /SQL-миграции/);
  });

  it('explains unique, permission, network and auth-session errors', () => {
    assert.match(
      describeAdminError({ code: '23505', message: 'duplicate key' }, 'Не удалось.', {
        uniqueMessage: 'Такой промокод уже существует.',
      }),
      /уже существует/,
    );
    assert.match(describeAdminError({ code: '42501', message: 'permission denied' }, 'Не удалось.'), /Недостаточно прав/);
    assert.match(describeAdminError(new TypeError('Failed to fetch'), 'Не удалось.'), /Нет соединения/);
    assert.match(describeAdminError({ message: 'JWT expired' }, 'Не удалось.'), /Сессия администратора истекла/);
  });

  it('includes technical cause for unknown short errors instead of a bare fallback', () => {
    const message = describeAdminError(
      { code: 'XX000', message: 'storage backend unavailable' },
      'Не удалось сохранить товар.',
    );
    assert.match(message, /Не удалось сохранить товар/);
    assert.match(message, /storage backend unavailable/);
    assert.match(message, /XX000/);
  });
});
