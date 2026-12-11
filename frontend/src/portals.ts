import type { HttpMethod } from './types';

type Copy = { en: string; fr: string };

export interface PortalAction {
  id: string;
  title: Copy;
  description: Copy;
  endpoint?: {
    moduleId: string;
    method: HttpMethod;
    path: string;
  };
  comingSoon?: Copy;
}

export interface PortalArea {
  id: string;
  title: Copy;
  description: Copy;
  actions: PortalAction[];
}

export interface StaffPortal {
  id: string;
  title: Copy;
  role: Copy;
  description: Copy;
  icon: string;
  accent: string;
  areas: PortalArea[];
  accessNote?: Copy;
  selectionDisabled?: boolean;
}

const action = (
  id: string,
  title: Copy,
  description: Copy,
  moduleId: string,
  method: HttpMethod,
  path: string,
): PortalAction => ({ id, title, description, endpoint: { moduleId, method, path } });

const unavailable = (id: string, title: Copy, description: Copy, comingSoon: Copy): PortalAction => ({
  id,
  title,
  description,
  comingSoon,
});

/** One definition for every portal that offers maternity work (Nurse and Doctor), so both stay in step. */
const maternityActions = (): PortalAction[] => [
  action('maternity-records', { en: 'Pregnancy records', fr: 'Dossiers de grossesse' }, { en: 'Open a patient’s pregnancy record, antenatal visits and risk status.', fr: 'Ouvrez le dossier de grossesse, les visites prénatales et le risque d’une patiente.' }, 'maternity', 'get', '/api/v1/maternity/pregnancies'),
  action('maternity-enrol', { en: 'Enrol a pregnancy', fr: 'Inscrire une grossesse' }, { en: 'Open an antenatal record for a registered patient.', fr: 'Ouvrez un dossier prénatal pour une patiente enregistrée.' }, 'maternity', 'post', '/api/v1/maternity/pregnancies'),
  action('maternity-visit', { en: 'Record an ANC visit', fr: 'Consigner une visite prénatale' }, { en: 'Record observations, risk and the next visit for an enrolled pregnancy.', fr: 'Consignez observations, risque et prochaine visite d’une grossesse inscrite.' }, 'maternity', 'post', '/api/v1/maternity/pregnancies/{pregnancyId}/visits'),
  action('maternity-labour', { en: 'Labour & delivery', fr: 'Travail et accouchement' }, { en: 'Open a labour episode, record the partograph and the delivery outcome.', fr: 'Ouvrez un épisode de travail, consignez le partogramme et l’accouchement.' }, 'maternity', 'post', '/api/v1/maternity/labour-episodes'),
];

