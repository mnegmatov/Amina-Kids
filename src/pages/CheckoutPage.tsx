import { imagesForColor } from '../lib/catalogOptions';
import { imageAttributes } from '../lib/images';
import React, { useEffect, useState } from 'react';
import { CartItem, OrderDetails } from '../types';
import { CheckCircle2, ArrowRight, ArrowLeft, AlertCircle, Loader2, Truck, CreditCard, ShieldCheck } from 'lucide-react';
import { formatPrice, normalizePhoneNumber, formatOrderAmount } from '../utils/format';
import { createOrder, OrderPrivacyChangedError, OrderTotalChangedError, type OrderTotals } from '../lib/orders';
import { getPromoDiscount, validatePromoCode, type PromoDiscount, type PromoValidationResult } from '../lib/promoCodes';
import type { PrivacyPolicy } from '../lib/privacyPolicy';
import { PrivacyConsent } from '../components/PrivacyConsent';
import { TurnstileCheck } from '../components/TurnstileCheck';
import { shopAddress } from '../data/storeContacts';

const SHOWROOM_CITY = 'Худжанд';

interface CheckoutPageProps {
  cartItems: CartItem[];
  onClearCart: () => void;
  onNavigateHome: () => void;
  onNavigateToCatalog: () => void;
  promoCode: string;
  promoDiscount: PromoDiscount | null;
  promoNeedsPhone: boolean;
  privacyPolicy: PrivacyPolicy | null | undefined;
  onPrivacyPolicyChanged: () => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  cartItems,
  onClearCart,
  onNavigateHome,
  onNavigateToCatalog,
  promoCode,
  promoDiscount,
  promoNeedsPhone,
  privacyPolicy,
  onPrivacyPolicyChanged,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [step1Error, setStep1Error] = useState('');
  const [orderComplete, setOrderComplete] = useState(false);
  const [orderId, setOrderId] = useState('');
  const [confirmedTotal, setConfirmedTotal] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [acceptedPolicyVersion, setAcceptedPolicyVersion] = useState<string | null>(null);
  const [personalPromo, setPersonalPromo] = useState<{ key: string; result: PromoValidationResult }>();
  const [submitError, setSubmitError] = useState('');
  const [revisedQuote, setRevisedQuote] = useState<{ key: string; totals: OrderTotals }>();
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);

  const [formData, setFormData] = useState<OrderDetails>({
    fullName: '',
    phone: '',
    email: '',
    city: '',
    deliveryMethod: 'courier',
    address: '',
    paymentMethod: 'card',
    comment: '',
  });

  const checkoutPhone = normalizePhoneNumber(formData.phone) || formData.phone.trim();
  const personalPromoKey = JSON.stringify([promoCode, checkoutPhone]);

  const canAcceptPrivacy = privacyPolicy !== undefined
    && privacyPolicy !== null
    && acceptedPolicyVersion === privacyPolicy.version;
  const shouldVerifyPersonalPromo = promoNeedsPhone && step === 3 && canAcceptPrivacy
    && checkoutPhone.replace(/\D/g, '').length >= 7;

  useEffect(() => {
    if (!shouldVerifyPersonalPromo) return;
    let cancelled = false;
    validatePromoCode(promoCode, checkoutPhone).then((result) => {
      if (!cancelled) setPersonalPromo({ key: personalPromoKey, result });
    });
    return () => { cancelled = true; };
  }, [shouldVerifyPersonalPromo, promoCode, checkoutPhone, personalPromoKey]);

  const personalResult = personalPromo?.key === personalPromoKey ? personalPromo.result : undefined;
  const personalDiscount = personalResult?.status === 'valid' ? personalResult.discount : null;
  const waitingForPromo = shouldVerifyPersonalPromo && !personalResult;

  const quoteKey = JSON.stringify([
    formData.deliveryMethod, promoCode, promoNeedsPhone ? checkoutPhone : null,
    cartItems.map((item) => [item.id, item.selectedColor.hex, item.quantity]),
  ]);
  const quote = revisedQuote?.key === quoteKey ? revisedQuote.totals : undefined;
  const previewSubtotal = Math.round(cartItems.reduce(
    (sum, item) => sum + item.product.price * item.quantity, 0,
  ) * 100) / 100;
  const previewDiscount = getPromoDiscount(previewSubtotal, promoNeedsPhone ? personalDiscount : promoDiscount);
  const previewNet = Math.round((previewSubtotal - previewDiscount) * 100) / 100;
  const previewDelivery = formData.deliveryMethod === 'showroom' || previewNet >= 5000 ? 0 : 390;
  const subtotal = quote?.subtotal ?? previewSubtotal;
  const discountAmount = quote?.discountAmount ?? previewDiscount;
  const deliveryFee = quote?.deliveryAmount ?? previewDelivery;
  const grandTotal = quote?.totalAmount ?? Math.round((previewNet + previewDelivery) * 100) / 100;

  const validateContacts = (): string => {
    const emailValid = /\S+@\S+\.\S+/.test(formData.email.trim());
    const phoneDigits = normalizePhoneNumber(formData.phone).replace(/\D/g, '');
    if (!formData.fullName.trim()) return 'Укажите имя и фамилию получателя';
    if (!formData.phone.trim() || phoneDigits.length < 7) return 'Укажите корректный номер телефона (не менее 7 цифр)';
    if (!emailValid) return 'Укажите корректный email для отправки чека';
    return '';
  };

  const validateDelivery = (): string => {
    if (formData.deliveryMethod === 'showroom') return '';
    if (!formData.city.trim()) return 'Укажите город или населённый пункт доставки';
    if (formData.deliveryMethod === 'courier' && !formData.address.trim()) return 'Укажите адрес доставки';
    return '';
  };

  const goToStep = (target: 1 | 2 | 3) => {
    if (submitting) return;
    if (target === 1) {
      setStep(1);
      return;
    }
    const contactMessage = validateContacts();
    if (contactMessage) {
      setStep(1);
      setStep1Error(contactMessage);
      return;
    }
    setStep1Error('');
    if (target === 2) {
      setStep(2);
      return;
    }
    const deliveryMessage = validateDelivery();
    if (deliveryMessage) {
      setStep(2);
      setSubmitError(deliveryMessage);
      return;
    }
    setSubmitError('');
    setStep(3);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || step !== 3 || orderComplete || waitingForPromo || !canAcceptPrivacy || !turnstileToken) return;

    setSubmitError('');
    setSubmitting(true);

    try {
      const result = await createOrder(cartItems, {
        ...formData,
        phone: checkoutPhone,
        city: formData.deliveryMethod === 'showroom' ? SHOWROOM_CITY : formData.city.trim(),
        address: formData.deliveryMethod === 'showroom' ? '' : formData.address.trim(),
        promoCode: promoCode || undefined,
      }, grandTotal, privacyPolicy ? acceptedPolicyVersion : null, turnstileToken);

      setOrderId(result.orderId);
      setConfirmedTotal(result.totals.totalAmount);
      setOrderComplete(true);
      onClearCart();
    } catch (error) {
      if (error instanceof OrderTotalChangedError) {
        setRevisedQuote({ key: quoteKey, totals: error.totals });
        return;
      }
      if (error instanceof OrderPrivacyChangedError) {
        setAcceptedPolicyVersion(null);
        onPrivacyPolicyChanged();
      }
      console.error('Failed to create order:', error);
      const message =
        error instanceof Error
          ? error.message
          : (error as { message?: string; details?: string })?.message ||
            (error as { details?: string })?.details ||
            'Не удалось оформить заказ. Проверьте соединение с интернетом и попробуйте ещё раз, либо свяжитесь с нами по телефону.';
      setSubmitError(message);
    } finally {
      setTurnstileToken('');
      setTurnstileResetSignal((current) => current + 1);
      setSubmitting(false);
    }
  };

  if (orderComplete) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12 sm:py-16 text-center space-y-6 animate-fade-in pb-safe">
        <div className="w-20 h-20 rounded-full bg-[#F8EBE8] text-[#E2A69B] flex items-center justify-center mx-auto shadow-md">
          <CheckCircle2 className="w-12 h-12" />
        </div>
        <div className="space-y-2">
          <span
            className="text-xs font-bold text-[#E2A69B] uppercase tracking-wider"
            title={orderId}
          >
            Заказ № {orderId.slice(0, 8)}
          </span>
          <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#4A3A0B]">Спасибо за ваш заказ!</h1>
          <p className="text-xs sm:text-sm text-[#7A695D] max-w-md mx-auto leading-relaxed">
            Наш менеджер свяжется с вами по номеру {formData.phone} для согласования деталей получения и оплаты.
          </p>
        </div>

        {/* Order Receipt Box */}
        <div className="p-5 sm:p-6 bg-white rounded-3xl border border-[#E8E0D5] text-left text-xs space-y-3 shadow-sm">
          <h3 className="font-bold text-[#33261D] border-b border-[#E8E0D5] pb-2.5">Детали заказа</h3>
          <div className="flex justify-between text-[#7A695D]">
            <span>Получатель:</span>
            <span className="font-semibold text-[#33261D]">{formData.fullName}</span>
          </div>
          <div className="flex justify-between text-[#7A695D]">
            <span>{formData.deliveryMethod === 'showroom' ? 'Самовывоз:' : 'Место доставки:'}</span>
            <span className="font-semibold text-[#33261D]">
              {formData.deliveryMethod === 'showroom'
                ? shopAddress
                : [formData.city.trim(), formData.address.trim() || 'Пункт выдачи'].join(', ')}
            </span>
          </div>
          <div className="flex justify-between text-[#7A695D]">
            <span>Способ оплаты:</span>
            <span className="font-semibold text-[#33261D]">
              {formData.paymentMethod === 'card' ? 'Банковская карта / перевод при получении' : 'Наличными при получении'}
            </span>
          </div>
          <div className="flex justify-between text-sm font-bold text-[#4A3A0B] pt-2.5 border-t border-[#E8E0D5]">
            <span>К оплате при получении:</span>
            <span>{formatOrderAmount(confirmedTotal)} сомони</span>
          </div>
        </div>

        <button
          onClick={onNavigateHome}
          className="min-h-[48px] px-8 py-3.5 bg-[#E2A69B] hover:bg-[#C88B80] active:scale-[0.99] text-white text-xs font-bold uppercase tracking-wider rounded-2xl shadow-md transition-all cursor-pointer"
        >
          Вернуться на главную
        </button>
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-4 pb-safe">
        <h2 className="text-xl font-bold text-[#33261D]">Корзина пуста</h2>
        <p className="text-xs text-[#7A695D]">Добавьте товары в корзину, чтобы перейти к оформлению заказа</p>
        <button
          onClick={onNavigateToCatalog}
          className="min-h-[44px] px-6 py-3 bg-[#A14D46] text-white text-xs font-bold rounded-xl cursor-pointer"
        >
          В каталог
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8 pb-safe">
      <div>
        <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#4A3A0B]">Оформление заказа</h1>
        <p className="text-xs text-[#7A695D] mt-1">Заполните контактные данные для доставки заказа</p>
      </div>

      {/* Stepper Header */}
      <div className="flex items-center justify-between max-w-xl mx-auto bg-white p-2.5 sm:p-3.5 rounded-2xl border border-[#E8E0D5] shadow-xs">
        <button
          type="button"
          disabled={submitting}
          onClick={() => goToStep(1)}
          className={`flex items-center gap-1.5 sm:gap-2 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
            step >= 1 ? 'text-[#A14D46]' : 'text-gray-400'
          }`}
        >
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step >= 1 ? 'bg-[#F8EBE8] text-[#A14D46]' : 'bg-gray-100 text-gray-400'}`}>
            1
          </span>
          <span className="hidden sm:inline">Контакты</span>
        </button>
        <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-300 shrink-0" />
        <button
          type="button"
          disabled={submitting}
          onClick={() => goToStep(2)}
          className={`flex items-center gap-1.5 sm:gap-2 text-xs font-bold transition-colors disabled:opacity-50 ${
            step >= 2 ? 'text-[#A14D46]' : 'text-gray-400'
          }`}
        >
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step >= 2 ? 'bg-[#F8EBE8] text-[#A14D46]' : 'bg-gray-100 text-gray-400'}`}>
            2
          </span>
          <span className="hidden sm:inline">Доставка</span>
        </button>
        <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-300 shrink-0" />
        <button
          type="button"
          disabled={submitting}
          onClick={() => goToStep(3)}
          className={`flex items-center gap-1.5 sm:gap-2 text-xs font-bold transition-colors disabled:opacity-50 ${
            step >= 3 ? 'text-[#A14D46]' : 'text-gray-400'
          }`}
        >
          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step >= 3 ? 'bg-[#F8EBE8] text-[#A14D46]' : 'bg-gray-100 text-gray-400'}`}>
            3
          </span>
          <span className="hidden sm:inline">Оплата</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 sm:gap-8 items-start">
        {/* Form Column */}
        <div className="lg:col-span-2 bg-white p-5 sm:p-8 rounded-3xl border border-[#E8E0D5] shadow-sm">
          <form onSubmit={handleSubmitOrder} className="space-y-6">
            {submitError && (
              <div role="alert" className="w-full flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 animate-fade-in">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p className="text-[11px] font-medium leading-relaxed">{submitError}</p>
              </div>
            )}
            {/* STEP 1: Contacts */}
            {step === 1 && (
              <div className="space-y-4 animate-fade-in">
                <h3 className="text-base font-bold text-[#33261D] border-b border-[#E8E0D5] pb-3">
                  1. Данные получателя
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="checkout-full-name" className="block text-xs font-semibold text-[#33261D] mb-1.5">Имя и Фамилия *</label>
                    <input
                      id="checkout-full-name"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder="Анна Рахимова"
                      value={formData.fullName}
                      onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                      className="w-full p-3 min-h-[46px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl text-base sm:text-xs text-[#33261D] focus:outline-none focus:border-[#E2A69B]"
                    />
                  </div>

                  <div>
                    <label htmlFor="checkout-phone" className="block text-xs font-semibold text-[#33261D] mb-1.5">Телефон *</label>
                    <input
                      id="checkout-phone"
                      type="tel"
                      required
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="+992 (99) 000-00-00"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full p-3 min-h-[46px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl text-base sm:text-xs text-[#33261D] focus:outline-none focus:border-[#E2A69B]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="checkout-email" className="block text-xs font-semibold text-[#33261D] mb-1.5">Email для чека *</label>
                  <input
                    id="checkout-email"
                    type="email"
                    required
                    inputMode="email"
                    autoComplete="email"
                    placeholder="anna@example.com"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    className="w-full p-3 min-h-[46px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl text-base sm:text-xs text-[#33261D] focus:outline-none focus:border-[#E2A69B]"
                  />
                </div>

                <div className="pt-4 flex flex-col items-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const message = validateContacts();
                      if (message) {
                        setStep1Error(message);
                      } else {
                        setStep1Error('');
                        setSubmitError('');
                        setStep(2);
                      }
                    }}
                    className="w-full sm:w-auto min-h-[46px] px-7 py-3 bg-[#E2A69B] text-white text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-[#C88B80] active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
                  >
                    <span>Далее к доставке</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  {step1Error && (
                    <div className="flex items-center gap-1.5 text-[11px] text-red-500 font-medium text-right animate-fade-in">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{step1Error}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 2: Delivery */}
            {step === 2 && (
              <div className="space-y-4 animate-fade-in">
                <h3 className="text-base font-bold text-[#33261D] border-b border-[#E8E0D5] pb-3">
                  2. Способ доставки
                </h3>

                <div className="space-y-3">
                  {([
                    { id: 'pickup', title: 'Доставка по всему Таджикистану (пункт выдачи)', fee: 'от 390 сомони (Бесплатно от 5 000 сомони)' },
                    { id: 'courier', title: 'Курьерская доставка до двери', fee: 'от 390 сомони (Бесплатно от 5 000 сомони)' },
                    { id: 'showroom', title: `Самовывоз из магазина — только ${SHOWROOM_CITY}`, fee: 'Бесплатно' },
                  ] as const).map((method) => (
                    <label
                      key={method.id}
                      className={`flex items-center justify-between p-3.5 sm:p-4 rounded-2xl border cursor-pointer transition-all ${
                        formData.deliveryMethod === method.id
                          ? 'border-[#E2A69B] bg-[#F8EBE8] text-[#4A3A0B] ring-1 ring-[#E2A69B]'
                          : 'border-[#E8E0D5] bg-[#FAF6F0] text-[#33261D] hover:border-[#E2A69B]/50'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="deliveryMethod"
                          checked={formData.deliveryMethod === method.id}
                          onChange={() => setFormData({ ...formData, deliveryMethod: method.id })}
                          className="w-4 h-4 accent-[#E2A69B] cursor-pointer"
                        />
                        <div>
                          <h4 className="text-xs font-bold leading-snug">{method.title}</h4>
                          <span className="text-[11px] text-[#7A695D]">{method.fee}</span>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>

                {formData.deliveryMethod === 'showroom' ? (
                  <p className="text-xs text-[#7A695D]">{shopAddress}. Номер дома и время уточнит менеджер.</p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-[#33261D]">
                      Город или населённый пункт
                      <input
                        type="text"
                        autoComplete="address-level2"
                        placeholder="Например, Истаравшан"
                        value={formData.city}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        className="mt-1.5 w-full p-3 min-h-[46px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl text-base sm:text-xs focus:outline-none focus:border-[#E2A69B]"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-[#33261D]">
                      {formData.deliveryMethod === 'courier' ? 'Адрес доставки' : 'Пункт выдачи (необязательно)'}
                      <input
                        type="text"
                        autoComplete={formData.deliveryMethod === 'courier' ? 'street-address' : undefined}
                        placeholder={formData.deliveryMethod === 'courier' ? 'Улица, дом, квартира' : 'Укажите, если уже выбрали'}
                        value={formData.address}
                        onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                        className="mt-1.5 w-full p-3 min-h-[46px] bg-[#FAF6F0] border border-[#E8E0D5] rounded-xl text-base sm:text-xs focus:outline-none focus:border-[#E2A69B]"
                      />
                    </label>
                  </div>
                )}

                <div className="pt-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="min-h-[48px] px-5 py-2.5 border border-[#E8E0D5] text-xs font-bold text-[#7A695D] rounded-2xl hover:bg-[#FAF6F0] hover:text-[#33261D] transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Назад</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const message = validateDelivery();
                      if (message) setSubmitError(message);
                      else { setSubmitError(''); setStep(3); }
                    }}
                    disabled={Boolean(validateDelivery())}
                    className="min-h-[48px] px-6 py-2.5 bg-[#E2A69B] text-white text-xs font-bold uppercase tracking-wider rounded-2xl hover:bg-[#C88B80] active:scale-[0.98] transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <span>Далее к оплате</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: Payment */}
            {step === 3 && (
              <div className="space-y-4 animate-fade-in">
                <h3 className="text-base font-bold text-[#33261D] border-b border-[#E8E0D5] pb-3">
                  3. Способ оплаты
                </h3>

                <div className="space-y-3">
                  {[
                    { id: 'card', title: 'Банковская карта или перевод (Корти Милли, Visa, перевод при согласовании)' },
                    { id: 'cash', title: 'Наличными при получении (курьеру или в шоуруме)' },
                  ].map((pay) => (
                    <label
                      key={pay.id}
                      className={`flex items-center p-3.5 sm:p-4 rounded-2xl border cursor-pointer gap-3 transition-all ${
                        formData.paymentMethod === pay.id
                          ? 'border-[#E2A69B] bg-[#F8EBE8] text-[#4A3A0B] ring-1 ring-[#E2A69B]'
                          : 'border-[#E8E0D5] bg-[#FAF6F0] text-[#33261D] hover:border-[#E2A69B]/50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={formData.paymentMethod === pay.id}
                        onChange={() => setFormData({ ...formData, paymentMethod: pay.id as any })}
                        className="w-4 h-4 accent-[#E2A69B] cursor-pointer"
                      />
                      <span className="text-xs font-bold">{pay.title}</span>
                    </label>
                  ))}
                </div>

                <div className="pt-4 flex flex-col gap-3">
                  {privacyPolicy === undefined && <p role="alert" className="text-xs text-red-700">Не удалось загрузить действующую политику. Обновите страницу перед оформлением заказа.</p>}
                  {privacyPolicy === null && <p role="alert" className="text-xs text-red-700">Оформление заказов через сайт пока недоступно. За помощью обратитесь в магазин.</p>}
                  {privacyPolicy && (
                    <PrivacyConsent policy={privacyPolicy} acceptedVersion={acceptedPolicyVersion}
                      onChange={setAcceptedPolicyVersion} disabled={submitting} />
                  )}
                  {waitingForPromo && <p role="status" className="text-xs">Проверяем индивидуальный промокод…</p>}
                  {personalResult && personalResult.status !== 'valid' && (
                    <p role="status" className="text-xs">{personalResult.message}</p>
                  )}
                  <TurnstileCheck onToken={setTurnstileToken} resetSignal={turnstileResetSignal} />

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      disabled={submitting}
                      className="min-h-[48px] px-5 py-2.5 border border-[#E8E0D5] text-xs font-bold text-[#7A695D] rounded-2xl hover:bg-[#FAF6F0] hover:text-[#33261D] transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center gap-1.5"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Назад</span>
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || waitingForPromo || !canAcceptPrivacy || !turnstileToken}
                      className="flex-1 min-h-[48px] py-3.5 px-6 bg-[#4A3A0B] hover:bg-[#2C2008] active:scale-[0.98] text-white text-xs font-bold uppercase tracking-wider rounded-2xl shadow-md hover:shadow-lg transition-all disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {submitting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Оформляем заказ...</span>
                        </>
                      ) : (
                        <span>{quote ? 'Подтвердить' : 'Оформить заказ на'} {formatOrderAmount(grandTotal)} сомони</span>
                      )}
                    </button>
                  </div>
                  {quote && (
                    <p role="status" className="text-xs font-medium text-[#7A695D]">
                      Сумма заказа изменилась. Подтвердите новый итог {formatOrderAmount(quote.totalAmount)} сомони.
                    </p>
                  )}

                </div>
              </div>
            )}
          </form>
        </div>

        {/* Summary Sidebar */}
        <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#E8E0D5] shadow-sm space-y-4 lg:sticky lg:top-24">
          <h3 className="text-sm font-bold text-[#33261D] border-b border-[#E8E0D5] pb-3 flex items-center justify-between">
            <span>Ваш заказ</span>
            <span className="text-xs font-semibold text-[#E2A69B]">{cartItems.length} товаров</span>
          </h3>

          <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
            {cartItems.map((item) => (
              <div key={item.id} className="flex gap-3 text-xs">
                <img
                  src={imagesForColor(item.product, item.selectedColor)[0] ?? "/logo-bear.png"}
                  {...imageAttributes(imagesForColor(item.product, item.selectedColor)[0])}
                  sizes="64px"
                  alt={item.product.name}
                  className="w-12 h-12 object-cover rounded-lg border border-[#E8E0D5] shrink-0"
                  loading="lazy"
                  decoding="async"
                />
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-[#33261D] truncate">{item.product.name}</h4>
                  <div className="text-[10px] text-[#7A695D]">
                    {item.selectedColor.name} | {item.selectedSize} | {item.quantity} шт.
                  </div>
                  <div className="font-extrabold text-[#4A3A0B] mt-0.5">
                    {formatPrice((item.product.price * item.quantity))} сомони
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-[#E8E0D5] space-y-2 text-xs text-[#7A695D]">
            <div className="flex justify-between">
              <span>Товары:</span>
              <span className="font-bold text-[#33261D]">{formatOrderAmount(subtotal)} сомони</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-600 font-medium">
                <span>Скидка ({promoCode}):</span>
                <span>-{formatOrderAmount(discountAmount)} сомони</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Доставка:</span>
              <span>{deliveryFee === 0 ? 'Бесплатно' : `${formatPrice(deliveryFee)} сомони`}</span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-[#4A3A0B] pt-2 border-t border-[#E8E0D5]">
              <span>Итого:</span>
              <span>{formatOrderAmount(grandTotal)} сомони</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
