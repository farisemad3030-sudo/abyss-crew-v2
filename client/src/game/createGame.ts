import Phaser from 'phaser';
import { ShipScene } from './ShipScene.js';

export function createPhaserGame(parent: HTMLElement): {
  game: Phaser.Game;
  scene: ShipScene;
} {
  const scene = new ShipScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: window.innerWidth,
    height: window.innerHeight,
    backgroundColor: '#07111d',
    pixelArt: false,
    antialias: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [scene],
  });

  // Pause rendering when browser tab is hidden (web-games skill)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      game.loop.sleep();
    } else {
      game.loop.wake();
    }
  });

  return { game, scene };
}
