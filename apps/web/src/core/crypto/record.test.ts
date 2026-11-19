/**
 * Sobre de registro v1 (`encrypted-record-format.md` §4, §5 y §13). AC-2.2: el descifrado recupera
 * el original y un sobre alterado se rechaza.
 */
import { describe, expect, it } from 'vitest';
import type { EncryptedRecordV1 } from '../storage/types';
import { encodeUtf8, type RandomSource } from './bytes';
import type { ActiveDek } from './credential';
import {
  framePayload,
  openRecord,
  packEvidence,
  RecordCryptoError,
  recordAad,
  sealRecord,
  unframePayload,
  unpackEvidence,
} from './record';
import { hex, toHex, V } from './test-vectors';

/** Registro `incident` del contrato §13. */
const R = {
  id: '123e4567-e89b-42d3-a456-426614174000',
  aad: '123e4567-e89b-42d3-a456-426614174000|incident|1|1',
  payload: '{"date":"2026-01-02T03:04:05Z","platform":"test","description":"prueba"}',
  iv: '101112131415161718191a1b',
  ct:
    '20ddff5a346176e7073d051ef6fa90135ba0e4691838354690097cd3b8f2b2de774dddbd9776b03efe7352c27e13acf9350eecdca5d03f3d' +
    'bd1ed397c4a7dad08aaefa9d57748974ccb9e94e98e5edbcf505ae9441ac5898af9e1cffec846f86302189d8d800eeeeb31031560b3d9147' +
    '1d94fe09d609e917d43e770744b90d1af1747736b056f510c0cd05f9617a489c20f5ebdd5c9b212efc942251ab6469fd2c51789c2c259efd' +
    '06e0ff757b033be9670524270c6fc3eae3ec1670305b80309c2cf430bf5ae2692ae8cdaf72efdf4dff4968f66e13ca35a0d9e14b2a65a367' +
    '3a1a84b4c8b83a9b9976ac2d62c4bbe3c8c651f4762ffbc1e4c834eb4af9843d07d57081edfa6461c39d898ec65d8f03',
};

const vectorDek = async (kid = 1): Promise<ActiveDek> => ({
  kid,
  key: await crypto.subtle.importKey('raw', hex(V.dek), 'AES-GCM', false, ['encrypt', 'decrypt']),
});
const fixedIv: RandomSource = () => hex(R.iv);
const vectorRecord = (): EncryptedRecordV1 => ({
  id: R.id,
  kind: 'incident',
  v: 1,
  kid: 1,
  iv: hex(R.iv),
  ct: hex(R.ct).buffer,
});
const text = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

async function expectCorrupt(promise: Promise<unknown>): Promise<void> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(RecordCryptoError);
  expect(error).toMatchObject({ code: 'corrupt' });
}

describe('vector exacto del contrato §13', () => {
  it('AAD con la forma id|kind|v|kid', () => {
    expect(text(recordAad(R.id, 'incident', 1, 1))).toBe(R.aad);
  });

  it('cifrar con el IV del vector produce exactamente el ct del vector (272 B)', async () => {
    const record = await sealRecord({
      id: R.id,
      kind: 'incident',
      dek: await vectorDek(),
      payload: encodeUtf8(R.payload),
      random: fixedIv,
    });
    expect(record).toMatchObject({ id: R.id, kind: 'incident', v: 1, kid: 1 });
    expect(toHex(record.iv)).toBe(R.iv);
    expect(record.ct.byteLength).toBe(272);
    expect(toHex(record.ct)).toBe(R.ct);
  });

  it('descifrar el vector devuelve el payload original', async () => {
    expect(text(await openRecord(vectorRecord(), await vectorDek()))).toBe(R.payload);
  });
});

