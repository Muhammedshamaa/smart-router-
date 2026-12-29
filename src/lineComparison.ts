export type RateUnit = 'Kbps' | 'Mbps';

// Work in whole bits per second to compare values entered in different units.
export function rateBps(raw: string, unit: RateUnit): number | null {
  const digits = raw.trim().replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15))
    .replace(/[٫,]/g,'.');
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(digits)) return null;
  const [whole, fraction=''] = digits.split('.');
  const thousandths = Number(whole)*1000 + Number(fraction.padEnd(3,'0'));
  return thousandths > 0 ? thousandths * (unit === 'Mbps' ? 1000 : 1) : null;
}

export function compareRates(sync: string, configured: string, unit: RateUnit) {
  const line = rateBps(sync,'Kbps');
  const qos = rateBps(configured,unit);
  if (!line || !qos) return null;
  return {
    syncMbps: line / 1e6,
    qosMbps: qos / 1e6,
    relation: line === qos ? 'equal' : qos > line ? 'above' : 'below',
    ratio: Math.round(qos / line * 1000) / 10,
  } as const;
}
