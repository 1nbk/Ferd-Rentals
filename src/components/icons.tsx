function Icon({ path }: { path: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
  );
}
export const BackIcon = () => <Icon path="M12 4l-6 6 6 6" />;
export const MenuIcon = () => <Icon path="M3 7h14M3 13h9" />;
export const PauseIcon = () => <Icon path="M7 4v12M13 4v12" />;
export const PlayIcon = () => <Icon path="M6 4l10 6-10 6z" />;
