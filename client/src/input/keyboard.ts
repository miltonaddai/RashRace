import { Input } from '@rash-race/shared/sim/constants.ts';

const BINDINGS: Record<string, number> = {
  KeyW: Input.Throttle,
  ArrowUp: Input.Throttle,
  KeyS: Input.Brake,
  ArrowDown: Input.Brake,
  KeyA: Input.Left,
  ArrowLeft: Input.Left,
  KeyD: Input.Right,
  ArrowRight: Input.Right,
  Enter: Input.Respawn,
  Backspace: Input.Respawn,
};

/** Tracks held driving keys as an input bitmask and reports one-shot action keys. */
export class Keyboard {
  bits = 0;
  private held = new Set<string>();

  constructor(
    private onChange: (bits: number) => void,
    private onAction: (code: string) => void,
  ) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code in BINDINGS || e.code === 'Space') e.preventDefault();
      if (e.repeat) return;
      if (e.code in BINDINGS) {
        this.held.add(e.code);
        this.update();
      } else {
        this.onAction(e.code);
      }
    });
    window.addEventListener('keyup', (e) => {
      if (this.held.delete(e.code)) this.update();
    });
    window.addEventListener('blur', () => {
      this.held.clear();
      this.update();
    });
  }

  private update(): void {
    let bits = 0;
    for (const code of this.held) bits |= BINDINGS[code] ?? 0;
    if (bits !== this.bits) {
      this.bits = bits;
      this.onChange(bits);
    }
  }
}
