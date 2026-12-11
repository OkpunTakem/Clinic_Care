import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { ApiOperationEntry } from './types';
import { API_DOCS_URL, isProposedOperation, MODULES } from './api';
import { getPortal, STAFF_PORTALS, type PortalAction, type StaffPortal } from './portals';
import { PatientSearchPage } from './PatientSearch';
import { PatientRegistrationPage } from './PatientRegistration';
import { MATERNITY_PERMISSIONS, MaternityPage, type MaternityMode } from './MaternityWorkspace';
import { AppointmentsPage, type AppointmentMode } from './AppointmentsWorkspace';

type Language = 'en' | 'fr';
type GatewayState = 'checking' | 'online' | 'offline';
type ActionState = 'ready' | 'proposed' | 'unavailable';

const text = {
  en: {
    welcome: 'Santé Plus Polyclinic · Bamenda',
    headline: 'Care works better, together.',
    intro: 'One place for every care team. Choose your staff portal to continue.',
    portals: 'Choose a staff portal',
    portalHint: 'Workspaces are organized around people and their hospital roles—not individual services.',
    openPortal: 'Enter portal',
    roleNeedsApproval: 'Role approval needed',
    roleNeedsApprovalHint: 'This role is not yet defined in the approved access matrix.',
    available: 'Available actions',
    attention: 'Service status',
    connected: 'Gateway connected',
    disconnected: 'Gateway unavailable',
    checking: 'Checking connection…',
    connectionNote: 'The service checks below reflect the live API contract. Your signed-in account still controls access.',
    chooseAnother: 'All staff portals',
    back: 'Back to portal',
    areas: 'Work areas',
    tasks: 'Workflows',
    actions: 'Actions',
    ready: 'Available',
    proposed: 'Needs confirmation',
    unavailable: 'Coming soon',
    openAction: 'Open workflow',
    endpoint: 'API operation',
    notInContract: 'This workflow is not part of the current Gateway contract.',
    proposedNote: 'The contract marks this operation as proposed. Verify implementation and permissions before use.',
    gatewayNote: 'The Gateway contract could not be loaded. Portal guides are visible; live API actions are unavailable.',
    permissionNote: 'Choosing a portal does not grant access. The signed-in account and backend permissions remain authoritative.',
    apiDocs: 'API documentation',
    noAreas: 'No workflows are enabled for this portal yet.',
    notFound: 'Portal not found',
    day: 'Staff workspace',
    onlineSummary: 'Live API available',
    operationSummary: 'Operations in the contract',
    areaSummary: 'Work areas',
  },
  fr: {
    welcome: 'Polyclinique Santé Plus · Bamenda',
    headline: 'Les soins, ensemble et simplement.',
    intro: 'Un espace pour chaque équipe. Choisissez votre portail professionnel.',
    portals: 'Choisir un portail professionnel',
    portalHint: 'Les espaces suivent les rôles hospitaliers, pas les microservices.',
    openPortal: 'Entrer dans le portail',
    roleNeedsApproval: 'Rôle à approuver',
    roleNeedsApprovalHint: 'Ce rôle ne figure pas encore dans la matrice d’accès approuvée.',
    available: 'Actions disponibles',
    attention: 'État du service',
    connected: 'Passerelle connectée',
    disconnected: 'Passerelle indisponible',
    checking: 'Vérification de la connexion…',
    connectionNote: 'Les états reflètent le contrat API actif. Votre compte connecté détermine toujours vos accès.',
    chooseAnother: 'Tous les portails',
    back: 'Retour au portail',
    areas: 'Espaces de travail',
    tasks: 'Flux de travail',
    actions: 'Actions',
    ready: 'Disponible',
    proposed: 'À confirmer',
    unavailable: 'À venir',
    openAction: 'Ouvrir le flux',
    endpoint: 'Opération API',
    notInContract: 'Ce flux ne figure pas dans le contrat actuel de la passerelle.',
    proposedNote: 'Le contrat marque cette opération comme proposée. Vérifiez son implémentation et ses autorisations.',
    gatewayNote: 'Le contrat de la passerelle n’a pas pu être chargé. Les guides sont visibles, les actions API sont indisponibles.',
    permissionNote: 'Le choix d’un portail ne donne aucun accès. Le compte connecté et les autorisations du serveur font foi.',
    apiDocs: 'Documentation API',
    noAreas: 'Aucun flux n’est encore activé pour ce portail.',
    notFound: 'Portail introuvable',
    day: 'Espace professionnel',
    onlineSummary: 'API en direct',
    operationSummary: 'Opérations au contrat',
    areaSummary: 'Espaces de travail',
  },
} as const;

