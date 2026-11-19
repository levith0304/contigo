# Contrato: formato del registro cifrado v1 (Contigo)

- **Estado:** PROPUESTO (cerrado para v1 una vez aprobado; ver ADR-002). Fase 0: solo documento, sin código de funcionalidades.
- **Autor/rol:** security-engineer. **Consumidores:** database-engineer (IndexedDB), frontend (módulo `crypto`), QA.
- **Requisitos que cubre:** RF-05, RF-06, RF-08, RF-13, RF-16, RF-18, RNF-1 (cifrado en el dispositivo), RNF-6 (sin retrasos perceptibles). Modelo de amenazas: `docs/security/threat-model.md`.
- **Etiquetas:** [CONFIRMADO] = viene de `requerimientos.md`; [PROPUESTA] = decisión de este contrato; [SUPOSICIÓN]; [PENDIENTE] = decide el usuario; [NO VERIFICADO] = hecho externo que no pude comprobar en esta sesión.

---

## 1. Alcance

Define: sobre (envelope) de cada registro cifrado, primitivas, jerarquía de llaves, estructura exacta de `crypto_meta`, flujos (alta, desbloqueo, bloqueo, cambio de PIN, rotación, borrado), política de bloqueo temporal y autobloqueo, y el **borrador sellado** (opción C del conflicto RF-16).

No define: los esquemas JSON internos de incidente/contacto/borrador/evidencia (los dueña database-engineer/frontend; para este contrato son bytes opacos), ni la UI.

Todo el cifrado usa **solo Web Crypto API (`crypto.subtle`)**: cero dependencias criptográficas de terceros en v1 [PROPUESTA]. `crypto.subtle` exige contexto seguro (HTTPS).

## 2. Primitivas y parámetros

| Uso | Algoritmo (nombre WebCrypto) | Tamaños |
|---|---|---|
| Cifrado de registros, envoltura de DEK, cifrado de la privada del sello | AES-GCM (`AES-GCM`, `tagLength: 128`) | llave 256 bits, IV 96 bits, tag 128 bits |
| KDF lento (PIN/frase → material) | PBKDF2-HMAC-SHA256 (`PBKDF2`) | sal 32 B, salida 32 B |
| Derivación de la KEK (separación de dominio) | HKDF-SHA256 (`HKDF`) | salida 256 bits |
| Sello asimétrico (borrador sellado) | ECDH P-256 + HKDF-SHA256 + AES-GCM | pública X9.62 sin comprimir 65 B |
| Aleatoriedad | `crypto.getRandomValues` | — |

[NO VERIFICADO] Soporte de HKDF y ECDH P-256 en todas las versiones objetivo de Safari/iOS (RNF-8). Obligatorio: sondeo de funciones (feature probe) al arrancar; si falla, bloquear el alta del expediente con mensaje comprensible (la ayuda pública sigue funcionando).

## 3. Jerarquía de llaves

```
PIN (4–6 dígitos)  ó  frase de paso (opcional, ver ADR-002 D-05)
   │  PBKDF2-HMAC-SHA256(salt 32 B, iter N)           → ikm (32 B)
   │  HKDF-SHA256(salt = salt, info="contigo/v1/kek")  → KEK  (AES-GCM-256, NO extraíble)
   ▼
 capa 1:  c1 = AES-GCM(KEK, iv1, DEK_raw, AAD="contigo/v1/kek|<kid>")           (48 B)
 capa 2 (si hay DK): c2 = AES-GCM(DK, iv2, iv1‖c1, AAD="contigo/v1/dk|<kid>")   (76 B)
   ▼
 DEK (32 B aleatorios, kid = n)  →  importada como CryptoKey AES-GCM NO extraíble
   ├─ cifra todos los registros kind ∈ {incident, evidence, contact, draft}
   └─ cifra la privada del sello (seal.priv)

 DK  = CryptoKey AES-GCM-256 NO extraíble, generada en el dispositivo y guardada en crypto_meta
       (capa de “ligadura al dispositivo”; protege contra exfiltración por JS, NO contra copia del disco)
 Sello = par ECDH P-256; pública en claro en crypto_meta; privada cifrada con la DEK
```

Reglas:
1. La DEK **nunca** se persiste en claro ni como CryptoKey extraíble. En memoria solo existe como CryptoKey no extraíble (el `Uint8Array` crudo se pone a cero tras importarla; es mejor esfuerzo, JS no garantiza borrado).
2. Cambiar PIN **no recifra** registros: re‑envuelve la DEK (sección 8.4).
3. La KEK nunca se persiste. Bloquear = soltar la referencia a la DEK y a la KEK.
4. Si `dk` no se puede crear o almacenar (p. ej. el navegador no clona CryptoKey en IndexedDB) [NO VERIFICADO por navegador], se opera con una sola capa (`layers = 1`). El resto del formato no cambia.

## 4. Sobre del registro v1 (CERRADO)

Almacén `secure_records`, `keyPath: 'id'`. Cada valor:

```ts
interface EncryptedRecordV1 {
  id:   string;          // UUIDv4 canónico en minúsculas, con guiones (36 chars)
  kind: 'incident' | 'evidence' | 'contact' | 'draft';
  v:    1;               // entero: versión del formato de este sobre
  kid:  number;          // entero >= 1: versión de la DEK que cifró este registro
  iv:   Uint8Array;      // exactamente 12 bytes, aleatorios por cada cifrado
  ct:   ArrayBuffer;     // ciphertext || tag(16 B). Longitud = len(plaintext enmarcado) + 16
}
```

**AAD (no se almacena):** bytes UTF‑8 de la cadena `` `${id}|${kind}|${v}|${kid}` ``, con `v` y `kid` en decimal ASCII sin ceros a la izquierda. Ejemplo: `123e4567-e89b-42d3-a456-426614174000|incident|1|1`.
- Efecto: mover un ct a otro `id`, cambiar su `kind` o rotular otro `kid` hace fallar la autenticación.
- Las demás AAD del sistema empiezan con `contigo/` (no es un UUID válido) y por tanto no pueden colisionar con esta.

