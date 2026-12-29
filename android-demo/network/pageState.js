// Install a passive indicator. Never access field values, request payloads or URLs.
(() => {
  if (!window.__smartRouterState) {
    let tapped = false;
    let error = false;
    document.addEventListener('click', e => {
      const control = e.target.closest('button,[role=button],a,input[type=submit],input[type=button],.button,.btn');
      if (control || /^log\s*in$/i.test((e.target.textContent || '').trim())) tapped = true;
    }, true);
    document.addEventListener('submit', () => { tapped = true; }, true);
    window.addEventListener('error', () => { error = true; });
    window.addEventListener('unhandledrejection', () => { error = true; });
    window.__smartRouterState = () => (tapped ? 1 : 0) + (error ? 2 : 0);
  }
  const login = Array.from(document.querySelectorAll('input[type=password]')).some(el => el.getClientRects().length);
  return window.__smartRouterState() + (login ? 4 : 0);
})()
