/**
 * RF-19 / AC-2.10: el aviso explica qué se guarda, dónde y cómo se protege, en lenguaje sencillo,
 * sin la marca (modo discreto) y con cifras que coinciden con el código.
 * "Lenguaje sencillo" se mide con una aproximación (oraciones cortas, sin tecnicismos). No
 * sustituye la revisión jurídica ni la prueba con personas.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_AUTOLOCK_HIDDEN_MS, DEFAULT_AUTOLOCK_IDLE_MS } from '../../core/crypto/credential';
import { MAX_BACKGROUND_GRACE_MS } from '../../core/lock/auto-lock';
import { pauseForFails } from '../../core/lock/policy';
import { PRIVACY_SECTIONS, PRIVACY_STATUS, PRIVACY_SUMMARY, privacyPlainText } from './privacy-text';

const text = privacyPlainText();
const sectionIds = PRIVACY_SECTIONS.map((section) => section.id);

/** Oraciones de todo el aviso: cada línea, partida por punto, signo de interrogación o dos puntos. */
const sentences = text
  .split('\n')
  .flatMap((line) => line.split(/(?<=[.?!:])\s+/))
  .map((sentence) => sentence.trim())
  .filter((sentence) => sentence !== '');
const words = (sentence: string): number => sentence.split(/\s+/).filter((word) => /\p{L}|\d/u.test(word)).length;

describe('temas obligatorios (RF-19)', () => {
  it('qué se guarda, dónde y cómo se protege', () => {
    expect(sectionIds).toEqual(expect.arrayContaining(['que-se-guarda', 'que-mas', 'donde', 'como-se-protege']));
  });

  it('AC-4.11: dice que el enlace revisado pasa por el servidor y se envía a Google', () => {
    const links = PRIVACY_SECTIONS.find((section) => section.id === 'enlaces');
    const said = [...(links?.paragraphs ?? []), ...(links?.items ?? [])].join(' ');
    expect(said).toMatch(/pasa por nuestro servidor/);
    expect(said).toMatch(/Google/);
    expect(said).toMatch(/no guarda el enlace/);
  });

  it('dice qué pasaría con una cuenta (Fase 6)', () => {
    const future = PRIVACY_SECTIONS.find((section) => section.id === 'futuro');
    expect(future?.paragraphs?.join(' ')).toMatch(/cuenta/);
  });

  it('explica límites, lo que queda fuera de la app y cómo borrar', () => {
    expect(sectionIds).toEqual(expect.arrayContaining(['limites', 'fuera', 'borrar']));
    expect(text).toMatch(/PDF.*no están cifrados/i);
    expect(text).toMatch(/registro de llamadas/);
    expect(text).toMatch(/Olvidé mi PIN/);
  });

  it('no inventa al responsable: lo marca como pendiente y el aviso sigue en borrador', () => {
    const owner = PRIVACY_SECTIONS.find((section) => section.id === 'responsable');
    expect(owner?.paragraphs?.join(' ')).toMatch(/^Pendiente/);
    expect(PRIVACY_STATUS).toBe('draft');
  });
});

describe('las cifras coinciden con el código', () => {
  it('autobloqueo: 2 minutos sin uso y 15 segundos en segundo plano', () => {
    expect(DEFAULT_AUTOLOCK_IDLE_MS).toBe(2 * 60_000);
    expect(DEFAULT_AUTOLOCK_HIDDEN_MS).toBe(15_000);
    expect(text).toContain('2 minutos sin uso, o 15 segundos en segundo plano');
  });

  it('las pausas empiezan tras 5 intentos fallidos', () => {
    expect(pauseForFails(4)).toBe(0);
    expect(pauseForFails(5)).toBeGreaterThan(0);
    expect(text).toContain('Tras 5 intentos fallidos');
  });

  it('al elegir una foto espera hasta 2 minutos', () => {
    expect(MAX_BACKGROUND_GRACE_MS).toBe(2 * 60_000);
    expect(text).toContain('hasta 2 minutos');
  });
});

describe('lenguaje sencillo (aproximación)', () => {
  it('ninguna oración pasa de 30 palabras y el promedio es de 16 o menos', () => {
    const long = sentences.filter((sentence) => words(sentence) > 30);
    expect(long).toEqual([]);
    const average = sentences.reduce((total, sentence) => total + words(sentence), 0) / sentences.length;
    expect(average).toBeLessThanOrEqual(16);
  });

  it('sin tecnicismos (palabra completa: "deshacer" no cuenta como "SHA")', () => {
    for (const term of ['IndexedDB', 'localStorage', 'AES', 'PBKDF2', 'SHA', 'SHA-256', 'DEK', 'KDF', 'hash', 'metadatos', 'service worker']) {
      // Los términos solo tienen letras, dígitos, espacios y guiones: no hace falta escaparlos.
      const found = new RegExp(`(^|[^\\p{L}])${term}([^\\p{L}]|$)`, 'iu').test(text);
      expect({ term, found }).toEqual({ term, found: false });
    }
  });

  it('el resumen cabe en 5 frases cortas', () => {
    expect(PRIVACY_SUMMARY.length).toBeLessThanOrEqual(5);
    for (const line of PRIVACY_SUMMARY) expect(words(line)).toBeLessThanOrEqual(12);
  });
});

describe('modo discreto', () => {
  it('no nombra la marca', () => {
    expect(text).not.toMatch(/contigo/i);
  });
});