Validaciones al leer (antes de descifrar): `iv.byteLength === 12`; `ct.byteLength` entre 20 y 16 MiB + 4096 + 20 [PROPUESTA]; `v` conocido (si `v` > soportado: **no tocar ni borrar el registro**, mostrar "actualiza la app"); `kid` presente en `crypto_meta.deks`.

**Fuga de metadatos aceptada y declarada:** `id`, `kind`, `v`, `kid`, longitud aproximada y **número de registros** son visibles a quien copie la base. Mitigación parcial: relleno (sección 5).

**Prohibido** (regla para database-engineer): campos en claro con fecha, plataforma, título, nombre, teléfono, tamaño real o tipo MIME; índices en claro sobre cualquier cosa que no sea `kind`. La línea de tiempo (RF-07) se ordena **después de descifrar**, en memoria. Un solo índice permitido: `kind`.

## 5. Plaintext enmarcado, relleno y límites

```
plaintext = u32be(len(payload)) ‖ payload ‖ 0x00 * pad
pad       = (-(4 + len(payload))) mod B
B = 256   para incident, contact, draft
B = 4096  para evidence
```

- `incident | contact | draft`: `payload` = JSON UTF‑8 (esquema ajeno a este contrato). Máx. 256 KiB [PROPUESTA].
- `evidence`: `payload = u32be(len(meta)) ‖ meta ‖ bytes`; `meta` = JSON UTF‑8 cifrado dentro del registro. Campos recomendados (no obligatorios para el formato): `mime`, `name` saneado, `size`, `sha256` del archivo original (útil para integridad del expediente, RF-09/RF-10), `incidentId`. Una evidencia de tipo enlace (RF-06) se guarda como `evidence` con `meta.mime = 'text/uri-list'` y bytes = la URL, o dentro del `incident`; lo decide database-engineer.
- Al descifrar: leer `len`; verificar `4 + len <= plaintext.length`; los bytes de relleno deben ser cero (si no, tratar como corrupción).

**Tamaño y fragmentos [PROPUESTA]:** en v1 **no hay fragmentación**. Una evidencia = un registro; plaintext máx. **16 MiB**. Razones: WebCrypto no ofrece cifrado en flujo (`encrypt` carga todo en memoria; con plaintext + ciphertext + copia del `Blob` el pico es ~3×, aceptable en móvil a 16 MiB); el límite de AES‑GCM por mensaje (≈ 64 GiB) está muy lejos; fragmentar exige campos extra y orden/truncamiento autenticados. Si RF-06 llegara a requerir archivos mayores, se define **v2** con fragmentos (`chunk` con índice y bandera de último incluidos en AAD). El valor del límite de RF-06 ("límite de tamaño por archivo") es **[PENDIENTE]**; recomiendo ≤ 10 MiB y reescalar/recomprimir imágenes en el cliente (JPEG ≤ 2048 px) — pero ver el aviso de valor probatorio en ADR-002 D-07 antes de recomprimir.

## 6. IV/nonce y límites de uso por llave

- IV = 12 bytes de `crypto.getRandomValues`, **nuevo en cada cifrado** (incluida cada reescritura del mismo `id`). Nunca derivado del `id`, nunca contador reiniciable, nunca reutilizado.
- Límite teórico (NIST SP 800-38D): ≤ 2^32 cifrados con IV aleatorio por llave. Probabilidad de colisión (cumpleaños) ≈ n²/2^97; para n = 2^22 ≈ 4.2·10^6 es ≈ 1.1·10^-16 (cálculo en `cost.py`, apéndice C). Límite operativo del contrato: **rotar DEK al llegar a 2^22 cifrados por `kid`** [PROPUESTA]. `crypto_meta.enc_count` lo cuenta (se persiste cada 64 cifrados y al bloquear; es una cota aproximada, suficiente por el margen enorme).
- Para el cifrado de la privada del sello y las envolturas: IV aleatorio de 12 bytes cada vez; cada llave de envoltura cifra muy pocos mensajes.

## 7. `crypto_meta` (almacén de un solo registro, clave `'main'`)

```ts
interface CryptoMetaV1 {
  id: 'main';
  schema: 1;                               // versión de ESTA estructura
  auth: { mode: 'pin' | 'passphrase' };    // NO se guarda la longitud del PIN (ver nota)
  kdf: {
    alg: 'PBKDF2-HMAC-SHA256';             // futuras: 'argon2id' (requiere schema 2 o 'alg' nueva)
    iter: number;                          // inicial/calibrado, mínimo 600000
    salt: Uint8Array;                      // 32 bytes aleatorios
    hkdf_info: 'contigo/v1/kek';
  };
  deks: Array<{
    kid: number;                           // >= 1, único
    state: 'active' | 'retiring';          // exactamente 1 'active'; 'retiring' solo durante una rotación
    wrapped: {
      layers: 1 | 2;                       // 1: solo KEK; 2: KEK dentro de DK
      iv: Uint8Array;                      // 12 B. layers=1: iv1 ; layers=2: iv2 (capa externa)
      ct: ArrayBuffer;                     // layers=1: 48 B (=c1) ; layers=2: 76 B (=c2, contiene iv1‖c1)
    };
  }>;
  dk: CryptoKey | null;                    // AES-GCM-256 no extraíble; null si layers=1
  seal: null | {
    v: 1; kid: number;                     // versión del par de sello
    pub: Uint8Array;                       // 65 B (0x04‖X‖Y)
    priv: { iv: Uint8Array; ct: ArrayBuffer };  // 12 B / 48 B: AES-GCM(DEK, d de 32 B), AAD "contigo/v1/seal-priv|<kid de la DEK>"
  };
  recovery: null;                          // RESERVADO (ADR-002 D-02). Si se aprueba clave de recuperación se define aquí sin romper schema 1
  lockout: { fails: number; locked_until: number; last_attempt: number }; // ms epoch; ver sección 10
  policy: { autolock_idle_ms: number; autolock_hidden_ms: number;
            lock_scope: 'data' | 'all' };  // 'data' (por defecto propuesto): la ayuda pública no requiere PIN; 'all': pantalla de PIN antes de todo (ADR-002 D-01). Campo en claro a propósito: debe leerse con la app bloqueada.
  enc_count: number;                       // cifrados con la DEK activa (aprox.)
}
```

