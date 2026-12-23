import { Game } from './core/Game.js';
import { showError } from './ui/Hud.js';
import { loadTextures } from './world/textures.js';

function boot() {
  const canvas = document.getElementById('view');
  if (!document.createElement('canvas').getContext('webgl2')) {
    showError('Bu tarayıcı WebGL 2 desteklemiyor. Tarayıcını güncelleyip tekrar dene.');
    return;
  }
  // Yükleme ekranı çizilebilsin diye kurulum bir kare ertelenir
  setTimeout(async () => {
    try {
      await loadTextures();
      const game = new Game(canvas);
      window.__game = game;
      game.run();
      game.hud.ready();
    } catch (e) {
      console.error(e);
      showError('Oyun başlatılamadı. Sayfayı yenileyip tekrar dene.', true);
    }
  }, 30);
}
boot();