export const STAFF_PORTALS: StaffPortal[] = [
  {
    id: 'admin',
    title: { en: 'Administration', fr: 'Administration' },
    role: { en: 'Administrator', fr: 'Administrateur' },
    description: {
      en: 'User access, audit oversight and clinic-wide service health.',
      fr: 'Accès utilisateurs, supervision des audits et état des services.',
    },
    icon: 'identity',
    accent: 'teal',
    areas: [
      {
        id: 'people-access',
        title: { en: 'People & access', fr: 'Personnel et accès' },
        description: { en: 'Manage approved staff access and account administration.', fr: 'Gérez les accès approuvés et les comptes du personnel.' },
        actions: [
          action('users', { en: 'Staff accounts', fr: 'Comptes du personnel' }, { en: 'Review and manage user accounts.', fr: 'Consultez et gérez les comptes utilisateurs.' }, 'identity', 'get', '/api/v1/users'),
          action('audit', { en: 'Audit history', fr: 'Historique d’audit' }, { en: 'Search security and access events.', fr: 'Recherchez les événements de sécurité et d’accès.' }, 'identity', 'get', '/api/v1/audit-logs'),
        ],
      },
      {
        id: 'clinic-overview',
        title: { en: 'Clinic overview', fr: 'Vue de la clinique' },
        description: { en: 'Check gateway availability and approved operational reports.', fr: 'Vérifiez la passerelle et les rapports opérationnels approuvés.' },
        actions: [
          action('gateway-health', { en: 'Gateway health', fr: 'État de la passerelle' }, { en: 'Check that the ClinicCare API Gateway is responding.', fr: 'Vérifiez que la passerelle API ClinicCare répond.' }, 'gateway', 'get', '/health'),
          action('reports', { en: 'Role-scoped dashboard', fr: 'Tableau de bord selon le rôle' }, { en: 'Open the reporting dashboard allowed for your account.', fr: 'Consultez le tableau de bord autorisé pour votre compte.' }, 'reporting', 'get', '/api/v1/reports/dashboard'),
        ],
      },
      {
        id: 'system-settings',
        title: { en: 'System settings', fr: 'Paramètres système' },
        description: { en: 'User and role configuration is not yet available through the live contract.', fr: 'La configuration des utilisateurs et des rôles n’est pas encore disponible dans le contrat actif.' },
        actions: [
          unavailable('settings', { en: 'Roles & permissions', fr: 'Rôles et autorisations' }, { en: 'The service contract marks these administration routes as proposed.', fr: 'Le contrat du service indique que ces routes sont proposées.' }, { en: 'Identity administration API needs confirmation.', fr: 'L’API d’administration des identités doit être confirmée.' }),
          unavailable('sync-monitoring', { en: 'Synchronization monitoring', fr: 'Suivi de synchronisation' }, { en: 'Monitor pending or conflicted offline changes.', fr: 'Suivez les changements hors ligne en attente ou en conflit.' }, { en: 'No Sync Service is registered in the Gateway.', fr: 'Aucun service de synchronisation n’est enregistré dans la passerelle.' }),
        ],
      },
    ],
  },
  {
    id: 'doctor',
    title: { en: 'Clinical care', fr: 'Soins cliniques' },
    role: { en: 'Doctor', fr: 'Médecin' },
    description: {
      en: 'Your clinic day, patient context and the work waiting for your review.',
      fr: 'Votre journée à la clinique, le dossier patient et les tâches à examiner.',
    },
    icon: 'clinical',
    accent: 'blue',
    areas: [
      {
        id: 'today',
        title: { en: 'Today’s clinic', fr: 'Consultations du jour' },
        description: { en: 'Review appointments and the current queue.', fr: 'Consultez les rendez-vous et la file actuelle.' },
        actions: [
          action('appointments', { en: 'Appointment calendar', fr: 'Calendrier des rendez-vous' }, { en: 'View appointments for a doctor or patient over a date range.', fr: 'Consultez les rendez-vous d’un médecin ou d’un patient sur une période.' }, 'appointments', 'get', '/api/v1/appointments'),
          action('queue', { en: 'Consultation queue', fr: 'File de consultation' }, { en: 'View the doctor’s queue for a clinic day.', fr: 'Consultez la file du médecin pour une journée.' }, 'appointments', 'get', '/api/v1/queue'),
        ],
      },
      {
        id: 'patient-context',
        title: { en: 'Patient context', fr: 'Dossier patient' },
        description: { en: 'Find a patient and review the permitted patient record.', fr: 'Recherchez un patient et consultez les informations autorisées.' },
        actions: [
          action('patient-search', { en: 'Find a patient', fr: 'Rechercher un patient' }, { en: 'Search the patient registry using the available filters.', fr: 'Recherchez dans le registre des patients avec les filtres disponibles.' }, 'patients', 'get', '/api/v1/PatientServices'),
          action('patient-history', { en: 'Patient history', fr: 'Historique du patient' }, { en: 'Review history for a patient whose ID you are authorized to access.', fr: 'Consultez l’historique d’un patient auquel vous êtes autorisé à accéder.' }, 'patients', 'get', '/api/v1/PatientServices/{patientId}/history'),
        ],
      },
      {
        id: 'maternity',
        title: { en: 'Maternity & antenatal care', fr: 'Maternité et soins prénatals' },
        description: { en: 'Pregnancy records, antenatal visits, labour and delivery.', fr: 'Dossiers de grossesse, visites prénatales, travail et accouchement.' },
        actions: [
          ...maternityActions(),
        ],
      },
      {
        id: 'consultation',
        title: { en: 'Consultation & results', fr: 'Consultation et résultats' },
        description: { en: 'Clinical notes, diagnoses, vitals and lab requests belong in the clinical record.', fr: 'Les notes cliniques, diagnostics, constantes et demandes d’analyse relèvent du dossier clinique.' },
        actions: [
          unavailable('clinical-record', { en: 'Clinical encounter', fr: 'Rencontre clinique' }, { en: 'Open an encounter, record vitals and diagnoses, and prescribe.', fr: 'Ouvrez une rencontre, consignez les constantes et diagnostics, puis prescrivez.' }, { en: 'Clinical / EMR is not available in the Gateway contract.', fr: 'Le service clinique / DME n’est pas disponible dans le contrat de la passerelle.' }),
          unavailable('lab-request', { en: 'Request a laboratory test', fr: 'Demander une analyse' }, { en: 'Create a test request from an authorized clinical encounter.', fr: 'Créez une demande d’analyse depuis une rencontre clinique autorisée.' }, { en: 'The clinical-to-laboratory request workflow is not connected.', fr: 'Le flux de demande clinique vers le laboratoire n’est pas connecté.' }),
        ],
      },
    ],
  },
  {
    id: 'nurse',
    title: { en: 'Nursing & reception', fr: 'Soins infirmiers et accueil' },
    role: { en: 'Nurse', fr: 'Infirmier·ère' },
    description: {
      en: 'Patient registration, appointment flow and the tasks that keep the clinic moving.',
      fr: 'Enregistrement des patients, parcours des rendez-vous et tâches qui font avancer la clinique.',
    },
    icon: 'patient',
    accent: 'green',
    areas: [
      {
        id: 'patient-registration',
        title: { en: 'Patient registration', fr: 'Enregistrement des patients' },
        description: { en: 'Search the registry before creating a patient record.', fr: 'Recherchez dans le registre avant de créer un dossier patient.' },
        actions: [
          action('patient-search', { en: 'Search patient records', fr: 'Rechercher des dossiers patients' }, { en: 'Find a patient by the filters supported by the registry.', fr: 'Recherchez un patient avec les filtres du registre.' }, 'patients', 'get', '/api/v1/PatientServices'),
          action('patient-create', { en: 'Register a patient', fr: 'Enregistrer un patient' }, { en: 'Create a record using the patient-service contract.', fr: 'Créez un dossier selon le contrat du service patient.' }, 'patients', 'post', '/api/v1/PatientServices'),
        ],
      },
      {
        id: 'appointments-queue',
        title: { en: 'Appointments & queue', fr: 'Rendez-vous et file' },
        description: { en: 'Book visits, view schedules and check in scheduled patients.', fr: 'Planifiez les visites, consultez les horaires et enregistrez l’arrivée des patients.' },
        actions: [
          action('appointments', { en: 'Appointment calendar', fr: 'Calendrier des rendez-vous' }, { en: 'View scheduled clinic appointments for a day or date range.', fr: 'Consultez les rendez-vous planifiés pour une journée ou une période.' }, 'appointments', 'get', '/api/v1/appointments'),
          action('book-appointment', { en: 'Book an appointment', fr: 'Planifier un rendez-vous' }, { en: 'Create an appointment using the available contract.', fr: 'Créez un rendez-vous selon le contrat disponible.' }, 'appointments', 'post', '/api/v1/appointments'),
          action('check-in', { en: 'Check in a patient', fr: 'Enregistrer l’arrivée' }, { en: 'Check a scheduled patient in to the queue.', fr: 'Enregistrez l’arrivée d’un patient planifié dans la file.' }, 'appointments', 'put', '/api/v1/appointments/{id}/checkin'),
          action('reschedule-appointment', { en: 'Reschedule an appointment', fr: 'Replanifier un rendez-vous' }, { en: 'Move an appointment to another date or slot.', fr: 'Déplacez un rendez-vous à une autre date ou plage horaire.' }, 'appointments', 'put', '/api/v1/appointments/{id}/reschedule'),
          action('cancel-appointment', { en: 'Cancel an appointment', fr: 'Annuler un rendez-vous' }, { en: 'Cancel an appointment with the required reason.', fr: 'Annulez un rendez-vous avec le motif requis.' }, 'appointments', 'put', '/api/v1/appointments/{id}/cancel'),
          action('queue', { en: 'Consultation queue', fr: 'File de consultation' }, { en: 'View the doctor’s queue for a clinic day.', fr: 'Consultez la file du médecin pour une journée.' }, 'appointments', 'get', '/api/v1/queue'),
          action('walk-in', { en: 'Register a walk-in', fr: 'Enregistrer une arrivée sans rendez-vous' }, { en: 'Add an existing patient to today’s queue without an appointment.', fr: 'Ajoutez un patient existant à la file du jour sans rendez-vous.' }, 'appointments', 'post', '/api/v1/queue/walk-in'),
          unavailable('queue-progression', { en: 'Advance the queue', fr: 'Faire avancer la file' }, { en: 'Call the next patient or change a queue entry status.', fr: 'Appelez le patient suivant ou modifiez le statut d’une entrée.' }, { en: 'Nurse/Doctor permissions conflict across the Appointment specifications; approval is required.', fr: 'Les autorisations Infirmier/Médecin diffèrent selon les spécifications Rendez-vous; une approbation est requise.' }),
        ],
      },
      {
        id: 'triage-maternity',
        title: { en: 'Triage & maternity', fr: 'Triage et maternité' },
        description: { en: 'Clinical triage and antenatal workflows.', fr: 'Triage clinique et suivi prénatal.' },
        actions: [
          unavailable('triage', { en: 'Triage & vital signs', fr: 'Triage et constantes' }, { en: 'Capture triage and vital signs within the clinical workflow.', fr: 'Saisissez le triage et les constantes dans le flux clinique.' }, { en: 'Clinical / EMR is registered in the Gateway, but its contract marks every operation proposed, including RECORD_VITALS. This screen is built once those operations are approved.', fr: 'L’API clinique / DME est enregistrée dans la passerelle, mais son contrat marque toutes ses opérations comme proposées, y compris RECORD_VITALS. Cet écran sera réalisé après approbation de ces opérations.' }),
          ...maternityActions(),
        ],
      },
    ],
  },
  {
    id: 'laboratory',
    title: { en: 'Laboratory', fr: 'Laboratoire' },
    role: { en: 'Laboratory staff', fr: 'Personnel de laboratoire' },
    description: {
      en: 'Work from the lab request queue through result entry and release.',
      fr: 'Traitez les demandes du laboratoire, de la saisie des résultats à leur validation.',
    },
    icon: 'laboratory',
    accent: 'cyan',
    areas: [
      {
        id: 'worklist',
        title: { en: 'Request worklist', fr: 'Liste des demandes' },
        description: { en: 'Review incoming requests and open an individual lab request.', fr: 'Consultez les nouvelles demandes et ouvrez un dossier d’analyse.' },
        actions: [
          action('lab-worklist', { en: 'Laboratory worklist', fr: 'Liste de travail du laboratoire' }, { en: 'View the laboratory request worklist.', fr: 'Consultez la liste des demandes du laboratoire.' }, 'laboratory', 'get', '/api/v1/lab-requests'),
          action('test-catalogue', { en: 'Test catalogue', fr: 'Catalogue des analyses' }, { en: 'Browse the configured laboratory test catalogue.', fr: 'Parcourez le catalogue des analyses configuré.' }, 'laboratory', 'get', '/api/v1/test-catalogue'),
        ],
      },
      {
        id: 'results',
        title: { en: 'Results & validation', fr: 'Résultats et validation' },
        description: { en: 'Enter results and release them through the documented validation workflow.', fr: 'Saisissez les résultats et validez-les selon le flux documenté.' },
        actions: [
          action('result-entry', { en: 'Enter a result', fr: 'Saisir un résultat' }, { en: 'Enter or correct results for a laboratory request.', fr: 'Saisissez ou corrigez les résultats d’une demande.' }, 'laboratory', 'put', '/api/v1/lab-requests/{id}/result'),
          action('result-validation', { en: 'Validate & release', fr: 'Valider et publier' }, { en: 'Validate a result before release.', fr: 'Validez un résultat avant sa publication.' }, 'laboratory', 'put', '/api/v1/lab-requests/{id}/validate'),
          action('result-report', { en: 'Result report', fr: 'Rapport de résultat' }, { en: 'Open the printable report for an authorized lab request.', fr: 'Ouvrez le rapport imprimable d’une demande autorisée.' }, 'laboratory', 'get', '/api/v1/lab-requests/{id}/report'),
        ],
      },
    ],
  },
  {
    id: 'pharmacy',
    title: { en: 'Pharmacy & inventory', fr: 'Pharmacie et inventaire' },
    role: { en: 'Pharmacy staff', fr: 'Personnel de pharmacie' },
    description: {
      en: 'Prescription fulfilment, medicine catalogue and stock control.',
      fr: 'Exécution des ordonnances, catalogue des médicaments et gestion du stock.',
    },
    icon: 'pharmacy',
    accent: 'green',
    areas: [
      {
        id: 'dispensing',
        title: { en: 'Prescription fulfilment', fr: 'Exécution des ordonnances' },
        description: { en: 'Review prescriptions and record dispensing actions.', fr: 'Consultez les ordonnances et consignez les délivrances.' },
        actions: [
          action('prescription-queue', { en: 'Prescription queue', fr: 'File des ordonnances' }, { en: 'View prescriptions waiting for pharmacy action.', fr: 'Consultez les ordonnances en attente de traitement.' }, 'pharmacy', 'get', '/api/v1/prescriptions'),
          action('dispense', { en: 'Dispense a prescription', fr: 'Délivrer une ordonnance' }, { en: 'Record dispensing for a selected prescription.', fr: 'Consignez la délivrance d’une ordonnance sélectionnée.' }, 'pharmacy', 'post', '/api/v1/prescriptions/{id}/dispense'),
        ],
      },
      {
        id: 'stock',
        title: { en: 'Stock & catalogue', fr: 'Stock et catalogue' },
        description: { en: 'Check stock, catalogue items and record deliveries.', fr: 'Consultez le stock et le catalogue, puis consignez les livraisons.' },
        actions: [
          action('inventory', { en: 'Stock overview', fr: 'Aperçu du stock' }, { en: 'View current quantity by medicine.', fr: 'Consultez la quantité actuelle par médicament.' }, 'pharmacy', 'get', '/api/v1/inventory'),
          action('formulary', { en: 'Medicine catalogue', fr: 'Catalogue des médicaments' }, { en: 'Search the medicine formulary.', fr: 'Recherchez dans le formulaire des médicaments.' }, 'pharmacy', 'get', '/api/v1/drugs'),
          action('stock-receive', { en: 'Record a delivery', fr: 'Enregistrer une livraison' }, { en: 'Record received stock using the API contract.', fr: 'Consignez le stock reçu selon le contrat API.' }, 'pharmacy', 'post', '/api/v1/inventory/receive'),
        ],
      },
    ],
  },
  {
    id: 'cashier',
    title: { en: 'Cashier & billing', fr: 'Caisse et facturation' },
    role: { en: 'Cashier', fr: 'Caissier·ère' },
    description: {
      en: 'Patient lookup, invoices, payments and financial reporting.',
      fr: 'Recherche des patients, factures, paiements et rapports financiers.',
    },
    icon: 'billing',
    accent: 'amber',
    areas: [
      {
        id: 'patient-invoice',
        title: { en: 'Patient & invoice', fr: 'Patient et facture' },
        description: { en: 'Find the patient and review outstanding invoices.', fr: 'Recherchez le patient et consultez les factures impayées.' },
        actions: [
          action('patient-search', { en: 'Find a patient', fr: 'Rechercher un patient' }, { en: 'Search patient records before reviewing a bill.', fr: 'Recherchez un patient avant de consulter une facture.' }, 'patients', 'get', '/api/v1/PatientServices'),
          action('invoice-list', { en: 'Invoice list', fr: 'Liste des factures' }, { en: 'View invoices permitted for your account.', fr: 'Consultez les factures autorisées pour votre compte.' }, 'billing', 'get', '/api/v1/billing/invoices'),
          action('invoice-detail', { en: 'Invoice details', fr: 'Détails de la facture' }, { en: 'Review an itemized invoice using its ID.', fr: 'Consultez une facture détaillée à partir de son identifiant.' }, 'billing', 'get', '/api/v1/billing/invoices/{id}'),
        ],
      },
      {
        id: 'payments-reports',
        title: { en: 'Payments & reports', fr: 'Paiements et rapports' },
        description: { en: 'Record supported payments and view role-scoped financial reports.', fr: 'Consignez les paiements pris en charge et consultez les rapports financiers autorisés.' },
        actions: [
          action('record-payment', { en: 'Record a payment', fr: 'Enregistrer un paiement' }, { en: 'Record payment against an invoice and issue a receipt.', fr: 'Enregistrez le paiement d’une facture et émettez un reçu.' }, 'billing', 'post', '/api/v1/billing/invoices/{id}/payments'),
          action('revenue-report', { en: 'Revenue report', fr: 'Rapport des recettes' }, { en: 'View the financial revenue report available to your role.', fr: 'Consultez le rapport de recettes autorisé pour votre rôle.' }, 'reporting', 'get', '/api/v1/reports/financial/revenue'),
        ],
      },
      {
        id: 'payment-integrations',
        title: { en: 'Payment integrations', fr: 'Intégrations de paiement' },
        description: { en: 'Provider integrations require approved workflows and configuration.', fr: 'Les intégrations fournisseurs nécessitent des flux et une configuration approuvés.' },
        actions: [
          unavailable('mobile-money', { en: 'Mobile money', fr: 'Mobile money' }, { en: 'MTN and Orange Money provider status and reconciliation.', fr: 'État des fournisseurs MTN et Orange Money et rapprochement.' }, { en: 'Provider details are unresolved; no live integration is confirmed.', fr: 'Les détails fournisseurs ne sont pas définis; aucune intégration active n’est confirmée.' }),
          unavailable('insurance', { en: 'Insurance claims', fr: 'Réclamations d’assurance' }, { en: 'Capture and reconcile insurer claims.', fr: 'Saisissez et rapprochez les réclamations d’assurance.' }, { en: 'Insurance workflow is explicitly out of current scope.', fr: 'Le flux d’assurance est explicitement hors du périmètre actuel.' }),
        ],
      },
    ],
  },
  {
    id: 'management',
    title: { en: 'Management insights', fr: 'Indicateurs de gestion' },
    role: { en: 'Medical Director / Management', fr: 'Direction médicale / Gestion' },
    description: {
      en: 'Role-scoped operational and financial summaries for clinic leadership.',
      fr: 'Synthèses opérationnelles et financières selon le rôle de la direction.',
    },
    icon: 'reporting',
    accent: 'violet',
    accessNote: {
      en: 'The management permission profile needs stakeholder approval. Reports remain restricted by the signed-in account.',
      fr: 'Le profil de gestion nécessite l’approbation des parties prenantes. Les rapports restent limités au compte connecté.',
    },
    selectionDisabled: true,
    areas: [
      {
        id: 'operations-reports',
        title: { en: 'Operational reports', fr: 'Rapports opérationnels' },
        description: { en: 'Open reports according to the permissions assigned to your account.', fr: 'Consultez les rapports selon les autorisations de votre compte.' },
        actions: [
          action('dashboard', { en: 'Management dashboard', fr: 'Tableau de bord de gestion' }, { en: 'Load the role-scoped reporting dashboard.', fr: 'Chargez le tableau de bord de rapports autorisé.' }, 'reporting', 'get', '/api/v1/reports/dashboard'),
          action('wait-times', { en: 'Queue wait times', fr: 'Temps d’attente' }, { en: 'Review queue and consultation wait-time reporting.', fr: 'Consultez les temps d’attente dans la file et en consultation.' }, 'reporting', 'get', '/api/v1/reports/operations/wait-times'),
          action('lab-turnaround', { en: 'Laboratory turnaround', fr: 'Délais du laboratoire' }, { en: 'Review laboratory turnaround reporting.', fr: 'Consultez les délais de traitement du laboratoire.' }, 'reporting', 'get', '/api/v1/reports/operations/lab-tat'),
        ],
      },
      {
        id: 'future-reports',
        title: { en: 'Additional reporting', fr: 'Autres rapports' },
        description: { en: 'Some requested reporting workflows are not approved or connected.', fr: 'Certains rapports demandés ne sont pas approuvés ou connectés.' },
        actions: [
          unavailable('district-reports', { en: 'District Health export', fr: 'Export pour le District de santé' }, { en: 'Prepare an official monthly statistical submission.', fr: 'Préparez un rapport statistique mensuel officiel.' }, { en: 'The District Health format is still to be approved.', fr: 'Le format du District de santé reste à approuver.' }),
          unavailable('maternity-reports', { en: 'Maternity statistics', fr: 'Statistiques de maternité' }, { en: 'View antenatal and maternity activity.', fr: 'Consultez l’activité prénatale et de maternité.' }, { en: 'No maternity report exists in the reporting service yet.', fr: 'Aucun rapport de maternité n’existe encore dans le service de rapports.' }),
        ],
      },
    ],
  },
  {
    id: 'reception',
    title: { en: 'Reception & records', fr: 'Accueil et dossiers' },
    role: { en: 'Reception staff', fr: 'Personnel d’accueil' },
    description: {
      en: 'A focused patient registration and appointment workspace.',
      fr: 'Un espace dédié à l’enregistrement des patients et aux rendez-vous.',
    },
    icon: 'calendar',
    accent: 'rose',
    selectionDisabled: false,
    accessNote: {
      en: 'Reception access is restricted to the registration and appointment actions explicitly granted by the Admin.',
      fr: 'L’accès à l’accueil est limité aux actions d’enregistrement et de rendez-vous explicitement accordées par l’administration.',
    },
    areas: [
      {
        id: 'registration',
        title: { en: 'Patient registration', fr: 'Enregistrement des patients' },
        description: { en: 'Search the registry and register new patients.', fr: 'Recherchez dans le registre et inscrivez de nouveaux patients.' },
        actions: [
          action('patient-search', { en: 'Search patient records', fr: 'Rechercher des dossiers patients' }, { en: 'Find a patient by the filters supported by the registry.', fr: 'Recherchez un patient avec les filtres du registre.' }, 'patients', 'get', '/api/v1/PatientServices'),
          action('patient-create', { en: 'Register a patient', fr: 'Enregistrer un patient' }, { en: 'Create a record using the patient-service contract.', fr: 'Créez un dossier selon le contrat du service patient.' }, 'patients', 'post', '/api/v1/PatientServices'),
        ],
      },
      {
        id: 'appointments',
        title: { en: 'Appointments & check-in', fr: 'Rendez-vous et accueil' },
        description: { en: 'Book visits, check in scheduled patients and manage walk-ins.', fr: 'Planifiez les visites, enregistrez les arrivées et gérez les patients sans rendez-vous.' },
        actions: [
          action('appointments', { en: 'Appointment calendar', fr: 'Calendrier des rendez-vous' }, { en: 'View scheduled clinic appointments for a day or date range.', fr: 'Consultez les rendez-vous planifiés pour une journée ou une période.' }, 'appointments', 'get', '/api/v1/appointments'),
          action('book-appointment', { en: 'Book an appointment', fr: 'Planifier un rendez-vous' }, { en: 'Create an appointment using the available contract.', fr: 'Créez un rendez-vous selon le contrat disponible.' }, 'appointments', 'post', '/api/v1/appointments'),
          action('check-in', { en: 'Check in a patient', fr: 'Enregistrer l’arrivée' }, { en: 'Check a scheduled patient in to the queue.', fr: 'Enregistrez l’arrivée d’un patient planifié dans la file.' }, 'appointments', 'put', '/api/v1/appointments/{id}/checkin'),
          action('queue', { en: 'Consultation queue', fr: 'File de consultation' }, { en: 'View the doctor’s queue for a clinic day.', fr: 'Consultez la file du médecin pour une journée.' }, 'appointments', 'get', '/api/v1/queue'),
          action('walk-in', { en: 'Register a walk-in', fr: 'Enregistrer une arrivée sans rendez-vous' }, { en: 'Add an existing patient to today’s queue without an appointment.', fr: 'Ajoutez un patient existant à la file du jour sans rendez-vous.' }, 'appointments', 'post', '/api/v1/queue/walk-in'),
          action('queue', { en: 'View the queue', fr: 'Consulter la file' }, { en: 'Review the current clinic queue.', fr: 'Consultez la file actuelle de la clinique.' }, 'appointments', 'get', '/api/v1/queue'),
        ],
      },
    ],
  },
];

export function getPortal(id: string | undefined) {
  return STAFF_PORTALS.find((portal) => portal.id === id);
}

export function getPortalActionCount(portal: StaffPortal) {
  return portal.areas.reduce((count, area) => count + area.actions.length, 0);
}