Notas:
- **Verificador del PIN: no existe campo.** El "verificador" es la propia **autenticación AES‑GCM de la envoltura**: PIN incorrecto ⇒ KEK incorrecta ⇒ `OperationError` al descifrar `c1`. Así no se guarda el PIN ni un hash del PIN (RF-16: "no se guarda en texto plano"), y no hay un segundo oráculo para un atacante (un hash aparte permitiría el mismo ataque con el mismo costo, y sería una pieza más).
- **Cuando `layers = 2`, `c1` no puede guardarse por separado** (permitiría fuerza bruta sin la capa DK). Solo se guarda `wrapped` con `ct` = c2.
- **No se guarda la longitud del PIN** y la UI **no autoenvía** al llegar a 6 dígitos (botón "Entrar"): oculta el espacio 10^4 vs 10^6 a quien solo copie la base. Hay que permitir 4–6 dígitos [CONFIRMADO RF-16].
- Tamaños de `ct`: DEK 32 B + tag 16 = 48; interna‑con‑IV 12 + 48 = 60; + tag 16 = 76.
- `crypto_meta` ausente = expediente sin inicializar (la ayuda pública funciona igual).
- Integridad: quien pueda escribir el perfil del navegador puede borrar o reiniciar `lockout` y reemplazar `seal.pub`; está fuera del modelo (ver threat-model §6). Compensación: al desbloquear se deriva la pública a partir de la privada descifrada y se compara con `seal.pub`; si difieren, se regenera el par y se avisa.

## 8. Flujos

### 8.1 Alta (primer registro, o al configurar PIN)
1. Sondeo de funciones WebCrypto. Validar PIN: `/^[0-9]{4,6}$/`, no estar en la lista débil (0000, 1111…, 1234, 123456, 654321, 000000, 121212, 2580, 1212…; lista final [PROPUESTA] ~25 entradas) y pedir **doble captura**.
2. `salt` = 32 B aleatorios. Calibrar `iter` (sección 9). `DEK` = 32 B aleatorios, `kid = 1`.
3. `DK` = `generateKey(AES-GCM,256, extractable:false)` (si falla → `layers = 1`).
4. Par de sello ECDH P-256 (se genera extraíble solo para exportar `d`; se descarta la CryptoKey privada); `seal.priv` = AES-GCM(DEK, `d`).
5. Derivar KEK; `c1`; `c2` si hay DK. **Verificar** desenvolviendo inmediatamente (si falla, abortar sin escribir).
6. **Una sola transacción IndexedDB** escribe `crypto_meta`. Hasta que no exista `crypto_meta` no se escribe ningún registro.
7. No se recibe ni se exige correo/cuenta [CONFIRMADO RF-05, RF-29].

### 8.2 Desbloqueo
1. Leer `crypto_meta`. Si `now < lockout.locked_until` → mostrar espera restante (sin derivar).
2. **Antes de derivar:** `lockout.fails += 1; last_attempt = now; locked_until = f(fails)` y **persistir** (escritura previa; así cerrar la pestaña a mitad no regala intentos).
3. `ikm = PBKDF2(PIN, salt, iter)` → KEK (HKDF). Si `layers = 2`: descifrar capa externa con DK; luego `c1` con KEK. Cualquier fallo ⇒ mensaje genérico "PIN incorrecto", sin detallar la causa.
4. Éxito: importar DEK no extraíble; `lockout = {fails: 0, locked_until: 0, last_attempt: now}`; importar borradores sellados (sección 11); arrancar temporizadores de autobloqueo.
5. Tiempo de la operación ≈ el costo de PBKDF2 (calibrado); mostrar estado de progreso, sin bloquear el hilo de UI (WebCrypto es asíncrono).

### 8.3 Bloqueo
Soltar DEK/KEK/claves derivadas; vaciar estado de UI que contenga datos descifrados (listas, vistas previas, `Blob`/URLs de objeto con `URL.revokeObjectURL`); persistir `enc_count`. Disparadores: sección 10.

### 8.4 Cambio de PIN (re‑envoltura, no recifra)
1. Exigir PIN actual (desbloqueo normal, con su conteo de intentos). Validar PIN nuevo (8.1.1).
2. Nueva `salt`, re‑calibrar `iter`, derivar KEK nueva, volver a envolver **todas** las entradas de `deks` (inclusive `retiring`).
3. Una transacción escribe `kdf` y `deks` juntos. Verificar antes de escribir. Registros intactos (los bytes de `secure_records` no cambian).
4. **Aviso al usuario** [PROPUESTA]: si sospecha que alguien vio o copió datos con el PIN viejo, "cambiar PIN" no basta (quien copió la base antes tiene la envoltura vieja). Ofrecer **"Cambiar PIN y renovar llaves"** = 8.4 + rotación 8.5 (recifra todo; tarda).

### 8.5 Rotación de DEK (versionado de llave)
Disparadores: `enc_count ≥ 2^22`; acción del usuario "renovar llaves"; sospecha de compromiso.
1. Transacción A: generar DEK nueva (`kid = n+1`, `state:'active'`), pasar la anterior a `'retiring'`, re‑cifrar `seal.priv` con la DEK nueva (AAD con el nuevo kid) — escribir `crypto_meta`.
2. Para cada registro con `kid` anterior: descifrar, cifrar con la DEK nueva (IV nuevo, AAD nueva), `put` (una transacción por registro o lote pequeño; **no** hacer `await` de operaciones no‑IndexedDB dentro de una transacción: se autocompleta).
3. Cuando ningún registro tiene el `kid` anterior: transacción que elimina la entrada `retiring`. Si la app se cierra a mitad, al desbloquear se detecta `retiring` y se reanuda. Lectura siempre elige la DEK por `record.kid`.

