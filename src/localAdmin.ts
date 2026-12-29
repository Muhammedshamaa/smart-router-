// This link opens a user-selected router page. No credentials or requests go through the app.
export function localAdminUrl(input: string): string | null {
  const match = /^(?:(https?):\/\/)?((?:\d{1,3}\.){3}\d{1,3})(?::([1-9]\d{0,4}))?\/?$/i.exec(input.trim());
  if (!match) return null;
  const [, protocol, ip, port] = match;
  const parts = ip.split('.').map(Number);
  if (parts.join('.') !== ip || parts.some(n => n > 255) || Number(port) > 65535) return null;
  const [a, b] = parts;
  if (!(a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31))) return null;
  return (protocol || 'http').toLowerCase() + '://' + ip + (port ? ':' + port : '') + '/';
}
