/**
 * Olvidé mi PIN (`/#/p3`, RF-16, RF-18, D-03; fase-1-pantallas §11.6, actualizado en la Fase 2).
 * No hay recuperación (D-03). La única salida es borrar todo y crear un PIN nuevo (decisión del
 * responsable, 2026-11-17). Las guías y las líneas de ayuda no necesitan PIN.
 */
import { useAccess } from '../../services/access';
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';

export function ForgotPin() {
  const { mode } = useAccess();
  const secret = mode === 'passphrase' ? 'frase de paso' : 'PIN';

  return (
    <Screen heading={mode === 'passphrase' ? 'Olvidé mi frase de paso' : 'Olvidé mi PIN'} documentTitle="Acceso">
      <p className="notice notice--warn">
        No hay forma de recuperarlo. Tu {secret} no se guarda en ningún lado, por eso nadie puede abrir tu expediente
        por ti: ni nosotros.
      </p>
      <p>
        Si no lo recuerdas, puedes borrar todo lo que guardaste aquí y empezar de nuevo con un {secret} nuevo.{' '}
        <strong>Perderás tus registros y evidencias.</strong>
      </p>
      <p className="lead">Las guías y las líneas de ayuda no necesitan {secret}.</p>
      <button type="button" className="btn btn--primary" onClick={() => navigator.go('/p2', { replace: true })}>
        Intentar otra vez
      </button>
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d4')}>
        Borrar todo y empezar de nuevo
      </button>
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/')}>
        Ir al inicio
      </button>
    </Screen>
  );
}