### 8.6 Borrado seguro (RF-18)
Orden obligatorio (tras la doble confirmación de RF-18):
1. **Borrado criptográfico primero:** eliminar `crypto_meta` (DEK envuelta, DK, privada del sello).
2. Vaciar `secure_records` y `sealed_drafts`.
3. `indexedDB.deleteDatabase(<nombre>)`; borrar `localStorage`/`sessionStorage` propios; borrar cachés de datos de usuario (no es necesario borrar el contenido público de ayuda cacheado; sí cualquier caché de rutas con datos).
4. Verificar: `indexedDB.databases()` no lista la base (donde esté disponible) y una relectura no encuentra registros; mostrar confirmación [CONFIRMADO RF-18].
5. **Garantía real y sus límites:** borrado lógico + criptográfico "mejor esfuerzo". El navegador no garantiza sobrescritura física: restos en el LevelDB/SQLite del perfil (WAL, tablas sin compactar), en memoria flash con nivelación de desgaste, o en respaldos del SO pueden conservar ciphertext **y** la envoltura vieja de la DEK; recuperarlos aún exigiría adivinar el PIN. Por eso el borrado criptográfico solo es fuerte contra quien no obtenga restos. El aviso de privacidad (RF-19) no debe prometer "borrado forense". [NO VERIFICADO] comportamiento de compactación por navegador.
6. RF-18 borra "todos los registros guardados en el dispositivo": **[PENDIENTE]** si incluye progreso de Academia/monedas/preferencias (ver ADR-002 D-06). Mi propuesta: opción separada con casilla.

### 8.7 Clave de recuperación (RESERVADO, no implementada en v1)
`crypto_meta.recovery` existe como `null`. Si el usuario aprueba (ADR-002 D-02) se define: 128 bits aleatorios mostrados una sola vez, `HKDF(rk, info="contigo/v1/recovery") → RK`, tercera envoltura `AES-GCM(RK, DEK)`; sin KDF lento porque tiene 128 bits de entropía. Efecto sobre RF-18: borrar `crypto_meta` también destruye esta envoltura (el borrado criptográfico sigue siendo igual de válido).

## 9. KDF: valores iniciales y calibración por dispositivo

- Valor mínimo (piso) **PBKDF2-HMAC-SHA256 = 600 000 iteraciones** (referencia: guía de OWASP de almacenamiento de contraseñas; [NO VERIFICADO en esta sesión] el valor vigente).
- Calibración [PROPUESTA]: en el alta y en cada cambio de PIN, medir 3 veces 100 000 iteraciones (mediana `t100k`, en ms) y fijar
  `iter = clamp( round(100000 × 500 / t100k, a múltiplo de 10 000), 600 000, 10 000 000 )`.
  Objetivo ≈ 500 ms de desbloqueo; el piso manda en equipos lentos (el desbloqueo puede tardar más; es aceptable porque ocurre una vez por sesión, pero RNF-6 pide que el flujo de ayuda no dependa de él: la ayuda es pública).
- `iter` se guarda en `crypto_meta.kdf.iter` y el desbloqueo **siempre usa el valor guardado**, no uno recalibrado.
- Medición de referencia en este sandbox (Node 22, OpenSSL): 600 000 iteraciones ≈ 83 ms. **No representa** a un móvil gama baja en Safari/Chrome; el rendimiento real en móviles es [NO VERIFICADO] y debe medirse en QA en los dispositivos objetivo.
- Al leer `crypto_meta`: si `iter < 600 000`, tratarlo como degradación/manipulación (avisar y re‑calibrar tras desbloqueo exitoso).
- Migración a Argon2id: ver ADR-002 (no en v1). El campo `kdf.alg` permite introducirlo re‑envolviendo la DEK (sin recifrar registros).

Honestidad sobre lo que esto logra: contra fuerza bruta **offline**, un PIN de 4–6 dígitos cae en segundos‑minutos con una GPU sin importar el KDF (cifras estimadas en threat-model §4). El KDF solo sube el costo por intento; la protección real contra copia de datos es la frase de paso larga (D-05) o aceptar el riesgo residual.

## 10. Bloqueo temporal (intentos) y autobloqueo

### 10.1 Bloqueo por intentos fallidos [PROPUESTA; RF-16 dice "bloqueo temporal tras varios intentos fallidos" sin valores]
| Intento fallido consecutivo # | Espera antes del siguiente intento |
|---|---|
| 1–4 | ninguna |
| 5 | 30 s |
| 6 | 60 s |
| 7 | 5 min |
| 8 | 15 min |
| 9 y siguientes | 1 h cada vez |

- `fails` se reinicia a 0 con un desbloqueo exitoso. Persistido con escritura previa (8.2.2).
- Cota estimada para un atacante en la UI (sin cuenta de copia): ≈ 1.1 años para recorrer 10^4 PIN, ≈ 114 años para 10^6 (cálculo en apéndice C). Se evita la burla por cambio de reloj tratando `now < last_attempt` como "reloj retrocedido ⇒ mantener el último `locked_until`". Un atacante con acceso al disco **no** está limitado por esta política.
- **No hay autoborrado por intentos fallidos por defecto**: permitiría a la pareja destruir la evidencia tecleando PIN erróneos (amenaza T-12 del modelo de amenazas). Opción posterior [PENDIENTE D-08].
- La lista de PIN débiles rechaza elecciones triviales en el alta.

