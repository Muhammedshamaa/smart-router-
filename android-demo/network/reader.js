// Observe rendered tables only. Never request a refresh or read a form value.
(() => {
  const checkLoginOnly = typeof sessionOnly !== 'undefined' && sessionOnly;
  const rows = [];
  let login = false;
  const menu = new Set();
  function collect(doc, depth) {
    if (Array.from(doc.querySelectorAll('input[type=password]')).some(c => c.getClientRects().length)) login = true;
    for (const node of doc.querySelectorAll('a,button,[role=tab],[role=menuitem],li,span,div,td,[title],[aria-label]')) {
      if (checkLoginOnly && ((node.closest && node.closest('tbody')) || (node.querySelector && node.querySelector('table'))) && !(node.closest && node.closest('nav,[role=tab],[role=menuitem],[id*=menu i]'))) continue;
      if (!node.getClientRects().length || node.childElementCount>5) continue;
      for (const text of [node.innerText,node.title,node.getAttribute && node.getAttribute('aria-label'),node.id]) {
        const label=(text||'').trim().toLowerCase().replace(/[\s_-]+/g,'');
        if (/^(advanced|basic|quicksetup|networkmap|systemtools|trafficmonitor|logout|signout|logoutbtn|btnlogout)$/.test(label)) menu.add(label);
      }
    }
    if (!checkLoginOnly) for (const row of doc.querySelectorAll('tr')) {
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
  const devices = [], line = [], addresses = [];
  const norm = value => (value || '').toLowerCase().replace(/[\s_-]+/g,'');
  // Preserve known column order. Never infer direction from numeric values.
  const traffic = rows.some(r => r.length===5 &&
    ['trafficusage','datausage','استهلاكالبيانات'].includes(norm(r[4])) &&
    ['realtimerate','السرعةاللحظية'].includes(norm(r[3])));
  const dsl = rows.some(r => ['upstream/downstream','upload/download','الرفع/التنزيل']
    .includes(r.slice(-2).map(norm).join('/')));
  const metrics = ['Current Rate (kbps)','Max Rate (kbps)','SNR Margin (dB)','Line Attenuation (dB)','Errors (pkts)'];
  for (const row of rows) {
    const [band,name,,rates,usage] = row;
    if (traffic && devices.length < 100 && row.length === 5 && /^(2\.4G|5G|Wired|Ethernet|LAN)$/i.test(band)
        && /^\d{1,12}(?:\.\d{1,8})?\s*[KMGT]?B?$/i.test(usage)) {
      const match = /^(\d+(?:\.\d+)?\s*[KMGT]?B\/s)\s*↑\s*(\d+(?:\.\d+)?\s*[KMGT]?B\/s)\s*↓$/i.exec(rates);
      if (match && rates.length < 64) {
        const label = name.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,40);
        const id=row[2].replace(/[:-]/g,'').toUpperCase();
        addresses.push(/^[0-9A-F]{12}$/.test(id)?id:'');
        devices.push([label || '—',band,match[1],match[2],usage]);
      }
    }
    const [metric,up,down] = row.slice(-3);
    const id = metrics.findIndex(m => norm(m) === norm(metric));
    if (dsl && id >= 0 && !line.some(r => r[0] === id)
        && [up,down].every(v => /^-?\d{1,12}(?:\.\d{1,8})?$/.test(v))) line.push([id,up,down]);
  }
  const logout=['logout','signout','logoutbtn','btnlogout'].some(k=>menu.has(k));
  const signedIn = (menu.has('advanced') && (logout || menu.has('basic') || menu.has('quicksetup'))) ||
    (logout && (menu.has('networkmap') || menu.has('systemtools'))) ||
    (menu.has('basic') && menu.has('networkmap') && menu.has('quicksetup'));
  // A populated but unfamiliar traffic/DSL layout is different from a loading page.
  const candidate = rows.some(r =>
    (r.length >= 4 && r.some(c => /B\/s/i.test(c)) && r.some(c => /[↑↓]|^(2\.4G|5G|LAN|Ethernet)$/i.test(c))) ||
    (r.length >= 3 && /\b(?:kbps|db|snr)\b/i.test(r[r.length-3]) &&
      r.slice(-2).every(c => /^-?\d+(?:\.\d+)?$/.test(c))));
  const unsupported = !devices.length && !line.length && candidate;
  return {devices,line,signedIn,addresses,unsupported};
})()
