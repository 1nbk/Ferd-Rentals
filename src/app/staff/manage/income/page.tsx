import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { Message } from '@/components/message';
import { Rows } from '@/components/simple-page';
import { Section, smallButton, StaffPage } from '@/components/staff';
import { loadReport, requireSuperadmin } from '@/lib/manage';
import { lastMonth, readPeriod } from '@/lib/manage-text';
import { formatMoney } from '@/lib/money';
import { dayText, methodText, staffStatus } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Income' };

export default async function Income({ searchParams }: PageProps<'/staff/manage/income'>) {
  await requireSuperadmin('/staff/manage/income');
  const today = new Date().toISOString().slice(0, 10);
  const period = readPeriod(await searchParams, today);
  const { report, problem } = await loadReport(period.from, period.to);
  const before = lastMonth(today);
  const label = 'min-w-0 text-sm text-soft';
  const back = (refunded: number) => refunded > 0 && <span className="block text-[15px] font-normal text-soft">after {formatMoney(refunded)} refunded</span>;
  return (
    <StaffPage title="Income" tab="Manage" back={{ href: '/staff/manage', label: 'Back to Manage' }}>
      <Form key={`${period.from}${period.to}`} action="/staff/manage/income" className="glass grid grid-cols-2 gap-3 rounded-[28px] p-4">
        <label className={label}>First day<input type="date" name="from" defaultValue={period.from} required className="field mt-1" /></label>
        <label className={label}>Last day<input type="date" name="to" defaultValue={period.to} required className="field mt-1" /></label>
        <button type="submit" className="pill col-span-2">Show</button>
      </Form>
      <nav aria-label="Months" className="flex gap-2.5">
        <Link href="/staff/manage/income" className={smallButton}>This month</Link>
        <Link href={`/staff/manage/income?from=${before.from}&to=${before.to}`} className={smallButton}>Last month</Link>
      </nav>
      {problem && <Message alert title={problem} />}
      {report && (
        <>
          <h2 className="px-2 pt-3 text-[21px] font-semibold tracking-[-0.02em]">{dayText(period.from)} to {dayText(period.to)}</h2>
          <Rows rows={[
            ['Money taken', formatMoney(report.received)],
            ['Refunded', <>{formatMoney(report.refunded)}{report.goodwill > 0 && <span className="block text-[15px] font-normal text-soft">{formatMoney(report.goodwill)} of it goodwill</span>}</>],
            ['Income', formatMoney(report.received - report.refunded)],
            ['Cars handed over', String(report.rentals)],
          ]} />
          <p className="px-2 text-soft">Counts money on the day it was recorded, or the day it was refunded. Voided entries are left out.</p>
          <Section title="By payment method" count={report.methods.length} empty="No money in these days.">
            <Rows rows={report.methods.map((one) => [methodText[one.method], <>{formatMoney(one.received - one.refunded)}{back(one.refunded)}</>])} />
          </Section>
          <Section title="By car" count={report.cars.length} empty="No rentals or money in these days.">
            <ul className="glass divide-y divide-line rounded-[28px] px-5 py-1">
              {report.cars.map((car) => (
                <li key={car.id} className="flex justify-between gap-4 py-3">
                  <span className="min-w-0 break-words">{car.make} {car.model}{car.number_plate && ` (${car.number_plate})`}
                    <span className="block text-[15px] text-soft">{car.rentals} handed over</span></span>
                  <span className="flex-none text-right font-semibold">{formatMoney(car.received - car.refunded)}{back(car.refunded)}</span>
                </li>
              ))}
            </ul>
          </Section>
          <Section title="Still to settle now" count={report.open.length} empty="Nothing. Everyone has paid, and nobody is owed money.">
            {report.open.map((one) => (
              <Link key={one.id} href={`/staff/bookings/${one.id}${one.due_back > 0 ? '/money' : ''}`} prefetch={false} className="glass block rounded-[28px] px-4 py-3.5">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="min-w-0 break-words text-lg font-semibold underline underline-offset-4">{one.customer_name}</span><span className="text-[15px] text-soft">{one.reference}</span></span>
                <span className="block text-soft">{staffStatus[one.status]}</span>
                {one.balance > 0 && <span className="block">The customer owes {formatMoney(one.balance)}</span>}
                {one.due_back > 0 && <span className="block">We owe the customer {formatMoney(one.due_back)}</span>}
              </Link>
            ))}
          </Section>
        </>
      )}
    </StaffPage>
  );
}
