# Fase 1: pruebas manuales en dispositivos reales

Cubre AC-1.8, AC-1.9 y AC-1.11, y el spike de manifiestos de ADR-004. Marca cada casilla y anota el modelo de teléfono, la versión del sistema y la del navegador.

**Usa solo datos de prueba:** un PIN inventado y nada real.

**Sitio de pruebas publicado (2026-11-12):** https://contigo-3up.pages.dev. Proyecto `contigo` de Cloudflare Pages, desplegado con `wrangler pages deploy`. Ya se comprobaron HTTPS, HSTS, la redirección de HTTP a HTTPS, una sola CSP en `/s/`, el service worker, Salir y que no hay peticiones externas. Las secciones 0 y 1 sirven para repetir esas comprobaciones.

Para volver a publicar:

```bash
cd apps/web
npx vite build
npx wrangler@4.155.0 pages deploy dist --project-name contigo --branch main --commit-dirty=true
```

## 0. Subir el sitio (Cloudflare Pages, carga directa)

1. Compilar:

   ```bash
   cd apps/web
   npx vite build
   ```

   Comprueba que `dist/_headers` exista.
2. En Cloudflare, entra a **Workers & Pages → Create → Pages → Upload assets**. Arrastra el **contenido** de `apps/web/dist`: la raíz del sitio debe tener `index.html` y `_headers`.
3. Ponle al proyecto un **nombre neutro**, sin "contigo", "acoso" ni "ayuda": la dirección `*.pages.dev` es visible.
4. **No actives Web Analytics** ni otras inyecciones de scripts: la CSP las bloquearía.

## 1. PC (Chrome o Edge)

- [ ] **Cabeceras de la app:** en DevTools → Red → `/`, aparecen `Content-Security-Policy` (con `upgrade-insecure-requests` y `frame-ancestors 'none'`), `Strict-Transport-Security` y `X-Frame-Options: DENY`.
- [ ] **Cabeceras de la pantalla de salida:** `/s/` trae **una sola** CSP, con `connect-src 'none'`. Si aparecen dos, el `!` de `_headers` no funcionó: avísame.
- [ ] **Consola:** 0 errores de CSP o de Trusted Types al recorrer todas las pantallas.
- [ ] **Vista de escritorio:** en un monitor grande, la app es una columna centrada de unos 480 px con sombra, y el fondo animado llena los lados. No se estira.
- [ ] **Sin conexión:** carga una vez, activa sin red en DevTools y recarga. Abren Inicio, las 4 guías, Teléfonos y "Anotar lo que pasó".
- [ ] **Lighthouse móvil** (AC-1.8): anota el tiempo de carga con el perfil móvil lento. La meta es menos de 3 s.

## 2. Android (Chrome)

- [ ] **Instalación como calculadora:** en el menú, "Instalar aplicación". El nombre y el ícono son **Calculadora**.
- [ ] **Abre en Inicio:** la app instalada abre directo en "Hola. Aquí tienes apoyo.", sin PIN.
- [ ] **911:** abre el **marcador** con 911 escrito. **No llames.**
- [ ] **Líneas de ayuda:** "Llamar" abre el marcador con `5555335533` y con `088`. Anota si el marcador los acepta tal cual.
- [ ] **Atrás físico dentro de la app:** Inicio → Teléfonos → Atrás vuelve a Inicio. En Inicio, el primer Atrás muestra "Toca atrás otra vez para cerrar" y el segundo cierra.
- [ ] **Salir:** muestra solo el ícono de calculadora. Atrás no regresa a la app.
- [ ] **Volver tras Salir:** ciérrala desde recientes y ábrela. Abre en Inicio. Anota si Android, en vez de eso, reanuda la pantalla de salida.
- [ ] **Recientes:** qué nombre y qué miniatura muestra el selector de apps. Anótalo.
- [ ] **PIN:** Mi expediente → crear PIN → Continuar. Cierra y abre la app, entra a Mi expediente y falla 5 veces: el teclado se desactiva 30 s con cuenta regresiva. Anota cuánto tarda en abrir con el PIN correcto.
- [ ] **Sin conexión:** activa el modo avión y abre la app instalada. Todo lo de ayuda funciona.
- [ ] **Información de la app:** en Ajustes → Apps, qué nombre aparece y si se ve el dominio. Anótalo (ADR-004, punto 4).

## 3. iPhone (Safari, iOS 16.4 o posterior)

- [ ] **Agregar a inicio:** Compartir → "Agregar a pantalla de inicio". El nombre sugerido es **Calculadora** y el ícono es la calculadora.
- [ ] **Abre en Inicio:** sin PIN y sin barra de Safari.
- [ ] **911 y líneas:** abren la hoja de llamada del sistema; no marcan solos. **No llames.**
- [ ] **Deslizar para volver** (gesto desde el borde izquierdo), dentro de la app: vuelve a la pantalla anterior.
- [ ] **Salir:** pantalla de calculadora. Deslizar para volver no regresa a la app.
- [ ] **Volver tras Salir:** cierra la app desde el selector y ábrela. Abre en Inicio.
- [ ] **PIN:** igual que en Android. Anota cuánto tarda el desbloqueo.
- [ ] **Sin conexión:** activa el modo avión y abre la app desde el ícono. La ayuda funciona.
- [ ] **En Safari, sin instalar:** abre el sitio, toca Salir y luego Atrás. Debe mostrarse la pantalla de salida, no la app.

## 4. Instalación doble (spike de ADR-004)

Hoy la app enlaza el manifiesto de **calculadora**, que es el modo por defecto. Todavía no hay interfaz para elegir el modo "Contigo".

- [ ] **Android:** después de instalar la calculadora, revisa si Chrome ofrece instalar otra copia. Anota qué pasa.
- [ ] **Datos compartidos:** si llegan a existir dos instalaciones, comprueba que compartan el mismo PIN (mismo origen).

## Resultado

| Dispositivo | SO y navegador | Fallas (número de casilla y qué pasó) |
|---|---|---|
| Android | | |
| iPhone | | |
| PC | | |
