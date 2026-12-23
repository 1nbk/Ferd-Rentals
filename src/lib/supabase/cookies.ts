/** Page scripts can't read these cookies, and they are only sent over https when the site uses it. */
export const cookieRules = (protocol: string | null) =>
  ({ httpOnly: true, sameSite: 'lax', path: '/', secure: protocol === 'https' }) as const;
