function Icon({ path, size = 20, width = 2 }: { path: string; size?: number; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={width}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
  );
}
export const BackIcon = () => <Icon path="M12 4l-6 6 6 6" />;
export const MenuIcon = () => <Icon path="M3 7h14M3 13h9" />;
export const PauseIcon = () => <Icon path="M7 4v12M13 4v12" />;
export const PlayIcon = () => <Icon path="M6 4l10 6-10 6z" />;
export const CheckIcon = () => <Icon size={16} width={2.5} path="M4 10.5l4 4 8-9" />;
export const PlusIcon = () => <Icon path="M10 4v12M4 10h12" />;
export const MoreIcon = () => <Icon width={2.6} path="M4 10h.01M10 10h.01M16 10h.01" />;
export const ListIcon = () => <Icon path="M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01" />;
export const ClockIcon = () => <Icon path="M10 3a7 7 0 100 14 7 7 0 000-14M10 6.5V10l2.5 1.5" />;
export const CalendarIcon = () => <Icon path="M4 5h12v11H4zM4 9h12M7 3v3M13 3v3" />;
export const CarIcon = () => <Icon path="M3 14v-3.5l1.5-1L6 5.5h8l1.5 4 1.5 1V14zM5 14v2M15 14v2M6 11.5h.01M14 11.5h.01" />;
export const GearIcon = () => <Icon path="M4 4v12M10 4v12M16 4v6H4" />;
export const SeatIcon = () => <Icon path="M6 3l1 8h7M7 11l-1 3h9v-3M8 14v3M13 14v3" />;
