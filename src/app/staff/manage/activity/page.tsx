import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { smallButton, StaffPage } from '@/components/staff';
import { loadLog, requireSuperadmin } from '@/lib/manage';
import { logKinds, logText, type LogKind } from '@/lib/manage-text';
import { readSearch, when } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Activity log' };

export default async function Activity({ searchParams }: PageProps<'/staff/manage/activity'>) {
  const params = await searchParams;
  await requireSuperadmin('/staff/manage/activity');
  const { date, page } = readSearch(params);
  const kind = typeof params.kind === 'string' && Object.hasOwn(logKinds, params.kind) ? params.kind as LogKind : '';
  const { rows, more } = await loadLog(kind, date, page);
  const go = (to: number) => `/staff/manage/activity?${new URLSearchParams({ ...(kind && { kind }), ...(date && { date }), page: String(to) })}`;
  const filtered = !!(kind || date);
  return (
    <StaffPage title="Activity log" tab="Manage" back={{ href: '/staff/manage', label: 'Back to Manage' }}>
      <Form key={`${kind}${date}`} action="/staff/manage/activity" className="glass grid grid-cols-2 gap-3 rounded-[28px] p-4">
        <label className="min-w-0 text-sm text-soft">About
          <select name="kind" defaultValue={kind} className="field mt-1">
            <option value="">Everything</option>
            {Object.entries(logKinds).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
          </select></label>
        <label className="min-w-0 text-sm text-soft">Day<input type="date" name="date" defaultValue={date} className="field mt-1" /></label>
        <button type="submit" className={`pill ${filtered ? '' : 'col-span-2'}`}>Show</button>
        {filtered && <Link href="/staff/manage/activity" className={smallButton}>Clear</Link>}
      </Form>
      <p className="px-2 text-soft">Newest first. Nobody can change or delete this log.</p>
      {rows.length === 0 ? <p role="status" className="px-2 text-lg">Nothing found.</p> : (
        <ol className="glass divide-y divide-line rounded-[28px] px-5 py-1">
          {rows.map((row) => {
            const { title, lines } = logText(row);
            return (
              <li key={row.id} className="py-3">
                <strong>{title}</strong>
                {row.about && (row.about.href
                  ? <Link href={row.about.href} prefetch={false} className="flex min-h-11 items-center break-words underline underline-offset-4">{row.about.text}</Link>
                  : <span className="block break-words">{row.about.text}</span>)}
                {lines.map((line) => <span key={line} className="block break-words">{line}</span>)}
                <span className="block text-[15px] text-soft">{when(row.happened_at)}, {row.who}</span>
              </li>
            );
          })}
        </ol>
      )}
      {(more || page > 1) && (
        <nav aria-label="Pages" className="flex gap-3">
          {page > 1 && <Link href={go(page - 1)} className={smallButton}>Newer</Link>}
          {more && <Link href={go(page + 1)} className={smallButton}>Older</Link>}
        </nav>
      )}
    </StaffPage>
  );
}
