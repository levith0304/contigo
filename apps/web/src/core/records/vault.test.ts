/**
 * Expediente cifrado de punta a punta sobre IndexedDB (fake-indexeddb) con WebCrypto real.
 *
 * AC-2.2: tras guardar un incidente con textos y una imagen, 0 coincidencias de esos textos o
 * bytes en lo almacenado; el descifrado recupera el original; un sobre alterado se rechaza.
 * También: D-07, descifrado bajo demanda (RF-07, AC-2.5), borrado individual, bloqueo y AC-2.11.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveDek } from '../crypto/credential';
import { createCredential } from '../crypto/credential';
import { createCryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb, type DataDb } from '../storage/db';
import { createSecureRecordsRepository } from '../storage/secure-records-repository';
import { createSettingsRepository } from '../storage/settings-repository';
import { resetIndexedDb } from '../storage/test-fixtures';
import { RecordError } from './errors';
import type { PersistApi } from './persistence';
import { MAX_IMAGE_BYTES } from './validation';
import { createRecordsVault, type RecordsVault, type RecordsVaultDeps } from './vault';

// ---------- Datos sembrados: textos y bytes que NO deben aparecer en claro ----------

const SECRET = {
  description: 'Mensaje amenazante de prueba ÑANDÚ-7731 enviado a las 23:40',
  platform: 'Plataforma-Prueba-QX19',
  username: 'usuario_agresor_prueba_88',
  link: 'https://ejemplo.test/perfil/agresor-prueba-42',
  evidenceUrl: 'https://ejemplo.test/publicacion/evidencia-prueba-5150',
  fileName: 'captura-secreta-prueba.png',
};

/** PNG de prueba: firma real y un cuerpo con marcador y bytes pseudoaleatorios reproducibles. */
function testPng(size = 64 * 1024): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set(new TextEncoder().encode('IMAGEN-SECRETA-DE-PRUEBA'), 8);
  let state = 0x2545f491;
  for (let index = 40; index < size; index += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[index] = state & 0xff;
  }
  return bytes;
}

// ---------- Volcado completo de IndexedDB ----------

interface Dump {
  strings: string[];
  buffers: Uint8Array[];
}

function collect(value: unknown, out: Dump, seen = new Set<unknown>()): void {
  if (value === null || value === undefined) return;
  if (typeof value === 'string') {
    out.strings.push(value);
    return;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    out.strings.push(String(value));
    return;
  }
  if (value instanceof Uint8Array) {
    out.buffers.push(new Uint8Array(value));
    return;
  }
  if (value instanceof ArrayBuffer) {
    out.buffers.push(new Uint8Array(value.slice(0)));
    return;
  }
  if (typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  for (const [key, child] of Object.entries(value)) {
    out.strings.push(key);
    collect(child, out, seen);
  }
}

/** Todo lo almacenado en TODOS los almacenes: claves, textos, números y bytes. */
async function dumpDatabase(db: DataDb): Promise<Dump> {
  const out: Dump = { strings: [], buffers: [] };
  for (const name of Array.from(db.objectStoreNames)) {
    out.strings.push(name);
    collect(await (db as unknown as IDBPAny).getAll(name), out);
    collect(await (db as unknown as IDBPAny).getAllKeys(name), out);
  }
  return out;
}
type IDBPAny = { getAll(store: string): Promise<unknown[]>; getAllKeys(store: string): Promise<unknown[]> };

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array): number {
  if (needle.length === 0 || needle.length > haystack.length) return -1;
  outer: for (let index = 0; index <= haystack.length - needle.length; index += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (haystack[index + offset] !== needle[offset]) continue outer;
    }
    return index;
  }
  return -1;
}

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const utf16le = (text: string): Uint8Array => {
  const bytes = new Uint8Array(text.length * 2);
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    bytes[index * 2] = code & 0xff;
    bytes[index * 2 + 1] = code >> 8;
  }
  return bytes;
};

