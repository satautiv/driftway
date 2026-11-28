// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { Router, type Screen } from '../../src/ui/router';

function screen(id: string, log: string[]): Screen {
  const el = document.createElement('section');
  return {
    id,
    el,
    show: () => log.push(`show:${id}`),
    hide: () => log.push(`hide:${id}`),
  };
}

describe('router back stack', () => {
  it('pushes, pops and replaces screens', () => {
    const root = document.body.appendChild(document.createElement('div'));
    const log: string[] = [];
    const r = new Router(root, { history: false });
    const a = screen('a', log);
    const b = screen('b', log);
    const c = screen('c', log);
    r.push(a);
    r.push(b);
    expect(r.ids()).toEqual(['a', 'b']);
    expect(a.el.hidden).toBe(true);
    expect(b.el.isConnected).toBe(true);
    r.replace(c);
    expect(r.ids()).toEqual(['a', 'c']);
    expect(b.el.isConnected).toBe(false);
    expect(r.back()).toBe(true);
    expect(r.ids()).toEqual(['a']);
    expect(a.el.hidden).toBe(false);
    expect(r.back()).toBe(false);
    expect(log).toEqual(['show:a', 'hide:a', 'show:b', 'hide:b', 'show:c', 'hide:c', 'show:a']);
  });

  it('mirrors the stack in browser history, so the back gesture pops a screen', async () => {
    const root = document.createElement('div');
    const r = new Router(root);
    r.push(screen('levels', []));
    r.push(screen('play', []));
    expect(window.history.state).toEqual({ driftway: 1 });
    r.back();
    await new Promise((res) => setTimeout(res, 50));
    expect(r.ids()).toEqual(['levels']);
  });
});
