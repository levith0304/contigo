# Contigo: estado de la Fase 6 (corte 1)

**Corte:** 2026-11-19. **La Fase 6 NO está cerrada.** Este corte cubre solo el backend de registro, inicio y cierre de sesión.

**Qué registra:** solo pruebas **realmente ejecutadas**. Decisiones: [architecture/fase-6-decisiones.md](architecture/fase-6-decisiones.md).

**Forma de trabajo:** sin agentes; Git local (sin commits hasta que el responsable lo pida).

## 1. Qué se implementó (corte 1)

| Pieza | Requisitos | Dónde |
|---|---|---|
| Registro (correo + contraseña, 409 si el correo existe) | RF-29 | `apps/api/src/auth/routes.ts`, `accounts.ts` |
| Contraseña con Argon2id (`node:crypto`, sin dependencias nuevas) | RF-29, RNF-5 | `auth/password.ts` |
| Inicio de sesión con error uniforme y límite de fallos (5 por correo, 20 por IP, 15 min) | RF-30 | `auth/routes.ts` |
| Token de acceso JWT HS256 de 15 min; refresh token en cookie `__Secure-contigo_rt`, solo su hash en la base | RF-30, RNF-5 | `auth/tokens.ts`, `auth/accounts.ts` |
| Rotación del refresh token y revocación de la familia si se reutiliza uno viejo | RF-30 | `auth/accounts.ts` (`rotateSession`) |
| Cierre de sesión (204, idempotente) | RF-30 | `auth/routes.ts` |
| Token CSRF (`__Host-contigo_csrf` + cabecera) y comprobación de `Origin` | RNF-1 | `auth/routes.ts`, `auth/tokens.ts` |
| `GET /v1/me` con datos mínimos | RF-29 | `auth/routes.ts` |
| Sin `AUTH_TOKEN_KEY` o sin base, `/v1/auth/*` responde 503; la ayuda no cambia | RNF-7 | `app.ts`, `server.ts` |

## 2. Criterios de aceptación (Fase 6)

| Criterio | Estado | Evidencia |
|---|---|---|
| AC-6.1: con el backend apagado, todo lo de las Fases 1–3 sigue igual | ◐ parcial | Prueba: sin cuenta configurada, `/health` responde 200 y las rutas de cuenta dan 503. **Falta** la prueba e2e de la app con la API apagada |
| AC-6.2: sin contraseñas en claro; hash decidido | ✅ en la API | Pruebas de `auth.test.ts` (la base guarda `$argon2id$…`, no la contraseña) y de `tokens.test.ts` |
| AC-6.3: error de login idéntico para correo inexistente y contraseña incorrecta; límite de intentos | ✅ en la API | `auth.test.ts`: cuerpos de error iguales salvo `request_id` e `instance`; el 6.º intento fallido por correo responde 429 |
| AC-6.4 a AC-6.6: datos sembrados, respaldo y eliminación de cuenta | ⬜ no iniciado | Respaldo, fusión y eliminación no están en este corte |
| AC-6.7: solo HTTPS; el aviso de privacidad incluye datos de cuenta | ◐ parcial | Las cookies son `Secure`. **Falta** actualizar el aviso (`privacy-text.ts`) |

## 3. Pruebas ejecutadas (2026-11-19)

| Prueba | Resultado |
|---|---|
| Tipos de la API (`tsc --noEmit`) | Sin errores (código de salida 0) |
| Pruebas de la API (`vitest run`, con PostgreSQL real `contigo_test`) | 127 de 127, en 7 archivos. Nuevas: 29 (14 unitarias de contraseñas y tokens; 13 de cuenta contra PostgreSQL y 1 sin base) |
| Antes de este corte | 98 de 98 |

**Pruebas no ejecutadas:** navegador (la interfaz de cuenta no existe todavía), dos dispositivos, y la prueba de la app con la API apagada.

**Hallazgo de las pruebas:** una prueba estaba mal escrita (usaba una contraseña larga para probar la corta). Se corrigió en la prueba; el código estaba bien.

## 4. Riesgos y pendientes

- **Límite de intentos en memoria.** Se pierde al reiniciar el proceso y no se comparte entre réplicas. Pendiente: llevarlo a `login_throttle`.
- **Vite no reenvía `/v1/auth/*` ni `/v1/me`.** El proxy de `apps/web/vite.config.ts` solo reenvía `/v1/links/check`. Hace falta agregarlo antes de probar la cuenta desde la app.
- **Cookies `Secure` en local.** Los navegadores las aceptan en `localhost`; hay que probarlo en el navegador.
- **Pendiente de decisión:** edad mínima (C-17) no quedó aprobada.
- **Pendiente de la Fase 6:** respaldo y fusión (RF-31), eliminación de cuenta (RF-32), interfaz de cuenta, aviso de privacidad, revisión de seguridad (`docs/security/revision-fase-6.md`), y el usuario de base separado de las migraciones (S4-6).
- **Para usar cuentas en local** hay que definir `AUTH_TOKEN_KEY` (≥32 caracteres) en `apps/api/.env`. No se escribió ninguna llave en el repositorio.
- **Sin publicar.** Nada de esto está en el sitio de pruebas.
