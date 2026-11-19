import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessController } from './access-controller';
import { createAutoLock, type AutoLock, type AutoLockReason } from './auto-lock';
import { bindAccessToBrowser, type BrowserEventSources } from './browser-binding';
import { createTestClock, START, type TestClock } from './test-clock';

const IDLE = 120_000;
const HIDDEN = 15_000;
let clock: TestClock;
let reasons: AutoLockReason[];
let autoLock: AutoLock;

beforeEach(() => {
  clock = createTestClock();
  reasons = [];
  autoLock = createAutoLock({
    clock,
    idleMs: IDLE,
    hiddenMs: HIDDEN,
    onExpire: (reason) => reasons.push(reason),
  });
  autoLock.start(false);
});

describe('inactividad: 2 min', () => {
  it('vence exactamente a los 2 min', () => {
    clock.advance(IDLE - 1);
    expect(reasons).toEqual([]);
    clock.advance(1);
    expect(reasons).toEqual(['idle']);
  });

  it('la actividad reinicia la cuenta', () => {
    clock.advance(IDLE - 1);
    autoLock.activity();
    clock.advance(IDLE - 1);
    expect(reasons).toEqual([]);
    clock.advance(1);
    expect(reasons).toEqual(['idle']);
  });

  it('si el temporizador se atrasó, la actividad tardía bloquea en vez de reiniciar', () => {
    clock.sleep(IDLE);
    autoLock.activity();
    expect(reasons).toEqual(['idle']);
  });

  it('vence una sola vez y limpia sus temporizadores', () => {
    clock.advance(IDLE * 3);
    expect(reasons).toEqual(['idle']);
    expect(clock.pendingTimers()).toBe(0);
  });

  it('stop cancela todo', () => {
    autoLock.stop();
    clock.advance(IDLE * 2);
    autoLock.activity();
    expect(autoLock.visible()).toBe(false);
    expect(reasons).toEqual([]);
    expect(clock.pendingTimers()).toBe(0);
  });
});

describe('segundo plano: 15 s', () => {
  it('menos de 15 s: no bloquea y reanuda la inactividad', () => {
    autoLock.hidden();
    clock.sleep(HIDDEN - 1);
    expect(autoLock.visible()).toBe(false);
    expect(reasons).toEqual([]);
    clock.advance(IDLE);
    expect(reasons).toEqual(['idle']);
  });

  it('15 s con los temporizadores congelados: bloquea al volver, de forma síncrona', () => {
    autoLock.hidden();
    clock.sleep(HIDDEN);
    expect(autoLock.visible()).toBe(true);
    expect(reasons).toEqual(['hidden']);
  });

  it('si el temporizador corre en segundo plano, bloquea sin esperar a volver', () => {
    autoLock.hidden();
    clock.advance(HIDDEN);
    expect(reasons).toEqual(['hidden']);
    expect(autoLock.visible()).toBe(false);
  });

  it('atrasar la hora mientras está oculta no evita el bloqueo', () => {
    autoLock.hidden();
    clock.setWall(START - 3_600_000);
    expect(autoLock.visible()).toBe(true);
    expect(reasons).toEqual(['hidden']);
  });

  it('el tiempo monótono basta aunque la hora de pared no avance', () => {
    autoLock.hidden();
    const start = clock.monotonic();
    vi.spyOn(clock, 'monotonic').mockImplementation(() => start + HIDDEN);
    expect(autoLock.visible()).toBe(true);
    expect(reasons).toEqual(['hidden']);
  });

  it('la actividad no cuenta mientras está oculta', () => {
    autoLock.hidden();
    clock.sleep(HIDDEN);
    autoLock.activity();
    expect(reasons).toEqual([]);
    expect(autoLock.visible()).toBe(true);
  });

  it('una sesión que arranca oculta cuenta como oculta', () => {
    autoLock.stop();
    autoLock.start(true);
    clock.sleep(HIDDEN);
    expect(autoLock.visible()).toBe(true);
  });
});