function actionState(
  action: PortalAction,
  operations: ApiOperationEntry[],
  contractAvailable: boolean,
): ActionState {
  if (!action.endpoint || !contractAvailable) return 'unavailable';
  const operation = operations.find((entry) =>
    entry.method === action.endpoint?.method && entry.path === action.endpoint.path);
  if (!operation) return 'unavailable';
  return isProposedOperation(operation.operation) ? 'proposed' : 'ready';
}

function countActions(portal: StaffPortal, operations: ApiOperationEntry[], contractAvailable: boolean) {
  return portal.areas.reduce((counts, area) => {
    for (const action of area.actions) counts[actionState(action, operations, contractAvailable)] += 1;
    return counts;
  }, { ready: 0, proposed: 0, unavailable: 0 });
}

const MATERNITY_TABS: Record<string, MaternityMode> = {
  'maternity-records': 'records',
  'maternity-enrol': 'enrol',
  'maternity-visit': 'visit',
  'maternity-labour': 'labour',
};

/** Cards that open a real screen instead of the developer API reference. */
const APPOINTMENT_TABS: Record<string, AppointmentMode> = {
  appointments: 'calendar',
  queue: 'queue',
};

function requiredPermission(action: PortalAction): string | string[] | null {
  const endpoint = action.endpoint;
  if (!endpoint) return null;
  const { moduleId, method, path } = endpoint;
  if (moduleId === 'identity') return 'IDENTITY_LIST_USERS';
  if (moduleId === 'patients') {
    if (path.includes('/history')) return 'history';
    if (method === 'post') return 'register';
    if (method === 'put' || method === 'patch') return 'update';
    return 'search';
  }
  if (moduleId === 'appointments') {
    if (path.includes('/checkin')) return 'CHECK_IN';
    if (path.includes('/cancel')) return 'CANCEL_APPOINTMENT';
    if (path.includes('/reschedule')) return 'MODIFY_APPOINTMENT';
    if (path.includes('/walk-in')) return 'ADD_WALK_IN';
    if (path.includes('/queue')) return 'VIEW_QUEUE';
    if (method === 'post') return 'BOOK_APPOINTMENT';
    if (method === 'put' || method === 'patch') return 'MODIFY_APPOINTMENT';
    return 'VIEW_CALENDAR';
  }
  if (moduleId === 'laboratory') {
    if (path.includes('/validate')) return 'VALIDATE_RESULT';
    if (path.includes('/result')) return 'ENTER_RESULT';
    if (path.includes('/report')) return 'PRINT_REPORT';
    if (path.includes('catalogue')) return 'VIEW_CATALOGUE';
    return 'VIEW_LAB_REQUESTS';
  }
  if (moduleId === 'pharmacy') {
    if (path.includes('/prescriptions')) return 'VIEW_PRESCRIPTIONS';
    if (path.includes('/inventory')) return 'VIEW_INVENTORY';
    if (path.includes('/stock')) return 'RECORD_STOCK_MOVEMENT';
    if (method === 'post') return 'DISPENSE';
    return 'VIEW_FORMULARY';
  }
  if (moduleId === 'billing') {
    if (path.includes('/tariff')) return method === 'get' ? 'BILLING_VIEW_TARIFFS' : 'BILLING_CREATE_TARIFF';
    if (path.includes('/payment')) return 'BILLING_RECORD_PAYMENT';
    return 'BILLING_LIST_INVOICES';
  }
  if (moduleId === 'maternity') {
    // Same codes maternity-service enforces from the signed token (Reception and Admin profiles do not hold them).
    // Visit and labour screens start from the pregnancy list, so they also need VIEW_PREGNANCY; enrolment does not.
    if (path.includes('/labour-episodes') || path.includes('/delivery')) return [MATERNITY_PERMISSIONS.labour, MATERNITY_PERMISSIONS.view];
    if (path.includes('/visits') && method === 'post') return [MATERNITY_PERMISSIONS.visit, MATERNITY_PERMISSIONS.view];
    if (method === 'post') return MATERNITY_PERMISSIONS.enrol;
    return MATERNITY_PERMISSIONS.view;
  }
  if (moduleId === 'reporting') {
    if (path.includes('/financial')) return 'REPORT_FINANCIAL_REVENUE';
    if (path.includes('/lab-tat')) return 'REPORT_LAB_TAT';
    if (path.includes('/pharmacy')) return 'REPORT_PHARMACY';
    if (path.includes('/wait-times')) return 'REPORT_WAIT_TIMES';
    return 'REPORT_DASHBOARD';
  }
  return null;
}

