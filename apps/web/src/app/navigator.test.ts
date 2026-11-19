import { describe, expect, it } from 'vitest';
import { createNavigator, DOUBLE_BACK_MS, GUARD_URL, type NavHistory } from './navigator';

/** Historial de sesión simulado: entradas con estado y URL, y un índice actual. */
function fakeHistory(startUrl = '/') {
  const entries: Array<{ state: unknown; url: string }> = [{ state: null, url: startUrl }];
  let index = 0;
  const history: NavHistory & { readonly length: number } = {
    get state() {
      return entries[index]?.state ?? null;
    },
    get length() {
      return entries.length;
    },
    pushState(state, _u, url) {
      entries.splice(index + 1);
      entries.push({ state, url: String(url) });
      index += 1;
    },
    replaceState(state, _u, url) {
      entries[index] = { state, url: String(url) };
    },
  };
  const location = {
    get hash() {
      const url = entries[index]?.url ?? '';
      const at = url.indexOf('#');
      return at === -1 ? '' : url.slice(at);
    },
  };
  const back = (): unknown => {
    index -= 1;
    return entries[index]?.state;
  };
  return { history, location, entries, back, index: () => index };
}

function manualTimers() {
  let pending: (() => void) | null = null;
  return {
    setTimer: (fn: () => void) => {
      pending = fn;
      return 1;
    },
    clearTimer: () => {
      pending = null;
    },
    fire: () => pending?.(),
  };
}

describe('protocolo de historial (AC-1.4)', () => {
  it('al arrancar crea la guarda con URL neutra y una sola entrada superior', () => {
    const h = fakeHistory('/#/a4');
    const nav = createNavigator(h);
    expect(h.entries.map((e) => e.url)).toEqual([GUARD_URL, '/#/a4']);
    expect(nav.getSnapshot().route).toBe('/a4');
  });

  it('navegar 8 veces no agrega entradas: solo hay G y T', () => {
    const h = fakeHistory();
    const nav = createNavigator(h);
    for (const route of ['/a1', '/a2', '/a2/1', '/a4', '/a5', '/i1', '/a2/3', '/p1']) nav.go(route);
    expect(h.history.length).toBe(2);
    expect(h.entries[0]?.url).toBe(GUARD_URL);
  });

  it('una recarga en T no crea otra guarda', () => {
    const h = fakeHistory();
    createNavigator(h).go('/a1');
    createNavigator(h);
    expect(h.history.length).toBe(2);
  });

  it('Atrás del sistema regresa a la pantalla anterior real y recrea T', () => {
    const h = fakeHistory();
    const nav = createNavigator(h);
    nav.go('/a1');
    nav.go('/a4');
    expect(nav.handlePopState(h.back())).toBe(true);
    expect(nav.getSnapshot().route).toBe('/a1');
    expect(h.history.length).toBe(2);
    expect(h.location.hash).toBe('#/a1');
  });

  it('la flecha de la barra y el Atrás del sistema dan el mismo resultado', () => {
    const h = fakeHistory();
    const nav = createNavigator(h);
    nav.go('/a2');
    nav.go('/a2/3');
    nav.back();
    expect(nav.getSnapshot().route).toBe('/a2');
  });

  it('sin pila en memoria (tras recargar) usa el Atrás lógico', () => {
    const h = fakeHistory('/#/a2/2');
    const nav = createNavigator(h);
    nav.back();
    expect(nav.getSnapshot().route).toBe('/a2');
  });

  it('las redirecciones por estado no agregan paso al Atrás', () => {
    const h = fakeHistory();
    const nav = createNavigator(h);
    nav.go('/d1');
    nav.go('/p1', { replace: true });
    nav.back();
    expect(nav.getSnapshot().route).toBe('/');
  });

  it('Atrás en Inicio: primer toque arma la salida y, sin segundo toque, se recupera', () => {
    const h = fakeHistory();
    const t = manualTimers();
    const nav = createNavigator({ ...h, setTimer: t.setTimer, clearTimer: t.clearTimer });
    expect(nav.handlePopState(h.back())).toBe(true);
    expect(nav.getSnapshot().exitArmed).toBe(true);
    t.fire();
    expect(nav.getSnapshot().exitArmed).toBe(false);
    expect(h.history.length).toBe(2);
    expect(DOUBLE_BACK_MS).toBe(4_000);
  });

  it('ignora popstate que no es de la guarda', () => {
    const nav = createNavigator(fakeHistory());
    expect(nav.handlePopState({ otro: true })).toBe(false);
  });

  it('las marcas de estado nunca llevan datos', () => {
    const h = fakeHistory();
    const nav = createNavigator(h);
    nav.go('/a5');
    for (const entry of h.entries) expect(Object.keys(entry.state as object)).toEqual(['n']);
  });
});

describe('acceso directo (Etapa 3)', () => {
  it('al abrir la app sin ruta, la primera pantalla es Inicio', () => {
    const h = fakeHistory('/');
    expect(createNavigator(h).getSnapshot().route).toBe('/');
    expect(h.location.hash).toBe('#/');
  });

  it('la guarda bajo la app es la pantalla de salida', () => {
    expect(GUARD_URL).toBe('/s/');
  });
});

describe('regresión: URL absoluta de la entrada superior', () => {
  it('ninguna entrada de la app queda bajo la URL de salida', () => {
    const h = fakeHistory();
    const nav = createNavigator(h);
    nav.go('/a1');
    nav.handlePopState(h.back());
    for (const entry of h.entries.slice(1)) expect(entry.url.startsWith('/#/')).toBe(true);
  });
});