### 10.2 Autobloqueo [PROPUESTA]
- Inactividad: **2 min** por defecto (opciones 1, 2, 5, 10 min).
- En segundo plano (`visibilitychange` → `hidden`): bloquear si pasan **≥ 15 s**. Los temporizadores se congelan en segundo plano, así que al volver a `visible` se compara `Date.now() - hiddenAt` y se bloquea **antes de pintar** contenido; mientras tanto se muestra pantalla de cobertura neutra.
- Suspensión controlada: al abrir selector de archivos, cámara o app de mensajería (RF-06, RF-14) se permite hasta 120 s en segundo plano sin bloquear (bandera explícita con caducidad), para no perder un formulario a medias.
- Salida rápida (RF-04): **bloquea inmediatamente** y reemplaza la entrada del historial (`location.replace`) hacia la pantalla neutra.
- También bloquear en `pagehide`/`freeze`.
- Efecto del bloqueo: sección 8.3. El bloqueo de UI es conveniencia; la barrera real es que la DEK no esté en memoria.

## 11. Borrador sellado (opción C — RECOMENDADA como componente acotado; ver ADR-002 D-01)

Propósito: con el expediente bloqueado, el botón de ayuda (RF-01) puede registrar "fecha y hora" sin PIN y sin dejar texto en claro. Solo se sella un mínimo; el resto lo captura el usuario al desbloquear.

Almacén `sealed_drafts` (`keyPath: 'id'`):

```ts
interface SealedDraftV1 {
  id:  string;       // UUIDv4
  v:   1;
  kid: number;       // versión del par de sello (seal.kid)
  epk: Uint8Array;   // 65 B, pública efímera ECDH P-256 (un par nuevo por borrador)
  iv:  Uint8Array;   // 12 B
  ct:  ArrayBuffer;  // AES-GCM
}
```

- **Sellar (bloqueada, solo con `seal.pub`):** generar par efímero; `Z = ECDH(eph_priv, seal.pub)` (32 B); `key = HKDF-SHA256(ikm = Z, salt = vacío, info = "contigo/v1/sealed-draft" ‖ epk ‖ seal.pub) → AES-GCM-256`; AAD = `` `${id}|draft_sealed|${v}|${kid}` ``; plaintext enmarcado con B = 64: payload JSON `{"t": <ms epoch>, "src": "help"}` (solo `t` y `src`; **sin texto libre**). Descartar la privada efímera.
- **Importar (al desbloquear):** descifrar la privada con la DEK (`seal.priv`), `Z = ECDH(seal_priv, epk)`, mismo HKDF, descifrar. Hacer **primero toda la criptografía**, luego **una transacción** que cree los registros `kind:'draft'` normales (marcados `origin:'sealed'` dentro del payload) y borre los sellados (idempotente).
- Límite: **20** borrados sellados; al llegar al tope no se crean más (el primero sellado cuenta como el "fecha y hora" más antiguo, que es lo valioso). Rate limit en UI: 1 por 30 s.
- Riesgos aceptados: cualquiera con acceso a la página puede crear borradores falsos (se muestran como "creados con la app bloqueada", editables/descartables); el **número** de borradores es visible a quien copie la base (filtra "se pulsó ayuda N veces"). Si el usuario prefiere cero rastro, puede desactivarse (D-01: opción A pura).
- Si no existe `crypto_meta` (no hay PIN aún): no hay sello; la fecha/hora se conserva solo en memoria hasta el alta y se incorpora al primer incidente.

## 12. Cambios al esqueleto del coordinador (EXACTOS)

Esqueleto recibido: `{ id: UUIDv4, kind, v, kid, iv: 12 bytes, ct: ArrayBuffer }`, AAD = id|kind|v|kid.

1. **Sobre `secure_records`: sin cambios de campos.** Solo se fijan tipos: `v: 1` (entero), `kid` entero ≥ 1, `iv: Uint8Array(12)`, `id` UUIDv4 canónico minúsculas. AAD tal como se propuso, con la codificación de la sección 4.
2. **Restricción nueva:** `secure_records` solo puede tener el índice `kind`. Prohibido cualquier campo/índice en claro con fechas u otros datos (la línea de tiempo se ordena en memoria tras descifrar).
3. **Nuevo almacén `crypto_meta`** (clave `'main'`, estructura de la sección 7; contiene un `CryptoKey`, así que se almacena por clonación estructurada, no JSON).
4. **Nuevo almacén `sealed_drafts`** (`keyPath: 'id'`, estructura de la sección 11) si se aprueba D-01 (opción C).
5. **Plaintext enmarcado** (u32 longitud + relleno, sección 5) es interno al `ct`; el database-engineer no lo ve.
6. **Almacenes sin cifrar fuera de este contrato:** `academy` (progreso, monedas, formatos desbloqueados) y `settings` (accesibilidad) — ver ADR-002 D-06.
7. Tamaño máximo de `ct` por registro: 16 MiB + 4096 + 20 bytes.
8. Escrituras: nunca `await` a promesas ajenas a IndexedDB dentro de una transacción; cifrar primero, luego abrir la transacción.

## 13. Vectores de prueba (generados y verificados con script)

**Cómo se generaron:** `gen_vectors.py` (Python 3 + librería `cryptography` 50.0.1, OpenSSL; PBKDF2 con `hashlib`). **Verificación cruzada independiente:** `verify.mjs` con **Web Crypto de Node v22.23.4** (`crypto.subtle`) descifró y recomputó todos los valores; resultado: `TODO OK` (11 comprobaciones, incluidas PIN incorrecto ⇒ fallo de tag y AAD alterado ⇒ fallo). Ambos scripts están en los apéndices A y B. **No verificado:** ejecución en navegadores reales (Safari/Chrome).

Entradas fijas (¡solo para pruebas, nunca usar en producción!): PIN `"135790"`; salt = bytes `00..1f`; iter = 600000; DEK = bytes `20..3f`; DK = bytes `40..5f`.

