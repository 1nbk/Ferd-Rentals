'use client';

import { useRef } from 'react';
import { MenuIcon } from './icons';

/** The browser's own popover closes it on Escape or a tap outside. Choosing a link closes it too. */
export function PhoneMenu({ children }: { children: React.ReactNode }) {
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button type="button" popoverTarget="menu" aria-label="Menu" className="round-button glass-float"><MenuIcon /></button>
      <div ref={menu} id="menu" popover="auto" onClick={() => menu.current?.hidePopover()}
        className="inset-auto right-4 top-[72px] m-0 min-w-52 rounded-[28px] bg-page px-6 py-3 text-ink shadow-[var(--glass-edge)]">
        {children}
      </div>
    </>
  );
}