function isActionAllowed(action: PortalAction, permissions: string[]) {
  if (!action.endpoint) return true;
  const required = requiredPermission(action);
  if (required === null) return false;
  return (Array.isArray(required) ? required : [required]).every((code) => permissions.includes(code));
}

function PortalIllustration({ portal, hero = false, language }: { portal: StaffPortal; hero?: boolean; language: Language }) {
  const accent = {
    teal: '#177d79',
    blue: '#5282ae',
    green: '#328d6f',
    cyan: '#38869a',
    amber: '#a88349',
    violet: '#796ab0',
    rose: '#b9696e',
  }[portal.accent] ?? '#177d79';
  const pale = {
    teal: '#e4f4ef',
    blue: '#e9f1f8',
    green: '#e5f4ec',
    cyan: '#e5f3f5',
    amber: '#f7f0e2',
    violet: '#f0edfa',
    rose: '#f9ecef',
  }[portal.accent] ?? '#e4f4ef';

  return (
    <svg
      className={`portal-art${hero ? ' portal-art-hero' : ''}`}
      viewBox="0 0 360 210"
      role="img"
      aria-label={portal.title[language]}
      focusable="false"
    >
      <rect width="360" height="210" rx="18" fill={pale} />
      <circle cx="277" cy="58" r="52" fill={accent} opacity=".11" />
      <circle cx="42" cy="174" r="42" fill="#ffffff" opacity=".58" />
      <path d="M25 168h310v42H25z" fill="#ffffff" opacity=".48" />
      <path d="M208 52h105a9 9 0 0 1 9 9v84h-123V61a9 9 0 0 1 9-9Z" fill="#fff" opacity=".89" />
      <path d="M220 72h72M220 88h50M220 104h63" stroke={accent} strokeWidth="5" strokeLinecap="round" opacity=".3" />
      <circle cx="104" cy="83" r="25" fill="#e9b99a" />
      <path d="M80 82c1-22 13-34 28-34 15 0 24 11 25 31-10-8-17-10-26-10-8 0-17 5-27 13Z" fill="#263a40" />
      <path d="M61 176c2-39 17-64 44-64 29 0 47 25 49 64H61Z" fill={accent} />
      <path d="M92 119h26l13 57H79l13-57Z" fill="#fff" opacity=".84" />
      {portal.id === 'laboratory' ? (
        <g transform="translate(274 126)" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-8-18h16M-5-18v17l-13 22h36L5-1v-17M-14 10h28" />
        </g>
      ) : portal.id === 'pharmacy' ? (
        <g transform="translate(274 126) rotate(-35)" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round">
          <rect x="-20" y="-11" width="40" height="22" rx="11" fill={pale} />
          <path d="M0-10v20" />
        </g>
      ) : portal.id === 'cashier' ? (
        <g transform="translate(274 126)" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round">
          <path d="M-15-20h30v42l-7-5-8 5-7-5-8 5zM-8-10h16M-8 0h16M-8 10h8" />
        </g>
      ) : portal.id === 'management' ? (
        <g transform="translate(274 128)" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round">
          <path d="M-21 17V-1M-7 17v-17M7 17v-31M21 17v-24" />
        </g>
      ) : portal.id === 'admin' ? (
        <g transform="translate(274 126)" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round">
          <circle r="17" />
          <path d="M-23 0h8M15 0h8M0-23v8M0 15v8M-16-16l6 6M10 10l6 6M16-16l-6 6M-10 10l-6 6" />
          <circle r="6" fill={pale} />
        </g>
      ) : portal.id === 'reception' ? (
        <g transform="translate(274 126)" fill="none" stroke={accent} strokeWidth="4" strokeLinecap="round">
          <path d="M-21 17V-10h42v27M-26 17h52M-11-1h22M-11 7h15" />
        </g>
      ) : (
        <g transform="translate(274 126)" fill="none" stroke={accent} strokeWidth="5" strokeLinecap="round">
          <path d="M0-22v44M-22 0h44" />
        </g>
      )}
      <path d="M102 121v13m-8-7h16" stroke={accent} strokeWidth="4" strokeLinecap="round" />
      <circle cx="157" cy="42" r="4" fill={accent} opacity=".55" />
      <circle cx="183" cy="170" r="5" fill={accent} opacity=".32" />
    </svg>
  );
}

