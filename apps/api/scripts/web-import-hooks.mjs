/**
 * Permite que un script de Node importe el código del cliente (`apps/web/src`), que usa
 * importaciones sin extensión (las resuelve Vite). Solo para scripts de una vez, como la siembra;
 * la API en ejecución NO depende del código del cliente.
 */
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (relative && !/\.[a-z]+$/i.test(specifier)) {
      try {
        return await next(`${specifier}.ts`, context);
      } catch {
        return next(`${specifier}/index.ts`, context);
      }
    }
    throw error;
  }
}
