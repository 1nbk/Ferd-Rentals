import Link from 'next/link';
import { Page } from '@/components/site-header';

export default function NotFound() {
  return (
    <Page>
      <div className="px-2 pt-20 md:px-0">
        <h1 className="title text-[44px]">We can&apos;t find that page</h1>
        <p className="mt-4 text-lg">The car may no longer be listed.</p>
        <Link href="/cars" className="pill mt-6">See our cars</Link>
      </div>
    </Page>
  );
}