export function PortalHomePage({
  language,
  operations,
  gatewayState,
  contractAvailable,
  allowedPortalIds,
}: {
  language: Language;
  operations: ApiOperationEntry[];
  gatewayState: GatewayState;
  contractAvailable: boolean;
  allowedPortalIds: string[];
}) {
  const copy = text[language];
  const connectionText = gatewayState === 'online'
    ? copy.connected
    : gatewayState === 'offline' ? copy.disconnected : copy.checking;
  const portals = STAFF_PORTALS.filter((portal) => allowedPortalIds.includes(portal.id));

  return (
    <div className="portal-home page-enter">
      <section className="clinic-welcome">
        <div className="clinic-welcome-copy">
          <p className="eyebrow"><span className="eyebrow-line" />{copy.welcome}</p>
          <h1>{copy.headline}</h1>
          <p className="page-subtitle">{copy.intro}</p>
          <a className="welcome-link" href={API_DOCS_URL} target="_blank" rel="noreferrer">
            {copy.apiDocs}<span aria-hidden="true">↗</span>
          </a>
        </div>
        <div className="clinic-welcome-art" aria-hidden="true">
          <svg viewBox="0 0 420 250">
            <path d="M0 196c60-34 112-14 168-36 70-28 122-6 252-47v137H0Z" fill="#4a9381" opacity=".28" />
            <path d="M23 189h156v-75l-78-47-78 47z" fill="#f3fbf7" />
            <path d="M39 121h124v68H39z" fill="#dceddf" />
            <path d="M87 146h31v43H87z" fill="#83b9a2" />
            <path d="M48 132h22v20H48zm85 0h22v20h-22z" fill="#fff" />
            <path d="M86 89h30V58H86z" fill="#e7f4ed" />
            <path d="M101 64v20m-10-10h20" stroke="#248c79" strokeWidth="6" strokeLinecap="round" />
            <path d="M204 188h184" stroke="#c6e5d7" strokeWidth="4" strokeLinecap="round" />
            <circle cx="268" cy="106" r="22" fill="#e8b99a" />
            <path d="M246 107c1-20 11-31 25-31 12 0 20 9 21 27-9-6-15-8-23-8-7 0-15 4-23 12Z" fill="#243d3c" />
            <path d="M225 187c2-39 15-61 43-61 26 0 41 22 43 61h-86Z" fill="#f6fbf7" />
            <path d="M257 128h22l10 59h-42z" fill="#48a18a" />
            <path d="M313 187c1-25 10-40 27-40 16 0 26 15 27 40h-54Z" fill="#d8efe4" />
            <circle cx="339" cy="127" r="15" fill="#e7b899" />
            <path d="M325 128c1-14 8-21 17-21s15 7 15 19c-6-4-10-6-16-6-5 0-10 3-16 8Z" fill="#394344" />
            <circle cx="355" cy="54" r="5" fill="#f0c868" />
            <circle cx="217" cy="57" r="4" fill="#f0c868" />
            <path d="M311 63h36" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".55" />
          </svg>
        </div>
        <div className="welcome-status" role="status" aria-live="polite">
          <span className={`attention-dot ${gatewayState === 'online' ? 'attention-dot-success' : gatewayState === 'offline' ? 'attention-dot-danger' : 'attention-dot-warning'}`} />
          <span>{connectionText}</span>
          <strong>{operations.length} {copy.operationSummary.toLowerCase()}</strong>
        </div>
      </section>

      <div className="portal-section-heading">
        <div>
          <p className="eyebrow">{copy.day}</p>
          <h2>Your workspaces</h2>
          <p>{copy.portalHint}</p>
        </div>
        <span className="portal-count">{portals.length} {copy.portals.toLowerCase()}</span>
      </div>

      {!contractAvailable && (
        <div className="attention-banner attention-banner-warning" role="status">
          <span className="attention-symbol" aria-hidden="true">!</span>
          <p>{copy.gatewayNote}</p>
        </div>
      )}

      <section className="portal-grid" aria-label={copy.portals}>
        {portals.map((portal) => {
          const stats = countActions(portal, operations, contractAvailable);
          const card = (
            <>
              <div className="portal-card-art">
                <PortalIllustration portal={portal} language={language} />
                <span className={`portal-card-badge${portal.selectionDisabled ? ' badge-warning' : ''}`}>
                  {portal.selectionDisabled ? copy.roleNeedsApproval : `${stats.ready} ${copy.ready.toLowerCase()}`}
                </span>
              </div>
              <div className="portal-card-copy">
                <span className={`portal-icon icon-${portal.accent}`} aria-hidden="true">
                  <PortalGlyph name={portal.icon} />
                </span>
                <div>
                  <span className="portal-role">{portal.role[language]}</span>
                  <h3>{portal.title[language]}</h3>
                  <p>{portal.description[language]}</p>
                </div>
              </div>
              <div className="portal-card-footer">
                <span>{portal.selectionDisabled ? copy.roleNeedsApprovalHint : `${portal.areas.length} ${copy.areaSummary.toLowerCase()}`}</span>
                <span aria-hidden="true">{portal.selectionDisabled ? '•' : '↗'}</span>
              </div>
            </>
          );
          return portal.selectionDisabled ? (
            <article key={portal.id} className="portal-card portal-card-disabled" aria-disabled="true">
              {card}
            </article>
          ) : (
            <Link key={portal.id} to={`/portals/${portal.id}`} className={`portal-card portal-card-${portal.accent}`}>
              {card}
            </Link>
          );
        })}
      </section>
      <p className="portal-permission-note">{copy.permissionNote}</p>
      <p className="portal-contract-note">{copy.connectionNote}</p>
    </div>
  );
}

