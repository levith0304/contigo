import { describe, expect, it, vi } from 'vitest';
import { encodeUtf8, type RandomSource } from './bytes';
import { isUsableCredential, openCredential } from './credential';
import { deriveIkm, HKDF_INFO, kekFromIkm } from './kdf';
import { hex, importVectorDk, layerOne, layerTwo, metaWith, toHex, V, vectorKek } from './test-vectors';
import { unwrapDek, wrapWithDeviceKey, wrapWithKek } from './wrap';

const fixedRandom =
  (value: string): RandomSource =>
  () =>
    hex(value);

describe('vectores exactos del contrato §13', () => {
  it('PBKDF2: la salida es la del vector', async () => {
    const ikm = await deriveIkm(encodeUtf8(V.pin), hex(V.salt), V.iter);
    expect(toHex(ikm)).toBe(V.ikm);
  });

  it('KEK: HKDF con los parámetros del contrato da el valor del vector', async () => {
    expect(HKDF_INFO).toBe('contigo/v1/kek');
    const spy = vi.spyOn(crypto.subtle, 'deriveKey');
    const kek = await vectorKek();
    const params = spy.mock.calls[0]?.[0] as HkdfParams;
    spy.mockRestore();

    expect(kek.extractable).toBe(false);
    expect(params.name).toBe('HKDF');
    expect(params.hash).toBe('SHA-256');
    expect(toHex(params.salt as Uint8Array)).toBe(V.salt);
    expect(new TextDecoder().decode(params.info as Uint8Array)).toBe('contigo/v1/kek');

    // Mismo cálculo con salida legible: la KEK de producción no es extraíble.
    const material = await crypto.subtle.importKey('raw', hex(V.ikm), 'HKDF', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: hex(V.salt), info: encodeUtf8('contigo/v1/kek') },
      material,
      256,
    );
    expect(toHex(bits)).toBe(V.kek);
  });

  it('c1: la capa 1 da exactamente el vector, con la KEK de producción', async () => {
    const wrapped = await wrapWithKek(await vectorKek(), hex(V.dek), 1, fixedRandom(V.iv1));
    expect(toHex(wrapped.ct)).toBe(V.c1);
    expect(wrapped.ct.byteLength).toBe(48);
    expect(wrapped.layers).toBe(1);
  });

  it('c2: la capa 2 da exactamente el vector', async () => {
    const wrapped = await wrapWithDeviceKey(await importVectorDk(), layerOne(), 1, fixedRandom(V.iv2));
    expect(toHex(wrapped.ct)).toBe(V.c2);
    expect(wrapped.ct.byteLength).toBe(76);
    expect(wrapped.layers).toBe(2);
  });

  it('desenvuelve la DEK desde c1 y desde c2', async () => {
    const kek = await vectorKek();
    expect(toHex(await unwrapDek(layerOne(), 1, kek, null))).toBe(V.dek);
    expect(toHex(await unwrapDek(layerTwo(), 1, kek, await importVectorDk()))).toBe(V.dek);
  });

  it('el camino completo con el PIN del vector abre c2', async () => {
    const meta = metaWith(layerTwo(), await importVectorDk());
    expect(isUsableCredential(meta)).toBe(true);
    const opened = await openCredential(meta, encodeUtf8(V.pin));
    expect(opened && toHex(opened)).toBe(V.dek);
  });
});

describe('casos negativos del contrato §13: todos dan el mismo resultado, sin causa', () => {
  it('PIN incorrecto', async () => {
    const meta = metaWith(layerTwo(), await importVectorDk());
    await expect(openCredential(meta, encodeUtf8('135791'))).resolves.toBeNull();
  });

  it('PIN incorrecto es un fallo de autenticación de AES-GCM (OperationError)', async () => {
    const ikm = await deriveIkm(encodeUtf8('135791'), hex(V.salt), V.iter);
    const wrong = await kekFromIkm(ikm, hex(V.salt));
    await expect(unwrapDek(layerOne(), 1, wrong, null)).rejects.toMatchObject({ name: 'OperationError' });
  });

  it('AAD alterado: otro kid', async () => {
    const meta = metaWith(layerTwo(), await importVectorDk(), 2);
    await expect(openCredential(meta, encodeUtf8(V.pin))).resolves.toBeNull();
  });

  it('AAD alterado en la capa 1', async () => {
    await expect(unwrapDek(layerOne(), 2, await vectorKek(), null)).rejects.toMatchObject({
      name: 'OperationError',
    });
  });

  it.each([
    ['primer bit de ct', 0],
    ['último bit del tag', 75],
  ])('bit alterado en c2: %s', async (_name, index) => {
    const ct = hex(V.c2);
    ct[index] = (ct[index] as number) ^ 1;
    const meta = metaWith({ layers: 2, iv: hex(V.iv2), ct: ct.buffer }, await importVectorDk());
    await expect(openCredential(meta, encodeUtf8(V.pin))).resolves.toBeNull();
  });

  it('bit alterado en c1', async () => {
    const ct = hex(V.c1);
    ct[10] = (ct[10] as number) ^ 1;
    const meta = metaWith({ layers: 1, iv: hex(V.iv1), ct: ct.buffer }, null);
    await expect(openCredential(meta, encodeUtf8(V.pin))).resolves.toBeNull();
  });

  it('IV alterado', async () => {
    const iv = hex(V.iv2);
    iv[0] = (iv[0] as number) ^ 1;
    const meta = metaWith({ layers: 2, iv, ct: hex(V.c2).buffer }, await importVectorDk());
    await expect(openCredential(meta, encodeUtf8(V.pin))).resolves.toBeNull();
  });

  it('DK de otro dispositivo', async () => {
    const other = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const meta = metaWith(layerTwo(), other);
    await expect(openCredential(meta, encodeUtf8(V.pin))).resolves.toBeNull();
  });

  it('iter distinto al guardado', async () => {
    const meta = metaWith(layerOne(), null);
    meta.kdf.iter = 600_001;
    await expect(openCredential(meta, encodeUtf8(V.pin))).resolves.toBeNull();
  });
});
