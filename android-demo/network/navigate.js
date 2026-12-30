// One menu step per call. Only invoked after a dashboard shortcut tap.
((target, visited = "") => {
  if (target !== 'traffic' && target !== 'dsl') return 'stop';
  const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
  if (Array.from(document.querySelectorAll('input[type=password]')).some(visible)) return 'stop';
  const links = Array.from(document.querySelectorAll('a,[role=tab],[role=menuitem]')).filter(node => {
    if (!visible(node) || node.closest('form,table,[role=dialog]') || node.hasAttribute('download') ||
        node.hasAttribute('target') || node.getAttribute('aria-disabled') === 'true') return false;
    const href = (node.getAttribute('href') || '').trim();
    return !href || /^#[a-z0-9_-]*$/i.test(href) || /^javascript:void\(0\);?$/i.test(href);
  });
  const path = target === 'dsl' ? ['Status','Advanced'] : ['Traffic Monitor','System Tools','Advanced'];
  for (const label of path) {
    const found = links.filter(n => n.innerText.trim().replace(/\s+/g,' ') === label);
    if (!found.length) continue;
    if (found.length !== 1) return 'stop';
    const node = found[0];
    if (visited.includes(label) || node.matches('.active,.selected,[aria-selected=true],[aria-expanded=true]')) return 'wait';
    node.click();
    return label === path[0] ? 'done' : label;
  }
  return 'wait';
})