export function PortalDashboardPage({
  language,
  operations,
  contractAvailable,
  permissions,
}: {
  language: Language;
  operations: ApiOperationEntry[];
  contractAvailable: boolean;
  permissions: string[];
}) {
  const { portalId } = useParams();
  const portal = getPortal(portalId);
  const copy = text[language];

  if (!portal || portal.selectionDisabled) {
    return <PortalNotFound language={language} />;
  }

  const stats = countActions(portal, operations, contractAvailable);
  return (
    <div className="portal-dashboard page-enter">
      <Link to="/" className="portal-back-link">← {copy.chooseAnother}</Link>
      <section className={`portal-hero portal-hero-${portal.accent}`}>
        <div className="portal-hero-copy">
          <p className="eyebrow">{portal.role[language]} · {copy.day}</p>
          <h1>{language === 'en' ? `Welcome to ${portal.title.en}` : `Bienvenue dans ${portal.title.fr}`}</h1>
          <p>{portal.description[language]}</p>
          <span className={`portal-health-pill ${stats.ready > 0 ? 'attention-success' : 'attention-warning'}`}>
            <span className="attention-dot" />
            {stats.ready} {copy.ready.toLowerCase()} · {stats.proposed} {copy.proposed.toLowerCase()} · {stats.unavailable} {copy.unavailable.toLowerCase()}
          </span>
        </div>
        <div className="portal-hero-art"><PortalIllustration portal={portal} language={language} hero /></div>
      </section>

      <div className="attention-banner attention-banner-warning" role="note">
        <span className="attention-symbol" aria-hidden="true">i</span>
        <p>{portal.accessNote?.[language] ?? copy.permissionNote}</p>
      </div>

      <div className="portal-section-heading">
        <div>
          <p className="eyebrow">{portal.role[language]}</p>
          <h2>{copy.areas}</h2>
        </div>
        <a className="outline-button" href={API_DOCS_URL} target="_blank" rel="noreferrer">{copy.apiDocs} <span aria-hidden="true">↗</span></a>
      </div>

      <section className="portal-area-grid" aria-label={copy.areas}>
        {portal.areas.filter((area) => area.actions.some((item) => isActionAllowed(item, permissions))).map((area) => {
          const actions = area.actions.filter((item) => isActionAllowed(item, permissions));
          const readyCount = actions.filter((item) => actionState(item, operations, contractAvailable) === 'ready').length;
          const attentionCount = actions.length - readyCount;
          return (
            <Link
              key={area.id}
              to={`/portals/${portal.id}/work/${area.id}`}
              className="portal-area-card"
            >
              <span className={`area-icon icon-${portal.accent}`}><PortalGlyph name={portal.icon} /></span>
              <span className="area-card-copy">
                <strong>{area.title[language]}</strong>
                <span>{area.description[language]}</span>
              </span>
              <span className="area-card-meta">
                <span className={readyCount > 0 ? 'attention-success' : 'attention-warning'}>{readyCount} {copy.ready.toLowerCase()}</span>
                {attentionCount > 0 && <span className="attention-warning">{attentionCount} {copy.attention.toLowerCase()}</span>}
              </span>
              <span className="area-card-arrow" aria-hidden="true">↗</span>
            </Link>
          );
        })}
      </section>
    </div>
  );
}

