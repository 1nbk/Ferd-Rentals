/** Money is stored as whole pesewas. 100 pesewas = GH₵1. */
export function formatMoney(pesewas: number): string {
  const digits = pesewas % 100 === 0 ? 0 : 2;
  return `GH₵${(pesewas / 100).toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}
