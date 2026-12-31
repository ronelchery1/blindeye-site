// Board front-end configuration. Edit these values, not board.js.
window.BOARD_CONFIG = {
  // Where the board API Worker lives. Locally: `npm run dev` in /worker serves http://localhost:8787
  apiBase: /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? 'http://' + location.hostname + ':8787/board'
    : 'https://board-api.blindeye.cc/board',
  // Optional Cloudflare Turnstile *site* key (public). Leave '' to disable the widget.
  turnstileSiteKey: '',
};
