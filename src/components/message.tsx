/** A plain-language message. Use `alert` when something went wrong. */
export function Message({ title, alert = false, children }: { title: React.ReactNode; alert?: boolean; children?: React.ReactNode }) {
  return (
    <div role={alert ? 'alert' : undefined} className="glass rounded-[28px] px-5 py-4">
      <div className="text-lg font-semibold">{title}</div>
      {children && <div className="mt-1 text-soft">{children}</div>}
    </div>
  );
}
