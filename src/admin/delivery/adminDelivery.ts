import { supabase } from '../../lib/supabase';
import {
  DEFAULT_DELIVERY_CONFIG,
  mapDeliverySettingsRow,
  mapDeliveryZoneRow,
  type DeliveryConfig,
  type DeliverySettings,
  type DeliverySettingsRow,
  type DeliveryZone,
  type DeliveryZoneRow,
} from '../../lib/delivery';

export interface AdminDeliveryLoadResult {
  config: DeliveryConfig;
  migrationMissing: boolean;
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: string }).code;
  return code === '42P01' || code === 'PGRST205';
}

export async function fetchAdminDeliveryConfig(): Promise<AdminDeliveryLoadResult> {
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
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true }),
  ]);

  if (isMissingTableError(settingsRes.error) || isMissingTableError(zonesRes.error)) {
    return { config: DEFAULT_DELIVERY_CONFIG, migrationMissing: true };
  }

  if (settingsRes.error) throw settingsRes.error;
  if (zonesRes.error) throw zonesRes.error;

  const settings = settingsRes.data
    ? mapDeliverySettingsRow(settingsRes.data as DeliverySettingsRow)
    : DEFAULT_DELIVERY_CONFIG.settings;

  const zones = Array.isArray(zonesRes.data)
    ? (zonesRes.data as DeliveryZoneRow[]).map(mapDeliveryZoneRow)
    : [];

  return { config: { settings, zones }, migrationMissing: false };
}

export async function saveAdminDeliverySettings(settings: DeliverySettings): Promise<DeliverySettings> {
  const payload = {
    id: 1,
    free_shipping_enabled: settings.freeShippingEnabled,
    free_shipping_threshold: Math.max(0, Number(settings.freeShippingThreshold) || 0),
    default_courier_fee: Math.max(0, Number(settings.defaultCourierFee) || 0),
    default_pickup_fee: Math.max(0, Number(settings.defaultPickupFee) || 0),
    showroom_enabled: settings.showroomEnabled,
    showroom_city: settings.showroomCity.trim() || 'Худжанд',
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('delivery_settings')
    .upsert(payload, { onConflict: 'id' })
    .select(
      'id, free_shipping_enabled, free_shipping_threshold, default_courier_fee, default_pickup_fee, showroom_enabled, showroom_city',
    )
    .single();

  if (error) throw error;
  return mapDeliverySettingsRow(data as DeliverySettingsRow);
}

export interface SaveZoneInput {
  id?: string;
  name: string;
  cityAliases: string[];
  courierFee: number;
  pickupFee: number;
  freeShippingThreshold: number | null;
  estimatedDays: string;
  isActive: boolean;
  sortOrder: number;
}

export async function saveAdminDeliveryZone(zone: SaveZoneInput): Promise<DeliveryZone> {
  const payload = {
    name: zone.name.trim(),
    city_aliases: zone.cityAliases.map((alias) => alias.trim()).filter(Boolean),
    courier_fee: Math.max(0, Number(zone.courierFee) || 0),
    pickup_fee: Math.max(0, Number(zone.pickupFee) || 0),
    free_shipping_threshold:
      zone.freeShippingThreshold === null || Number.isNaN(zone.freeShippingThreshold)
        ? null
        : Math.max(0, Number(zone.freeShippingThreshold)),
    estimated_days: zone.estimatedDays.trim() || '1–2 дня',
    is_active: zone.isActive,
    sort_order: Number.isFinite(zone.sortOrder) ? Math.round(zone.sortOrder) : 0,
    updated_at: new Date().toISOString(),
  };

  const query = zone.id
    ? supabase.from('delivery_zones').update(payload).eq('id', zone.id)
    : supabase.from('delivery_zones').insert(payload);

  const { data, error } = await query
    .select(
      'id, name, city_aliases, courier_fee, pickup_fee, free_shipping_threshold, estimated_days, is_active, sort_order',
    )
    .single();

  if (error) throw error;
  return mapDeliveryZoneRow(data as DeliveryZoneRow);
}

export async function deleteAdminDeliveryZone(id: string): Promise<void> {
  const { error } = await supabase.from('delivery_zones').delete().eq('id', id);
  if (error) throw error;
}
