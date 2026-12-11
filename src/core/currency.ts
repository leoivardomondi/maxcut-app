import { CurrencySettings, OptimizationSettings } from './types';

export function getCurrencyConfig(
  settings?: Pick<OptimizationSettings, 'currencySymbol' | 'currencySettings'>
): { symbol: string; position: 'Before' | 'After' } {
  const cs: CurrencySettings | undefined = settings?.currencySettings;
  const symbol = (cs?.currencySymbol || settings?.currencySymbol || 'Ksh').trim();
  const position: 'Before' | 'After' = cs?.symbolPosition === 'After' ? 'After' : 'Before';
  return { symbol, position };
}

export function formatCurrency(
  amount: number,
  settings?: Pick<OptimizationSettings, 'currencySymbol' | 'currencySettings'>,
  decimals = 2
): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const normalized = Math.abs(safe) < 1e-9 ? 0 : safe;
  const sign = normalized < 0 ? '-' : '';
  const absStr = Math.abs(normalized).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const { symbol, position } = getCurrencyConfig(settings);
  if (!symbol) return `${sign}${absStr}`;
  if (position === 'After') {
    return `${sign}${absStr} ${symbol}`;
  }
  return `${sign}${symbol}${absStr}`;
}

export function parseCurrencyInput(raw: string): number {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^0-9.\-]/g, '');
  const val = parseFloat(cleaned);
  return Number.isFinite(val) ? val : 0;
}

export function detectRegionalCurrency(): { symbol: string; position: 'Before' | 'After' } {
  try {
    const locale = navigator.language || 'en-US';
    const parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: locale.includes('KE')
        ? 'KES'
        : locale.includes('GB')
          ? 'GBP'
          : locale.includes('ZA')
            ? 'ZAR'
            : locale.includes('AU')
              ? 'AUD'
              : locale.includes('CA')
                ? 'CAD'
                : locale.includes('EU') || locale.includes('DE') || locale.includes('FR')
                  ? 'EUR'
                  : 'USD',
    }).formatToParts(1);
    const currencyPart = parts.find((p) => p.type === 'currency')?.value || '$';
    const currencyIdx = parts.findIndex((p) => p.type === 'currency');
    const intIdx = parts.findIndex((p) => p.type === 'integer');
    return {
      symbol: currencyPart,
      position: currencyIdx > intIdx ? 'After' : 'Before',
    };
  } catch {
    return { symbol: '$', position: 'Before' };
  }
}
