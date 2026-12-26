import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { AdminShell } from '../AdminShell';
import { AdminTotp } from '../AdminTotp';
import { ROLE_LABELS, useStaff, type EmployeeRole } from './staffContext';
import { ActivityEntries } from './StaffHistory';
import { makePasswordLink, operations, type StaffEntry, type StaffMember } from './staffApi';

const field = 'mt-1.5 min-h-11 min-w-0 w-full rounded-xl border border-[#E6DDD0] bg-white px-3 text-sm';
const button = 'min-h-11 rounded-full border border-[#E6DDD0] px-4 text-sm font-semibold disabled:opacity-40';
const primary = button + ' bg-[#4A3A0B] text-[#FFF8EF]';

function RoleOptions() {
  return <><option value="manager">Менеджер</option><option value="seller">Продавец</option></>;
}

function StaffJournal({ members }: { members: StaffMember[] }) {
  const [filters, setFilters] = useState({ actor: '', from: '', to: '', product: '', order: '', operation: '' });
  const [request, setRequest] = useState({ filters, offset: 0 });
  const [rows, setRows] = useState<StaffEntry[]>([]);
  const [state, setState] = useState<'loading' | 'error' | 'ready'>('loading');
  useEffect(() => {
    let alive = true;
    const { filters, offset } = request;
    setState('loading');
    const end = filters.to ? new Date(filters.to + 'T00:00') : null;
    if (end) end.setDate(end.getDate() + 1);
    void supabase.rpc('get_staff_journal', {
      p_actor: filters.actor || null,
      p_from: filters.from ? new Date(filters.from + 'T00:00').toISOString() : null,
      p_to: end?.toISOString() ?? null,
      p_product: filters.product.trim() || null,
      p_order: filters.order.trim() || null,
      p_operation: filters.operation || null,
      p_offset: offset,
    }).then(({ data, error }) => {
      if (!alive) return;
      setRows(error ? [] : data ?? []);
      setState(error ? 'error' : 'ready');
    });
    return () => { alive = false; };
  }, [request, members]);
  const input = (key: 'from' | 'to' | 'product' | 'order', label: string, type = 'text') =>
    <label className="block min-w-0 text-xs font-semibold">{label}<input className={field} type={type}
      value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })} /></label>;
  return <section className="space-y-4 rounded-3xl border border-[#E6DDD0] bg-white p-4 sm:p-6">
    <h2 className="font-serif text-xl">Журнал действий</h2>
    <form className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3" onSubmit={(event) => { event.preventDefault(); setRequest({ filters, offset: 0 }); }}>
      <label className="block min-w-0 text-xs font-semibold">Сотрудник<select className={field} value={filters.actor} onChange={(event) => setFilters({ ...filters, actor: event.target.value })}>
        <option value="">Все сотрудники</option>{members.map((member) => <option key={member.user_id} value={member.user_id}>{member.display_name}{member.removed_at ? ' · удалён' : ''}</option>)}
      </select></label>
      {input('from', 'Дата с', 'date')}{input('to', 'Дата по', 'date')}
      {input('product', 'ID товара')}{input('order', 'ID заказа')}
      <label className="block min-w-0 text-xs font-semibold">Операция<select className={field} value={filters.operation} onChange={(event) => setFilters({ ...filters, operation: event.target.value })}>
        <option value="">Все операции</option>{Object.entries(operations).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
      </select></label>
      <button className={button} type="submit">Применить фильтры</button>
    </form>
    {state === 'loading' && <p role="status">Загружаем журнал…</p>}
    {state === 'error' && <p role="alert">Не удалось загрузить журнал.</p>}
    {state === 'ready' && <ActivityEntries rows={rows.slice(0, 30)} />}
    {(request.offset > 0 || rows.length > 30) && <nav aria-label="Страницы журнала" className="flex gap-2">
      <button type="button" className={button} disabled={!request.offset || state === 'loading'} onClick={() => setRequest({ ...request, offset: request.offset - 30 })}>Назад</button>
      <button type="button" className={button} disabled={rows.length <= 30 || state === 'loading'} onClick={() => setRequest({ ...request, offset: request.offset + 30 })}>Далее</button>
    </nav>}
  </section>;
}

