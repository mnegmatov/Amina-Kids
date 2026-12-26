import React, { useEffect, useMemo, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Truck,
  MapPin,
  Plus,
  Pencil,
  Trash2,
  Check,
  AlertTriangle,
  Calculator,
  X,
} from 'lucide-react';
import { AdminShell } from '../AdminShell';
import { describeAdminError } from '../../lib/adminErrors';
import { formatOrderAmount, formatPrice } from '../../utils/format';
import {
  DEFAULT_DELIVERY_CONFIG,
  calculateDeliveryQuote,
  type DeliveryMethod,
  type DeliverySettings,
  type DeliveryZone,
} from '../../lib/delivery';
import {
  deleteAdminDeliveryZone,
  fetchAdminDeliveryConfig,
  saveAdminDeliverySettings,
  saveAdminDeliveryZone,
} from './adminDelivery';

interface AdminDeliveryPageProps {
  user: User | null;
}

interface ZoneFormState {
  id?: string;
  name: string;
  aliasesText: string;
  courierFee: string;
  pickupFee: string;
  freeThreshold: string;
  estimatedDays: string;
  isActive: boolean;
  sortOrder: string;
}

function emptyZoneForm(nextOrder = 60): ZoneFormState {
  return {
    name: '',
    aliasesText: '',
    courierFee: '30',
    pickupFee: '20',
    freeThreshold: '',
    estimatedDays: '1–2 дня',
    isActive: true,
    sortOrder: String(nextOrder),
  };
}

function zoneToForm(zone: DeliveryZone): ZoneFormState {
  return {
    id: zone.id,
    name: zone.name,
    aliasesText: zone.cityAliases.join(', '),
    courierFee: String(zone.courierFee),
    pickupFee: String(zone.pickupFee),
    freeThreshold: zone.freeShippingThreshold === null ? '' : String(zone.freeShippingThreshold),
    estimatedDays: zone.estimatedDays,
    isActive: zone.isActive,
    sortOrder: String(zone.sortOrder),
  };
}

