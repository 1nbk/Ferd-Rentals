import Form from 'next/form';
import { clock, ghanaDate, halfHours, type Settings, type TripFields } from '@/lib/trip';
import { TripDates } from './trip-dates';

function TimeField({ name, label, value, times: offered, exact }: { name: string; label: string; value: string; times: string[]; exact: boolean }) {
  // A saved time such as 10:15 must not turn into 10:00 when staff open the form.
  const times = exact && !offered.includes(value) ? [...offered, value].sort() : offered;
  // A time that isn't offered becomes the nearest one that is.
  const nearest = times.includes(value) ? value : times.findLast((time) => time <= value) ?? times[0];
  return (
    <select name={name} aria-label={label} defaultValue={nearest} className="field">
      {times.map((time) => <option key={time} value={time}>{clock(time)}</option>)}
    </select>
  );
}

/** Values another form on the page already holds, so sending this one doesn't lose them. */
export function Keep({ values }: { values: Record<string, string | number> }) {
  return Object.entries(values).map(([name, value]) => (value ? <input key={name} type="hidden" name={name} value={value} /> : null));
}

/**
 * Choose pickup and return. The answers go into the page address, so links and Back work.
 * Without `button`, a button elsewhere sends it with form={id}.
 */
export function TripForm({ action, fields, settings, now, id, button, keep = {}, exact = false, className = '' }: {
  action: string; fields: TripFields; settings: Settings; now: number; id?: string; button?: string;
  keep?: Record<string, string | number>; exact?: boolean; className?: string;
}) {
  return (
    <Form id={id} action={action} className={className}>
      <Keep values={keep} />
      <div className="flex-1 px-2 pb-1 pt-1.5 lg:px-0">
        <TripDates key={`${fields.from}/${fields.to}`} from={fields.from} to={fields.to} earliest={exact && fields.from < ghanaDate(now) ? fields.from : ghanaDate(now)}
          fromTime={<TimeField name="from_time" label="Pickup time" value={fields.from_time} times={halfHours(settings.opens, settings.closes)} exact={exact} />}
          toTime={<TimeField name="to_time" label="Return time" value={fields.to_time} times={halfHours(settings.returnOpens, settings.returnCloses)} exact={exact} />} />
      </div>
      {button && <button type="submit" className="pill">{button}</button>}
    </Form>
  );
}
