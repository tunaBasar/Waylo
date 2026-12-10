import type { RatingChip } from '@/lib/hotel-detail';

/** "4,6 Harika · 642 yorum" chip on the 5-point review scale (PHOTO-LED-DESIGN-CONTRACT 5.1). Renders nothing without reviews. */
export function RatingChipView({ rating, className = '' }: { rating: RatingChip | null; className?: string }) {
  if (!rating) return null;
  return (
    <span role="img" aria-label={rating.label} data-testid="rating-chip"
      className={`inline-flex items-center gap-1 rounded-lg bg-surface-container-lowest px-2.5 py-1 text-sm text-on-surface shadow-sm ${className}`}>
      <span aria-hidden="true" className="material-symbols-outlined text-[16px] text-warning" style={{ fontVariationSettings: "'FILL' 1" }}>star</span>
      <span aria-hidden="true" className="num font-semibold">{rating.score}</span>
      <span aria-hidden="true" className="text-on-surface-variant">{`${rating.word ? `${rating.word} · ` : '· '}${rating.count}`}</span>
    </span>
  );
}
