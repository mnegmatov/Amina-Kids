export type DeliveryMethod = 'courier' | 'pickup' | 'showroom';

export interface DeliverySettings {
  freeShippingEnabled: boolean;
  freeShippingThreshold: number;
  defaultCourierFee: number;
  defaultPickupFee: number;
  showroomEnabled: boolean;
  showroomCity: string;
}

export interface DeliveryZone {
  id: string;
  name: string;
  cityAliases: string[];
  courierFee: number;
  pickupFee: number;
  freeShippingThreshold: number | null;
  estimatedDays: string;
  isActive: boolean;
  sortOrder: number;
}

export interface DeliveryConfig {
  settings: DeliverySettings;
  zones: DeliveryZone[];
}

export interface DeliveryQuote {
  fee: number;
  baseFee: number;
  isFree: boolean;
  freeThreshold: number | null;
  remainingForFree: number;
  matchedZone: DeliveryZone | null;
  estimatedDays: string | null;
}

export const DEFAULT_DELIVERY_CONFIG: DeliveryConfig = {
  settings: {
    freeShippingEnabled: true,
    freeShippingThreshold: 500,
    defaultCourierFee: 35,
    defaultPickupFee: 25,
    showroomEnabled: true,
    showroomCity: 'Худжанд',
  },
  zones: [
    {
      id: 'default-khujand',
      name: 'Худжанд',
      cityAliases: ['худжанд', 'khujand'],
      courierFee: 20,
      pickupFee: 15,
      freeShippingThreshold: null,
      estimatedDays: 'В день заказа · 2–4 ч',
      isActive: true,
      sortOrder: 10,
    },
    {
      id: 'default-buston-guliston',
      name: 'Бустон и Гулистон',
      cityAliases: ['бустон', 'гулистон', 'чкаловск', 'кайраккум', 'бободжон гафуров', 'гафуров'],
      courierFee: 25,
      pickupFee: 20,
      freeShippingThreshold: null,
      estimatedDays: 'В день заказа / 1 день',
      isActive: true,
      sortOrder: 20,
    },
    {
      id: 'default-sughd-cities',
      name: 'Истаравшан / Исфара / Канибадам',
      cityAliases: ['истаравшан', 'исфара', 'канибадам', 'пенджикент'],
      courierFee: 35,
      pickupFee: 25,
      freeShippingThreshold: null,
      estimatedDays: '1–2 дня',
      isActive: true,
      sortOrder: 30,
    },
    {
      id: 'default-dushanbe',
      name: 'Душанбе',
      cityAliases: ['душанбе', 'dushanbe'],
      courierFee: 40,
      pickupFee: 30,
      freeShippingThreshold: null,
      estimatedDays: '1–2 дня',
      isActive: true,
      sortOrder: 40,
    },
    {
      id: 'default-regions',
      name: 'Бохтар / Куляб / Регионы',
      cityAliases: ['бохтар', 'куляб', 'курган-тюбе', 'турсунзаде', 'вахдат', 'гиссар', 'хорог'],
      courierFee: 45,
      pickupFee: 35,
      freeShippingThreshold: null,
      estimatedDays: '2–3 дня',
      isActive: true,
      sortOrder: 50,
    },
  ],
};

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeCityName(city: string): string {
  return city
    .replaceAll('ё', 'е')
    .replaceAll('Ё', 'е')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^(г\.|город)\s+/u, '');
}

export function primaryCityLabel(zone: DeliveryZone): string {
  const firstSegment = zone.name.split(/[/,]|\s+и\s+/u)[0]?.trim();
  return firstSegment || zone.name;
}

export function zoneMatchesCity(zone: DeliveryZone, normalizedCity: string): boolean {
  if (!normalizedCity || !zone.isActive) return false;
  if (normalizeCityName(zone.name) === normalizedCity) return true;

  const segments = zone.name.split(/[/,]|\s+и\s+/u);
  if (segments.some((segment) => normalizeCityName(segment) === normalizedCity)) {
    return true;
  }

  return zone.cityAliases.some((alias) => normalizeCityName(alias) === normalizedCity);
}

export function findMatchingDeliveryZone(
  city: string,
  zones: DeliveryZone[],
): DeliveryZone | null {
  const normalized = normalizeCityName(city);
  if (!normalized) return null;

  const sorted = [...zones]
    .filter((zone) => zone.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'ru'));

  return sorted.find((zone) => zoneMatchesCity(zone, normalized)) ?? null;
}

export function calculateDeliveryQuote({
  deliveryMethod,
  city,
  netSubtotal,
  config = DEFAULT_DELIVERY_CONFIG,
}: {
  deliveryMethod: DeliveryMethod;
  city: string;
  netSubtotal: number;
  config?: DeliveryConfig;
}): DeliveryQuote {
  const safeSubtotal = roundMoney(Math.max(0, Number.isFinite(netSubtotal) ? netSubtotal : 0));

  if (deliveryMethod === 'showroom') {
    return {
      fee: 0,
      baseFee: 0,
      isFree: true,
      freeThreshold: null,
      remainingForFree: 0,
      matchedZone: null,
      estimatedDays: 'В день заказа',
    };
  }

  const matchedZone = findMatchingDeliveryZone(city, config.zones);
  const rawBaseFee =
    deliveryMethod === 'pickup'
      ? (matchedZone?.pickupFee ?? config.settings.defaultPickupFee)
      : (matchedZone?.courierFee ?? config.settings.defaultCourierFee);
  const baseFee = roundMoney(Math.max(0, rawBaseFee));

  const freeThreshold = config.settings.freeShippingEnabled
    ? (matchedZone?.freeShippingThreshold ?? config.settings.freeShippingThreshold)
    : null;
  const isFree = freeThreshold !== null && safeSubtotal >= freeThreshold;
  const fee = isFree ? 0 : baseFee;
  const remainingForFree =
    freeThreshold !== null ? Math.max(0, roundMoney(freeThreshold - safeSubtotal)) : 0;
  const estimatedDays = matchedZone?.estimatedDays || '1–3 дня';

  return {
    fee,
    baseFee,
    isFree,
    freeThreshold,
    remainingForFree,
    matchedZone,
    estimatedDays,
  };
}

export function minDeliveryFee(
  config: DeliveryConfig,
  method: 'courier' | 'pickup',
): number {
  const defaultFee =
    method === 'pickup' ? config.settings.defaultPickupFee : config.settings.defaultCourierFee;
  const activeFees = config.zones
    .filter((zone) => zone.isActive)
    .map((zone) => (method === 'pickup' ? zone.pickupFee : zone.courierFee))
    .filter((fee) => Number.isFinite(fee) && fee >= 0);

  if (activeFees.length === 0) return Math.max(0, roundMoney(defaultFee));
  return Math.max(0, roundMoney(Math.min(defaultFee, ...activeFees)));
}
