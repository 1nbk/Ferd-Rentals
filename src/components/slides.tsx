'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BackIcon, PauseIcon, PlayIcon } from './icons';

const CALM = '(prefers-reduced-motion: reduce)';
const isCalm = () => matchMedia(CALM).matches;
const watchCalm = (changed: () => void) => {
  const query = matchMedia(CALM);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
};

/** Plays by itself, unless the phone asks for less movement or the customer has chosen. */
function usePlaying() {
  const calm = useSyncExternalStore(watchCalm, isCalm, () => true);
  const [choice, setChoice] = useState<boolean | null>(null);
  return [choice ?? !calm, setChoice] as const;
}

function PlayButton({ playing, onClick, what }: { playing: boolean; onClick: () => void; what: string }) {
  return (
    <button type="button" aria-label={`${playing ? 'Pause' : 'Play'} the ${what}`} onClick={onClick} className="round-button glass">
      {playing ? <PauseIcon /> : <PlayIcon />}
    </button>
  );
}

/** Two full-screen home pictures that take turns. The second loads later, so the page opens quickly. */
export function HomeSlides({ first, second }: { first: React.ReactNode; second: React.ReactNode }) {
  const [playing, setPlaying] = usePlaying();
  const [load, setLoad] = useState(false);
  const [showSecond, setShowSecond] = useState(false);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!playing) return;
    const soon = setTimeout(() => setLoad(true), 2500);
    const turn = setInterval(() => {
      if (!document.hidden && layer.current?.querySelector('img')?.complete) setShowSecond((shown) => !shown);
    }, 6000);
    return () => { clearTimeout(soon); clearInterval(turn); };
  }, [playing]);

  return (
    <>
      {first}
      <div ref={layer} className={`absolute inset-0 -z-20 transition-opacity duration-1000 ${showSecond ? '' : 'opacity-0'}`}>{load && second}</div>
      <div className="absolute bottom-[calc(236px+var(--bar))] right-3 z-10 md:bottom-[calc(260px+var(--bar))] md:right-[5vw] lg:bottom-[calc(44px+var(--bar))]">
        <PlayButton playing={playing} onClick={() => setPlaying(!playing)} what="pictures" />
      </div>
    </>
  );
}

/** Full-screen slides. They move on by themselves until someone swipes, taps or types. */
export function CarSlides({ children, count, header }: { children: React.ReactNode; count: number; header: React.ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = usePlaying();
  const stop = () => setPlaying(false);

  const go = (index: number) => {
    const row = list.current!;
    row.scrollTo({ left: index * row.clientWidth, behavior: isCalm() ? 'instant' : 'smooth' });
  };
  const choose = (index: number) => {
    stop();
    if (index >= 0 && index < count) go(index);
  };

  useEffect(() => {
    if (!playing || count < 2) return;
    const turn = setInterval(() => {
      const { top, bottom } = list.current!.getBoundingClientRect();
      const inView = top < innerHeight / 2 && bottom > innerHeight / 2;
      if (inView && !document.hidden) go((current + 1) % count);
    }, 6000);
    return () => clearInterval(turn);
  }, [playing, current, count]);

  return (
    <div className="group/cars full-screen relative isolate flex flex-col overflow-hidden">
      <ul ref={list} onPointerDown={stop} onFocus={stop} onWheel={(event) => { if (event.deltaX) stop(); }}
        onScroll={({ currentTarget: row }) => setCurrent(Math.round(row.scrollLeft / row.clientWidth))}
        className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
        {children}
      </ul>
      {/* Lets swipes through, except on the buttons and forms. The glass is darker, because it sits on photos. */}
      <div onFocus={stop} className="pointer-events-none relative mx-auto w-full max-w-[1440px] px-3 pt-4 [--glass-tint:88%] md:px-[5vw] md:pt-6 [&_:is(a,button,summary,form,nav)]:pointer-events-auto">
        {header}
      </div>
      <div className="min-h-[calc(340px+var(--bar))] flex-1 portrait:min-h-[calc(470px+var(--bar))]" />
      {count > 1 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[1440px] items-center gap-2.5 px-3 pb-[calc(12px+var(--bar))] [--glass-tint:88%] md:justify-end md:px-[5vw] md:pb-[calc(36px+var(--bar))] [&>button]:pointer-events-auto">
          <p aria-live={playing ? 'off' : 'polite'} className="mr-auto pl-2 font-semibold md:mr-3">Car {current + 1} of {count}</p>
          <PlayButton playing={playing} onClick={() => setPlaying(!playing)} what="cars" />
          <button type="button" aria-label="Previous car" aria-disabled={current === 0} onClick={() => choose(current - 1)}
            className="round-button glass aria-disabled:cursor-default aria-disabled:opacity-40"><BackIcon /></button>
          <button type="button" aria-label="Next car" aria-disabled={current === count - 1} onClick={() => choose(current + 1)}
            className="round-button glass rotate-180 aria-disabled:cursor-default aria-disabled:opacity-40"><BackIcon /></button>
        </div>
      )}
    </div>
  );
}
