import { AIRLINE_CANCEL_TEXT } from '@/lib/cancellation';
import { baggageText, changeText, isDuffelOffer, refundText, stopsText, testBadgeText, totalDurationText } from '@/lib/flight-duffel';
import type { FlightOffer } from '@/lib/flight';
import { durationText, travelMinutes } from '@/lib/travel-time';
import { useState } from 'react';
import { airlineCodeOf } from '@/lib/airline-code';
import { useT } from '@/lib/i18n-context';
import { trT, type TFn } from '@/lib/i18n';

/** Text under the route line: INTERNAL keeps "duration · Aktarmasız", DUFFEL shows total duration and the stops. */
export function offerMiddleText(o: FlightOffer, t: TFn = trT): string {
  if (!isDuffelOffer(o)) return t('{duration} · Aktarmasız', { duration: durationText(travelMinutes(o.departureTime, o.arrivalTime), t) });
  return [totalDurationText(o, t), stopsText(o.segments, t)].filter(Boolean).join(' · ');
}

/** Persona i6: a logo that cannot load leaves no broken picture; the airline code stands there instead (or nothing). */
function AirlineLogo({ url, code }: { url: string; code: string | null }) {
  const [failed, setFailed] = useState(false);
  if (failed) return code ? <span className="rounded bg-surface-container px-1.5 text-xs font-bold text-on-surface-variant" data-testid="airline-code">{code}</span> : null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" width={24} height={24} className="h-6 w-6 object-contain" onError={() => setFailed(true)} data-testid="airline-logo" />;
}

/** Airline logo and the test badge of a DUFFEL offer card (the airline name is in the card title). Nothing for INTERNAL offers. */
export function DuffelCardHead({ o }: { o: FlightOffer }) {
  const { t } = useT();
  const badge = testBadgeText(o, t);
  if (!isDuffelOffer(o) || (!o.airlineLogoUrl && !badge)) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" data-testid="duffel-head">
      {o.airlineLogoUrl && <AirlineLogo url={o.airlineLogoUrl} code={airlineCodeOf(o)} />}
      {badge && <span className="rounded-full bg-tertiary-container px-2 py-0.5 text-xs font-semibold text-on-tertiary-container" data-testid={o.testMode ? 'test-mode-badge' : 'test-airline-badge'}>{badge}</span>}
    </div>
  );
}

/** Baggage, refund and change conditions of a DUFFEL offer card, plus the airline rules line. */
/** `rule` is ignored since 31.12 (kept so old callers compile): a DUFFEL flight shows the airline sentence only. */
export function DuffelCardRules({ o }: { o: FlightOffer; rule?: string | null }) {
  const { t } = useT();
  if (!isDuffelOffer(o)) return null;
  const lines = [baggageText(o.baggage, t), refundText(o.refund, t), changeText(o.change, t)].filter((x): x is string => !!x);
  return (
    <div className="mt-3 space-y-0.5 text-xs text-on-surface-variant" data-testid="duffel-rules">
      {lines.map(l => <p key={l}>{l}</p>)}
      {/* the platform's own rule never applies to a DUFFEL flight (DUFFEL-ADAPTER 3.5): one airline sentence everywhere */}
      <p data-testid="flight-cancel-rule">{t(AIRLINE_CANCEL_TEXT)}</p>
    </div>
  );
}