export function AdminStaffPage({ user }: { user: User | null }) {
  const staff = useStaff();
  const [members, setMembers] = useState<StaffMember[]>([]);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [removing, setRemoving] = useState<StaffMember | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (removing) dialog.current?.showModal();
    else dialog.current?.close();
  }, [removing]);
  const [pendingBlock, setPendingBlock] = useState<StaffMember | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<EmployeeRole>('seller');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const [copied, setCopied] = useState(false);
  const lock = useRef(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('list_staff');
    setLoading(false);
    if (error) { setError('Не удалось загрузить список сотрудников.'); return; }
    setMembers(data ?? []);
  }, []);
  useEffect(() => { if (staff?.can_manage_staff) void refresh(); }, [staff?.can_manage_staff, refresh]);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    setLink('');
    setCopied(false);
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Операцию выполнить не удалось.'); }
    finally { lock.current = false; setBusy(false); }
  }
  function clearForm() { setEditing(null); setName(''); setEmail(''); setRole('seller'); }
  async function update(member: StaffMember, newName: string | null, newRole: string | null, blocked: boolean | null) {
    const { error } = await supabase.rpc('update_staff', {
      p_user: member.user_id, p_name: newName, p_role: newRole, p_blocked: blocked,
    });
    if (error) throw new Error('Не удалось сохранить права сотрудника.');
  }
  const existing = !editing && members.find(member => member.email.toLowerCase() === email.trim().toLowerCase());
  function restore(member: StaffMember) {
    if (!member.removed_at || !name.trim()) return;
    if (!window.confirm(`Вернуть доступ сотруднику ${member.display_name} (${member.email})? Роль — ${ROLE_LABELS[role]}. Действующий пароль и MFA сохранятся.`)) return;
    void run(async () => {
      const { error } = await supabase.rpc('restore_staff', {
        p_user: member.user_id, p_email: member.email, p_name: name.trim(), p_role: role,
      });
      if (error) {
        await refresh();
        throw new Error('Не удалось восстановить доступ. Проверьте адрес и состояние аккаунта.');
      }
      clearForm();
      setNotice('Доступ восстановлен. Войдите заново. Если нужен новый пароль, выберите «Сброс пароля».');
      await refresh();
    });
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (existing || loading) return;
    void run(async () => {
      if (editing) await update(editing, name.trim(), role, null);
      else {
        try { setLink(await makePasswordLink({ action: 'create', email, name, role })); }
        finally { await refresh(); }
      }
      clearForm();
      if (editing) await refresh();
    });
  }

  return <AdminShell activePath="/admin/staff" user={user} title="Сотрудники" subtitle="Доступ к панели и история действий">
    {!staff?.can_manage_staff ? <div className="space-y-3">
      <p>Для управления сотрудниками подключите двухэтапный вход.</p><AdminTotp />
    </div> : <div className="space-y-5">
      <form className="grid gap-3 rounded-3xl border border-[#E6DDD0] bg-white p-4 sm:grid-cols-2 sm:p-6" onSubmit={save}>
        <h2 className="font-serif text-xl sm:col-span-2">{editing ? 'Права сотрудника' : 'Новый сотрудник'}</h2>
        <label className="text-xs font-semibold">Имя<input className={field} required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {!editing && <label className="text-xs font-semibold">Email<input className={field} type="email" onInput={() => setError('')} required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} /></label>}
        <label className="text-xs font-semibold">Роль<select aria-label="Роль" className={field} value={role} onChange={(event) => setRole(event.target.value as EmployeeRole)}><RoleOptions /></select></label>
        <p className="self-end text-xs text-[#7A695D]">{role === 'manager' ? 'Каталог, заказы, промокоды и отзывы.' : 'Просмотр заказов и изменение статуса.'}</p>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          {existing ? <div className="min-w-0 space-y-3 text-sm [overflow-wrap:anywhere]">
            {existing.removed_at ? <>
              <p role="status">Этот email принадлежит бывшему сотруднику — {existing.display_name}. Если это тот же человек, проверьте имя и роль. История, пароль и MFA сохранятся.</p>
              <button type="button" className={primary} disabled={busy || loading || !name.trim()} onClick={() => restore(existing)}>Восстановить доступ</button>
            </> : <p role="status">{existing.role === 'owner' ? 'Это email владельца.' : existing.blocked_at ? 'Сотрудник заблокирован. Нажмите «Разблокировать» в списке ниже.' : 'Сотрудник уже в команде. Для нового пароля выберите «Сброс пароля».'}</p>}
          </div> : <button type="submit" className={primary} disabled={busy || loading}>{editing ? 'Сохранить права' : 'Создать аккаунт'}</button>}
          {editing && <button type="button" className={button} onClick={clearForm}>Отмена</button>}
        </div>
      </form>
      {!removing && error && <p className="rounded-xl bg-[#FCE9E7] p-3 text-sm" role="alert">{error}</p>}
      {link && <section className="space-y-2 rounded-2xl bg-[#FAF6F0] p-4">
        <h3 className="font-semibold">Одноразовая ссылка для установки пароля</h3>
        <p className="text-sm">Скопируйте ссылку целиком и отправьте сотруднику личным сообщением. Новая ссылка заменяет предыдущую. После сохранения пароля сотрудник входит через страницу входа.</p>
        <input aria-label="Одноразовая ссылка" className={field} readOnly value={link} />
        <button type="button" className={button} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => setCopied(false))}>{copied ? 'Скопировано' : 'Скопировать'}</button>
        <button type="button" className={button} onClick={() => setLink('')}>Закрыть ссылку</button>
      </section>}
      <section className="space-y-3 rounded-3xl border border-[#E6DDD0] bg-white p-4 sm:p-6" aria-label="Список сотрудников">
        {loading && <p role="status">Загружаем сотрудников…</p>}
        {notice && <p role="status" className="rounded-xl bg-[#FAF6F0] p-3 text-sm [overflow-wrap:anywhere]">{notice}</p>}
        {members.filter(member => !member.removed_at).map((member) => <article key={member.user_id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#FAF6F0] p-4">
          <div className="min-w-0 [overflow-wrap:anywhere]"><h3 className="font-semibold">{member.display_name}</h3>
            <p className="break-all text-xs text-[#7A695D]">{member.email} · {ROLE_LABELS[member.role]}{member.blocked_at && ' · Доступ заблокирован'}</p></div>
          {member.role !== 'owner' && <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => { setEditing(member); setName(member.display_name); setRole(member.role as EmployeeRole); }}>Изменить права</button>
            {!member.blocked_at && <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
              setLink(await makePasswordLink({ action: 'password_link', id: member.user_id }));
            })}>Сброс пароля</button>}
            <button type="button" className={button} disabled={busy} onClick={() => setPendingBlock(member)}>{member.blocked_at ? 'Разблокировать' : 'Заблокировать'}</button>
            <button type="button" className={button + ' text-[#963E37] hover:bg-[#FCE9E7]'} disabled={busy}
              onClick={() => { setError(''); setPendingBlock(null); setRemoving(member); }}>Удалить сотрудника</button>
          </div>}
        </article>)}
        {pendingBlock && <div className="rounded-xl border p-3" role="group" aria-label="Подтверждение изменения доступа">
          <p>{pendingBlock.blocked_at ? 'Восстановить доступ?' : 'Заблокировать доступ? История действий сохранится.'} · {pendingBlock.display_name}</p>
          <button type="button" className={primary} disabled={busy} onClick={() => void run(async () => {
            await update(pendingBlock, null, null, !pendingBlock.blocked_at);
            setPendingBlock(null);
            await refresh();
          })}>Подтвердить</button>
          <button type="button" className={button} onClick={() => setPendingBlock(null)}>Отмена</button>
        </div>}
      </section>
      <dialog ref={dialog} aria-labelledby="remove-title" aria-describedby="remove-info"
        className="m-auto w-[min(26rem,92vw)] rounded-3xl bg-white p-6 text-[#4A3A0B] shadow-xl backdrop:bg-[#2C2008]/45"
        onCancel={event => { event.preventDefault(); if (!busy) setRemoving(null); }}>
        {removing && <div className="space-y-4">
          <h2 id="remove-title" className="font-serif text-2xl">Удалить сотрудника?</h2>
          <div id="remove-info" className="space-y-2 text-sm [overflow-wrap:anywhere]">
            <p className="font-semibold">{removing.display_name} · {removing.email}</p>
            <p>Доступ к панели прекратится сразу. История действий и аккаунт сохранятся. Для восстановления введите тот же email в форме нового сотрудника.</p>
            <p>Для временного отключения выберите блокировку.</p>
          </div>
          {error && <p role="alert" className="text-sm text-[#963E37]">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={button} disabled={busy} onClick={() => { setError(''); setRemoving(null); }}>Отмена</button>
            <button type="button" className={button + ' bg-[#963E37] text-white'} disabled={busy} onClick={() => void run(async () => {
              const { error } = await supabase.rpc('remove_staff', { p_user: removing.user_id });
              if (error) throw new Error('Не удалось удалить сотрудника. Обновите список и проверьте права.');
              if (editing?.user_id === removing.user_id) clearForm();
              setRemoving(null);
              setNotice('Сотрудник удалён. Доступ закрыт.');
              await refresh();
            })}>{busy ? 'Удаляем…' : 'Удалить'}</button>
          </div>
        </div>}
      </dialog>
      <StaffJournal members={members} />
    </div>}
  </AdminShell>;
}