| Valor | Hex |
|---|---|
| `salt` (32 B) | `000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f` |
| PBKDF2 (ikm) | `3add7a613391e8f203eda80608f1e0b68630a78faf4e07e8b0a826772e6b6fa8` |
| KEK = HKDF(ikm, salt, `contigo/v1/kek`) | `7d73b4e03277bd20727f2a57f7a376a8d8cdfcbb57c02b974ec1d47428ff5a18` |
| DEK | `202122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f` |
| `iv1` (capa 1) | `a0a1a2a3a4a5a6a7a8a9aaab` |
| `c1` = AES-GCM(KEK, iv1, DEK, AAD `contigo/v1/kek\|1`) (48 B) | `3733b38c30d819781631c7f32730bd69df8b287b376ead9651b294279eda8fe2700fb50df8ebdb3f9d080e3155ce8815` |
| DK | `404142434445464748494a4b4c4d4e4f505152535455565758595a5b5c5d5e5f` |
| `iv2` (capa 2) | `b0b1b2b3b4b5b6b7b8b9babb` |
| `c2` = AES-GCM(DK, iv2, iv1‖c1, AAD `contigo/v1/dk\|1`) (76 B) | `a3a1222665ef4d3e93478d53dac5ff478ed09d505224116cd4f6dd52563bdaebb6552806d3832aa9c87afeed7dd0d1e3457ee019eef347cec377732d763dab7b282399b65342e57448b23f22` |

**Registro `incident`** — `id` = `123e4567-e89b-42d3-a456-426614174000`, `kind` = `incident`, `v` = 1, `kid` = 1; AAD = `123e4567-e89b-42d3-a456-426614174000|incident|1|1`; payload = `{"date":"2026-01-02T03:04:05Z","platform":"test","description":"prueba"}`; plaintext enmarcado de 256 B (4 + 72 de payload + relleno de ceros); `iv` = `101112131415161718191a1b`; `ct` (272 B):

```
20ddff5a346176e7073d051ef6fa90135ba0e4691838354690097cd3b8f2b2de774dddbd9776b03efe7352c27e13acf9350eecdca5d03f3dbd1ed397c4a7dad08aaefa9d57748974ccb9e94e98e5edbcf505ae9441ac5898af9e1cffec846f86302189d8d800eeeeb31031560b3d91471d94fe09d609e917d43e770744b90d1af1747736b056f510c0cd05f9617a489c20f5ebdd5c9b212efc942251ab6469fd2c51789c2c259efd06e0ff757b033be9670524270c6fc3eae3ec1670305b80309c2cf430bf5ae2692ae8cdaf72efdf4dff4968f66e13ca35a0d9e14b2a65a3673a1a84b4c8b83a9b9976ac2d62c4bbe3c8c651f4762ffbc1e4c834eb4af9843d07d57081edfa6461c39d898ec65d8f03
```

**Par de sello (fijo):** privada `d` = `0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20`; pública `seal.pub` = `04515c3d6eb9e396b904d3feca7f54fdcd0cc1e997bf375dca515ad0a6c3b4035f4536be3a50f318fbf9a5475902a221502bef0d57e08c53b2cc0a56f17d9f9354`. `seal.priv` = AES-GCM(DEK, `d`, AAD `contigo/v1/seal-priv|1`), `iv` = `d0d1d2d3d4d5d6d7d8d9dadb`, `ct` (48 B) = `fd6bdf6ad5f59c8c1570cd714169a19769e148d02738ceedee3bbe7f7ed796880cceabc64a3a9cde02df5021725cbb26`.

**Borrador sellado** — `id` = `7c9e6679-7425-40de-944b-e07fc1f90ae7`, `v` = 1, `kid` = 1; privada efímera (solo prueba) = `8182838485868788898a8b8c8d8e8f909192939495969798999a9b9c9d9e9fa0`; `epk` = `04ecb6a2f86c7825ee71d022c29b9f8aa35971520ec3f9739855635765ead1bd14adad028bfba628ed75b72e3cbeb1ef192e60f52b3e2021497df3afb3006550df`; `Z` = `d7862feffc1922dddda61b6984dc779881289b51fb9fbd8b9da4e04a5ad15819`; llave AES = `9c589ad4bec808b2d35b24f16c46b3487bc031d760c6e8666605dd7280ca6820`; AAD = `7c9e6679-7425-40de-944b-e07fc1f90ae7|draft_sealed|1|1`; payload = `{"t":1767323045000,"src":"help"}`; plaintext de 64 B; `iv` = `c0c1c2c3c4c5c6c7c8c9cacb`; `ct` (80 B) = `90ed04984f9f4eaae7a9e6f1e519743baf3e51f13d60b276a588dde0f6f2567c4ffcd997bd1f6d635e6729e5340b398b35a36dc4b9f95ae836e35065e807cea8ec0ec1f096277792645578162718da40`.

Casos negativos que el QA debe automatizar (los dos primeros están comprobados en `verify.mjs`): PIN incorrecto ⇒ fallo; AAD con `kid` distinto ⇒ fallo; `ct` con un bit alterado ⇒ fallo; `iv` alterado ⇒ fallo; `id` distinto ⇒ fallo.

## 14. Pendientes que afectan a este contrato
D-01 (ayuda pública + sello), D-02 (recuperación), D-05 (frase de paso), D-06 (qué borra RF-18), D-07 (recompresión/EXIF de evidencias), D-08 (autoborrado) y el valor del límite de tamaño por archivo de RF-06: ver ADR-002.

---

## Apéndice A — `gen_vectors.py` (Python 3, `cryptography` 50.0.1)

