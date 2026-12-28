// Runs before the page is drawn, so a dark screen never flashes white.
try {
  document.documentElement.dataset.theme = JSON.parse(localStorage.getItem('brainlove.v1'))?.settings?.theme ?? 'auto';
} catch {
  document.documentElement.dataset.theme = 'auto';
}
