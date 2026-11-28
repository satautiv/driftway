// Screen stack (#35) with push / pop / replace and a back() the browser back gesture uses
// now and the Android back button uses later (#55).

export interface Screen {
  readonly id: string;
  readonly el: HTMLElement;
  /** Called each time the screen becomes the top one. */
  show?(): void;
  hide?(): void;
}

export interface RouterOptions {
  /** Mirror the stack in browser history so the back button/gesture pops screens. Default true. */
  history?: boolean;
}

export class Router {
  private readonly stack: Screen[] = [];
  private readonly useHistory: boolean;
  /** Called after the top screen changes. */
  onChange: ((top: Screen | undefined) => void) | null = null;

  constructor(
    private readonly root: HTMLElement,
    opts: RouterOptions = {},
  ) {
    this.useHistory = opts.history ?? true;
    if (this.useHistory) {
      window.history.replaceState({ driftway: 0 }, '');
      window.addEventListener('popstate', (e: PopStateEvent) => {
        const depth = (e.state as { driftway?: number } | null)?.driftway ?? 0;
        while (this.stack.length - 1 > depth && this.stack.length > 1) this.popScreen();
      });
    }
  }

  get top(): Screen | undefined {
    return this.stack[this.stack.length - 1];
  }

  get depth(): number {
    return this.stack.length;
  }

  ids(): string[] {
    return this.stack.map((s) => s.id);
  }

  push(screen: Screen): void {
    this.top?.hide?.();
    if (this.top) this.top.el.hidden = true;
    this.stack.push(screen);
    this.mount(screen);
    if (this.useHistory && this.stack.length > 1) {
      window.history.pushState({ driftway: this.stack.length - 1 }, '');
    }
    this.onChange?.(screen);
  }

  /** Swap the top screen without growing the stack (or history). */
  replace(screen: Screen): void {
    const old = this.stack.pop();
    if (old) this.unmount(old);
    this.stack.push(screen);
    this.mount(screen);
    this.onChange?.(screen);
  }

  /** Go back one screen. Returns false at the bottom (Android then asks before quitting). */
  back(): boolean {
    if (this.stack.length <= 1) return false;
    if (this.useHistory) window.history.back();
    else this.popScreen();
    return true;
  }

  private popScreen(): void {
    const old = this.stack.pop();
    if (old) this.unmount(old);
    const top = this.top;
    if (top) {
      top.el.hidden = false;
      top.show?.();
    }
    this.onChange?.(top);
  }

  private mount(s: Screen): void {
    s.el.hidden = false;
    if (!s.el.isConnected) this.root.append(s.el);
    s.show?.();
  }

  private unmount(s: Screen): void {
    s.hide?.();
    s.el.remove();
  }
}