```python
# Generador de vectores de prueba Contigo v1 (python3 + cryptography)
import hashlib, json
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec

H = lambda b: b.hex()
def hkdf(ikm, salt, info, n=32):
    return HKDF(algorithm=hashes.SHA256(), length=n, salt=salt, info=info).derive(ikm)
def frame(payload: bytes, block: int):
    b = len(payload).to_bytes(4, 'big') + payload
    return b + b'\x00' * ((-len(b)) % block)

out = {}
pin = b"135790"; salt = bytes(range(0, 32)); ITER = 600000
ikm = hashlib.pbkdf2_hmac('sha256', pin, salt, ITER, 32)
kek = hkdf(ikm, salt, b"contigo/v1/kek")
out.update(pin="135790", salt=H(salt), iter=ITER, pbkdf2_out=H(ikm), kek=H(kek))

dek = bytes(range(0x20, 0x40)); iv1 = bytes(range(0xa0, 0xac))
ct1 = AESGCM(kek).encrypt(iv1, dek, b"contigo/v1/kek|1")
dk = bytes(range(0x40, 0x60)); iv2 = bytes(range(0xb0, 0xbc))
ct2 = AESGCM(dk).encrypt(iv2, iv1 + ct1, b"contigo/v1/dk|1")
out.update(dek=H(dek), kek_wrap_iv=H(iv1), kek_wrap_ct=H(ct1), dk=H(dk), dev_wrap_iv=H(iv2), dev_wrap_ct=H(ct2))

rid = "123e4567-e89b-42d3-a456-426614174000"
payload = json.dumps({"date":"2026-01-02T03:04:05Z","platform":"test","description":"prueba"}, separators=(',',':')).encode()
pt = frame(payload, 256); iv = bytes(range(0x10, 0x1c))
aad = f"{rid}|incident|1|1".encode()
ct = AESGCM(dek).encrypt(iv, pt, aad)
out.update(rec_id=rid, rec_payload=payload.decode(), rec_aad=aad.decode(), rec_iv=H(iv), rec_pt_len=len(pt), rec_ct_len=len(ct), rec_ct=H(ct))

# clave de sello (sealed box) fija
sd = bytes(range(1, 33)); ed = bytes(range(0x81, 0xa1))
spriv = ec.derive_private_key(int.from_bytes(sd,'big'), ec.SECP256R1())
epriv = ec.derive_private_key(int.from_bytes(ed,'big'), ec.SECP256R1())
raw = lambda k: k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
spub, epk = raw(spriv), raw(epriv)
z = epriv.exchange(ec.ECDH(), spriv.public_key())
skey = hkdf(z, None, b"contigo/v1/sealed-draft" + epk + spub)
sid = "7c9e6679-7425-40de-944b-e07fc1f90ae7"
sp = json.dumps({"t":1767323045000,"src":"help"}, separators=(',',':')).encode()
spt = frame(sp, 64); siv = bytes(range(0xc0, 0xcc)); said = f"{sid}|draft_sealed|1|1".encode()
sct = AESGCM(skey).encrypt(siv, spt, said)
piv = bytes(range(0xd0, 0xdc)); pct = AESGCM(dek).encrypt(piv, sd, b"contigo/v1/seal-priv|1")
out.update(seal_priv_d=H(sd), seal_pub=H(spub), seal_priv_iv=H(piv), seal_priv_ct=H(pct),
           eph_d=H(ed), eph_pub=H(epk), ecdh_z=H(z), seal_key=H(skey), sd_id=sid, sd_payload=sp.decode(),
           sd_aad=said.decode(), sd_iv=H(siv), sd_pt_len=len(spt), sd_ct=H(sct))
json.dump(out, open("vectors.json","w"), indent=1)
for k,v in out.items(): print(k, "=", v)
```

## Apéndice B — `verify.mjs` (Node v22, Web Crypto)

