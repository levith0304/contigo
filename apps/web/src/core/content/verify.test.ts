import { beforeAll, describe, expect, it } from 'vitest';
import { makeManifest } from '../storage/test-fixtures';
import { encode, flip, fromHex, generatePair, makeRelease, type Buf } from './test-support';
import {
  importContentPublicKey,
  parseContentDescriptor,
  verifyContentPackage,
  verifyManifestSignature,
  verifyPackageHash,
} from './verify';

/** Firmado con `node:crypto` (OpenSSL), no con WebCrypto. La llave privada se descartó. */
const FOREIGN = {"pub":"0427f5c47e03625d255fdb2be5841bf3a7cf0edda1db2efaee993af304fb9365db6837e26a594613c645ca88ea746a01e8cdf13ded938d36de135d88dcef132ede","pkg":"{\"schemaVersion\":1,\"version\":7}","descriptor":"{\"v\":1,\"version\":7,\"schemaVersion\":1,\"size\":31,\"sha256\":\"44fc57a1c4c74949de19ca7a6b8290f014d3744706634206bcb2a0df2e9bef65\"}","signature":"cc3a3fd195459f46937a8d00109f060ed12dfd7bdec75d709aecde190fa47cacb00f8966f9493b2f06dbe34238917c5727e9b7cc5333d719ada18c0951312bad"};

let pair: CryptoKeyPair;
let other: CryptoKeyPair;
const release = (version = 2, overrides: Record<string, unknown> = {}) =>
  makeRelease(pair.privateKey, version, overrides);

beforeAll(async () => {
  pair = await generatePair();
  other = await generatePair();
});

describe('paquete válido', () => {
  it('se acepta y devuelve lo que necesita el repositorio', async () => {
    const result = await verifyContentPackage(await release(), [pair.publicKey]);
    expect(result).toMatchObject({ ok: true, version: 2, schemaVersion: 1 });
    if (result.ok) expect(result.manifest).toEqual(makeManifest(2));
  });

  it('acepta una firma de otra implementación (OpenSSL), formato r‖s', async () => {
    const key = await importContentPublicKey(fromHex(FOREIGN.pub));
    const result = await verifyContentPackage(
      {
        descriptorBytes: encode(FOREIGN.descriptor),
        signature: fromHex(FOREIGN.signature),
        packageBytes: encode(FOREIGN.pkg),
      },
      [key],
    );
    expect(result).toMatchObject({ ok: true, version: 7 });
  });

  it('admite dos llaves fijadas, para rotar', async () => {
    const parts = await release();
    await expect(
      verifyManifestSignature(parts.descriptorBytes, parts.signature, [other.publicKey, pair.publicKey]),
    ).resolves.toBe(true);
  });
});

describe('firma inválida: se rechaza', () => {
  it.each([
    ['primer bit', (s: Buf) => flip(s, 0)],
    ['último bit', (s: Buf) => flip(s, 63)],
    ['corta', (s: Buf) => s.slice(0, 63)],
    ['vacía', () => new Uint8Array(0)],
    ['ceros', () => new Uint8Array(64)],
    ['DER en vez de r‖s', () => new Uint8Array(71).fill(48)],
  ])('%s', async (_name, change) => {
    const parts = await release();
    const result = await verifyContentPackage({ ...parts, signature: change(parts.signature) }, [pair.publicKey]);
    expect(result).toEqual({ ok: false, reason: 'signature' });
  });

  it('otra llave', async () => {
    expect(await verifyContentPackage(await release(), [other.publicKey])).toEqual({ ok: false, reason: 'signature' });
  });

  it('sin llaves', async () => {
    expect(await verifyContentPackage(await release(), [])).toEqual({ ok: false, reason: 'signature' });
  });

  it('descriptor alterado tras firmar', async () => {
    const parts = await release();
    const altered = { ...parts, descriptorBytes: flip(parts.descriptorBytes, 5) };
    expect(await verifyContentPackage(altered, [pair.publicKey])).toEqual({ ok: false, reason: 'signature' });
  });

  it('firma sin el contexto: no vale una firma hecha para otro fin', async () => {
    const parts = await release();
    const bare = new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, parts.descriptorBytes),
    );
    expect(await verifyContentPackage({ ...parts, signature: bare }, [pair.publicKey])).toEqual({
      ok: false,
      reason: 'signature',
    });
  });
});

describe('hash o paquete inválido: se rechaza', () => {
  it('un bit del paquete: mismo tamaño', async () => {
    const parts = await release();
    const altered = { ...parts, packageBytes: flip(parts.packageBytes, 20) };
    expect(await verifyContentPackage(altered, [pair.publicKey])).toEqual({ ok: false, reason: 'hash' });
  });

  it('teléfono cambiado: el caso de T-34', async () => {
    const parts = await release();
    const text = new TextDecoder().decode(parts.packageBytes).replace('55 5533 5533', '55 0000 0000');
    const result = await verifyContentPackage({ ...parts, packageBytes: encode(text) }, [pair.publicKey]);
    expect(result).toEqual({ ok: false, reason: 'hash' });
  });

  it('otro tamaño', async () => {
    const parts = await release();
    const altered = { ...parts, packageBytes: parts.packageBytes.slice(1) };
    expect(await verifyContentPackage(altered, [pair.publicKey])).toEqual({ ok: false, reason: 'hash' });
  });

  it('versión firmada distinta de la del contenido: no se salta el control de retroceso', async () => {
    const parts = await release(2, { version: 9 });
    expect(await verifyContentPackage(parts, [pair.publicKey])).toEqual({ ok: false, reason: 'package' });
  });

  it('firmado pero con campos de más: el descriptor no se acepta', async () => {
    const parts = await release(2, { extra: 1 });
    expect(await verifyContentPackage(parts, [pair.publicKey])).toEqual({ ok: false, reason: 'descriptor' });
  });

  it.each(['ABC', 'g'.repeat(64), 'A'.repeat(64), ''])('hash con otro formato (%s)', async (expected) => {
    await expect(verifyPackageHash(encode('x'), expected)).resolves.toBe(false);
  });

  it.each(['no json', '[]', 'null', '{"v":1}', '{"v":2,"version":1,"schemaVersion":1,"size":1,"sha256":""}'])(
    'descriptor roto: %s',
    (text) => {
      expect(parseContentDescriptor(encode(text))).toBeNull();
    },
  );

  it('llave pública inválida', async () => {
    await expect(importContentPublicKey(new Uint8Array(64))).rejects.toThrow();
    await expect(importContentPublicKey(new Uint8Array(65).fill(4))).rejects.toThrow();
  });
});
