import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DELIVERY_CONFIG,
  calculateDeliveryQuote,
  findMatchingDeliveryZone,
  minDeliveryFee,
  normalizeCityName,
  primaryCityLabel,
  type DeliveryConfig,
} from '../lib/deliveryMath.ts';

describe('deliveryMath city matching & fee rules', () => {
  it('normalizes whitespace, prefixes, case and ё -> е', () => {
    assert.equal(normalizeCityName('  г. Худжанд  '), 'худжанд');
    assert.equal(normalizeCityName('Город   Душанбе'), 'душанбе');
    assert.equal(normalizeCityName('Курган-Тёбе'), 'курган-тебе');
  });

  it('matches zone names, slash/и segments and aliases', () => {
    const zones = DEFAULT_DELIVERY_CONFIG.zones;
    assert.equal(findMatchingDeliveryZone('Худжанд', zones)?.id, 'default-khujand');
    assert.equal(findMatchingDeliveryZone('khujand', zones)?.id, 'default-khujand');
    assert.equal(findMatchingDeliveryZone('Гулистон', zones)?.id, 'default-buston-guliston');
    assert.equal(findMatchingDeliveryZone('Чкаловск', zones)?.id, 'default-buston-guliston');
    assert.equal(findMatchingDeliveryZone('Исфара', zones)?.id, 'default-sughd-cities');
    assert.equal(findMatchingDeliveryZone('Куляб', zones)?.id, 'default-regions');
    assert.equal(findMatchingDeliveryZone('Неизвестный город', zones), null);
  });

  it('extracts primary city label for quick-select chips', () => {
    assert.equal(primaryCityLabel(DEFAULT_DELIVERY_CONFIG.zones[0]), 'Худжанд');
    assert.equal(primaryCityLabel(DEFAULT_DELIVERY_CONFIG.zones[1]), 'Бустон');
    assert.equal(primaryCityLabel(DEFAULT_DELIVERY_CONFIG.zones[2]), 'Истаравшан');
  });

  it('supports per-zone free shipping threshold and disabled global free shipping', () => {
    const config: DeliveryConfig = {
      settings: {
        ...DEFAULT_DELIVERY_CONFIG.settings,
        freeShippingEnabled: true,
        freeShippingThreshold: 500,
      },
      zones: [
        {
          id: 'z-kh',
          name: 'Худжанд',
          cityAliases: [],
          courierFee: 20,
          pickupFee: 15,
          freeShippingThreshold: 300,
          estimatedDays: '2 ч',
          isActive: true,
          sortOrder: 1,
        },
        {
          id: 'z-ds',
          name: 'Душанбе',
          cityAliases: [],
          courierFee: 40,
          pickupFee: 30,
          freeShippingThreshold: 800,
          estimatedDays: '1–2 дня',
          isActive: true,
          sortOrder: 2,
        },
      ],
    };

    const khFree = calculateDeliveryQuote({ deliveryMethod: 'courier', city: 'Худжанд', netSubtotal: 300, config });
    assert.equal(khFree.fee, 0);
    assert.equal(khFree.isFree, true);

    const dsPaid = calculateDeliveryQuote({ deliveryMethod: 'courier', city: 'Душанбе', netSubtotal: 500, config });
    assert.equal(dsPaid.fee, 40);
    assert.equal(dsPaid.remainingForFree, 300);

    const disabledConfig: DeliveryConfig = {
      ...config,
      settings: { ...config.settings, freeShippingEnabled: false },
    };
    const noFree = calculateDeliveryQuote({
      deliveryMethod: 'pickup',
      city: 'Худжанд',
      netSubtotal: 1000,
      config: disabledConfig,
    });
    assert.equal(noFree.fee, 15);
    assert.equal(noFree.freeThreshold, null);
    assert.equal(noFree.isFree, false);
  });

  it('computes minDeliveryFee across active zones and default fee', () => {
    assert.equal(minDeliveryFee(DEFAULT_DELIVERY_CONFIG, 'courier'), 20);
    assert.equal(minDeliveryFee(DEFAULT_DELIVERY_CONFIG, 'pickup'), 15);
  });
});
