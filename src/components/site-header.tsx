import Link from 'next/link';
import { BackIcon } from './icons';
import { Logo } from './logo';
import { PhoneMenu } from './phone-menu';

function Links() {
  return (
    <>
      <Link href="/cars" className="flex min-h-11 min-w-11 items-center text-[17px] font-medium">Cars</Link>
      <Link href="/bookings" prefetch={false} className="flex min-h-11 items-center text-[17px] font-medium">My bookings</Link>
      <Link href="/account" prefetch={false} className="flex min-h-11 items-center text-[17px] font-medium">Account</Link>
    </>
  );
}

/** The logo at the top left of every page, with a menu on phones and the links on larger screens. */
export function SiteHeader() {
  const name = <Logo />;
  return (
    <header className="relative z-10">
      <div className="flex items-center justify-between pl-2 pr-1 md:hidden">{name}<PhoneMenu><Links /></PhoneMenu></div>
      <nav aria-label="Main" className="glass-float hidden items-center justify-between rounded-[36px] py-2 pl-7 pr-8 md:flex">
        {name}<div className="flex gap-8"><Links /></div>
      </nav>
    </header>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return <Link href={href} aria-label={label} className="round-button glass"><BackIcon /></Link>;
}

/** The space around every page except the home picture. */
export function Page({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1440px] px-3 pt-4 md:px-[5vw] md:pt-6">
      <SiteHeader />
      <div className="pt-4 md:pt-8">{children}</div>
    </div>
  );
}
