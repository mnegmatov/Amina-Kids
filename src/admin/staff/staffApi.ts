import { supabase } from '../../lib/supabase';
import type { StaffRole } from './staffContext';

export interface StaffMember {
  user_id: string;
  display_name: string;
  email: string;
  role: StaffRole;
  removed_at?: string | null;
  blocked_at: string | null;
}

export interface StaffEntry {
  id: string;
  entity: string;
  record_id: string;
  actor_name: string | null;
  actor_id: string | null;
  happened_at: string;
  operation: string;
  before_values: Record<string, unknown> | null;
  after_values: Record<string, unknown> | null;
}

export const operations: Record<string, string> = {
  insert: 'Создание', update: 'Изменение', delete: 'Удаление',
  archive: 'Архивация', restore: 'Восстановление', password_link: 'Ссылка для пароля',
};

export const actorLabel = (entry: StaffEntry) =>
  entry.actor_name ?? (entry.actor_id ? 'Администратор · ' + entry.actor_id : 'Система');

export async function makePasswordLink(body: object): Promise<string> {
  const { data, error } = await supabase.functions.invoke('staff-management', { body });
  if (error) {
    const payload = await error.context?.json?.().catch(() => null);
    throw new Error(payload?.message ?? 'Не удалось создать ссылку. Проверьте список сотрудников перед повтором.');
  }
  if (typeof data?.link !== 'string' || !data.link.startsWith(location.origin + '/admin/password#')) {
    throw new Error('Сервис вернул неверную ссылку.');
  }
  return data.link;
}
