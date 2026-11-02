/** DECIMAL(14,4) as the string MySQL expects. Accepts comma decimals from forms. */
export function toDecimal(v: number | string): string {
	const n = typeof v === 'number' ? v : Number(v.trim().replace(',', '.'));
	if (!Number.isFinite(n)) throw new Error('invalid number');
	return n.toFixed(4);
}
