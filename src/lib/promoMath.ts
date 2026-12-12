export interface PromoDiscount {
  percentage: number | null;
  fixedAmount: number | null;
  minimumSubtotal: number;
}

export function getPromoDiscount(subtotal: number, discount: PromoDiscount | null): number {
  const roundedSubtotal = Math.round(subtotal * 100) / 100;
  if (!discount || roundedSubtotal < discount.minimumSubtotal) return 0;
  const amount = discount.fixedAmount ?? Math.round(roundedSubtotal * (discount.percentage ?? 0) / 100);
  return Math.min(roundedSubtotal, amount);
}