export function PortalWorkspacePage({
  language,
  operations,
  contractAvailable,
  permissions,
}: {
  language: Language;
  operations: ApiOperationEntry[];
  contractAvailable: boolean;
  permissions: string[];
}) {
  const { portalId, areaId } = useParams();
  const [searchParams] = useSearchParams();
  const portal = getPortal(portalId);
  const copy = text[language];
  const area = portal?.areas.find((item) => item.id === areaId);

  if (!portal || portal.selectionDisabled || !area) {
    return <PortalNotFound language={language} />;
  }

  const patientSearchAction = area.actions.find((item) => item.id === 'patient-search');
  const patientSearchAllowed = patientSearchAction !== undefined
    && isActionAllowed(patientSearchAction, permissions)
    && actionState(patientSearchAction, operations, contractAvailable) === 'ready';
  if (searchParams.get('tab') === 'patient-search') {
    if (!patientSearchAllowed) return <PortalNotFound language={language} />;
    return (
      <PatientSearchPage
        language={language}
        backTo={`/portals/${portal.id}/work/${area.id}`}
      />
    );
  }

  const patientCreateAction = area.actions.find((item) => item.id === 'patient-create');
  const patientRegistrationAllowed = patientCreateAction !== undefined
    && isActionAllowed(patientCreateAction, permissions)
    && actionState(patientCreateAction, operations, contractAvailable) === 'ready';
  if (searchParams.get('tab') === 'patient-register') {
    if (!patientRegistrationAllowed) return <PortalNotFound language={language} />;
    return (
      <PatientRegistrationPage
        language={language}
        backTo={`/portals/${portal.id}/work/${area.id}`}
      />
    );
  }

  const maternityTab = searchParams.get('tab');
  if (maternityTab && MATERNITY_TABS[maternityTab]) {
    const maternityAction = area.actions.find((item) => item.id === maternityTab);
    const allowed = maternityAction !== undefined
      && isActionAllowed(maternityAction, permissions)
      && actionState(maternityAction, operations, contractAvailable) === 'ready';
    if (!allowed) return <PortalNotFound language={language} />;
    return (
      <MaternityPage
        key={maternityTab}
        language={language}
        mode={MATERNITY_TABS[maternityTab]}
        permissions={permissions}
        backTo={`/portals/${portal.id}/work/${area.id}`}
      />
    );
  }

  const appointmentTab = searchParams.get('tab');
  if (appointmentTab && APPOINTMENT_TABS[appointmentTab]) {
    const appointmentAction = area.actions.find((item) => item.id === appointmentTab);
    const allowed = appointmentAction !== undefined && isActionAllowed(appointmentAction, permissions);
    if (!allowed) return <PortalNotFound language={language} />;
    return (
      <AppointmentsPage
        key={appointmentTab}
        language={language}
        mode={APPOINTMENT_TABS[appointmentTab]}
        backTo={`/portals/${portal.id}/work/${area.id}`}
        decisionStatus={appointmentAction ? actionState(appointmentAction, operations, contractAvailable) : 'unavailable'}
        // A Doctor's doctorId is filled from the signed-in token, so the field is optional for them.
        canLeaveDoctorIdBlank={portal.id === 'doctor'}
      />
    );
  }

  return (
    <div className="portal-workspace page-enter">
      <Link to={`/portals/${portal.id}`} className="portal-back-link">← {copy.back}</Link>
      <div className="portal-section-heading workspace-heading">
        <div>
          <p className="eyebrow">{portal.role[language]} · {copy.tasks}</p>
          <h1>{area.title[language]}</h1>
          <p>{area.description[language]}</p>
        </div>
        <a className="outline-button" href={API_DOCS_URL} target="_blank" rel="noreferrer">{copy.apiDocs} <span aria-hidden="true">↗</span></a>
      </div>

      {!contractAvailable && (
        <div className="attention-banner attention-banner-danger" role="status">
          <span className="attention-symbol" aria-hidden="true">!</span>
          <p>{copy.gatewayNote}</p>
        </div>
      )}

      <section className="portal-action-grid" aria-label={copy.actions}>
        {area.actions.filter((item) => isActionAllowed(item, permissions)).map((item) => {
          const status = actionState(item, operations, contractAvailable);
          const operation = item.endpoint && operations.find((entry) =>
            entry.method === item.endpoint?.method && entry.path === item.endpoint.path);
          const module = item.endpoint && MODULES.find((entry) => entry.id === item.endpoint?.moduleId);
          const destination = item.id === 'patient-search'
            ? `/portals/${portal.id}/work/${area.id}?tab=patient-search`
            : item.id === 'patient-create'
              ? `/portals/${portal.id}/work/${area.id}?tab=patient-register`
              : MATERNITY_TABS[item.id]
              ? `/portals/${portal.id}/work/${area.id}?tab=${item.id}`
              : APPOINTMENT_TABS[item.id]
              ? `/portals/${portal.id}/work/${area.id}?tab=${item.id}`
              : operation && module
              ? `/developer/api/modules/${module.id}?op=${encodeURIComponent(`${operation.method.toUpperCase()} ${operation.path}`)}`
              : undefined;
          const statusText = status === 'ready' ? copy.ready : status === 'proposed' ? copy.proposed : copy.unavailable;

          return (
            <article key={item.id} className={`portal-action-card action-${status}`}>
              <div className="action-card-heading">
                <span className={`action-state-dot state-${status}`} />
                <span className={`action-status attention-${status === 'ready' ? 'success' : status === 'proposed' ? 'warning' : 'danger'}`}>{statusText}</span>
              </div>
              <h2>{item.title[language]}</h2>
              <p>{item.description[language]}</p>
              {item.endpoint && (
                <code className="portal-endpoint">
                  {item.endpoint.method.toUpperCase()} {item.endpoint.path}
                </code>
              )}
              {status === 'proposed' && <p className="action-note">{copy.proposedNote}</p>}
              {status === 'unavailable' && (
                <p className="action-note">{item.comingSoon?.[language] ?? copy.notInContract}</p>
              )}
              {destination && status === 'ready' ? (
                <Link className="button button-primary action-open" to={destination}>
                  {copy.openAction}<span aria-hidden="true">→</span>
                </Link>
              ) : (
                <span className="action-disabled-label">{status === 'proposed' ? copy.proposed : copy.unavailable}</span>
              )}
            </article>
          );
        })}
      </section>

      <p className="portal-permission-note">{copy.permissionNote}</p>
    </div>
  );
}

