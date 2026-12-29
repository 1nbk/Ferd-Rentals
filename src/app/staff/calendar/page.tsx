import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { blockDates, removeBlock } from '@/actions/staff-cars';
import { ActionForm, Field, Pick } from '@/components/form';
import { Panel } from '@/components/simple-page';
import { Fold, smallButton, StaffPage } from '@/components/staff';
import { Keep } from '@/components/trip-form';
import { daysFrom, touches } from '@/lib/rental';
import { loadCalendar, loadCarNames, requireStaff, type CalendarItem } from '@/lib/staff';
import { carNames, staffStatus, when } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Calendar' };

const LENGTH = 14;
const short = (day: string) => new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** A letter as well as a colour, for people who can't tell the colours apart. */
function letter(item: CalendarItem): 'S' | 'L' | 'P' | 'B' {
  if (item.kind === 'servicing') return 'S';
  return item.late ? 'L' : item.booking?.status === 'pending' ? 'P' : 'B';
}
const looks = { B: 'bg-button text-on-button', L: 'bg-problem text-on-button', S: 'border-2 border-dashed border-ink', P: 'border-2 border-ink' };
const meanings = { B: 'Booked', P: 'Needs a call', L: 'Late', S: 'Servicing' };

export default async function Calendar({ searchParams }: PageProps<'/staff/calendar'>) {
  const params = await searchParams;
  await requireStaff('/staff/calendar');
  const today = new Date().toISOString().slice(0, 10);
  const asked = typeof params.from === 'string' && /^20\d\d-\d\d-\d\d$/.test(params.from) && !Number.isNaN(Date.parse(params.from)) ? daysFrom(params.from, 1)[0] : today;
  const days = daysFrom(asked, LENGTH);
  const [items, all] = await Promise.all([loadCalendar(asked, daysFrom(asked, LENGTH + 1)[LENGTH]), loadCarNames()]);
  const names = carNames(all);
  const car = names.some(([id]) => id === params.car) ? String(params.car) : '';
  // Archived cars show only while something still holds them.
  const archived = new Set(all.filter((one) => one.archived_at).map((one) => one.id));
  const shown = names.filter(([id]) => (car ? id === car : !archived.has(id) || items.some((item) => item.car_id === id)));
  const link = (from: string) => `/staff/calendar?${new URLSearchParams({ from, ...(car && { car }) })}`;
  return (
    <StaffPage title="Calendar" tab="Calendar">
      <Form key={`${asked}${car}`} action="/staff/calendar" className="glass grid grid-cols-2 gap-3 rounded-[28px] p-4">
        <label className="min-w-0 text-sm text-soft">From<input type="date" name="from" defaultValue={asked} required className="field mt-1" /></label>
        <label className="min-w-0 text-sm text-soft">Car
          <select name="car" defaultValue={car} className="field mt-1">
            <option value="">All cars</option>
            {names.filter(([id]) => !archived.has(id)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select></label>
        <button type="submit" className="pill col-span-2">Show</button>
      </Form>
      <nav aria-label="Dates" className="flex gap-2.5">
        <Link href={link(new Date(Date.parse(asked) - LENGTH * 86_400_000).toISOString().slice(0, 10))} className={smallButton}>Earlier</Link>
        {asked !== today && <Link href={link(today)} className={smallButton}>Today</Link>}
        <Link href={link(daysFrom(asked, LENGTH + 1)[LENGTH])} className={smallButton}>Later</Link>
      </nav>
      <p className="px-2 text-lg font-semibold">{short(days[0])} to {short(days[LENGTH - 1])}</p>
      <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-1.5 px-2">
        {(Object.keys(meanings) as (keyof typeof meanings)[]).map((key) => (
          <li key={key} className="flex items-center gap-2"><span className={`flex size-6 items-center justify-center rounded-md text-[13px] font-semibold ${looks[key]}`}>{key}</span>{meanings[key]}</li>
        ))}
      </ul>
      {shown.map(([id, name]) => {
        const own = items.filter((item) => item.car_id === id);
        return (
          <section key={id} className="glass rounded-[28px] px-3 py-3.5">
            <h2 className="px-1 text-lg font-semibold">{name}</h2>
            {/* The list below says the same in words. */}
            <div aria-hidden="true" className="mt-2 grid grid-cols-14 gap-0.5 text-center">
              {days.map((day) => {
                const item = own.find((one) => one.late && touches(day, one.start, one.end)) ?? own.find((one) => touches(day, one.start, one.end));
                const mark = item && letter(item);
                return (
                  <span key={day} className="min-w-0">
                    <span className={`block text-xs ${day === today ? 'font-bold underline' : 'text-soft'}`}>{Number(day.slice(8))}</span>
                    <span className={`mt-0.5 flex h-7 items-center justify-center rounded-md text-xs font-semibold ${mark ? looks[mark] : 'bg-field/50'}`}>{mark}</span>
                  </span>
                );
              })}
            </div>
            {own.length === 0 ? <p className="mt-2 px-1 text-soft">Free on all these days.</p> : (
              <ul className="mt-2 divide-y divide-line px-1">
                {own.map((item) => (
                  <li key={item.id} className="py-2.5">
                    {item.booking ? (
                      <Link href={`/staff/bookings/${item.booking.id}`} prefetch={false} className="block min-h-11 rounded-lg">
                        <span className="font-semibold underline underline-offset-4">{item.booking.customer_name}</span>, {item.late ? 'late' : staffStatus[item.booking.status].toLowerCase()}
                        <span className="block text-soft">{when(item.booking.pickup_at)} to {when(item.booking.return_at)}</span>
                      </Link>
                    ) : (
                      <>
                        <strong>Servicing</strong>{item.note && <span className="break-words">: {item.note}</span>}
                        <span className="block text-soft">{when(item.start)} to {when(item.end)}</span>
                        <div className="mt-2"><Fold title="Make these dates free"><ActionForm action={removeBlock} button="Yes, remove the block" bar={false}><Keep values={{ reservation: item.id }} /></ActionForm></Fold></div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <Fold title="Block a car for servicing">
        <ActionForm key={`${car}${items.length}`} action={blockDates} button="Block these dates" bar={false} main>
          <Panel>
            <Pick name="car" label="Car" value={car} empty="Choose a car" options={names.filter(([id]) => !archived.has(id))} required />
            {([['from', 'From', '08:00'], ['to', 'Until', '18:00']] as const).map(([name, label, time]) => (
              <div key={name} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3">
                <Field name={name} label={label} type="date" required />
                <Field name={`${name}_time`} label={`${label}, time`} type="time" value={time} required />
              </div>
            ))}
            <Field name="note" label="Note (optional)" hint="Only staff see this." maxLength={300} />
          </Panel>
        </ActionForm>
      </Fold>
    </StaffPage>
  );
}
