import { isSupabaseConfigured, supabase } from './supabase';
import {
  DEFAULT_DELIVERY_CONFIG,
  type DeliveryConfig,
  type DeliverySettings,
  type DeliveryZone,
} from './deliveryMath';

export * from './deliveryMath';

export interface DeliverySettingsRow {
  id: number;
  free_shipping_enabled: boolean;
  free_shipping_threshold: number | string;
  default_courier_fee: number | string;
  default_pickup_fee: number | string;
  showroom_enabled: boolean;
  showroom_city: string;
}

export interface DeliveryZoneRow {
  id: string;
  name: string;
  city_aliases: string[] | null;
  courier_fee: number | string;
  pickup_fee: number | string;
  free_shipping_threshold: number | string | null;
  estimated_days: string | null;
  is_active: boolean;
  sort_order: number | null;
}

function toNonNegativeNumber(value: number | string | null | undefined, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const parsed = typeof value === 'number' ? value : parseFloat(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) / 100 : fallback;
}

export function mapDeliverySettingsRow(row: DeliverySettingsRow): DeliverySettings {
  const defaults = DEFAULT_DELIVERY_CONFIG.settings;
  return {
    freeShippingEnabled: Boolean(row.free_shipping_enabled),
    freeShippingThreshold: toNonNegativeNumber(row.free_shipping_threshold, defaults.freeShippingThreshold),
    defaultCourierFee: toNonNegativeNumber(row.default_courier_fee, defaults.defaultCourierFee),
    defaultPickupFee: toNonNegativeNumber(row.default_pickup_fee, defaults.defaultPickupFee),
    showroomEnabled: Boolean(row.showroom_enabled),
    showroomCity: row.showroom_city?.trim() || defaults.showroomCity,
  };
}

export function mapDeliveryZoneRow(row: DeliveryZoneRow): DeliveryZone {
  return {
    id: row.id,
    name: row.name,
    cityAliases: Array.isArray(row.city_aliases)
      ? row.city_aliases.filter((value): value is string => typeof value === 'string' && value.trim().length > 0)
      : [],
    courierFee: toNonNegativeNumber(row.courier_fee, 0),
    pickupFee: toNonNegativeNumber(row.pickup_fee, 0),
    freeShippingThreshold:
      row.free_shipping_threshold === null || row.free_shipping_threshold === undefined
        ? null
        : toNonNegativeNumber(row.free_shipping_threshold, 0),
    estimatedDays: row.estimated_days?.trim() || '1–2 дня',
    isActive: Boolean(row.is_active),
    sortOrder: typeof row.sort_order === 'number' && Number.isFinite(row.sort_order) ? row.sort_order : 0,
  };
}

export async function fetchDeliveryConfig(): Promise<DeliveryConfig> {
  if (!isSupabaseConfigured) return DEFAULT_DELIVERY_CONFIG;

  try {
    const [settingsRes, zonesRes] = await Promise.all([
      supabase
        .from('delivery_settings')
        .select(
          'id, free_shipping_enabled, free_shipping_threshold, default_courier_fee, default_pickup_fee, showroom_enabled, showroom_city',
        )
        .eq('id', 1)
        .maybeSingle(),
      supabase
        .from('delivery_zones')
        .select(
          'id, name, city_aliases, courier_fee, pickup_fee, free_shipping_threshold, estimated_days, is_active, sort_order',
        )
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
    ]);

    if (settingsRes.error || !settingsRes.data || zonesRes.error) {
      return DEFAULT_DELIVERY_CONFIG;
    }

    const settings = mapDeliverySettingsRow(settingsRes.data as DeliverySettingsRow);
    const zones = Array.isArray(zonesRes.data)
      ? (zonesRes.data as DeliveryZoneRow[]).map(mapDeliveryZoneRow)
      : [];

    return { settings, zones };
  } catch {
    return DEFAULT_DELIVERY_CONFIG;
  }
}