function PortalNotFound({ language }: { language: Language }) {
  const copy = text[language];
  return (
    <div className="portal-not-found page-enter">
      <p className="eyebrow">ClinicCare</p>
      <h1>{copy.notFound}</h1>
      <Link className="button button-primary" to="/">{copy.chooseAnother}</Link>
    </div>
  );
}

function PortalGlyph({ name }: { name: string }) {
  const content: Record<string, ReactNode> = {
    identity: <><circle cx="12" cy="8" r="4" /><path d="M5 21v-2a7 7 0 0 1 14 0v2" /></>,
    clinical: <><path d="M12 3v18M3 12h18" /><circle cx="12" cy="12" r="9" /></>,
    patient: <><circle cx="9" cy="8" r="3" /><path d="M3 20v-1a6 6 0 0 1 12 0v1" /></>,
    laboratory: <><path d="M9 3h6M10 3v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8" /></>,
    pharmacy: <><path d="M10 3H6a3 3 0 0 0-3 3v4h7zM14 3h4a3 3 0 0 1 3 3v4h-7zM10 21H6a3 3 0 0 1-3-3v-4h7zM14 21h4a3 3 0 0 0 3-3v-4h-7z" /></>,
    billing: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 7h8M8 11h8M8 15h4" /></>,
    reporting: <><path d="M4 19V5M4 19h17M7 15l4-4 3 2 6-7" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
    maternity: <><circle cx="12" cy="8" r="4" /><path d="M5 21c0-5 3-8 7-8s7 3 7 8M12 14v4M10 16h4" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {content[name] ?? content.identity}
    </svg>
  );
}
