/** "+233 20 000 0000". Other countries group their numbers differently, so those stay as they are. */
export const showPhone = (phone: string) => phone.replace(/^(\+233)(\d{2})(\d{3})(\d{4})$/, '$1 $2 $3 $4');

/** Ghana 0XX XXX XXXX or any international number, as +countrycode digits. Null if invalid. */
export function toInternationalPhone(input: string): string | null {
  const text = input.trim();
  if (!/^\+?[\d\s().-]+$/.test(text)) return null;
  let phone = text.replace(/[^\d+]/g, '');
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`;
  else if (/^0\d{9}$/.test(phone)) phone = `+233${phone.slice(1)}`;
  const valid = phone.startsWith('+233') ? /^\+233\d{9}$/ : /^\+[1-9]\d{7,14}$/;
  return valid.test(phone) ? phone : null;
}
