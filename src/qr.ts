import QRCode from 'qrcode';

function wifiEscape(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/"/g, '\\"')
    .replace(/:/g, '\\:');
}

export function wifiPayload(ssid: string, password: string, hidden: boolean): string {
  const sec = password ? 'WPA' : 'nopass';
  let out = `WIFI:T:${sec};S:${wifiEscape(ssid)};`;
  if (password) {
    out += `P:${wifiEscape(password)};`;
  }
  if (hidden) {
    out += 'H:true;';
  }
  return out + ';';
}

export async function generateWifiQrDataUrl(
  ssid: string,
  password: string,
  hidden: boolean,
): Promise<string> {
  const payload = wifiPayload(ssid, password, hidden);
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 4,
    width: 460,
    color: {
      dark: '#000000',
      light: '#FFFFFF',
    },
  });
}