describe('conexión con el navegador', () => {
  function makeSources(state: { visibility: DocumentVisibilityState }) {
    const documentTarget = new EventTarget();
    const windowTarget = new EventTarget();
    const sources: BrowserEventSources = {
      document: Object.defineProperty(documentTarget, 'visibilityState', {
        get: () => state.visibility,
      }) as unknown as BrowserEventSources['document'],
      window: windowTarget as unknown as BrowserEventSources['window'],
    };
    return { documentTarget, windowTarget, sources };
  }

  const makeController = () => ({
    notifyHidden: vi.fn(),
    notifyVisible: vi.fn(),
    notifyActivity: vi.fn(),
    lock: vi.fn(),
  });

  it('traduce cada evento, y desconecta al final', () => {
    const state: { visibility: DocumentVisibilityState } = { visibility: 'visible' };
    const { documentTarget, windowTarget, sources } = makeSources(state);
    const controller = makeController();
    const dispose = bindAccessToBrowser(controller as unknown as AccessController, sources);
    expect(controller.notifyVisible).toHaveBeenCalledTimes(1);

    state.visibility = 'hidden';
    documentTarget.dispatchEvent(new Event('visibilitychange'));
    expect(controller.notifyHidden).toHaveBeenCalledTimes(1);

    windowTarget.dispatchEvent(new Event('pagehide'));
    documentTarget.dispatchEvent(new Event('freeze'));
    expect(controller.lock).toHaveBeenCalledTimes(2);
    expect(controller.lock).toHaveBeenCalledWith('pagehide');

    windowTarget.dispatchEvent(new Event('pointerdown'));
    windowTarget.dispatchEvent(new Event('keydown'));
    expect(controller.notifyActivity).toHaveBeenCalledTimes(2);

    dispose();
    windowTarget.dispatchEvent(new Event('pagehide'));
    windowTarget.dispatchEvent(new Event('pointerdown'));
    expect(controller.lock).toHaveBeenCalledTimes(2);
    expect(controller.notifyActivity).toHaveBeenCalledTimes(2);
  });

  it('si ya está oculta al conectar, cubre desde el inicio', () => {
    const { sources } = makeSources({ visibility: 'hidden' });
    const controller = makeController();
    bindAccessToBrowser(controller as unknown as AccessController, sources);
    expect(controller.notifyHidden).toHaveBeenCalledTimes(1);
  });
});

describe('ventana de segundo plano para el selector de archivos y la cámara (RF-06, §10.2)', () => {
  it('sin ventana, 15 s en segundo plano bloquean', () => {
    autoLock.hidden();
    clock.advance(HIDDEN);
    expect(reasons).toEqual(['hidden']);
  });

  it('con ventana de 120 s, volver a los 100 s no bloquea', () => {
    autoLock.allowBackground(120_000);
    autoLock.hidden();
    clock.advance(100_000);
    expect(autoLock.visible()).toBe(false);
    expect(reasons).toEqual([]);
  });

  it('la ventana tiene tope de 120 s aunque se pida más', () => {
    autoLock.allowBackground(600_000);
    autoLock.hidden();
    clock.advance(120_000);
    expect(reasons).toEqual(['hidden']);
  });

  it('con el teléfono suspendido (temporizadores congelados) se mide al volver', () => {
    autoLock.allowBackground(120_000);
    autoLock.hidden();
    clock.sleep(130_000);
    expect(autoLock.visible()).toBe(true);
    expect(reasons).toEqual(['hidden']);
  });

  it('caduca si el segundo plano no empieza a tiempo', () => {
    autoLock.allowBackground(60_000);
    clock.advance(61_000);
    autoLock.hidden();
    clock.advance(HIDDEN);
    expect(reasons).toEqual(['hidden']);
  });

  it('se consume al volver: el siguiente segundo plano usa otra vez 15 s', () => {
    autoLock.allowBackground(120_000);
    autoLock.hidden();
    clock.advance(30_000);
    expect(autoLock.visible()).toBe(false);
    autoLock.hidden();
    clock.advance(HIDDEN);
    expect(reasons).toEqual(['hidden']);
  });

  it('no hace nada si ya está en segundo plano o detenido', () => {
    autoLock.hidden();
    autoLock.allowBackground(120_000);
    clock.advance(HIDDEN);
    expect(reasons).toEqual(['hidden']);
  });
});
