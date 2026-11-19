/**
 * Integración UI ↔ CORE (AC-1.6): el modelo de la pantalla "Ingresar PIN" se alimenta del
 * controlador REAL de `core/lock` con reloj simulado. Si el CORE dice pausa, la UI desactiva el
 * teclado y muestra la cuenta regresiva; la UI no calcula ninguna espera por su cuenta.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHarness, PIN, SECOND, WRONG, type Harness } from '../../core/lock/test-harness';
import { createOutcome, enterModel, unlockResultMessage } from './pin-model';

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
  await h.setUpLocked();
});
afterEach(() => h.dispose());

const model = () => enterModel(h.controller.getSnapshot());

async function fail(times: number): Promise<void> {
  for (let i = 0; i < times; i++) await h.controller.unlock(WRONG);
}

describe('Ingresar PIN: mensajes por fallo (fase-1-pantallas §11.3)', () => {
  it('sin fallos: teclado activo, sin mensaje', () => {
    expect(model()).toMatchObject({ inputDisabled: false, paused: false, countdown: null, message: null });
  });

  it.each([
    [1, 'PIN incorrecto. Inténtalo de nuevo.'],
    [2, 'PIN incorrecto. Inténtalo de nuevo.'],
    [3, 'PIN incorrecto. Te quedan 2 intentos antes de una pausa.'],
    [4, 'PIN incorrecto. Te queda 1 intento antes de una pausa.'],
  ])('fallo %i: "%s" y teclado activo', async (fails, text) => {
    await fail(fails);
    expect(model().message?.text).toBe(text);
    expect(model().inputDisabled).toBe(false);
  });
});

describe('Ingresar PIN: pausas de D-02 controladas por el CORE', () => {
  it('quinto fallo: teclado inactivo y cuenta regresiva de 0:30', async () => {
    await fail(5);
    expect(model()).toMatchObject({ inputDisabled: true, paused: true, countdown: '0:30' });
    expect(model().message?.text).toBe('PIN incorrecto. Espera 0:30 para intentar de nuevo.');
  });

  it('la cuenta regresiva avanza con el reloj del CORE y al terminar reactiva el teclado', async () => {
    await fail(5);
    // El CORE guarda el estado y DESPUÉS publica cada segundo (asíncrono): se espera la publicación.
    h.clock.advance(12 * SECOND);
    await vi.waitFor(() => expect(model().countdown).toBe('0:18'));
    h.clock.advance(17 * SECOND);
    await vi.waitFor(() => expect(model()).toMatchObject({ inputDisabled: true, countdown: '0:01' }));
    h.clock.advance(1 * SECOND);
    await vi.waitFor(() => expect(model()).toMatchObject({ inputDisabled: false, paused: false, countdown: null }));
    expect(model().message).toEqual({ tone: 'info', text: 'Ya puedes intentar de nuevo.' });
  });

  it.each([
    [6, '1:00'],
    [7, '5:00'],
    [8, '15:00'],
    [9, '15:00'],
    [10, '15:00'],
  ])('fallo %i: pausa de %s (tope de 15 min, D-02)', async (fails, countdown) => {
    for (let i = 0; i < fails; i++) {
      await h.controller.unlock(WRONG);
      const view = h.controller.getSnapshot().lockout;
      if (view?.paused === true && i < fails - 1) h.clock.advance(view.remainingMs);
    }
    expect(model().countdown).toBe(countdown);
    expect(model().inputDisabled).toBe(true);
  });

  it('durante la pausa, un intento desde la UI no se cuenta ni abre', async () => {
    await fail(5);
    const result = await h.controller.unlock(PIN);
    expect(result.status).toBe('paused');
    expect(unlockResultMessage(result)).toBeNull();
    expect((await h.stored()).lockout.fails).toBe(5);
    expect(h.controller.getDek()).toBeNull();
  });

  it('cerrar y volver a abrir la app conserva la pausa (persistida por el CORE)', async () => {
    await fail(5);
    h.clock.advance(10 * SECOND);
    h.controller.dispose();
    h.controller = h.make();
    await h.controller.refresh();
    expect(model()).toMatchObject({ inputDisabled: true, countdown: '0:20' });
  });

  it('tras la pausa, el PIN correcto abre y el modelo deja de mostrar avisos', async () => {
    await fail(5);
    h.clock.advance(30 * SECOND);
    await expect(h.controller.unlock(PIN)).resolves.toMatchObject({ status: 'unlocked' });
    expect(h.controller.getSnapshot().phase).toBe('unlocked');
  });
});

describe('mensajes de resultado', () => {
  it('formato inválido no cuenta como intento y avisa', async () => {
    const result = await h.controller.unlock('12');
    expect(unlockResultMessage(result)?.text).toBe('Escribe al menos 4 dígitos.');
    expect((await h.stored()).lockout.fails).toBe(0);
  });

  it('alta: PIN débil y no coincidente se traducen desde el rechazo del CORE', async () => {
    const fresh = await createHarness();
    await fresh.controller.refresh();
    const weak = await fresh.controller.createCredential({ secret: { mode: 'pin', value: '1234' }, confirmation: '1234' });
    expect(createOutcome('pin', weak)).toEqual({ kind: 'rejected', text: 'Ese PIN es muy fácil de adivinar. Elige otro.' });
    const mismatch = await fresh.controller.createCredential({ secret: { mode: 'pin', value: '284751' }, confirmation: '284750' });
    expect(createOutcome('pin', mismatch)).toEqual({ kind: 'rejected', text: 'No coinciden. Vuelve a escribir tu PIN.' });
    fresh.dispose();
  });
});
