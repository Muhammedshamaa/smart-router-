// One user-requested, read-only menu step. Never follow external or arbitrary URLs.
((target, visited = "") => {
  if (target !== 'traffic' && target !== 'dsl' && target !== 'access' && target !== 'priority') return 'stop';
  const visible = n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden';
  const docs = [document];
  for (let i=0;i<docs.length && docs.length<12;i++) {
    for (const f of docs[i].querySelectorAll('iframe,frame')) {
      if (docs.length<12 && visible(f) && f.contentDocument && !docs.includes(f.contentDocument))
        docs.push(f.contentDocument);
    }
  }
  const candidates = new Map();
  const path = {dsl:['status','advanced'],traffic:['traffic monitor','system tools','advanced'],
    access:['access control','security','advanced'], priority:['qos','advanced']}[target];
  for (const doc of docs) {
    if (Array.from(doc.querySelectorAll('input[type=password]')).some(visible)) return 'stop';
    const controls='a,button,[role=tab],[role=menuitem],[role=button]';
    for(const el of doc.querySelectorAll(controls+',li,span,div,td')) {
      if(!visible(el) || el.childElementCount>5) continue;
      const name=(el.innerText || el.getAttribute('aria-label') || el.title || '').trim().replace(/\s+/g,' ').toLowerCase();
      if (!path.includes(name)) continue;
      const node=el.closest(controls) || el;
      if ((target==='access'||target==='priority') &&
          (!node.closest('nav,[role=navigation],[id*=menu i],[class*=menu i],[id*=tab i],[class*=tab i],li') ||
          node.closest('table,form,[role=switch],[role=checkbox]'))) continue;
      if (node.closest('form,[role=dialog],dialog,[contenteditable=true]') || node.hasAttribute('download') ||
          node.hasAttribute('target') || node.hasAttribute('disabled') || node.getAttribute('aria-disabled')==='true') continue;
      if (node !== el && node.innerText.trim().replace(/\s+/g,' ').toLowerCase() !== name) continue;
      if (!node.matches(controls) && !node.closest('nav,[role=navigation],[id*=menu i],[class*=menu i],[id*=tab i],[class*=tab i],li,[onclick]')) continue;
      if (node.querySelector('input,select,textarea,button,a')) continue;
      const href=(node.getAttribute('href') || '').trim();
      if (href && !/^#[a-z0-9_-]*$/i.test(href) && !/^javascript:\s*(?:void\s*\(0\))?;?$/i.test(href)) continue;
      candidates.set(node,name);
    }
  }
  for(const label of path) {
    const matches=Array.from(candidates.keys()).filter(n=>candidates.get(n)===label);
    const found=matches.filter(n=>!matches.some(m=>n!==m && n.contains(m)));
    if(!found.length) continue;
    if(found.length!==1) return 'stop';
    const node=found[0];
    const step=label==='advanced'?'Advanced':label==='security'?'Security':'System Tools';
    if ((label!==path[0] && visited.includes(step)) || node.matches('.active,.selected,[aria-selected=true],[aria-expanded=true]')) return 'wait';
    node.click();
    return label===path[0]?'done':step;
  }
  return 'wait';
})
