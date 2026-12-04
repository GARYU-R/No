// Keyboard input for the Mac (tank).
//   ← → / A D : move      ↑ / W : jump      Space / J : fire (hold to charge)
//   ↓ / S / K : shield    Enter : confirm   Esc : back

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'jump', KeyW: 'jump',
  Space: 'fire', KeyJ: 'fire',
  ArrowDown: 'shield', KeyS: 'shield', KeyK: 'shield',
  Enter: 'confirm', NumpadEnter: 'confirm',
  Escape: 'back',
};

const GAME_KEYS = new Set(['left', 'right', 'jump', 'fire', 'shield']);

export class KeyInput {
  constructor() {
    this.codes = new Set(); // physical keys held
    this.pressed = new Set(); // actions pressed since last poll
    this.released = new Set(); // actions released since last poll
    this.enabled = true; // when false (DOM lobby is visible) keys are not captured

    this._down = (e) => {
      const action = KEYMAP[e.code];
      if (!action || !this.enabled) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (GAME_KEYS.has(action) || action === 'confirm') e.preventDefault();
      if (e.repeat || e.metaKey || e.ctrlKey) return;
      const wasHeld = this.held(action);
      this.codes.add(e.code);
      if (!wasHeld) this.pressed.add(action);
    };
    this._up = (e) => {
      const action = KEYMAP[e.code];
      if (!action) return;
      if (!this.codes.has(e.code)) return;
      this.codes.delete(e.code);
      if (!this.held(action)) this.released.add(action);
    };
    this._blur = () => {
      for (const code of [...this.codes]) {
        const action = KEYMAP[code];
        this.codes.delete(code);
        if (action && !this.held(action)) this.released.add(action);
      }
    };
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', this._blur);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._blur();
    });
  }

  held(action) {
    for (const code of this.codes) if (KEYMAP[code] === action) return true;
    return false;
  }

  poll() {
    const s = {
      left: this.held('left'),
      right: this.held('right'),
      jump: this.pressed.has('jump'),
      fireDown: this.pressed.has('fire'),
      fireUp: this.released.has('fire'),
      fireHeld: this.held('fire'),
      shield: this.pressed.has('shield'),
      confirm: this.pressed.has('confirm'),
      back: this.pressed.has('back'),
      backHeld: this.held('back'),
      leftEdge: this.pressed.has('left'),
      rightEdge: this.pressed.has('right'),
    };
    this.pressed.clear();
    this.released.clear();
    return s;
  }

  destroy() {
    window.removeEventListener('keydown', this._down);
    window.removeEventListener('keyup', this._up);
    window.removeEventListener('blur', this._blur);
  }
}