/** Cuenta coincidencias de un texto: en cadenas guardadas y en bytes (UTF-8 y UTF-16LE). */
function textMatches(dump: Dump, text: string): number {
  let matches = dump.strings.filter((value) => value.toLowerCase().includes(text.toLowerCase())).length;
  for (const buffer of dump.buffers) {
    if (indexOfBytes(buffer, utf8(text)) !== -1) matches += 1;
    if (indexOfBytes(buffer, utf16le(text)) !== -1) matches += 1;
  }
  return matches;
}

/** Cuenta ventanas de 16 bytes de la imagen que aparezcan en algún buffer guardado. */
function imageWindowMatches(dump: Dump, image: Uint8Array, window = 16): number {
  const stored = new Set<string>();
  for (const buffer of dump.buffers) {
    for (let index = 0; index + window <= buffer.length; index += 1) {
      stored.add(String.fromCharCode(...buffer.subarray(index, index + window)));
    }
  }
  let matches = 0;
  for (let index = 0; index + window <= image.length; index += 1) {
    if (stored.has(String.fromCharCode(...image.subarray(index, index + window)))) matches += 1;
  }
  return matches;
}

// ---------- Montaje ----------

let db: DataDb;
let dek: ActiveDek | null;
let persistApi: PersistApi & { calls: { persist: number; persisted: number } };

function makePersistApi(granted: boolean): typeof persistApi {
  const api = {
    calls: { persist: 0, persisted: 0 },
    persist: async () => {
      api.calls.persist += 1;
      return granted;
    },
    persisted: async () => {
      api.calls.persisted += 1;
      return granted;
    },
  };
  return api;
}

function makeVault(overrides: Partial<RecordsVaultDeps> = {}): RecordsVault {
  const getDb = () => Promise.resolve(db);
  return createRecordsVault({
    records: createSecureRecordsRepository(getDb),
    settings: createSettingsRepository(getDb),
    getDek: () => dek,
    persistApi,
    ...overrides,
  });
}

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  persistApi = makePersistApi(false);
  // Alta REAL: PBKDF2 600 000, DEK aleatoria envuelta, como en la app.
  const result = await createCredential(
    { secret: { mode: 'pin', value: '583920' }, confirmation: '583920' },
    { repository: createCryptoMetaRepository(() => Promise.resolve(db)), calibrate: () => Promise.resolve(600_000) },
  );
  if (result.status !== 'created') throw new Error(`alta fallida: ${result.status}`);
  dek = result.dek;
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

const baseIncident = {
  occurredAt: '2026-11-10T23:40:00-06:00',
  description: SECRET.description,
  platform: SECRET.platform,
  aggressor: { username: SECRET.username, link: SECRET.link },
};

// ---------- AC-2.2 ----------

