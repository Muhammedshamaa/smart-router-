// Executed only on a user tap in the dedicated router view. No form reads or network calls.
(() => {
  const rows = [];
  function collect(doc, depth) {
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
  const output = [];
  const traffic = rows.some(r => r.includes('Traffic Usage') && r.some(c => /^Real Time-?Rate$/i.test(c)));
  const dsl = rows.some(r => r[r.length-2] === 'Upstream' && r[r.length-1] === 'Downstream');
  for (const row of rows) {
    if (output.length >= 100) break;
    const [band,name,,rates,usage] = row;
    if (traffic && row.length === 5 && /^(2\.4G|5G|Wired|Ethernet|LAN)$/i.test(band)
        && /^\d+(?:\.\d+)?\s*[KMGT]?B?$/i.test(usage)) {
      const match = /^(\d+(?:\.\d+)?\s*[KMGT]?B\/s)\s*↑\s*(\d+(?:\.\d+)?\s*[KMGT]?B\/s)\s*↓$/i.exec(rates);
      if (match) {
        const label = name.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,40);
        output.push((label || '—')+' · '+band+'\n↑ '+match[1]+'    ↓ '+match[2]+'    Σ '+usage);
      }
    }
    const [metric,up,down] = row.slice(-3);
    if (dsl && /^(Current Rate \(kbps\)|Max Rate \(kbps\)|SNR Margin \(dB\)|Line Attenuation \(dB\)|Errors \(pkts\))$/i.test(metric)
        && [up,down].every(v => /^-?\d+(?:\.\d+)?$/.test(v))) {
      output.push(metric+'\n↑ '+up+'    ↓ '+down);
    }
  }
  return output.join('\n\n');
})()
