'use client';

import { useRef } from 'react';

/** Moves the return date along when the pickup moves past it. Works without JavaScript too. */
export function TripDates({ from, to, earliest, fromTime, toTime }: {
  from: string; to: string; earliest: string; fromTime: React.ReactNode; toTime: React.ReactNode;
}) {
  const back = useRef<HTMLInputElement>(null);
  const keepOrder = (date: string) => {
    if (!date || !back.current) return;
    back.current.min = date;
    if (back.current.value <= date) {
      const next = new Date(`${date}T00:00:00Z`);
      next.setUTCDate(next.getUTCDate() + 2);
      back.current.value = next.toISOString().slice(0, 10);
    }
  };
  const side = 'min-w-0 flex-1 space-y-1.5';
  const pair = 'grid grid-cols-1 gap-1.5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]';
  return (
    <div className="flex">
      <div className={`${side} pr-2.5 lg:pr-5`}>
        <span aria-hidden="true" className="block text-sm">Pickup</span>
        <div className={pair}>
          <input type="date" name="from" aria-label="Pickup date" required min={earliest} defaultValue={from}
            onChange={(event) => keepOrder(event.target.value)} className="field" />
          {fromTime}
        </div>
      </div>
      <div className={`${side} border-l border-line pl-2.5 lg:pl-5`}>
        <span aria-hidden="true" className="block text-sm">Return</span>
        <div className={pair}>
          <input ref={back} type="date" name="to" aria-label="Return date" required min={earliest} defaultValue={to} className="field" />
          {toTime}
        </div>
      </div>
    </div>
  );
}
