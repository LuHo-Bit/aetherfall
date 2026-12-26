// Keyboard and mouse state with per-frame edge detection.
export class Input {
  readonly keys = new Set<string>();
  readonly pressed = new Set<string>();
  readonly released = new Set<string>();

  mouse = {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
    ndcX: 0,
    ndcY: 0,
    left: false,
    right: false,
    leftPressed: false,
    rightPressed: false,
    leftReleased: false,
  };

  private canvas: HTMLCanvasElement;
  private bound = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.bind();
  }

  private bind(): void {
    if (this.bound) return;
    this.bound = true;
    window.addEventListener('keydown', (e) => {
      // Typing in a text field (chat, seed input, cheat menu) must not move the player or fire hotkeys.
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) e.preventDefault();
      if (!this.keys.has(code)) this.pressed.add(code);
      this.keys.add(code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.released.add(e.code);
    });
    window.addEventListener('blur', () => this.reset());
    window.addEventListener('mousemove', (e) => this.updateMouse(e));
    this.canvas.addEventListener('mousedown', (e) => {
      this.updateMouse(e);
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
      e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        if (this.mouse.left) this.mouse.leftReleased = true;
        this.mouse.left = false;
      }
      if (e.button === 2) this.mouse.right = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private updateMouse(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouse.x = e.clientX - rect.left;
    this.mouse.y = e.clientY - rect.top;
    this.mouse.ndcX = (this.mouse.x / Math.max(1, rect.width)) * 2 - 1;
    this.mouse.ndcY = -(this.mouse.y / Math.max(1, rect.height)) * 2 + 1;
  }

  isDown(code: string): boolean { return this.keys.has(code); }
  wasPressed(code: string): boolean { return this.pressed.has(code); }
  wasReleased(code: string): boolean { return this.released.has(code); }

  anyDown(...codes: string[]): boolean { return codes.some((c) => this.keys.has(c)); }
  anyPressed(...codes: string[]): boolean { return codes.some((c) => this.pressed.has(c)); }

  reset(): void {
    this.keys.clear();
    this.pressed.clear();
    this.released.clear();
    this.mouse.left = false;
    this.mouse.right = false;
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
    this.mouse.leftReleased = false;
  }

  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
    this.mouse.leftPressed = false;
    this.mouse.rightPressed = false;
    this.mouse.leftReleased = false;
  }
}
