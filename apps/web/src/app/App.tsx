/** Composición principal: barra global en todas las rutas, banda sin conexión y pantalla. */
import type { ComponentType } from 'react';
import { Contacts } from '../features/contacts/Contacts';
import { AcademyHome, LessonView, ModuleView, QuizView } from '../features/academy/Academy';
import { CoinsScreen } from '../features/academy/Coins';
import { Directory } from '../features/help/Directory';
import { LinkCheck } from '../features/help/LinkCheck';
import { ProfileCheck } from '../features/help/ProfileCheck';
import { GuideSelector, GuideView, ImmediateGuide } from '../features/help/GuideScreens';
import { Home } from '../features/help/Home';
import { ReportGuideSelector, ReportGuideView } from '../features/help/ReportGuides';
import { NotFound, Pending } from '../features/Pending';
import { CreatePin } from '../features/pin/CreatePin';
import { EnterPin } from '../features/pin/EnterPin';
import { ForgotPin } from '../features/pin/ForgotPin';
import { WipeData } from '../features/record/WipeData';
import { PrivacyNotice } from '../features/privacy/PrivacyNotice';
import { ProtectedGate } from '../features/privacy/ProtectedGate';
import { Settings } from '../features/settings/Settings';
import { Account } from '../features/account/Account';
import { Faq } from '../features/help/Faq';
import { Complaint } from '../features/record/Complaint';
import { ExportPdf } from '../features/record/ExportPdf';
import { IncidentDetail } from '../features/record/IncidentDetail';
import { RecordEntry } from '../features/record/RecordEntry';
import { Timeline } from '../features/record/Timeline';
import { useAccess } from '../services/access';
import { useNavigation } from '../services/navigation';
import { GlobalBar } from '../shell/GlobalBar';
import { OfflineBanner } from '../shell/OfflineBanner';
import { isRouteId, NOT_FOUND_TITLE, ROUTES, type RouteId } from './routes';

const HEADINGS: Readonly<Record<Exclude<RouteId, '/'>, string>> = {
  '/a1': 'Respira. Vamos paso a paso.',
  '/a2': '¿Qué está pasando?',
  '/a2/1': 'Mensajes ofensivos',
  '/a2/2': 'Perfil falso',
  '/a2/3': 'Contenido íntimo',
  '/a2/4': 'Amenazas',
  '/a4': 'Líneas de ayuda',
  '/a5': 'Anotar lo que pasó',
  '/a6': 'Cómo denunciar',
  '/a6/1': 'Cómo denunciar',
  '/a6/2': 'Cómo denunciar',
  '/a6/3': 'Cómo denunciar',
  '/a6/4': 'Cómo denunciar',
  '/a6/5': 'Cómo denunciar',
  '/a6/6': 'Cómo denunciar',
  '/a7': 'Revisar un perfil sospechoso',
  '/a8': 'Revisar un enlace',
  '/e1': 'Aprender',
  '/e2': 'Mis monedas',
  '/e1/1': 'Aprender',
  '/e1/1/1': 'Aprender',
  '/e1/1/2': 'Aprender',
  '/e1/1/q': 'Aprender',
  '/e1/2': 'Aprender',
  '/e1/2/1': 'Aprender',
  '/e1/2/2': 'Aprender',
  '/e1/2/q': 'Aprender',
  '/e1/3': 'Aprender',
  '/e1/3/1': 'Aprender',
  '/e1/3/2': 'Aprender',
  '/e1/3/q': 'Aprender',
  '/e1/4': 'Aprender',
  '/e1/4/1': 'Aprender',
  '/e1/4/2': 'Aprender',
  '/e1/4/q': 'Aprender',
  '/e1/5': 'Aprender',
  '/e1/5/1': 'Aprender',
  '/e1/5/2': 'Aprender',
  '/e1/5/q': 'Aprender',
  '/p1': 'Crea tu PIN',
  '/p2': 'Ingresa tu PIN',
  '/p3': 'Olvidé mi PIN',
  '/d1': 'Mi expediente',
  '/d2': 'Contactos',
  '/d3': 'Registro',
  '/d4': 'Borrar mis datos',
  '/d5': 'Exportar PDF',
  '/d6': 'Preparar denuncia',
  '/c1': 'Ajustes',
  '/c2': 'Cuenta',
  '/h1': 'Ayuda',
  '/i1': 'Privacidad',
};

/** Pantallas que solo se pintan con la sesión abierta (RF-16, D-01). */
const PROTECTED_SCREENS: Partial<Record<RouteId, ComponentType>> = {
  '/d1': Timeline,
  '/d2': Contacts,
  '/d3': IncidentDetail,
  '/d5': ExportPdf,
  '/d6': Complaint,
};

function ScreenFor({ route }: { readonly route: string }) {
  if (!isRouteId(route)) return <NotFound />;
  if (route === '/') return <Home />;
  if (route === '/a1') return <ImmediateGuide />;
  if (route === '/a2') return <GuideSelector />;
  if (route.startsWith('/a2/')) return <GuideView route={route} />;
  if (route === '/a4') return <Directory />;
  if (route === '/a5') return <RecordEntry />;
  if (route === '/a6') return <ReportGuideSelector />;
  if (route.startsWith('/a6/')) return <ReportGuideView route={route} />;
  if (route === '/a7') return <ProfileCheck />;
  if (route === '/a8') return <LinkCheck />;
  if (route === '/e1') return <AcademyHome />;
  if (route === '/e2') return <CoinsScreen />;
  if (route.startsWith('/e1/')) {
    const [, , modulePart, leaf] = route.split('/');
    const modulePosition = Number(modulePart);
    // `key`: al pasar de una lección o evaluación a otra, el estado (parte actual, respuestas) empieza de cero.
    if (leaf === undefined) return <ModuleView key={route} modulePosition={modulePosition} />;
    if (leaf === 'q') return <QuizView key={route} modulePosition={modulePosition} />;
    return <LessonView key={route} modulePosition={modulePosition} lessonPosition={Number(leaf)} />;
  }
  if (route === '/p1') return <CreatePin />;
  if (route === '/p2') return <EnterPin />;
  if (route === '/p3') return <ForgotPin />;
  if (route === '/d4') return <WipeData />;
  if (route === '/c1') return <Settings />;
  if (route === '/c2') return <Account />;
  if (route === '/h1') return <Faq />;
  if (route === '/i1') return <PrivacyNotice />;
  const Protected = PROTECTED_SCREENS[route];
  if (Protected !== undefined) {
    return (
      <ProtectedGate route={route}>
        <Protected />
      </ProtectedGate>
    );
  }
  const info = ROUTES[route];
  const screen = <Pending heading={HEADINGS[route]} documentTitle={info.title} />;
  return info.protected ? <ProtectedGate route={route}>{screen}</ProtectedGate> : screen;
}

export function App() {
  const { route, exitArmed } = useNavigation();
  const { covered } = useAccess();
  const title = isRouteId(route) ? ROUTES[route].title : NOT_FOUND_TITLE;

  return (
    <>
      <GlobalBar title={title} showBack={route !== '/'} />
      <OfflineBanner />
      <ScreenFor route={route} />
      {exitArmed && (
        <div className="toast" role="status">
          Toca atrás otra vez para cerrar.
        </div>
      )}
      {covered && <div className="privacy-cover" aria-hidden="true" />}
    </>
  );
}
