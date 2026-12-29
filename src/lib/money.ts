/** Money is stored as whole pesewas. 100 pesewas = GH₵1. */
export function formatMoney(pesewas: number): string {
  const digits = pesewas % 100 === 0 ? 0 : 2;
  return `GH₵${(pesewas / 100).toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
/** An amount for a form field, such as 2500 or 250.50. */
export const typedMoney = (pesewas: number) => (pesewas % 100 ? (pesewas / 100).toFixed(2) : String(pesewas / 100));
/** Cedis as typed, such as 2,500 or 250.50, in pesewas. Null if it isn't an amount above zero. */
export function toPesewas(typed: string): number | null {
  const text = typed.replace(/GH₵|GHS|\s/gi, '');
  if (!/^(\d{1,3}(,\d{3})+|\d{1,8})(\.\d{1,2})?$/.test(text)) return null;
  const [cedis, rest = ''] = text.replaceAll(',', '').split('.');
  return Number(cedis) * 100 + Number(rest.padEnd(2, '0')) || null;
}
