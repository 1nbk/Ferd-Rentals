import { BackLink, Page } from './site-header';

/** One narrow column with a title. Used for accounts and bookings. */
export function SimplePage({ title, back, bar = false, children }: {
  title: string; back: { href: string; label: string }; bar?: boolean; children: React.ReactNode;
}) {
  return (
    <Page bar={bar}>
      <div className="mx-auto max-w-xl">
        <BackLink {...back} />
        <h1 className="title mb-5 mt-5 px-2 text-[40px]">{title}</h1>
        <div className="space-y-4">{children}</div>
      </div>
    </Page>
  );
}

export const Panel = ({ children }: { children: React.ReactNode }) => <div className="glass space-y-5 rounded-[32px] px-5 py-5">{children}</div>;

export function Rows({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="glass rounded-[32px] px-5 py-2">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 border-t border-line py-3 first:border-t-0">
          <dt className="flex-none text-soft">{label}</dt>
          <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function LoadingPage() {
  return <Page><p role="status" className="mx-auto max-w-xl px-2 pt-20 text-xl font-semibold motion-safe:animate-pulse">Loading</p></Page>;
}

export const textLink = 'inline-flex min-h-11 items-center underline underline-offset-4';
