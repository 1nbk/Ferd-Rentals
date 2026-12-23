/** What a form shows after it is sent. Passwords and codes are never sent back. */
export type FormState = { message?: string; errors?: Record<string, string>; values?: Record<string, string>; done?: boolean };

export const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

/** Only a page on this website, so a link can't send people somewhere else after they sign in. */
export function safeNext(value: unknown): string {
  if (typeof value !== 'string' || !/^\/(?![/\\])/.test(value) || /[\\\u0000-\u001f]/.test(value)) return '/bookings';
  const url = new URL(value, 'http://site.invalid');
  return url.host === 'site.invalid' ? url.pathname + url.search : '/bookings';
}

export function waitText(seconds: number): string {
  if (seconds < 90) return `Please wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'} and try again.`;
  return `Please wait ${Math.ceil(seconds / 60)} minutes and try again.`;
}
