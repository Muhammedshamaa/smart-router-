// Offline reference, never a firmware download or permission to issue router commands.
export const supportUrl = 'https://www.tp-link.com/eg/support/download/archer-vr600/v3/';
export const releases = [
  ['1.7.0', '240929'], ['1.6.0', '230809'], ['1.5.0', '220518'],
  ['1.4.0', '210826'], ['1.3.0', '201122'], ['1.1.0', '200507'],
] as const;

export type Region = 'unknown' | 'EU' | 'other';
export type Verdict = 'missing' | 'model' | 'hardware' | 'conflict' | 'region' |
  'format' | 'unlisted' | 'buildOnly' | 'needRegion' | 'listed';

function normalize(text: string): string {
  return text.trim().replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/_/g, ' ').replace(/\s+/g, ' ').toUpperCase();
}

export function compareRouter(hardware: string, firmware: string, region: Region) {
  const hw = normalize(hardware).replace(/^HARDWARE VERSION\s*:?\s*/, '');
  const fw = normalize(firmware).replace(/^FIRMWARE VERSION\s*:?\s*/, '');
  const result = (verdict: Verdict, version = '', build = '') => ({verdict, version, build});
  if (!hw) return result('missing');
  // Require the model as well as the revision. VR600v is a different product.
  const model = /^(?:TP-LINK )?(?:ARCHER )?VR600(?:\s*\(([A-Z]{2,5})\))?\s+(?:VER\.?\s*:?\s*|V\s*)?(\d+(?:\.\d+)?)(?:\s*\(([A-Z]{2,5})\))?(?: [A-F0-9]{8})?$/;
  const found = model.exec(hw);
  if (!found) return result('model');
  if (!/^3(?:\.[0689])?$/.test(found[2])) return result('hardware');
  const tags = [found[1],found[3]].filter(Boolean);
  if (new Set(tags).size > 1 || (tags.length && region !== 'unknown' &&
      (tags[0] === 'EU') !== (region === 'EU'))) return result('conflict');
  if (region === 'other' || (tags.length && tags[0] !== 'EU')) return result('region');
  if (!fw) return result('missing');
  const parsed = /^(?:(\d{1,3}\.\d{1,3}\.\d{1,3})(?: \d+\.\d+\.\d+)?(?: V[\dA-F.]+)? )?(?:BUILD\s*:?\s*)?(?:20)?(\d{6})(?: REL\.?\s*\d+[A-Z]?)?$/.exec(fw);
  if (!parsed || !fw.includes('BUILD') && !/^\d{6}$|^20\d{6}$/.test(fw)) return result('format');
  const [,version,build] = parsed;
  const release = releases.find(([,date]) => date === build);
  if (!release || (version && release[0] !== version)) return result('unlisted', version, build);
  if (!version) return result('buildOnly', '', build);
  if (!tags.length && region !== 'EU') return result('needRegion', version, build);
  return result('listed',version,build);
}
