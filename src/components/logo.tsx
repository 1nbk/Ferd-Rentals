import Image from 'next/image';
import Link from 'next/link';

/** The owner's FR mark with the name beside it. */
export function Logo({ small = false }: { small?: boolean }) {
  return (
    <Link href="/" className={`flex min-h-11 items-center gap-2.5 font-semibold tracking-[-0.02em] ${small ? 'text-xl' : 'text-[23px]'}`}>
      <Image src="/images/logo-mark.svg" alt="" width={815} height={700} unoptimized loading="eager" className={`w-auto ${small ? 'h-8' : 'h-9'}`} />
      FerdsRental
    </Link>
  );
}
