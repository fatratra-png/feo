import { observeReveals } from './lib/reveal';
import './styles/index.css';

const root = document.getElementById('root')!;

// Signed-out visitors of "/" already have the whole landing as static HTML
// (vite.config.ts), and its links are plain <a>: leave it in place rather than
// download the app only to swap it for a splash and render the same page again.
if (root.querySelector('[data-landing]') && !document.documentElement.classList.contains('hide-landing')) {
  observeReveals();
  void import('@vercel/analytics').then((m) => m.inject());
} else {
  void Promise.all([import('react'), import('react-dom/client'), import('./App')]).then(([{ StrictMode, createElement }, { createRoot }, { App }]) => {
    createRoot(root).render(createElement(StrictMode, null, createElement(App)));
  });
}