```js
// Verificación cruzada con WebCrypto de Node (independiente de python/cryptography)
import { readFileSync } from 'node:fs';
const v = JSON.parse(readFileSync('vectors.json','utf8'));
const s = globalThis.crypto.subtle, hex = h => Uint8Array.from(Buffer.from(h,'hex')), te = new TextEncoder();
const cat = (...a)=>Buffer.concat(a.map(x=>Buffer.from(x)));
const eq = (a,b)=>Buffer.from(a).equals(Buffer.from(b));
let ok = true; const chk=(n,c)=>{console.log((c?'OK  ':'FAIL')+' '+n); ok&&=c;};
const t0=performance.now();
const pk = await s.importKey('raw', te.encode(v.pin), 'PBKDF2', false, ['deriveBits']);
const ikm = await s.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:hex(v.salt),iterations:v.iter}, pk, 256);
const t1=performance.now();
chk('PBKDF2 == python', eq(ikm, hex(v.pbkdf2_out)));
console.log(`(PBKDF2-600k en Node/este sandbox: ${(t1-t0).toFixed(0)} ms; NO representativo de móviles)`);
const hk = await s.importKey('raw', ikm, 'HKDF', false, ['deriveKey','deriveBits']);
const kekRaw = await s.deriveBits({name:'HKDF',hash:'SHA-256',salt:hex(v.salt),info:te.encode('contigo/v1/kek')}, hk, 256);
chk('KEK (HKDF) == python', eq(kekRaw, hex(v.kek)));
const kek = await s.deriveKey({name:'HKDF',hash:'SHA-256',salt:hex(v.salt),info:te.encode('contigo/v1/kek')}, hk, {name:'AES-GCM',length:256}, false, ['encrypt','decrypt']);
const dec = (key,iv,ct,aad)=>s.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128}, key, ct);
const imp = raw => s.importKey('raw', raw, 'AES-GCM', false, ['encrypt','decrypt']);
// capa externa DK -> interna KEK
const dk = await imp(hex(v.dk));
const inner = await dec(dk, hex(v.dev_wrap_iv), hex(v.dev_wrap_ct), te.encode('contigo/v1/dk|1'));
chk('dev_wrap abre y contiene iv1||ct1', eq(inner, cat(hex(v.kek_wrap_iv), hex(v.kek_wrap_ct))));
const dekRaw = await dec(kek, hex(v.kek_wrap_iv), hex(v.kek_wrap_ct), te.encode('contigo/v1/kek|1'));
chk('DEK desenvuelta == DEK', eq(dekRaw, hex(v.dek)));
let wrongFails=false; try{ const bad = await s.importKey('raw', te.encode('000000'),'PBKDF2',false,['deriveBits']);
 const b2 = await s.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:hex(v.salt),iterations:v.iter}, bad, 256);
 const hk2 = await s.importKey('raw', b2,'HKDF',false,['deriveKey']);
 const k2 = await s.deriveKey({name:'HKDF',hash:'SHA-256',salt:hex(v.salt),info:te.encode('contigo/v1/kek')}, hk2, {name:'AES-GCM',length:256}, false, ['decrypt']);
 await dec(k2, hex(v.kek_wrap_iv), hex(v.kek_wrap_ct), te.encode('contigo/v1/kek|1')); }catch(e){wrongFails=true;}
chk('PIN incorrecto => fallo de tag (verificador)', wrongFails);
const dek = await imp(dekRaw);
const pt = Buffer.from(await dec(dek, hex(v.rec_iv), hex(v.rec_ct), te.encode(v.rec_aad)));
const L = pt.readUInt32BE(0);
chk('registro descifra; payload == esperado', pt.subarray(4,4+L).toString()===v.rec_payload && pt.length===v.rec_pt_len && pt.subarray(4+L).every(b=>b===0));
let aadFails=false; try{ await dec(dek, hex(v.rec_iv), hex(v.rec_ct), te.encode(v.rec_aad.replace('|1|1','|1|2'))); }catch(e){aadFails=true;}
chk('AAD alterado (kid) => fallo', aadFails);
// sealed draft
const pub = hex(v.seal_pub), epk = hex(v.eph_pub);
const jwk = (d,p)=>({kty:'EC',crv:'P-256',d:Buffer.from(d).toString('base64url'),x:Buffer.from(p.subarray(1,33)).toString('base64url'),y:Buffer.from(p.subarray(33,65)).toString('base64url'),ext:true});
// la clave privada del sello se recupera descifrándola con la DEK
const d = new Uint8Array(await dec(dek, hex(v.seal_priv_iv), hex(v.seal_priv_ct), te.encode('contigo/v1/seal-priv|1')));
chk('priv del sello descifrada con DEK', eq(d, hex(v.seal_priv_d)));
const sPriv = await s.importKey('jwk', jwk(d,pub), {name:'ECDH',namedCurve:'P-256'}, false, ['deriveBits']);
const ePub = await s.importKey('raw', epk, {name:'ECDH',namedCurve:'P-256'}, false, []);
const z = await s.deriveBits({name:'ECDH', public:ePub}, sPriv, 256);
chk('ECDH Z == python', eq(z, hex(v.ecdh_z)));
const zk = await s.importKey('raw', z, 'HKDF', false, ['deriveKey']);
const sk = await s.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(0),info:cat(te.encode('contigo/v1/sealed-draft'),epk,pub)}, zk, {name:'AES-GCM',length:256}, false, ['decrypt']);
const spt = Buffer.from(await dec(sk, hex(v.sd_iv), hex(v.sd_ct), te.encode(v.sd_aad)));
const SL = spt.readUInt32BE(0);
chk('borrador sellado descifra; payload == esperado', spt.subarray(4,4+SL).toString()===v.sd_payload && spt.length===v.sd_pt_len);
console.log(ok?'TODO OK':'HAY FALLOS'); process.exit(ok?0:1);
```

## Apéndice C — `cost.py` (estimaciones de costo de ataque y colisión de IV)

Las cifras de velocidad de GPU son **supuestos** (ESTIMACIÓN, no medidos): 10^10 iteraciones PBKDF2-SHA256/s por GPU de gama alta; 500–5 000 intentos/s por GPU para Argon2id de 64 MiB, t=3.

```python
import math
# Supuestos (ESTIMACIONES, no medidas): 1 GPU gama alta
pbkdf2_iter_per_s = 1e10   # iteraciones PBKDF2-HMAC-SHA256 por segundo por GPU (orden de magnitud)
argon_low, argon_high = 500, 5000  # intentos/s por GPU para Argon2id m=64MiB t=3 (muy incierto)
usd_gpu_h = (0.5, 1.5)
def fmt(s):
    for n,u in((31557600,'años'),(86400,'días'),(3600,'h'),(60,'min')):
        if s>=n: return f"{s/n:,.1f} {u}"
    return f"{s:,.1f} s"
for iters in (600000, 1500000):
    print("PBKDF2 iter",iters)
    for name,sp in (("4 díg",1e4),("5 díg",1e5),("6 díg",1e6),("5 palabras diceware (7776^5)",7776**5),("6 palabras",7776**6)):
        t = sp*iters/pbkdf2_iter_per_s
        print(f"  {name:32s} espacio={sp:.3g}  peor caso 1 GPU={fmt(t)}  costo~US$ {t/3600*usd_gpu_h[0]:.3g}-{t/3600*usd_gpu_h[1]:.3g}")
print("Argon2id 64MiB t=3")
for name,sp in (("4 díg",1e4),("6 díg",1e6),("5 palabras",7776**5)):
    print(f"  {name:12s} 1 GPU: {fmt(sp/argon_high)} a {fmt(sp/argon_low)}")
print("bits 5 palabras:", 5*math.log2(7776))
# ataque en línea con política de bloqueo
sched=[0]*5+[30,60,300,900,3600]
def t_online(n):
    t=0
    for i in range(n):
        t+= sched[i] if i<len(sched) else 3600
    return t
for n,l in((10**4,"4 díg exhaustivo"),(10**6,"6 díg exhaustivo"),(5000,"4 díg medio")):
    print("online",l,fmt(t_online(n)))
# colisión IV aleatorio 96 bits
for n in (1e4,1e6,4*2**20,2**32):
    print("P(colisión IV) n=%.3g: %.3g"%(n, n*n/2/2**96))
```