export const AdminDeliveryPage: React.FC<AdminDeliveryPageProps> = ({ user }) => {
  const [settings, setSettings] = useState<DeliverySettings>(DEFAULT_DELIVERY_CONFIG.settings);
  const [zones, setZones] = useState<DeliveryZone[]>(DEFAULT_DELIVERY_CONFIG.zones);
  const [loading, setLoading] = useState(true);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  const [zoneForm, setZoneForm] = useState<ZoneFormState | null>(null);
  const [savingZone, setSavingZone] = useState(false);
  const [zoneError, setZoneError] = useState('');
  const [zoneSuccess, setZoneSuccess] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Live calculator preview
  const [calcMethod, setCalcMethod] = useState<DeliveryMethod>('courier');
  const [calcCity, setCalcCity] = useState('Худжанд');
  const [calcSubtotal, setCalcSubtotal] = useState('320');

  const loadConfig = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const result = await fetchAdminDeliveryConfig();
      setSettings(result.config.settings);
      setZones(result.config.zones);
      setMigrationMissing(result.migrationMissing);
    } catch (error) {
      setLoadError(describeAdminError(error, 'Не удалось загрузить настройки доставки.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings || migrationMissing) return;
    setSavingSettings(true);
    setSettingsError('');
    setSettingsSaved(false);
    try {
      const saved = await saveAdminDeliverySettings(settings);
      setSettings(saved);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2500);
    } catch (error) {
      setSettingsError(describeAdminError(error, 'Не удалось сохранить общие настройки доставки.'));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zoneForm || savingZone || migrationMissing) return;

    const cleanName = zoneForm.name.trim();
    if (!cleanName) {
      setZoneError('Укажите название города или зоны.');
      return;
    }

    const courierFee = Number(zoneForm.courierFee.replace(',', '.'));
    const pickupFee = Number(zoneForm.pickupFee.replace(',', '.'));
    const freeThresholdRaw = zoneForm.freeThreshold.trim();
    const freeShippingThreshold =
      freeThresholdRaw === '' ? null : Number(freeThresholdRaw.replace(',', '.'));
    const sortOrder = Number(zoneForm.sortOrder || 0);

    if (!Number.isFinite(courierFee) || courierFee < 0) {
      setZoneError('Укажите корректную цену курьера (0 или больше).');
      return;
    }
    if (!Number.isFinite(pickupFee) || pickupFee < 0) {
      setZoneError('Укажите корректную цену для пункта выдачи (0 или больше).');
      return;
    }
    if (
      freeShippingThreshold !== null &&
      (!Number.isFinite(freeShippingThreshold) || freeShippingThreshold < 0)
    ) {
      setZoneError('Некорректный порог бесплатной доставки для зоны.');
      return;
    }

    setSavingZone(true);
    setZoneError('');
    setZoneSuccess('');
    try {
      const saved = await saveAdminDeliveryZone({
        id: zoneForm.id,
        name: cleanName,
        cityAliases: zoneForm.aliasesText
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        courierFee,
        pickupFee,
        freeShippingThreshold,
        estimatedDays: zoneForm.estimatedDays.trim() || '1–2 дня',
        isActive: zoneForm.isActive,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
      });

      setZones((current) => {
        const next = zoneForm.id
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved];
        return [...next].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'));
      });
      setZoneForm(null);
      setZoneSuccess(zoneForm.id ? 'Тариф обновлён.' : 'Новая зона доставки добавлена.');
      setTimeout(() => setZoneSuccess(''), 3000);
    } catch (error) {
      setZoneError(describeAdminError(error, 'Не удалось сохранить зону доставки.'));
    } finally {
      setSavingZone(false);
    }
  };

  const handleDeleteZone = async (zone: DeliveryZone) => {
    if (deletingId || migrationMissing) return;
    setDeletingId(zone.id);
    setZoneError('');
    setZoneSuccess('');
    try {
      await deleteAdminDeliveryZone(zone.id);
      setZones((current) => current.filter((item) => item.id !== zone.id));
      if (zoneForm?.id === zone.id) setZoneForm(null);
      setZoneSuccess(`Зона «${zone.name}» удалена.`);
      setTimeout(() => setZoneSuccess(''), 3000);
    } catch (error) {
      setZoneError(describeAdminError(error, 'Не удалось удалить зону доставки.'));
    } finally {
      setDeletingId(null);
    }
  };

  const liveQuote = useMemo(() => {
    const subtotalNum = Number(calcSubtotal.replace(',', '.'));
    return calculateDeliveryQuote({
      deliveryMethod: calcMethod,
      city: calcCity,
      netSubtotal: Number.isFinite(subtotalNum) && subtotalNum >= 0 ? subtotalNum : 0,
      config: { settings, zones },
    });
  }, [calcMethod, calcCity, calcSubtotal, settings, zones]);

  const nextSortOrder =
    zones.length > 0 ? Math.max(...zones.map((z) => z.sortOrder)) + 10 : 10;

  return (
    <AdminShell
      activePath="/admin/delivery"
      title="Доставка и тарифы"
      subtitle="Порог бесплатной доставки, цены курьера, самовывоз и тарифы по городам"
      user={user}
      headerActions={
        <button
          type="button"
          disabled={migrationMissing || loading}
          onClick={() => {
            setZoneError('');
            setZoneForm(emptyZoneForm(nextSortOrder));
          }}
          className="flex items-center gap-1.5 min-h-[42px] px-5 py-2.5 bg-[#4A3A0B] text-[#F7F1E5] text-xs font-semibold rounded-full hover:bg-[#2C2008] active:scale-[0.97] transition-all cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4" />
          <span>Добавить город</span>
        </button>
      }
    >
      {migrationMissing && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex items-start gap-3 text-amber-900"
        >
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5 text-amber-600" />
          <div className="space-y-1 text-xs leading-relaxed">
            <p className="font-bold">Требуется применить SQL-миграцию в Supabase</p>
            <p>
              Таблицы <code>delivery_settings</code> и <code>delivery_zones</code> ещё не созданы.
              Примените файл <code>supabase-delivery-settings.sql</code>, чтобы редактировать тарифы из админки
              и синхронизировать их с расчётом заказов на сервере. Сейчас показаны значения по умолчанию.
            </p>
          </div>
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#E8D1CD] bg-[#FCE9E7] px-4 py-3 flex items-center justify-between gap-3 text-xs text-[#A14D46]"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadConfig()}
            className="font-bold underline cursor-pointer shrink-0"
          >
            Повторить
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Global Settings Card */}
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-2 bg-white rounded-[24px] border border-[#EBE3D6] p-5 sm:p-6 shadow-[0_2px_12px_rgba(74,58,11,0.025)] space-y-5"
        >
          <div className="flex items-center gap-3 border-b border-[#EFE7D8] pb-3.5">
            <div className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[var(--rose-accent)] flex items-center justify-center shrink-0">
              <Truck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-normal text-[#4A3A0B]">Общие правила доставки</h2>
              <p className="text-xs text-[var(--text-muted)]">Применяются ко всем городам, если у зоны не задан свой порог</p>
            </div>
          </div>

          <div className="space-y-4">
            <label className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] cursor-pointer">
              <div>
                <span className="block text-xs font-bold text-[#4A3A0B]">Бесплатная доставка от суммы</span>
                <span className="block text-[11px] text-[var(--text-muted)]">Считается после применения промокодов</span>
              </div>
              <input
                type="checkbox"
                checked={settings.freeShippingEnabled}
                disabled={migrationMissing || loading}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, freeShippingEnabled: e.target.checked }))
                }
                className="w-5 h-5 accent-[#A14D46] cursor-pointer"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <label className="block text-xs font-semibold text-[#4A3A0B]">
                Порог бесплатной (с.)
                <input
                  type="number"
                  min={0}
                  step="1"
                  disabled={migrationMissing || loading || !settings.freeShippingEnabled}
                  value={settings.freeShippingThreshold}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      freeShippingThreshold: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm text-[#4A3A0B] tabular-nums focus:outline-none focus:border-[#E2A69B] disabled:opacity-50"
                />
              </label>

              <label className="block text-xs font-semibold text-[#4A3A0B]">
                Курьер по умолчанию (с.)
                <input
                  type="number"
                  min={0}
                  step="1"
                  disabled={migrationMissing || loading}
                  value={settings.defaultCourierFee}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      defaultCourierFee: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm text-[#4A3A0B] tabular-nums focus:outline-none focus:border-[#E2A69B] disabled:opacity-50"
                />
              </label>

              <label className="block text-xs font-semibold text-[#4A3A0B]">
                Пункт выдачи по умолч. (с.)
                <input
                  type="number"
                  min={0}
                  step="1"
                  disabled={migrationMissing || loading}
                  value={settings.defaultPickupFee}
                  onChange={(e) =>
                    setSettings((prev) => ({
                      ...prev,
                      defaultPickupFee: Number(e.target.value),
                    }))
                  }
                  className="mt-1.5 w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm text-[#4A3A0B] tabular-nums focus:outline-none focus:border-[#E2A69B] disabled:opacity-50"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end pt-2 border-t border-[#F2E9DB]">
              <label className="flex items-center justify-between gap-3 p-3.5 min-h-[44px] rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] cursor-pointer">
                <span className="text-xs font-bold text-[#4A3A0B]">Самовывоз включён</span>
                <input
                  type="checkbox"
                  checked={settings.showroomEnabled}
                  disabled={migrationMissing || loading}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, showroomEnabled: e.target.checked }))
                  }
                  className="w-5 h-5 accent-[#A14D46] cursor-pointer"
                />
              </label>

              <label className="block text-xs font-semibold text-[#4A3A0B]">
                Город самовывоза
                <input
                  type="text"
                  disabled={migrationMissing || loading || !settings.showroomEnabled}
                  value={settings.showroomCity}
                  onChange={(e) =>
                    setSettings((prev) => ({ ...prev, showroomCity: e.target.value }))
                  }
                  className="mt-1.5 w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B] disabled:opacity-50"
                />
              </label>
            </div>
          </div>

          {settingsError && (
            <p role="alert" className="text-xs font-medium text-[#A14D46]">
              {settingsError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={savingSettings || migrationMissing || loading}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-[var(--rose-accent)] hover:bg-[var(--rose-accent-hover)] text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-2"
            >
              {settingsSaved ? <Check className="w-4 h-4" /> : null}
              <span>
                {savingSettings
                  ? 'Сохраняем...'
                  : settingsSaved
                    ? 'Настройки сохранены'
                    : 'Сохранить настройки'}
              </span>
            </button>
          </div>
        </form>

        {/* Live Calculator Preview */}
        <section className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 sm:p-6 shadow-[0_2px_12px_rgba(74,58,11,0.025)] space-y-4">
          <div className="flex items-center gap-2.5 border-b border-[#EFE7D8] pb-3">
            <div className="w-9 h-9 rounded-full bg-[#FAF6F0] text-[var(--rose-accent)] flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </div>
            <h2 className="font-serif text-lg font-normal text-[#4A3A0B]">Проверка расчёта</h2>
          </div>

          <div className="space-y-3">
            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Способ получения
              <select
                value={calcMethod}
                onChange={(e) => setCalcMethod(e.target.value as DeliveryMethod)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-xs text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B]"
              >
                <option value="courier">Курьер до двери</option>
                <option value="pickup">Пункт выдачи</option>
                <option value="showroom">Самовывоз</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Город покупателя
              <input
                type="text"
                value={calcCity}
                onChange={(e) => setCalcCity(e.target.value)}
                placeholder="Например, Душанбе"
                className="mt-1 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-xs text-[#4A3A0B] focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Сумма товаров после скидки (с.)
              <input
                type="number"
                min={0}
                step="10"
                value={calcSubtotal}
                onChange={(e) => setCalcSubtotal(e.target.value)}
                className="mt-1 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-xs text-[#4A3A0B] tabular-nums focus:outline-none focus:border-[#E2A69B]"
              />
            </label>
          </div>

          <div className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] p-3.5 space-y-1.5 text-xs">
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">Зона:</span>
              <span className="font-semibold text-[#4A3A0B] text-right">
                {calcMethod === 'showroom'
                  ? 'Самовывоз'
                  : liveQuote.matchedZone?.name ?? 'Тариф по умолчанию'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[var(--text-muted)]">Срок:</span>
              <span className="text-[#4A3A0B]">{liveQuote.estimatedDays}</span>
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-[#E6DDD0] text-sm font-bold text-[#4A3A0B]">
              <span>Доставка:</span>
              <span className="tabular-nums">
                {liveQuote.fee === 0 ? 'Бесплатно' : `${formatOrderAmount(liveQuote.fee)} с.`}
              </span>
            </div>
            {!liveQuote.isFree && liveQuote.remainingForFree > 0 && (
              <p className="text-[11px] text-[var(--text-muted)] pt-0.5 tabular-nums">
                До бесплатной не хватает: {formatOrderAmount(liveQuote.remainingForFree)} с.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Zone Editor Modal / Inline Card */}
      {zoneForm && (
        <form
          onSubmit={handleSaveZone}
          className="bg-white rounded-[24px] border-2 border-[#E2A69B] p-5 sm:p-6 shadow-[0_12px_32px_rgba(74,58,11,0.08)] space-y-4"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[#EFE7D8] pb-3">
            <h3 className="font-serif text-xl font-normal text-[#4A3A0B]">
              {zoneForm.id ? 'Редактировать зону доставки' : 'Новая зона / город'}
            </h3>
            <button
              type="button"
              onClick={() => setZoneForm(null)}
              aria-label="Закрыть форму зоны"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[#FAF6F0] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <label className="block text-xs font-semibold text-[#4A3A0B] sm:col-span-2 lg:col-span-1">
              Название города или региона *
              <input
                type="text"
                required
                placeholder="Например, Худжанд"
                value={zoneForm.name}
                onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B] sm:col-span-2">
              Синонимы / города через запятую
              <input
                type="text"
                placeholder="Например, бустон, гулистон, чкаловск"
                value={zoneForm.aliasesText}
                onChange={(e) => setZoneForm({ ...zoneForm, aliasesText: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Курьер (с.) *
              <input
                type="number"
                min={0}
                step="1"
                required
                value={zoneForm.courierFee}
                onChange={(e) => setZoneForm({ ...zoneForm, courierFee: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm tabular-nums focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Пункт выдачи (с.) *
              <input
                type="number"
                min={0}
                step="1"
                required
                value={zoneForm.pickupFee}
                onChange={(e) => setZoneForm({ ...zoneForm, pickupFee: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm tabular-nums focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Свой порог бесплатной (с., необяз.)
              <input
                type="number"
                min={0}
                step="1"
                placeholder={`Общий: ${settings.freeShippingThreshold}`}
                value={zoneForm.freeThreshold}
                onChange={(e) => setZoneForm({ ...zoneForm, freeThreshold: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm tabular-nums focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Срок доставки
              <input
                type="text"
                placeholder="1–2 дня"
                value={zoneForm.estimatedDays}
                onChange={(e) => setZoneForm({ ...zoneForm, estimatedDays: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="block text-xs font-semibold text-[#4A3A0B]">
              Порядок сортировки
              <input
                type="number"
                step="1"
                value={zoneForm.sortOrder}
                onChange={(e) => setZoneForm({ ...zoneForm, sortOrder: e.target.value })}
                className="mt-1.5 w-full min-h-[42px] px-3 py-2 rounded-xl bg-[#FAF6F0] border border-[#E6DDD0] text-sm tabular-nums focus:outline-none focus:border-[#E2A69B]"
              />
            </label>

            <label className="flex items-center gap-2.5 text-xs font-semibold text-[#4A3A0B] min-h-[42px] self-end cursor-pointer">
              <input
                type="checkbox"
                checked={zoneForm.isActive}
                onChange={(e) => setZoneForm({ ...zoneForm, isActive: e.target.checked })}
                className="w-4 h-4 accent-[#A14D46]"
              />
              <span>Активна на витрине</span>
            </label>
          </div>

          {zoneError && (
            <p role="alert" className="text-xs font-medium text-[#A14D46]">
              {zoneError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="submit"
              disabled={savingZone}
              className="min-h-[42px] px-5 py-2 rounded-full bg-[#4A3A0B] hover:bg-[#2C2008] text-[#F7F1E5] text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
            >
              {savingZone ? 'Сохраняем...' : zoneForm.id ? 'Сохранить изменения' : 'Добавить зону'}
            </button>
            <button
              type="button"
              onClick={() => setZoneForm(null)}
              className="min-h-[42px] px-4 py-2 rounded-full border border-[#E6DDD0] bg-white text-[var(--text-muted)] text-xs font-medium hover:text-[#4A3A0B] cursor-pointer"
            >
              Отмена
            </button>
          </div>
        </form>
      )}

      {/* Zones List */}
      <section className="bg-white rounded-[24px] border border-[#EBE3D6] p-5 sm:p-6 shadow-[0_2px_12px_rgba(74,58,11,0.025)] space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#F8EBE8] text-[var(--rose-accent)] flex items-center justify-center shrink-0">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-serif text-xl font-normal text-[#4A3A0B]">Тарифы по городам и зонам</h2>
              <p className="text-xs text-[var(--text-muted)]">
                Активных зон: {zones.filter((z) => z.isActive).length} из {zones.length}
              </p>
            </div>
          </div>
        </div>

        {zoneSuccess && (
          <p role="status" className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2">
            {zoneSuccess}
          </p>
        )}

        {zones.length === 0 ? (
          <div className="rounded-2xl bg-[#FAF6F0] border border-[#EFE7D8] py-8 px-4 text-center text-xs text-[var(--text-muted)]">
            Зон пока нет — для всех городов действует тариф по умолчанию ({formatPrice(settings.defaultCourierFee)} / {formatPrice(settings.defaultPickupFee)} с.).
          </div>
        ) : (
          <div className="divide-y divide-[#F2E9DB]">
            {zones.map((zone) => (
              <div
                key={zone.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#4A3A0B]">{zone.name}</span>
                    {!zone.isActive && (
                      <span className="px-2 py-0.5 rounded-full bg-[#EFE7D8] text-[var(--text-muted)] text-[10px] font-bold">
                        Скрыта
                      </span>
                    )}
                    {zone.freeShippingThreshold !== null && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold tabular-nums">
                        Бесплатно от {formatPrice(zone.freeShippingThreshold)} с.
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                    <span>Курьер: <strong className="text-[#4A3A0B]">{formatPrice(zone.courierFee)} с.</strong></span>
                    <span>ПВЗ: <strong className="text-[#4A3A0B]">{formatPrice(zone.pickupFee)} с.</strong></span>
                    <span>{zone.estimatedDays}</span>
                  </div>
                  {zone.cityAliases.length > 0 && (
                    <p className="text-[11px] text-[var(--text-muted)]/80 truncate">
                      Синонимы: {zone.cityAliases.join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={migrationMissing}
                    onClick={() => {
                      setZoneError('');
                      setZoneForm(zoneToForm(zone));
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-full border border-[#E6DDD0] bg-[#FAF6F0] hover:border-[#4A3A0B] text-xs font-medium text-[#4A3A0B] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Изменить</span>
                  </button>
                  <button
                    type="button"
                    disabled={migrationMissing || deletingId === zone.id}
                    aria-label={`Удалить зону ${zone.name}`}
                    onClick={() => void handleDeleteZone(zone)}
                    className="min-h-[38px] min-w-[38px] rounded-full border border-[#E8D1CD] bg-[#FCE9E7]/60 hover:bg-[#FCE9E7] text-[var(--rose-accent)] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </AdminShell>
  );
};
