'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { MoreIcon } from './icons';

/** The less used staff pages, on phones. The browser closes it on Escape or a tap outside. */
export function MoreMenu({ links, here, className }: { links: (readonly [string, string])[]; here?: string; className: string }) {
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button type="button" popoverTarget="staff-more" aria-current={here ? 'true' : undefined} className={`${className} cursor-pointer`}><MoreIcon />More</button>
      <div ref={menu} id="staff-more" popover="auto" onClick={() => menu.current?.hidePopover()}
        className="inset-auto bottom-[calc(88px+env(safe-area-inset-bottom))] right-3 m-0 min-w-52 rounded-[28px] bg-page px-3 py-3 text-ink shadow-[var(--glass-edge)]">
        {links.map(([href, label]) => (
          <Link key={href} href={href} prefetch={false} aria-current={label === here ? 'page' : undefined}
            className="flex min-h-12 items-center rounded-[20px] px-4 text-[17px] font-semibold aria-[current=page]:bg-button aria-[current=page]:text-on-button">{label}</Link>
        ))}
      </div>
    </>
  );
}
