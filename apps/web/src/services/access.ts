/**
 * Puente entre `core/lock` y la interfaz. Los componentes solo ven el estado y las acciones;
 * la llave (`getDek`) no se expone aquí: la usarán los repositorios cifrados de la Fase 2.
 */
import { useSyncExternalStore } from 'react';
import { bindAccessToBrowser, createAccessController, type AccessSnapshot } from '../core/lock';
import { createCryptoMetaRepository, createDataDbConnection } from '../core/storage';

const connection = createDataDbConnection();
const controller = createAccessController({
  repository: createCryptoMetaRepository(connection.get),
});

let unbind: (() => void) | null = null;

/** Se llama una vez al arrancar. No bloquea el pintado de la ayuda. */
export function startAccess(): void {
  unbind ??= bindAccessToBrowser(controller);
  void controller.refresh();
}

export function useAccess(): AccessSnapshot {
  return useSyncExternalStore(controller.subscribe, controller.getSnapshot);
}

export const accessActions = {
  createCredential: controller.createCredential,
  unlock: controller.unlock,
  lock: controller.lock,
  refresh: controller.refresh,
  /** Antes de abrir el selector de archivos o la cámara (RF-06): hasta 120 s sin bloquear. */
  allowFilePicker: () => controller.allowBackground(120_000),
  /** Antes de abrir WhatsApp o la app de mensajes (RF-14, contrato §10.2): misma ventana de 120 s. */
  allowExternalApp: () => controller.allowBackground(120_000),
} as const;

/**
 * SOLO para `services/records.ts`, `services/wipe.ts` y `services/academy.ts`. Ningún componente debe importarlo: la
 * DEK no sale de los servicios, y la limpieza al bloquear se registra aquí.
 */
export const sessionInternals = {
  getDek: controller.getDek,
  onLock: controller.onLock,
  db: connection.get,
  connection,
} as const;
