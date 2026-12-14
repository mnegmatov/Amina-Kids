import { Star } from 'lucide-react';

interface ProductRatingProps {
  rating: number;
  count: number;
}

const format = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 2 });

export function ProductRating({ rating, count }: ProductRatingProps) {
  if (!count || rating < 1 || rating > 5) return null;
  const label = format.format(rating);
  return (
    <span className="inline-flex items-center gap-1 text-xs text-[#4A3A0B] tabular-nums">
      <Star aria-hidden="true" className="h-3.5 w-3.5 fill-[#E2A69B] text-[#A65A4E]" />
      <span className="sr-only">Рейтинг {label} из 5. Количество оценок: {count}.</span>
      <span aria-hidden="true" className="font-semibold">{label}</span>
      <span aria-hidden="true" className="text-[#7A695D]">({count})</span>
    </span>
  );
}