describe('AC-2.2: nada en claro en IndexedDB', () => {
  it('0 coincidencias de los textos y de los bytes de la imagen en TODOS los almacenes', async () => {
    const image = testPng();
    const vault = makeVault();
    await vault.createIncident(baseIncident, [
      { type: 'image', bytes: image, name: SECRET.fileName },
      { type: 'link', url: SECRET.evidenceUrl },
    ]);

    const dump = await dumpDatabase(db);
    // Sanidad: el volcado sí contiene los sobres (incidente y 2 evidencias, más crypto_meta).
    expect(await db.count('secure_records')).toBe(3);
    expect(dump.buffers.reduce((total, buffer) => total + buffer.length, 0)).toBeGreaterThan(image.length);

    for (const text of [...Object.values(SECRET), 'IMAGEN-SECRETA-DE-PRUEBA', '23:40', 'image/png']) {
      expect({ text, matches: textMatches(dump, text) }).toEqual({ text, matches: 0 });
    }
    expect(imageWindowMatches(dump, image)).toBe(0);
    // Sanidad del detector: con la imagen sembrada a propósito, sí la encuentra.
    expect(imageWindowMatches({ strings: [], buffers: [image] }, image)).toBeGreaterThan(0);
    expect(textMatches({ strings: [], buffers: [utf8(SECRET.description)] }, SECRET.description)).toBe(1);
  });

  it('los sobres solo tienen id, kind, v, kid, iv y ct (sin fechas, MIME ni tamaños en claro)', async () => {
    await makeVault().createIncident(baseIncident, [{ type: 'image', bytes: testPng() }]);
    for (const record of await db.getAll('secure_records')) {
      expect(Object.keys(record).sort()).toEqual(['ct', 'id', 'iv', 'kid', 'kind', 'v']);
    }
  });

  it('el descifrado recupera exactamente el original (textos, imagen y su SHA-256)', async () => {
    const image = testPng();
    const vault = makeVault();
    const { id, evidenceIds } = await vault.createIncident(baseIncident, [
      { type: 'image', bytes: image, name: `C:\\fotos\\${SECRET.fileName}` },
      { type: 'link', url: SECRET.evidenceUrl },
    ]);

    const incident = await vault.readIncident(id);
    expect(incident).toMatchObject({
      id,
      occurredAt: '2026-11-11T05:40:00.000Z',
      description: SECRET.description,
      platform: SECRET.platform,
      aggressor: { username: SECRET.username, link: SECRET.link },
      evidenceIds,
    });

    const picture = await vault.readEvidence(evidenceIds[0] as string);
    expect(picture).toMatchObject({ type: 'image', mime: 'image/png', sizeBytes: image.length, name: SECRET.fileName });
    expect(picture.bytes).toEqual(image);
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', image)), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    expect(picture.sha256).toBe(digest);

    const link = await vault.readEvidence(evidenceIds[1] as string);
    expect(link).toMatchObject({ type: 'link', url: SECRET.evidenceUrl, incidentId: id });
    expect(link.bytes).toBeUndefined();
  });

  it('un sobre alterado en la base se rechaza como corrupto y NO se borra', async () => {
    const vault = makeVault();
    const { id, evidenceIds } = await vault.createIncident(baseIncident, [{ type: 'image', bytes: testPng() }]);

    for (const target of [id, evidenceIds[0] as string]) {
      const record = await db.get('secure_records', target);
      if (record === undefined) throw new Error('falta el registro');
      const ct = new Uint8Array(record.ct);
      ct[20] = (ct[20] as number) ^ 0x01;
      await db.put('secure_records', { ...record, ct: ct.buffer });
    }

    await expect(vault.readIncident(id)).rejects.toMatchObject({ code: 'corrupt' });
    await expect(vault.readEvidence(evidenceIds[0] as string)).rejects.toMatchObject({ code: 'corrupt' });
    expect(await db.count('secure_records')).toBe(2);
    const listing = await vault.listIncidents();
    expect(listing).toMatchObject({ incidents: [], unreadable: 1 });
  });

  it('intercambiar los ct de dos registros hace fallar ambos (AAD con el id)', async () => {
    const vault = makeVault();
    const first = await vault.createIncident({ ...baseIncident, description: 'Primero' });
    const second = await vault.createIncident({ ...baseIncident, description: 'Segundo' });
    const a = await db.get('secure_records', first.id);
    const b = await db.get('secure_records', second.id);
    if (a === undefined || b === undefined) throw new Error('faltan registros');
    await db.put('secure_records', { ...a, iv: b.iv, ct: b.ct });
    await db.put('secure_records', { ...b, iv: a.iv, ct: a.ct });

    await expect(vault.readIncident(first.id)).rejects.toMatchObject({ code: 'corrupt' });
    await expect(vault.readIncident(second.id)).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('no hace ninguna solicitud de red al guardar ni al leer', async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error('sin red')));
    vi.stubGlobal('fetch', fetchSpy);
    const vault = makeVault();
    const { id, evidenceIds } = await vault.createIncident(baseIncident, [{ type: 'image', bytes: testPng() }]);
    await vault.listIncidents();
    await vault.readEvidence(evidenceIds[0] as string);
    await vault.deleteIncident(id);
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

// ---------- RF-05 y D-07 ----------

describe('reglas de entrada (RF-05, D-07)', () => {
  it('fecha y descripción obligatorias: sin ellas no se guarda nada', async () => {
    const vault = makeVault();
    await expect(vault.createIncident({ ...baseIncident, occurredAt: '' })).rejects.toMatchObject({
      code: 'invalid-input',
      field: 'occurredAt',
    });
    await expect(vault.createIncident({ ...baseIncident, occurredAt: 'no es fecha' })).rejects.toMatchObject({
      field: 'occurredAt',
    });
    await expect(vault.createIncident({ ...baseIncident, description: '   \n ' })).rejects.toMatchObject({
      code: 'invalid-input',
      field: 'description',
    });
    expect(await db.count('secure_records')).toBe(0);
  });

  it('HEIC, GIF, video y archivos sin firma conocida se rechazan; nada queda escrito', async () => {
    const vault = makeVault();
    const heic = new Uint8Array(64);
    heic.set(utf8('ftypheic'), 4);
    const mp4 = new Uint8Array(64);
    mp4.set(utf8('ftypisom'), 4);
    const cases: Array<[Uint8Array, string]> = [
      [heic, 'heic'],
      [utf8('GIF89a-contenido'), 'gif'],
      [mp4, 'unknown'],
      [utf8('ID3 audio de prueba'), 'unknown'],
    ];
    for (const [bytes, format] of cases) {
      const error = await vault
        .createIncident(baseIncident, [{ type: 'image', bytes, name: 'foto.jpg' }])
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(RecordError);
      expect(error).toMatchObject({ code: 'unsupported-format', format });
    }
    expect(await db.count('secure_records')).toBe(0);
  });

  it('JPEG y WebP se aceptan; 5 MiB exactos sí, 5 MiB + 1 byte no', async () => {
    const vault = makeVault();
    const jpeg = new Uint8Array(MAX_IMAGE_BYTES);
    jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
    const webp = new Uint8Array(32);
    webp.set(utf8('RIFF'), 0);
    webp.set(utf8('WEBP'), 8);
    const { evidenceIds } = await vault.createIncident(baseIncident, [
      { type: 'image', bytes: jpeg },
      { type: 'image', bytes: webp },
    ]);
    expect((await vault.readEvidence(evidenceIds[0] as string)).mime).toBe('image/jpeg');
    expect((await vault.readEvidence(evidenceIds[1] as string)).mime).toBe('image/webp');

    const tooBig = new Uint8Array(MAX_IMAGE_BYTES + 1);
    tooBig.set([0xff, 0xd8, 0xff, 0xe0]);
    await expect(vault.createIncident(baseIncident, [{ type: 'image', bytes: tooBig }])).rejects.toMatchObject({
      code: 'too-large',
      field: 'evidence.file',
    });
  });

  it('enlaces: solo http y https', async () => {
    const vault = makeVault();
    for (const url of ['javascript:alert(1)', 'data:text/html,hola', 'ftp://ejemplo.test/x', 'no es url', '']) {
      await expect(vault.createIncident(baseIncident, [{ type: 'link', url }])).rejects.toMatchObject({
        code: 'invalid-input',
        field: 'evidence.url',
      });
    }
    await expect(
      vault.createIncident({ ...baseIncident, aggressor: { link: 'javascript:alert(1)' } }),
    ).rejects.toMatchObject({ field: 'aggressor.link' });
  });

  it('máximo 20 evidencias por incidente', async () => {
    const vault = makeVault();
    const links = Array.from({ length: 21 }, (_, index) => ({ type: 'link' as const, url: `https://ejemplo.test/${index}` }));
    await expect(vault.createIncident(baseIncident, links)).rejects.toMatchObject({ code: 'too-large', field: 'evidence.count' });
    const { id } = await vault.createIncident(baseIncident, links.slice(0, 20));
    await expect(vault.addEvidence(id, { type: 'link', url: 'https://ejemplo.test/extra' })).rejects.toMatchObject({
      code: 'too-large',
    });
  });
});

// ---------- RF-07: línea de tiempo y descifrado bajo demanda ----------

describe('línea de tiempo (RF-07)', () => {
  it('AC-2.5: ordena por fecha un conjunto de 50 incidentes guardados en desorden', async () => {
    const vault = makeVault();
    const dates = Array.from({ length: 50 }, (_, index) => new Date(Date.UTC(2026, 0, 1) + index * 86_400_000 * 3));
    const shuffled = [...dates].sort(() => Math.random() - 0.5);
    for (const date of shuffled) await vault.createIncident({ occurredAt: date.toISOString(), description: 'x' });

    const { incidents } = await vault.listIncidents();
    expect(incidents.map((incident) => incident.occurredAt)).toEqual(dates.map((date) => date.toISOString()));
  });

  it('listar descifra solo los incidentes, no las evidencias', async () => {
    const vault = makeVault();
    await vault.createIncident(baseIncident, [
      { type: 'image', bytes: testPng() },
      { type: 'image', bytes: testPng(8 * 1024) },
      { type: 'link', url: SECRET.evidenceUrl },
    ]);
    await vault.createIncident({ ...baseIncident, description: 'Otro' });

    const decrypt = vi.spyOn(crypto.subtle, 'decrypt');
    const { incidents } = await vault.listIncidents();
    expect(incidents).toHaveLength(2);
    expect(decrypt).toHaveBeenCalledTimes(2);
  });
});

// ---------- Borrado individual ----------

describe('borrado individual', () => {
  it('borrar un incidente borra sus evidencias y nada más', async () => {
    const vault = makeVault();
    const keep = await vault.createIncident({ ...baseIncident, description: 'Se queda' }, [{ type: 'link', url: SECRET.evidenceUrl }]);
    const gone = await vault.createIncident(baseIncident, [
      { type: 'image', bytes: testPng() },
      { type: 'link', url: SECRET.evidenceUrl },
    ]);

    await vault.deleteIncident(gone.id);

    const remaining = (await db.getAllKeys('secure_records')).sort();
    expect(remaining).toEqual([keep.id, ...keep.evidenceIds].sort());
    await expect(vault.readIncident(gone.id)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('quitar una evidencia la borra y actualiza la lista del incidente', async () => {
    const vault = makeVault();
    const { id, evidenceIds } = await vault.createIncident(baseIncident, [
      { type: 'link', url: 'https://ejemplo.test/1' },
      { type: 'link', url: 'https://ejemplo.test/2' },
    ]);
    await vault.removeEvidence(id, evidenceIds[0] as string);

    expect((await vault.readIncident(id)).evidenceIds).toEqual([evidenceIds[1]]);
    await expect(vault.readEvidence(evidenceIds[0] as string)).rejects.toMatchObject({ code: 'not-found' });
    await expect(vault.removeEvidence(id, evidenceIds[0] as string)).rejects.toMatchObject({ code: 'not-found' });
  });

  it('agregar una evidencia no cambia los campos del incidente', async () => {
    const vault = makeVault();
    const { id } = await vault.createIncident(baseIncident);
    const before = await vault.readIncident(id);
    const evidenceId = await vault.addEvidence(id, { type: 'link', url: SECRET.evidenceUrl });
    const after = await vault.readIncident(id);
    expect(after).toMatchObject({
      occurredAt: before.occurredAt,
      description: before.description,
      createdAt: before.createdAt,
      evidenceIds: [evidenceId],
    });
  });

  it('un incidente corrupto se puede borrar igual', async () => {
    const vault = makeVault();
    const { id } = await vault.createIncident(baseIncident);
    const record = await db.get('secure_records', id);
    if (record === undefined) throw new Error('falta el registro');
    await db.put('secure_records', { ...record, iv: new Uint8Array(12) });
    await vault.deleteIncident(id);
    expect(await db.count('secure_records')).toBe(0);
  });
});

// ---------- Bloqueo ----------

describe('con el expediente bloqueado', () => {
  it('todas las operaciones rechazan con locked y no escriben', async () => {
    const vault = makeVault();
    const { id } = await vault.createIncident(baseIncident);
    dek = null;
    await expect(vault.createIncident(baseIncident)).rejects.toMatchObject({ code: 'locked' });
    await expect(vault.listIncidents()).rejects.toMatchObject({ code: 'locked' });
    await expect(vault.readIncident(id)).rejects.toMatchObject({ code: 'locked' });
    await expect(vault.deleteIncident(id)).rejects.toMatchObject({ code: 'locked' });
    expect(await db.count('secure_records')).toBe(1);
  });

  it('si se bloquea a mitad del guardado, no se escribe nada', async () => {
    const session = dek;
    let calls = 0;
    const vault = makeVault({
      getDek: () => {
        calls += 1;
        return calls === 1 ? session : null;
      },
    });
    await expect(vault.createIncident(baseIncident, [{ type: 'image', bytes: testPng() }])).rejects.toMatchObject({
      code: 'locked',
    });
    expect(await db.count('secure_records')).toBe(0);
  });

  it('si se bloquea a mitad de la lectura, no devuelve datos descifrados', async () => {
    const vault = makeVault();
    const { id } = await vault.createIncident(baseIncident);
    const session = dek;
    let calls = 0;
    const reader = makeVault({
      getDek: () => {
        calls += 1;
        return calls === 1 ? session : null;
      },
    });
    await expect(reader.readIncident(id)).rejects.toMatchObject({ code: 'locked' });
  });
});

// ---------- AC-2.11: almacenamiento persistente ----------

describe('almacenamiento persistente (AC-2.11)', () => {
  it('no se pide hasta el primer guardado; después se pide una sola vez', async () => {
    const vault = makeVault();
    expect(persistApi.calls.persist).toBe(0);

    const first = await vault.createIncident(baseIncident);
    expect(first.persistence).toBe('denied');
    expect(persistApi.calls.persist).toBe(1);

    const second = await vault.createIncident(baseIncident);
    expect(second.persistence).toBe('denied');
    expect(persistApi.calls.persist).toBe(1);
    expect(persistApi.calls.persisted).toBe(1);

    const stored = await createSettingsRepository(() => Promise.resolve(db)).readStorage();
    // Sin fechas en claro (revisión de seguridad, hallazgo 3): solo indicadores.
    expect(stored).toEqual({ key: 'storage', persistRequested: true, persistGranted: false });
  });

  it('concedido: se informa granted y ya no se vuelve a consultar', async () => {
    persistApi = makePersistApi(true);
    const vault = makeVault();
    expect((await vault.createIncident(baseIncident)).persistence).toBe('granted');
    expect((await vault.createIncident(baseIncident)).persistence).toBe('granted');
    expect(persistApi.calls).toEqual({ persist: 1, persisted: 0 });
  });

  it('sin la API: unsupported, y el guardado sí ocurre', async () => {
    const vault = makeVault({ persistApi: null });
    expect((await vault.createIncident(baseIncident)).persistence).toBe('unsupported');
    expect(await db.count('secure_records')).toBe(1);
  });

  it('si persist() falla, el guardado no falla: unknown', async () => {
    const vault = makeVault({ persistApi: { persist: () => Promise.reject(new Error('sin permiso')) } });
    expect((await vault.createIncident(baseIncident)).persistence).toBe('unknown');
    expect(await db.count('secure_records')).toBe(1);
  });
});
