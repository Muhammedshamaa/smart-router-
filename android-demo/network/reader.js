// Observe rendered tables only. Never request a refresh or read a form value.
(() => {
  const rows = [];
  let login = false;
  function collect(doc, depth) {
    if (Array.from(doc.querySelectorAll('input[type=password]')).some(c => c.getClientRects().length)) login = true;
    for (const row of doc.querySelectorAll('tr')) {
      if (rows.length >= 1200) return;
      if (!row.getClientRects().length || row.querySelector('table,input,textarea,select')) continue;
      const cells = Array.from(row.cells, c => c.innerText.trim().replace(/\s+/g,' '));
      if (cells.length <= 10 && cells.every(c => c.length <= 160)) rows.push(cells);
    }
    if (depth < 2) for (const f of doc.querySelectorAll('frame,iframe')) {
      if (f.getClientRects().length && f.contentDocument) collect(f.contentDocument, depth + 1);
    }
  }
  collect(document, 0);
  if (login) return {login:true};
  const devices = [], line = [];
  const traffic = rows.some(r => r.includes('Traffic Usage') && r.some(c => /^Real Time-?Rate$/i.test(c)));
  const dsl = rows.some(r => r[r.length-2] === 'Upstream' && r[r.length-1] === 'Downstream');
  const metrics = ['Current Rate (kbps)','Max Rate (kbps)','SNR Margin (dB)','Line Attenuation (dB)','Errors (pkts)'];
  for (const row of rows) {
    const [band,name,,rates,usage] = row;
    if (traffic && devices.length < 100 && row.length === 5 && /^(2\.4G|5G|Wired|Ethernet|LAN)$/i.test(band)
        && /^\d{1,12}(?:\.\d{1,8})?\s*[KMGT]?B?$/i.test(usage)) {
      const match = /^(\d+(?:\.\d+)?\s*[KMGT]?B\/s)\s*↑\s*(\d+(?:\.\d+)?\s*[KMGT]?B\/s)\s*↓$/i.exec(rates);
      if (match && rates.length < 64) {
        const label = name.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,40);
        devices.push([label || '—',band,match[1],match[2],usage]);
      }
    }
    const [metric,up,down] = row.slice(-3);
    const id = metrics.findIndex(m => m.toLowerCase() === (metric || '').toLowerCase());
    if (dsl && id >= 0 && !line.some(r => r[0] === id)
        && [up,down].every(v => /^-?\d{1,12}(?:\.\d{1,8})?$/.test(v))) line.push([id,up,down]);
  }
  const menu = Array.from(document.querySelectorAll('a,[role=tab],[role=menuitem],button'))
    .filter(n=>n.getClientRects().length).map(n=>n.innerText.trim());
  const signedIn = menu.includes('Advanced') && menu.some(name=>/^(log ?out|sign out)$/i.test(name));
  return {devices,line,signedIn};
})()
