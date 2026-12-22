function () {
  'use strict';
  if (window !== window.top || !['http://tauri.localhost', 'tauri://localhost'].includes(location.origin)) return;
  const keys = Object.keys(localStorage).filter((key) => key.startsWith('modranth:'));
  for (const key of keys) localStorage.removeItem(key);
  console.info('[modranth] ' + JSON.stringify({ forgotten: keys.length }));
}
