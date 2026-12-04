// One-button input for the iPhone (UFO): the whole screen is the button.
// Emits 'down' and 'up'. Also accepts the mouse and the Space key so the iPhone side can be tried on a PC.

import { Emitter } from '../util.js';

export class PressInput extends Emitter {
  constructor(el) {
    super();
    this.el = el;
    this.enabled = true;
    this.touchId = null;
    this.isDown = false;
    this.lastPoint = null;

    const opts = { passive: false };
    el.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (!this.enabled || this.touchId !== null) return;
      const touch = e.changedTouches[0];
      this.touchId = touch.identifier;
      this.lastPoint = { x: touch.clientX, y: touch.clientY };
      this._down();
    }, opts);
    const end = (e) => {
      // only swallow touches this input owns, so buttons on top (the exit button) still get their click
      if (this.touchId === null) return;
      e.preventDefault();
      for (const touch of e.changedTouches) {
        if (touch.identifier === this.touchId) {
          this.touchId = null;
          this._up();
          return;
        }
      }
    };
    el.addEventListener('touchend', end, opts);
    el.addEventListener('touchcancel', end, opts);
    el.addEventListener('touchmove', (e) => e.preventDefault(), opts);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('gesturestart', (e) => e.preventDefault());

    el.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !this.enabled) return;
      this.lastPoint = { x: e.clientX, y: e.clientY };
      this._down();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.touchId === null) this._up();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' || !this.enabled) return;
      e.preventDefault();
      if (e.repeat) return;
      this.lastPoint = null;
      this._down();
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this._up();
    });

    const cancel = () => {
      this.touchId = null;
      this._up();
    };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancel();
    });
  }

  _down() {
    if (this.isDown) return;
    this.isDown = true;
    this.emit('down', this.lastPoint);
  }

  _up() {
    if (!this.isDown) return;
    this.isDown = false;
    this.emit('up');
  }
}