describe('sobre alterado: se rechaza sin distinguir la causa (AC-2.2)', () => {
  it('un bit cambiado en ct', async () => {
    const record = vectorRecord();
    const ct = new Uint8Array(record.ct);
    ct[100] = (ct[100] as number) ^ 0x01;
    await expectCorrupt(openRecord({ ...record, ct: ct.buffer }, await vectorDek()));
  });

  it('un bit cambiado en la etiqueta (últimos 16 B)', async () => {
    const record = vectorRecord();
    const ct = new Uint8Array(record.ct);
    ct[ct.length - 1] = (ct[ct.length - 1] as number) ^ 0x80;
    await expectCorrupt(openRecord({ ...record, ct: ct.buffer }, await vectorDek()));
  });

  it('IV alterado', async () => {
    const iv = hex(R.iv);
    iv[0] = (iv[0] as number) ^ 0x01;
    await expectCorrupt(openRecord({ ...vectorRecord(), iv }, await vectorDek()));
  });

  it('el ct movido a otro id', async () => {
    await expectCorrupt(
      openRecord({ ...vectorRecord(), id: '7c9e6679-7425-40de-944b-e07fc1f90ae7' }, await vectorDek()),
    );
  });

  it('el kind cambiado', async () => {
    await expectCorrupt(openRecord({ ...vectorRecord(), kind: 'evidence' }, await vectorDek()));
  });

  it('el kid rotulado con otro número', async () => {
    await expectCorrupt(openRecord({ ...vectorRecord(), kid: 2 }, await vectorDek(2)));
  });

  it('ct truncado', async () => {
    await expectCorrupt(openRecord({ ...vectorRecord(), ct: hex(R.ct).slice(0, 200).buffer }, await vectorDek()));
  });

  it('otra DEK', async () => {
    const other: ActiveDek = {
      kid: 1,
      key: await crypto.subtle.importKey('raw', new Uint8Array(32).fill(9), 'AES-GCM', false, ['encrypt', 'decrypt']),
    };
    await expectCorrupt(openRecord(vectorRecord(), other));
  });

  it('kid distinto a la DEK de la sesión: key-unavailable, sin intentar descifrar', async () => {
    await expect(openRecord({ ...vectorRecord(), kid: 3 }, await vectorDek(1))).rejects.toMatchObject({
      code: 'key-unavailable',
    });
  });

  it('v desconocido', async () => {
    await expectCorrupt(openRecord({ ...vectorRecord(), v: 2 as never }, await vectorDek()));
  });
});

describe('enmarcado y relleno (§5)', () => {
  it('rellena a múltiplos de 256 (incident) y 4096 (evidence)', async () => {
    const dek = await vectorDek();
    for (const length of [0, 1, 252, 253, 1000]) {
      const record = await sealRecord({ id: R.id, kind: 'incident', dek, payload: new Uint8Array(length) });
      expect((record.ct.byteLength - 16) % 256).toBe(0);
    }
    const evidence = await sealRecord({ id: R.id, kind: 'evidence', dek, payload: new Uint8Array(5000) });
    expect(evidence.ct.byteLength - 16).toBe(8192);
  });

  it('la longitud no se filtra: textos de 10 y 200 caracteres dan el mismo tamaño', async () => {
    const dek = await vectorDek();
    const short = await sealRecord({ id: R.id, kind: 'incident', dek, payload: encodeUtf8('a'.repeat(10)) });
    const long = await sealRecord({ id: R.id, kind: 'incident', dek, payload: encodeUtf8('a'.repeat(200)) });
    expect(short.ct.byteLength).toBe(long.ct.byteLength);
  });

  it('relleno distinto de cero = corrupción', () => {
    const framed = framePayload(encodeUtf8('hola'), 256);
    expect(text(unframePayload(framed))).toBe('hola');
    framed[200] = 1;
    expect(() => unframePayload(framed)).toThrow(RecordCryptoError);
  });

  it('longitud declarada mayor que el plaintext = corrupción', () => {
    const framed = framePayload(encodeUtf8('hola'), 256);
    new DataView(framed.buffer).setUint32(0, 9999, false);
    expect(() => unframePayload(framed)).toThrow(RecordCryptoError);
  });

  it('más de 16 MiB: too-large antes de cifrar', async () => {
    await expect(
      sealRecord({ id: R.id, kind: 'evidence', dek: await vectorDek(), payload: new Uint8Array(16 * 1024 * 1024) }),
    ).rejects.toMatchObject({ code: 'too-large' });
  });
});

describe('IV (§6)', () => {
  it('cada cifrado usa un IV nuevo, también para el mismo id y el mismo contenido', async () => {
    const dek = await vectorDek();
    const ivs = new Set<string>();
    const cts = new Set<string>();
    for (let index = 0; index < 50; index += 1) {
      const record = await sealRecord({ id: R.id, kind: 'incident', dek, payload: encodeUtf8(R.payload) });
      ivs.add(toHex(record.iv));
      cts.add(toHex(record.ct));
    }
    expect(ivs.size).toBe(50);
    expect(cts.size).toBe(50);
  });
});

describe('payload de evidencia (§5)', () => {
  it('u32be(len(meta)) ‖ meta ‖ bytes, ida y vuelta', () => {
    const meta = encodeUtf8('{"mime":"image/png"}');
    const file = new Uint8Array([1, 2, 3, 0, 0, 255]);
    const unpacked = unpackEvidence(packEvidence(meta, file));
    expect(text(unpacked.meta)).toBe('{"mime":"image/png"}');
    expect([...unpacked.file]).toEqual([...file]);
  });

  it('longitud de meta imposible = corrupción', () => {
    const packed = packEvidence(encodeUtf8('{}'), new Uint8Array(4));
    new DataView(packed.buffer).setUint32(0, 9999, false);
    expect(() => unpackEvidence(packed)).toThrow(RecordCryptoError);
  });
});
