import './style.css';
import { Game } from './game';

async function boot(): Promise<void> {
  const errorEl = document.getElementById('boot-error');
  try {
    // Wait briefly for the local display/body fonts so canvas labels and UI use them.
    await Promise.race([
      document.fonts ? document.fonts.ready : Promise.resolve(),
      new Promise((resolve) => setTimeout(resolve, 1400)),
    ]);
    const game = new Game();
    game.start();
  } catch (err) {
    console.error('[Aetherfall] Failed to start:', err);
    if (errorEl) {
      errorEl.classList.remove('hidden');
      errorEl.innerHTML = `Aetherfall could not start.<br/><br/>${String(err instanceof Error ? err.message : err)}<br/><br/>Try a browser with WebGL 2 enabled (Chrome, Edge, Firefox).`;
    }
  }
}

void boot();
