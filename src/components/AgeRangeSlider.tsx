import { useId, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { AGE_STOPS, FULL_AGE_RANGE, formatAge, type AgeRange } from '../lib/catalogOptions';

interface Props {
  label: string;
  value: AgeRange | null;
  onChange: (range: AgeRange | null) => void;
  resetLabel?: string;
}

const bounds = ['Минимальный возраст', 'Максимальный возраст'] as const;

export function AgeRangeSlider({ label, value, onChange, resetLabel = 'Сбросить возраст' }: Props) {
  const titleId = useId();
  const track = useRef<HTMLDivElement>(null);
  const handles = useRef<(HTMLButtonElement | null)[]>([]);
  const drag = useRef<{ pointerId: number; bound: number; offset: number } | null>(null);
  const [minimum, maximum] = value ?? FULL_AGE_RANGE;
  const stops = [...new Set([...AGE_STOPS, minimum, maximum])].sort((a, b) => a - b);
  const first = stops.indexOf(minimum);
  const last = stops.indexOf(maximum);
  const percent = (index: number) => index / (stops.length - 1) * 100;

  function move(bound: number, index: number) {
    const next = bound === 0
      ? Math.max(0, Math.min(last - 1, index))
      : Math.max(first + 1, Math.min(stops.length - 1, index));
    const range: AgeRange = bound === 0 ? [stops[next], maximum] : [minimum, stops[next]];
    if (range[0] !== minimum || range[1] !== maximum) onChange(range);
  }

  function indexAt(clientX: number) {
    const rect = track.current!.getBoundingClientRect();
    return (clientX - rect.left) / rect.width * (stops.length - 1);
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || !track.current) return;
    const position = indexAt(event.clientX);
    const minDistance = Math.abs(position - first);
    const maxDistance = Math.abs(position - last);
    const bound = minDistance === maxDistance && document.activeElement === handles.current[1]
      ? 1 : minDistance <= maxDistance ? 0 : 1;
    const thumb = handles.current[bound]?.contains(event.target as Node);
    drag.current = {
      pointerId: event.pointerId,
      bound,
      offset: thumb ? position - (bound === 0 ? first : last) : 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    handles.current[bound]?.focus({ preventScroll: true });
    if (!thumb) move(bound, Math.round(position));
  }

  function step(event: KeyboardEvent<HTMLButtonElement>, bound: number, index: number) {
    const next = {
      ArrowLeft: index - 1, ArrowDown: index - 1,
      ArrowRight: index + 1, ArrowUp: index + 1,
      Home: 0, End: stops.length - 1,
      PageDown: index - 3, PageUp: index + 3,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    move(bound, next);
  }

  return (
    <div role="group" aria-labelledby={titleId}>
      <div className="flex min-h-11 items-center justify-between gap-2">
        <span id={titleId} className="text-[11px] font-bold uppercase tracking-wider text-[#7A695D]">{label}</span>
        {value && (
          <button type="button" className="min-h-11 shrink-0 rounded px-1 text-[11px] font-semibold text-[#75564D] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-[#75564D]"
            onClick={() => onChange(null)}>
            {resetLabel}
          </button>
        )}
      </div>
      <div className="mt-1 flex justify-between gap-1 text-xs font-semibold tabular-nums text-[#4A3A0B]">
        <span>{formatAge(minimum)}</span>
        <span>{formatAge(maximum)}</span>
      </div>
      <div
        className="relative flex h-12 touch-pan-y select-none items-center px-[22px]"
        onPointerDown={start}
        onPointerMove={(event) => {
          const active = drag.current;
          if (active?.pointerId === event.pointerId) {
            move(active.bound, Math.round(indexAt(event.clientX) - active.offset));
          }
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      >
        <div ref={track} data-age-track className="relative h-1 w-full rounded-full bg-[#E8E0D5]">
          <div className="absolute h-full rounded-full bg-[#A86558]"
            style={{ left: `${percent(first)}%`, width: `${percent(last) - percent(first)}%` }} />
          {[first, last].map((index, bound) => (
            <button type="button" role="slider" key={bound} data-bound={bound}
              ref={(element) => { handles.current[bound] = element; }}
              aria-label={bounds[bound]}
              aria-valuemin={bound === 0 ? stops[0] : stops[first + 1]}
              aria-valuemax={bound === 0 ? stops[last - 1] : stops[stops.length - 1]}
              aria-valuenow={stops[index]}
              aria-valuetext={formatAge(stops[index])}
              onKeyDown={(event) => step(event, bound, index)}
              style={{ left: `${percent(index)}%` }}
              className="group absolute top-1/2 grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[#75564D] active:cursor-grabbing"
            >
              <span className="pointer-events-none h-5 w-5 rounded-full border-2 border-[#A86558] bg-[#FFFDF8] shadow-sm motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out group-active:scale-110" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
