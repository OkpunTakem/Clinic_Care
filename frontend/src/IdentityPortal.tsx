import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ACCESS_TOKEN_KEY, API_BASE_URL } from './api';

const REFRESH_TOKEN_KEY = 'cliniccare.session.refresh-token.v1';

export interface IdentityUser {
  userId: string;
  username: string;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  role: string;
  activeRole?: string;
  roles: string[];
  profiles: string[];
  permissions: string[];
  deniedPermissions: string[];
  isActive: boolean;
  activatedAt: string | null;
  activationStatus: string;
  avatarUrl?: string | null;
}

interface Profile {
  id: string;
  name: string;
  roles: string[];
  permissions: string[];
}

interface Permission {
  code: string;
  portal: string;
  roles: string[];
  denied?: boolean;
}

interface InviteResult {
  invitation?: {
    activationUrl?: string;
    deliveryStatus: string;
    expiresAt: string;
    failureCode?: string | null;
  };
}

const ACCOUNT_FORM_COPY = {
  en: {
    eyebrow: 'PEOPLE & ACCESS',
    createTitle: 'Create a staff account',
    editTitle: 'Edit staff access',
    createDescription: 'Add staff details, choose access profiles and prepare an activation invitation.',
    detailsTitle: 'Staff details',
    detailsHelp: "Use the staff member's real contact details so they can activate their account.",
    username: 'Username',
    usernameHelp: 'Used to sign in to ClinicCare.',
    fullName: 'Full name',
    phone: 'Phone number',
    required: 'Required',
    optional: 'Optional',
    phoneHelp: 'Required for every new staff account.',
    email: 'Email address',
    emailHelp: 'Required only when sending the invitation by email.',
    profileTitle: 'Access profiles',
    profileHelp: 'Choose the approved role bundles this staff member needs. You can select more than one.',
    profileEmpty: 'No access profiles are available. Refresh or contact your Identity administrator.',
    bundledPermissions: 'bundled permissions',
    restrictPermissions: 'Restrict individual permissions',
    permissionsHelp: 'Checked permissions are denied even when an assigned profile normally grants them.',
    permissionsLoadError: 'Unable to load permissions for the selected profiles.',
    noPermissions: 'No individual permissions were returned for these profiles.',
    selectProfileHelp: 'Select an access profile to review its permissions.',
    activationTitle: 'Account activation',
    activationHelp: 'Choose where to send the one-time link the staff member will use to set their password.',
    sendTo: 'Send to',
    phonePrompt: 'the required phone number',
    smsLabel: 'Text message',
    emailDeliveryLabel: 'Email',
    emailPrompt: 'Enter an email address above',
    cancel: 'Cancel',
    wait: 'Please wait…',
    saveAccess: 'Save access',
    createAccount: 'Create account',
    selectProfileError: 'Select at least one access profile.',
    phoneError: 'A phone number is required for every staff account.',
    emailError: 'Enter an email address to send the invitation by email.',
    updatedNotice: 'Staff access updated successfully.',
    createdNotice: 'Staff account created. Review the invitation status below.',
    copySuccess: 'Activation link copied to clipboard.',
    copyError: 'Unable to copy the activation link. Select and copy the link manually.',
    invitationAccepted: 'Invitation accepted for delivery',
    invitationHandoff: 'Invitation needs a handoff',
    invitationAcceptedHelp: 'The delivery provider accepted the activation invitation.',
    invitationHandoffHelp: 'The invitation was not accepted for delivery. Share the one-time activation link with the staff member through a secure channel.',
    activationLink: 'One-time activation link',
    linkExpiry: 'The link expires 24 hours after it is issued.',
    copyLink: 'Copy activation link',
  },
  fr: {
    eyebrow: 'PERSONNEL ET ACCÈS',
    createTitle: 'Créer un compte du personnel',
    editTitle: 'Modifier les accès du personnel',
    createDescription: 'Ajoutez les coordonnées, choisissez les profils d’accès et préparez l’invitation d’activation.',
    detailsTitle: 'Coordonnées du personnel',
    detailsHelp: 'Utilisez les coordonnées réelles afin que la personne puisse activer son compte.',
    username: 'Nom d’utilisateur',
    usernameHelp: 'Utilisé pour se connecter à ClinicCare.',
    fullName: 'Nom complet',
    phone: 'Numéro de téléphone',
    required: 'Obligatoire',
    optional: 'Facultatif',
    phoneHelp: 'Obligatoire pour chaque nouveau compte du personnel.',
    email: 'Adresse e-mail',
    emailHelp: 'Obligatoire uniquement pour envoyer l’invitation par e-mail.',
    profileTitle: 'Profils d’accès',
    profileHelp: 'Choisissez les profils de rôle approuvés. Vous pouvez en sélectionner plusieurs.',
    profileEmpty: 'Aucun profil disponible. Actualisez la page ou contactez l’administrateur Identity.',
    bundledPermissions: 'autorisations incluses',
    restrictPermissions: 'Restreindre des autorisations individuelles',
    permissionsHelp: 'Les autorisations cochées sont refusées même si un profil les accorde normalement.',
    permissionsLoadError: 'Impossible de charger les autorisations des profils sélectionnés.',
    noPermissions: 'Aucune autorisation individuelle n’a été renvoyée pour ces profils.',
    selectProfileHelp: 'Sélectionnez un profil pour consulter ses autorisations.',
    activationTitle: 'Activation du compte',
    activationHelp: 'Choisissez où envoyer le lien à usage unique permettant de définir le mot de passe.',
    sendTo: 'Envoyer à',
    phonePrompt: 'le numéro de téléphone obligatoire',
    smsLabel: 'SMS',
    emailDeliveryLabel: 'E-mail',
    emailPrompt: 'Saisissez une adresse e-mail ci-dessus',
    cancel: 'Annuler',
    wait: 'Veuillez patienter…',
    saveAccess: 'Enregistrer les accès',
    createAccount: 'Créer le compte',
    selectProfileError: 'Sélectionnez au moins un profil d’accès.',
    phoneError: 'Un numéro de téléphone est obligatoire pour chaque compte du personnel.',
    emailError: 'Saisissez une adresse e-mail pour envoyer l’invitation par e-mail.',
    updatedNotice: 'Les accès du personnel ont été mis à jour.',
    createdNotice: 'Compte créé. Consultez ci-dessous le statut de l’invitation.',
    copySuccess: 'Le lien d’activation a été copié.',
    copyError: 'Impossible de copier le lien. Sélectionnez-le et copiez-le manuellement.',
    invitationAccepted: 'Invitation acceptée pour envoi',
    invitationHandoff: 'Une remise manuelle est nécessaire',
    invitationAcceptedHelp: 'Le fournisseur a accepté l’invitation d’activation.',
    invitationHandoffHelp: 'L’invitation n’a pas été remise. Transmettez le lien d’activation à usage unique par un canal sécurisé.',
    activationLink: 'Lien d’activation à usage unique',
    linkExpiry: 'Le lien expire 24 heures après son émission.',
    copyLink: 'Copier le lien d’activation',
  },
} as const;

interface ApiEnvelope<T> {
  data?: T;
  error?: {
    message?: string;
    details?: Array<{ field?: string; messageKey?: string }>;
    fields?: Array<{ field?: string; message?: string }>;
  };
}

export const REFRESH_TOKEN_STORAGE_KEY = REFRESH_TOKEN_KEY;

export async function identityRequest<T>(
  path: string,
  token?: string,
  body?: unknown,
  signal?: AbortSignal,
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH',
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const payload = await response.json().catch(() => null) as ApiEnvelope<T> | null;
  if (!response.ok) {
    const detail = payload?.error?.details?.[0] ?? payload?.error?.fields?.[0];
    throw new Error(detail?.field
      ? `${detail.field}: ${'messageKey' in detail ? detail.messageKey : ('message' in detail ? detail.message : payload?.error?.message) ?? 'Request failed'}`
      : payload?.error?.message ?? `Request failed (${response.status})`);
  }
  return (payload && Object.hasOwn(payload, 'data') ? payload.data : payload) as T;
}

export function saveIdentityTokens(data: { accessToken?: string; refreshToken?: string }) {
  if (data.accessToken) sessionStorage.setItem(ACCESS_TOKEN_KEY, data.accessToken);
  if (data.refreshToken) sessionStorage.setItem(REFRESH_TOKEN_KEY, data.refreshToken);
  window.dispatchEvent(new Event('cliniccare-session-updated'));
}

function clearTokens() {
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  window.dispatchEvent(new Event('cliniccare-session-updated'));
}

export function IdentityEntry({
  onAuthenticated,
  language = 'en',
}: {
  onAuthenticated: (user: IdentityUser) => void;
  language?: 'en' | 'fr';
}) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const invitationToken = searchParams.get('token') ?? '';
  const [mode, setMode] = useState<'login' | 'activate' | 'change-password' | 'mfa' | 'forgot-password'>(invitationToken ? 'activate' : 'login');
  // Persist language preference
  const savedLanguage = localStorage.getItem('cliniccare-language');
  const storedLanguage = savedLanguage ? (savedLanguage as 'en' | 'fr') : 'en';
  useEffect(() => {
    if (storedLanguage) localStorage.setItem('cliniccare-language', storedLanguage);
  }, [storedLanguage]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [challengeToken, setChallengeToken] = useState('');
  const [mfaEnrolled, setMfaEnrolled] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  // Forgot-password flow state
  const [forgotDelivery, setForgotDelivery] = useState<'EMAIL' | 'SMS'>('EMAIL');
  const [forgotIdentifier, setForgotIdentifier] = useState('');
  const [forgotOtp, setForgotOtp] = useState('');
  const [forgotPhase, setForgotPhase] = useState<'request' | 'otp' | 'password'>('request');
  const [forgotResendCount, setForgotResendCount] = useState(0);
  const [forgotExpiresAt, setForgotExpiresAt] = useState<number | null>(null);
  const [forgotSecondsLeft, setForgotSecondsLeft] = useState(0);
  const [forgotChallengeId, setForgotChallengeId] = useState<string | null>(null);
  const [forgotResetSessionToken, setForgotResetSessionToken] = useState<string | null>(null);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');

  // User Settings - Profile avatar upload state
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (invitationToken) setMode('activate');
  }, [invitationToken]);

  useEffect(() => {
    if (mode !== 'forgot-password' || forgotPhase !== 'otp' || forgotExpiresAt === null) return undefined;
    const updateRemaining = () => setForgotSecondsLeft(Math.max(0, Math.ceil((forgotExpiresAt - Date.now()) / 1000)));
    updateRemaining();
    const interval = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(interval);
  }, [mode, forgotPhase, forgotExpiresAt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setMessage('');
    if ((mode === 'activate' || mode === 'change-password') && password !== confirmation) {
      setError('The passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'activate') {
        await identityRequest('/api/v1/auth/activate', undefined, { token: invitationToken, password });
        setMessage('Your account is activated. You can now sign in.');
        setMode('login');
        setPassword('');
        setConfirmation('');
        navigate('/', { replace: true });
        return;
      }

      if (mode === 'mfa') {
        if (!mfaEnrolled && !mfaSetup) {
          const setup = await identityRequest<{ secret: string; otpauthUri: string }>(
            '/api/v1/auth/mfa/setup',
            undefined,
            { challengeToken },
          );
          setMfaSetup(setup);
          setMessage('Add this account to your authenticator app, then enter its 6-digit code.');
          return;
        }

        const result = await identityRequest<{
          accessToken?: string;
          refreshToken?: string;
          user?: IdentityUser;
        }>('/api/v1/auth/mfa/verify', undefined, { challengeToken, code: mfaCode });
        if (!result.accessToken || !result.user) throw new Error('The identity service did not return an authenticated session.');
        saveIdentityTokens(result);
        onAuthenticated(result.user);
        navigate('/', { replace: true });
        return;
      }

      if (mode === 'change-password') {
        const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
        const result = await identityRequest<{
          accessToken?: string;
          refreshToken?: string;
          user?: IdentityUser;
        }>('/api/v1/auth/change-password', accessToken, { currentPassword, newPassword: password });
        if (!result.accessToken || !result.user) throw new Error('The identity service did not return a new session.');
        saveIdentityTokens(result);
        onAuthenticated(result.user);
        return;
      }

      if (mode === 'forgot-password') {
        if (forgotPhase === 'request') {
          if (!forgotIdentifier.trim()) throw new Error('Enter your email address or phone number.');
          const result = await identityRequest<{ challengeId?: string; expiresIn: number }>('/api/v1/auth/forgot-password', undefined, {
            identifier: forgotIdentifier,
            deliveryMethod: forgotDelivery,
          });
          if (!result.challengeId) throw new Error('The identity service did not return a recovery challenge.');
          setForgotChallengeId(result.challengeId);
          setForgotPhase('otp');
          setForgotResendCount(0);
          setForgotExpiresAt(Date.now() + result.expiresIn * 1000);
          setMessage('If the account matches, a verification code has been sent to the selected channel.');
          return;
        }

        if (forgotPhase === 'otp') {
          if (!forgotChallengeId) throw new Error('Request a recovery code first.');
          if (!forgotOtp) throw new Error('Please enter the verification code you received.');
          const result = await identityRequest<{ resetSessionToken?: string }>(
            '/api/v1/auth/verify-reset-code',
            undefined,
            { challengeId: forgotChallengeId, code: forgotOtp },
          );
          if (!result.resetSessionToken) throw new Error('The identity service did not return a reset session token.');
          setForgotResetSessionToken(result.resetSessionToken);
          setForgotPhase('password');
          setForgotOtp('');
          setMessage('Code verified. Enter your new password below.');
          return;
        }

        if (!forgotResetSessionToken) throw new Error('Verify the recovery code before setting a new password.');
        if (!forgotConfirmPassword || forgotNewPassword !== forgotConfirmPassword) {
          throw new Error('Please enter a new password and confirm it (they must match).');
        }
        if (forgotNewPassword.length < 8 || !/[A-Z]/.test(forgotNewPassword) || !/\d/.test(forgotNewPassword) || !/[^A-Za-z0-9]/.test(forgotNewPassword)) {
          throw new Error('Password must have at least 8 characters, one uppercase letter, one digit, and one special character.');
        }

        await identityRequest('/api/v1/auth/reset-password', undefined, {
          resetSessionToken: forgotResetSessionToken,
          newPassword: forgotNewPassword,
        });
        setMode('login');
        setPassword('');
        setConfirmation('');
        setForgotChallengeId(null);
        setForgotResetSessionToken(null);
        setForgotPhase('request');
        setForgotExpiresAt(null);
        setForgotOtp('');
        setForgotNewPassword('');
        setForgotConfirmPassword('');
        setMessage('Password reset complete. Sign in with your new password.');
        return;
      }

      const result = await identityRequest<{
        accessToken?: string;
        refreshToken?: string;
        user?: IdentityUser;
        mfaRequired?: boolean;
        mfaEnrolled?: boolean;
        challengeToken?: string;
      }>('/api/v1/auth/login', undefined, { username, password });
      if (!result.accessToken || !result.user) {
        if (result.mfaRequired && result.challengeToken) {
          setChallengeToken(result.challengeToken);
          setMfaEnrolled(Boolean(result.mfaEnrolled));
          setMfaSetup(null);
          setMfaCode('');
          setMode('mfa');
          setMessage(result.mfaEnrolled
            ? 'Enter the current 6-digit code from your authenticator app.'
            : 'Set up an authenticator app to finish signing in.');
          return;
        }
        throw new Error('The identity service did not return an authenticated session.');
      }
      saveIdentityTokens(result);
      if ((result.user as IdentityUser & { mustChangePassword?: boolean }).mustChangePassword) {
        setCurrentPassword(password);
        setPassword('');
        setConfirmation('');
        setMode('change-password');
        setMessage('Set a new password before continuing.');
      } else {
        onAuthenticated(result.user);
        navigate('/', { replace: true });
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to complete the request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="identity-entry">
      <section className="identity-entry-card">
        <Link className="identity-brand" to="/" aria-label="ClinicCare home">
          <span className="brand-mark"><span /></span>
          <span><strong>cliniccare</strong><small>CARE, CONNECTED</small></span>
        </Link>
        <p className="eyebrow">{mode === 'login' ? 'SECURE STAFF ACCESS' : mode === 'activate' ? 'ACCOUNT ACTIVATION' : mode === 'mfa' ? 'MULTI-FACTOR SIGN-IN' : mode === 'forgot-password' ? 'PASSWORD RECOVERY' : 'PASSWORD UPDATE'}</p>
        <h1>{mode === 'login' ? 'Welcome back.' : mode === 'activate' ? 'Set up your account.' : mode === 'mfa' ? 'Verify your identity.' : mode === 'forgot-password' ? 'Recover your password.' : 'Choose a new password.'}</h1>
        <p className="identity-entry-intro">
          {mode === 'login'
            ? 'Sign in to open the ClinicCare workspace assigned to your account.'
            : mode === 'activate'
              ? 'Choose a password to activate your one-time invitation.'
              : mode === 'mfa'
                ? 'Complete the second authentication step for your account.'
                : mode === 'forgot-password'
                  ? 'Recover access using a one-time verification code.'
                  : 'Your administrator requires a password update before you continue.'}
        </p>
        {error && <p className="identity-alert identity-alert-error" role="alert">{error}</p>}
        {message && <p className="identity-alert identity-alert-success" role="status">{message}</p>}
        <form className="identity-form" onSubmit={submit}>
          {mode === 'login' && (
            <label>
              <span>Username</span>
              <input autoComplete="username" required value={username} onChange={(event) => setUsername(event.target.value)} />
            </label>
          )}
          {mode === 'change-password' && <label><span>Current password</span><input autoComplete="current-password" required type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label>}
          {mode === 'login' && (
            <div className="login-actions">
              <button type="button" className="identity-forgot" onClick={() => setMode('forgot-password')}>
                {language === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}
              </button>
            </div>
          )}
          {['login', 'activate', 'change-password'].includes(mode) && (
            <label className="password-input-wrapper">
              <span>{mode === 'login' ? 'Password' : mode === 'activate' ? 'Create password' : 'New password'}</span>
              <div className="password-input-group">
                <input
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  minLength={mode === 'login' ? undefined : 8}
                  required
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-describedby="password-toggle"
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? (language === 'fr' ? 'Masquer le mot de passe' : 'Hide password') : (language === 'fr' ? 'Afficher le mot de passe' : 'Show password')}
                  aria-pressed={showPassword}
                  id="password-toggle"
                >
                  {showPassword ? (
                    <svg aria-hidden="true" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-7-11-7a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    </svg>
                  ) : (
                    <svg aria-hidden="true" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>
          )}
          {mode === 'mfa' && mfaSetup && (
            <div className="mfa-setup-panel">
              <strong>Authenticator setup</strong>
              <p>Enter this secret manually, or add the following URI in your authenticator app.</p>
              <code>{mfaSetup.secret}</code>
              <code>{mfaSetup.otpauthUri}</code>
            </div>
          )}
          {mode === 'mfa' && (
            <label><span>6-digit code</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required value={mfaCode} onChange={(event) => setMfaCode(event.target.value)} /></label>
          )}
          {(mode === 'activate' || mode === 'change-password') && (
            <label><span>Confirm password</span><input autoComplete="new-password" minLength={8} required type="password" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} /></label>
          )}
          {mode === 'forgot-password' && (
            <div className="forgot-password-panel">
              {forgotPhase === 'request' && (
                <div>
                  <h3>{language === 'fr' ? 'Mot de passe oublié ?' : 'Forgot password?'}</h3>
                  <p>{language === 'fr' ? 'Entrez votre adresse email ou numéro de téléphone.' : 'Enter your email address or phone number.'}</p>
                  <label>
                    <span>{language === 'fr' ? 'Méthode de livraison' : 'Delivery method'}</span>
                    <select value={forgotDelivery} onChange={(event) => setForgotDelivery(event.target.value as 'EMAIL' | 'SMS')}>
                      <option value="EMAIL">Email</option>
                      <option value="SMS">SMS</option>
                    </select>
                  </label>
                  <label>
                    <span>{forgotDelivery === 'EMAIL' ? 'Email' : 'Phone number'}</span>
                    <input
                      type={forgotDelivery === 'EMAIL' ? 'email' : 'tel'}
                      required
                      value={forgotIdentifier}
                      onChange={(event) => setForgotIdentifier(event.target.value)}
                      placeholder={forgotDelivery === 'EMAIL' ? 'name@example.org' : '+237 6XX XXX XXX'}
                    />
                  </label>
                </div>
              )}
              {forgotPhase === 'otp' && (
                <div>
                  <h3>{language === 'fr' ? 'Code de vérification' : 'Verification code'}</h3>
                  <p>{language === 'fr' ? 'Entrez le code à six chiffres reçu.' : 'Enter the six-digit code you received.'}</p>
                  {forgotExpiresAt !== null && <p>{language === 'fr' ? 'Expire dans' : 'Expires in'} {forgotSecondsLeft} {language === 'fr' ? 'secondes' : 'seconds'}</p>}
                  <label><span>6-digit code</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required value={forgotOtp} onChange={(event) => setForgotOtp(event.target.value)} /></label>
                  {forgotChallengeId && forgotSecondsLeft > 0 && forgotResendCount < 3 && (
                    <button className="button button-secondary" type="button" disabled={busy} onClick={async () => {
                      setBusy(true);
                      setError('');
                      try {
                        await identityRequest<{ resetRequested: boolean }>('/api/v1/auth/resend-reset-code', undefined, { challengeId: forgotChallengeId });
                        setForgotResendCount((count) => count + 1);
                        setForgotExpiresAt(Date.now() + 120000);
                        setMessage('If the recovery request is valid, a replacement code has been sent.');
                      } catch (requestError) {
                        setError(requestError instanceof Error ? requestError.message : 'Unable to resend the code.');
                      } finally {
                        setBusy(false);
                      }
                    }}>Resend code</button>
                  )}
                  {forgotSecondsLeft === 0 && (
                    <button type="button" className="button button-link" onClick={() => { setForgotPhase('request'); setForgotChallengeId(null); setForgotOtp(''); }}>Request a new code</button>
                  )}
                </div>
              )}
              {forgotPhase === 'password' && (
                <div>
                  <h3>{language === 'fr' ? 'Nouveau mot de passe' : 'New password'}</h3>
                  <label><span>New password</span><input minLength={8} required type="password" value={forgotNewPassword} onChange={(event) => setForgotNewPassword(event.target.value)} /></label>
                  <label><span>Confirm password</span><input minLength={8} required type="password" value={forgotConfirmPassword} onChange={(event) => setForgotConfirmPassword(event.target.value)} /></label>
                </div>
              )}
              <button type="button" className="button button-link" onClick={() => { setMode('login'); setForgotPhase('request'); setForgotChallengeId(null); setForgotResetSessionToken(null); }}>Back to sign in</button>
            </div>
          )}
          {mode === 'login' && invitationToken && (
            <p className="identity-link-note">Invitation detected. Finish activation using the link you received.</p>
          )}
          {mode === 'activate' && !invitationToken && (
            <p className="identity-alert identity-alert-error" role="alert">This invitation link is missing its token.</p>
          )}
          {mode !== 'forgot-password' && (
            <button className="button button-primary identity-submit" disabled={busy} type="submit">
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : mode === 'activate' ? 'Activate account' : mode === 'mfa' ? 'Verify code' : 'Update password'}
            </button>
          )}
          {mode === 'forgot-password' && (
            <button className="button button-primary identity-submit" disabled={busy} type="submit">
              {busy ? 'Please wait…' : forgotPhase === 'request' ? 'Send code' : forgotPhase === 'otp' ? 'Verify code' : 'Reset password'}
            </button>
          )}
        </form>
          {mode === 'login' && (
            <p className="identity-footnote">Accounts and workspace access are provisioned by your ClinicCare administrator.</p>
          )}
        </section>
        <aside className="identity-entry-aside" aria-label="ClinicCare information">
          <div className="identity-aside-mark">+</div>
          <p className="eyebrow">CLINIC OPERATIONS</p>
          <h2>Connected care starts with the right access.</h2>
          <p>Your assigned profiles determine which work-area tabs and actions are available in the shared staff portal.</p>
        </aside>

    </main>
  );
}

export function AdminWorkspace({
  user,
  onLogout,
  onUserUpdate,
  language = 'en',
}: {
  user: IdentityUser;
  onLogout: () => void;
  onUserUpdate?: (user: IdentityUser) => void;
  language?: 'en' | 'fr';
}) {
  const accountCopy = ACCOUNT_FORM_COPY[language];
  const [activeTab, setActiveTab] = useState<'users' | 'audit' | 'settings'>('users');
  const [users, setUsers] = useState<Array<IdentityUser>>([]);
  const [profiles, setProfiles] = useState<Array<Profile>>([]);
  const [permissions, setPermissions] = useState<Array<Permission>>([]);
  const [permissionsError, setPermissionsError] = useState('');
  const [form, setForm] = useState<{ username: string; fullName: string; email?: string; phone?: string }>({ username: '', fullName: '' });
  const [editingUser, setEditingUser] = useState<IdentityUser | null>(null);
  const [accountFormOpen, setAccountFormOpen] = useState(false);
  const [deliveryChannel, setDeliveryChannel] = useState<'EMAIL' | 'SMS'>('SMS');
  const [invite, setInvite] = useState<InviteResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string>('');
  const [filter, setFilter] = useState<string>('');
  const [userPagination, setUserPagination] = useState<{ page: number; pageSize: number; total: number; totalPages: number }>({ page: 1, pageSize: 1, total: 0, totalPages: 0 });
  const [auditRows, setAuditRows] = useState<Array<{ auditId?: string; id?: number; createdAt?: string; timestamp?: string; action?: string; actorUsername?: string; actorId?: string; userId?: string; resourceType?: string; resourceId?: string; outcome?: string }>>([]);
  const [auditPagination, setAuditPagination] = useState<{ page: number; pageSize: number; total: number; totalPages: number }>({ page: 1, pageSize: 1, total: 0, totalPages: 0 });
  const [selectedProfiles, setSelectedProfiles] = useState<string[]>([]);
  const [deniedPermissions, setDeniedPermissions] = useState<string[]>([]);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>('');
  const [passwordResetTarget, setPasswordResetTarget] = useState<IdentityUser | null>(null);
  const [issuedTemporaryPassword, setIssuedTemporaryPassword] = useState<{ fullName: string; password: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void loadUsers(1, controller.signal).catch(() => undefined);
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
    identityRequest<{ availableProfiles: Array<Profile> }>('/api/v1/users/permissions', token, undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setProfiles(result.availableProfiles);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) setError(requestError instanceof Error ? requestError.message : 'Unable to load profiles.');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!selectedProfiles.length) {
      setPermissions([]);
      setPermissionsError('');
      return;
    }
    setPermissions([]);
    setPermissionsError('');
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
    const controller = new AbortController();
    identityRequest<{ items: Array<Permission> }>(`/api/v1/users/permissions?profiles=${encodeURIComponent(selectedProfiles.join(','))}`, token, undefined, controller.signal)
      .then((result) => {
        if (!result || !Array.isArray(result.items)) throw new Error(accountCopy.permissionsLoadError);
        if (!controller.signal.aborted) setPermissions(result.items);
      })
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setPermissionsError(requestError instanceof Error ? requestError.message : accountCopy.permissionsLoadError);
        }
      });
    return () => controller.abort();
  }, [selectedProfiles, accountCopy]);

  const filteredUsers = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((item) => `${item.fullName} ${item.username} ${item.email ?? ''} ${item.phone ?? ''}`.toLowerCase().includes(needle));
  }, [filter, users]);

  const permissionsByPortal = useMemo(() => {
    const groups = new Map<string, Array<Permission>>();
    for (const permission of permissions) {
      const portal = permission.portal || 'Other';
      groups.set(portal, [...(groups.get(portal) ?? []), permission]);
    }
    return [...groups.entries()];
  }, [permissions]);

  const loadUsers = async (page: number, signal?: AbortSignal) => {
    setLoading(true);
    try {
      const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
      const result = await identityRequest<{ items: Array<IdentityUser>; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>(`/api/v1/users?page=${page}`, token, undefined, signal);
      setUsers(result.items);
      setUserPagination(result.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  };

  const loadAudit = async (page: number = 1, signal?: AbortSignal) => {
    setLoading(true);
    try {
      const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
      const result = await identityRequest<{ items: Array<{ auditId?: string; id?: number; createdAt?: string; timestamp?: string; action?: string; actorUsername?: string; actorId?: string; userId?: string; resourceType?: string; resourceId?: string; outcome?: string }>; pagination: { page: number; pageSize: number; total: number; totalPages: number } }>(`/api/v1/audit-logs?page=${page}`, token, undefined, signal);
      setAuditRows(result.items);
      setAuditPagination(result.pagination);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load audit history.');
    } finally {
      setLoading(false);
    }
  };

  const startEdit = async (selectedUser: IdentityUser) => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
      const latest = await identityRequest<IdentityUser>(`/api/v1/users/${selectedUser.userId}`, token);
      setEditingUser(latest);
      setForm({ username: latest.username, fullName: latest.fullName, email: latest.email ?? undefined, phone: latest.phone ?? undefined });
      setSelectedProfiles(latest.profiles);
      setDeniedPermissions(latest.deniedPermissions);
      setInvite(null);
      setAccountFormOpen(true);
      setActiveTab('users');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load user details.');
    } finally {
      setLoading(false);
    }
  };

  const resend = async (selectedUser: IdentityUser) => {
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
    setBusy(true);
    setError('');
    try {
      const deliveryChannel = selectedUser.email ? 'EMAIL' : 'SMS';
      await identityRequest(`/api/v1/users/${selectedUser.userId}/invitation`, token, { deliveryChannel });
      setNotice(`Invitation resent to ${selectedUser.fullName}.`);
      await loadUsers(userPagination.page);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to resend invitation.');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (selectedUser: IdentityUser) => {
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
    setBusy(true);
    setError('');
    try {
      await identityRequest(`/api/v1/users/${selectedUser.userId}`, token, { isActive: !selectedUser.isActive }, undefined, 'PUT');
      setNotice(`${selectedUser.fullName} is now ${selectedUser.isActive ? 'inactive' : 'active'}.`);
      await loadUsers(userPagination.page);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to update account status.');
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    if (!passwordResetTarget) return;
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
    setBusy(true);
    setError('');
    setNotice('');
    setIssuedTemporaryPassword(null);
    try {
      const result = await identityRequest<{ temporaryPassword?: string }>(
        `/api/v1/users/${passwordResetTarget.userId}/reset-password`,
        token,
        undefined,
        undefined,
        'POST',
      );
      if (!result || typeof result.temporaryPassword !== 'string' || !result.temporaryPassword) {
        throw new Error('The identity service did not return the one-time temporary password.');
      }
      setIssuedTemporaryPassword({ fullName: passwordResetTarget.fullName, password: result.temporaryPassword });
      setPasswordResetTarget(null);
      setNotice(language === 'fr'
        ? 'Le mot de passe temporaire est affiché une seule fois ci-dessous.'
        : 'The temporary password is shown once below.');
      await loadUsers(userPagination.page);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to reset the password.');
    } finally {
      setBusy(false);
    }
  };

  const startCreate = () => {
    setError('');
    setNotice('');
    setInvite(null);
    setEditingUser(null);
    setForm({ username: '', fullName: '', email: '', phone: '' });
    setSelectedProfiles([]);
    setDeniedPermissions([]);
    setDeliveryChannel('SMS');
    setAccountFormOpen(true);
    setActiveTab('users');
  };

  const closeAccountForm = () => {
    setAccountFormOpen(false);
    setEditingUser(null);
    setForm({ username: '', fullName: '', email: '', phone: '' });
    setSelectedProfiles([]);
    setDeniedPermissions([]);
    setInvite(null);
    setError('');
  };

  const submitUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!editingUser) {
      if (!selectedProfiles.length) {
        setError(accountCopy.selectProfileError);
        return;
      }
      if (!form.phone?.trim()) {
        setError(accountCopy.phoneError);
        return;
      }
      if (deliveryChannel === 'EMAIL' && !form.email?.trim()) {
        setError(accountCopy.emailError);
        return;
      }
    }
    setBusy(true);
    try {
      const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
      if (editingUser) {
        await identityRequest<IdentityUser>(`/api/v1/users/${editingUser.userId}`, token, {
          username: form.username,
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          profiles: selectedProfiles,
          deniedPermissions,
        }, undefined, 'PUT');
        setNotice(accountCopy.updatedNotice);
        setEditingUser(null);
        setAccountFormOpen(false);
        setForm({ username: '', fullName: '', email: '', phone: '' });
        setSelectedProfiles([]);
        setDeniedPermissions([]);
        await loadUsers(userPagination.page);
      } else {
        const result = await identityRequest<InviteResult>('/api/v1/users', token, {
          username: form.username,
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          deliveryChannel,
          profiles: selectedProfiles,
          deniedPermissions,
        }, undefined, 'POST');
        setInvite(result);
        setNotice(accountCopy.createdNotice);
        setAccountFormOpen(false);
        setForm({ username: '', fullName: '', email: '', phone: '' });
        setSelectedProfiles([]);
        setDeniedPermissions([]);
        await loadUsers(userPagination.page);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to complete the request.');
    } finally {
      setBusy(false);
    }
  };

  const toggleProfile = (profileId: string) => {
    setSelectedProfiles(prev => prev.includes(profileId) ? prev.filter(id => id !== profileId) : [...prev, profileId]);
  };

  const toggleDenied = (permissionCode: string) => {
    setDeniedPermissions(prev => prev.includes(permissionCode) ? prev.filter(code => code !== permissionCode) : [...prev, permissionCode]);
  };

  const copyInvitationLink = async (activationUrl: string) => {
    try {
      await navigator.clipboard.writeText(activationUrl);
      setNotice(accountCopy.copySuccess);
    } catch {
      setError(accountCopy.copyError);
    }
  };

  const exportAudit = async () => {
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
    const response = await fetch(`${API_BASE_URL}/api/v1/audit-logs/export?format=csv`, {
      headers: { Accept: 'text/csv', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!response.ok) throw new Error(`Audit export failed (${response.status})`);
    const csvContent = await response.text();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', 'audit-history.csv');
    a.click();
    URL.revokeObjectURL(url);
    setNotice('Audit history exported successfully.');
  };

  // Cloudinary unsigned upload function
  const uploadToCloudinary = async (file: File): Promise<string> => {
    const uploadPreset = 'cliniccare_profile';
    const cloudName = (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_CLOUDINARY_CLOUD_NAME || '';

    if (!cloudName) {
      throw new Error('Cloudinary cloud name not configured. Please set VITE_CLOUDINARY_CLOUD_NAME environment variable.');
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', uploadPreset);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
      method: 'POST',
      body: formData,
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error?.message || 'Failed to upload image to Cloudinary');
    }

    // Validate HTTPS URL
    if (!data.secure_url || !data.secure_url.startsWith('https://')) {
      throw new Error('Invalid image URL returned from Cloudinary');
    }

    return data.secure_url;
  };

  // Handle avatar file selection and upload
  const handleAvatarFileSelect = async (file: File) => {
    // Validate file type
    const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!validTypes.includes(file.type)) {
      setError('Please select a valid image file (JPEG, PNG, WebP, or GIF)');
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setError('Image file size must be less than 5MB');
      return;
    }

    setAvatarUploading(true);
    setAvatarUploadProgress(0);

    try {
      // Create preview
      const previewUrl = URL.createObjectURL(file);
      setAvatarPreview(previewUrl);

      // Simulate progress
      const progressInterval = setInterval(() => {
        setAvatarUploadProgress(prev => Math.min(prev + 10, 90));
      }, 100);

      const avatarUrl = await uploadToCloudinary(file);

      clearInterval(progressInterval);
      setAvatarUploadProgress(100);

      // Send to backend
      const accessToken = sessionStorage.getItem(ACCESS_TOKEN_KEY) ?? '';
      await identityRequest('/api/v1/users/me/avatar', accessToken, { avatarUrl }, undefined, 'PATCH');

      const updatedUser = { ...user, avatarUrl };
      onUserUpdate?.(updatedUser);

      setMessage(language === 'fr' ? 'Photo de profil mise à jour avec succès' : 'Profile photo updated successfully');
      setAvatarPreview(null);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to upload profile image';
      setError(errorMessage);
      setAvatarPreview(null);
    } finally {
      setAvatarUploading(false);
      setAvatarUploadProgress(0);
    }
  };

  // Handle drag and drop
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const file = e.dataTransfer.files[0];
    if (file) handleAvatarFileSelect(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleAvatarFileSelect(file);
  };

  const invitationDetails = invite?.invitation;
  const activationUrl = invitationDetails?.activationUrl;
  const canOpenAppointmentOperations = ['VIEW_QUEUE', 'CHECK_IN', 'ADD_WALK_IN'].some((permission) =>
    user.permissions.includes(permission) && !user.deniedPermissions.includes(permission));

  return (
    <section className="admin-workspace">
      <header className="admin-welcome">
        <div>
          <p className="eyebrow">CLINICCARE ADMINISTRATION</p>
          <h1>Good day, {user.fullName.split(' ')[0]}.</h1>
          <p>Manage staff access, review account activation and inspect the immutable audit trail.</p>
        </div>
        <div className="admin-welcome-actions">
          {(user.permissions.includes('BILLING_VIEW_TARIFFS') || user.permissions.includes('BILLING_CREATE_TARIFF')) && (
            <Link to="/billing" className="button button-secondary">Billing tariffs</Link>
          )}
          {canOpenAppointmentOperations && (
            <Link to="/portals/admin/work/appointment-operations" className="button button-secondary">
              {language === 'fr' ? 'Opérations de rendez-vous' : 'Appointment operations'}
            </Link>
          )}
          <span className="admin-user-chip">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt="" className="avatar-chip" />
            ) : null}
            {user.fullName} · Admin
          </span>
          <button type="button" className="button button-secondary" onClick={onLogout}>Sign out</button>
        </div>
      </header>

      <div className="admin-summary">
        <article><span>Registered users</span><strong>{userPagination.total}</strong><small>Across all assigned profiles</small></article>
        <article><span>Active accounts</span><strong>{users.filter((item) => item.isActive).length}</strong><small>On this page</small></article>
        <article><span>Awaiting activation</span><strong>{users.filter((item) => item.activationStatus === 'PENDING').length}</strong><small>On this page</small></article>
        <article><span>Available profiles</span><strong>{profiles.length}</strong><small>Admin-controlled access bundles</small></article>
      </div>

      {error && <p className="identity-alert identity-alert-error" role="alert">{error}</p>}
      {notice && <p className="identity-alert identity-alert-success" role="status">{notice}</p>}
      {issuedTemporaryPassword && (
        <section className="identity-reset-result admin-panel" aria-label={language === 'fr' ? 'Mot de passe temporaire' : 'Temporary password'}>
          <div>
            <h2>{language === 'fr' ? `Mot de passe temporaire pour ${issuedTemporaryPassword.fullName}` : `Temporary password for ${issuedTemporaryPassword.fullName}`}</h2>
            <p>{language === 'fr' ? 'Transmettez-le par un canal sécurisé. Il ne sera plus affiché après fermeture.' : 'Share it through a secure channel. It will not be shown again after dismissal.'}</p>
            <code>{issuedTemporaryPassword.password}</code>
          </div>
          <button type="button" className="button button-secondary" onClick={() => setIssuedTemporaryPassword(null)}>
            {language === 'fr' ? 'Fermer' : 'Dismiss'}
          </button>
        </section>
      )}

      <nav className="admin-tabs" aria-label="Administration sections">
        <button type="button" className={activeTab === 'users' ? 'active' : ''} onClick={() => setActiveTab('users')}>People & access</button>
        <button type="button" className={activeTab === 'audit' ? 'active' : ''} onClick={() => {
          setActiveTab('audit');
          loadAudit().catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : 'Unable to load audit history.'));
        }}>Audit history</button>
        <button type="button" className={activeTab === 'settings' ? 'active' : ''} onClick={() => setActiveTab('settings')}>User Settings</button>
        {user.permissions.includes('deactivate') && !user.deniedPermissions.includes('deactivate') && (
          <Link className="button button-secondary" to="/portals/admin/work/patient-administration">
            {language === 'fr' ? 'Corrections des dossiers patients' : 'Patient record corrections'}
          </Link>
        )}
        {activeTab === 'users' && !accountFormOpen && <button className="button button-primary admin-add-button" type="button" onClick={startCreate}>Create account</button>}
      </nav>

      {loading ? <p className="admin-loading" role="status">Loading administration data…</p> : activeTab === 'users' ? (
        <>
        {accountFormOpen && (
          <section className="admin-panel admin-account-panel" aria-labelledby="admin-account-title">
            <header className="admin-account-heading">
              <div>
                <p className="eyebrow">{accountCopy.eyebrow}</p>
                <h2 id="admin-account-title">{editingUser ? accountCopy.editTitle : accountCopy.createTitle}</h2>
                <p>{editingUser
                  ? (language === 'fr'
                    ? `Modifiez les profils d’accès de ${editingUser.fullName}. Les changements sont consignés dans l’historique d’audit.`
                    : `Update profile access for ${editingUser.fullName}. Changes are recorded in the audit history.`)
                  : accountCopy.createDescription}</p>
              </div>
              <button type="button" className="button button-secondary" disabled={busy} onClick={closeAccountForm}>
                {accountCopy.cancel}
              </button>
            </header>

            <form
              className="admin-account-form"
              aria-label={editingUser ? 'Edit staff access' : 'Create staff account'}
              onSubmit={submitUser}
            >
              <section className="admin-account-section" aria-labelledby="admin-account-details-title">
                <div className="admin-account-section-heading">
                  <span className="admin-account-step" aria-hidden="true">01</span>
                  <div>
                    <h3 id="admin-account-details-title">{accountCopy.detailsTitle}</h3>
                    <p>{accountCopy.detailsHelp}</p>
                  </div>
                </div>
                <div className="identity-form-grid admin-account-fields">
                  <label htmlFor="admin-account-username">
                    <span>{accountCopy.username}</span>
                    <input
                      id="admin-account-username"
                      autoComplete="username"
                      required
                      value={form.username}
                      onChange={(event) => setForm((current) => ({ ...current, username: event.target.value }))}
                    />
                    <small>{accountCopy.usernameHelp}</small>
                  </label>
                  <label htmlFor="admin-account-full-name">
                    <span>{accountCopy.fullName}</span>
                    <input
                      id="admin-account-full-name"
                      autoComplete="name"
                      required
                      value={form.fullName}
                      onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))}
                    />
                  </label>
                  <label htmlFor="admin-account-phone">
                    <span>{accountCopy.phone} <em className="admin-required">{editingUser ? accountCopy.optional : accountCopy.required}</em></span>
                    <input
                      id="admin-account-phone"
                      type="tel"
                      autoComplete="tel"
                      required={!editingUser}
                      aria-describedby="admin-account-phone-help"
                      value={form.phone ?? ''}
                      onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
                    />
                    <small id="admin-account-phone-help">{accountCopy.phoneHelp}</small>
                  </label>
                  <label htmlFor="admin-account-email">
                    <span>{accountCopy.email} <em className="admin-required">{accountCopy.optional}</em></span>
                    <input
                      id="admin-account-email"
                      type="email"
                      autoComplete="email"
                      aria-describedby="admin-account-email-help"
                      value={form.email ?? ''}
                      onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                    />
                    <small id="admin-account-email-help">{accountCopy.emailHelp}</small>
                  </label>
                </div>
              </section>

              <section className="admin-account-section" aria-labelledby="admin-account-profiles-title">
                <div className="admin-account-section-heading">
                  <span className="admin-account-step" aria-hidden="true">02</span>
                  <div>
                    <h3 id="admin-account-profiles-title">{accountCopy.profileTitle}</h3>
                    <p>{accountCopy.profileHelp}</p>
                  </div>
                </div>
                <fieldset className="admin-account-fieldset">
                  <legend className="sr-only">Access profiles</legend>
                  {profiles.length ? (
                    <div className="admin-profile-picker">
                      {profiles.map((profile) => {
                        const selected = selectedProfiles.includes(profile.id);
                        return (
                          <label key={profile.id} className={`admin-profile-option${selected ? ' selected' : ''}`}>
                            <input type="checkbox" checked={selected} onChange={() => toggleProfile(profile.id)} />
                            <span className="admin-profile-option-copy">
                              <strong>{profile.name}</strong>
                              <small>{profile.roles.join(' · ') || profile.id}</small>
                              <small>{profile.permissions.length} {accountCopy.bundledPermissions}</small>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="admin-account-empty" role="status">{accountCopy.profileEmpty}</p>
                  )}
                </fieldset>

                {permissionsError && <p className="identity-alert identity-alert-error" role="alert">{permissionsError}</p>}

                <details className="admin-account-advanced">
                  <summary>{accountCopy.restrictPermissions} <span>{accountCopy.optional}</span></summary>
                  <p>{accountCopy.permissionsHelp}</p>
                  {permissionsByPortal.length ? permissionsByPortal.map(([portal, group]) => (
                    <fieldset className="admin-permission-group" key={portal}>
                      <legend>{portal}</legend>
                      {group.map((permission) => (
                        <label className="admin-permission-option" key={permission.code}>
                          <input
                            type="checkbox"
                            aria-label={`Deny ${permission.code}`}
                            checked={deniedPermissions.includes(permission.code)}
                            onChange={() => toggleDenied(permission.code)}
                          />
                          <span>{permission.code}</span>
                        </label>
                      ))}
                    </fieldset>
                  )) : (
                    <p className="admin-account-empty">
                      {selectedProfiles.length ? accountCopy.noPermissions : accountCopy.selectProfileHelp}
                    </p>
                  )}
                </details>
              </section>

              {!editingUser && (
                <section className="admin-account-section" aria-labelledby="admin-account-activation-title">
                  <div className="admin-account-section-heading">
                    <span className="admin-account-step" aria-hidden="true">03</span>
                    <div>
                      <h3 id="admin-account-activation-title">{accountCopy.activationTitle}</h3>
                      <p>{accountCopy.activationHelp}</p>
                    </div>
                  </div>
                  <fieldset className="admin-account-fieldset">
                    <legend className="sr-only">Invitation delivery method</legend>
                    <div className="admin-delivery-options">
                      <label className={`admin-delivery-option${deliveryChannel === 'SMS' ? ' selected' : ''}`}>
                        <input
                          type="radio"
                          name="deliveryChannel"
                          aria-label="Send invitation by SMS"
                          checked={deliveryChannel === 'SMS'}
                          onChange={() => setDeliveryChannel('SMS')}
                        />
                        <span><strong>{accountCopy.smsLabel}</strong><small>{accountCopy.sendTo} {form.phone?.trim() || accountCopy.phonePrompt}</small></span>
                      </label>
                      <label className={`admin-delivery-option${deliveryChannel === 'EMAIL' ? ' selected' : ''}`}>
                        <input
                          type="radio"
                          name="deliveryChannel"
                          aria-label="Send invitation by email"
                          checked={deliveryChannel === 'EMAIL'}
                          onChange={() => setDeliveryChannel('EMAIL')}
                        />
                        <span><strong>{accountCopy.emailDeliveryLabel}</strong><small>{form.email?.trim() || accountCopy.emailPrompt}</small></span>
                      </label>
                    </div>
                  </fieldset>
                </section>
              )}

              <div className="admin-account-actions">
                <button type="button" className="button button-secondary" disabled={busy} onClick={closeAccountForm}>{accountCopy.cancel}</button>
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={busy || (!editingUser && profiles.length === 0)}
                >
                  {busy ? accountCopy.wait : editingUser ? accountCopy.saveAccess : accountCopy.createAccount}
                </button>
              </div>
            </form>
          </section>
        )}

        {invitationDetails && (
          <section className="admin-panel invite-panel admin-invitation-panel" aria-label="Invitation status" role="status">
            <div>
              <p className="eyebrow">{language === 'fr' ? 'COMPTE CRÉÉ' : 'ACCOUNT CREATED'}</p>
              <h2>{invitationDetails.deliveryStatus === 'accepted' ? accountCopy.invitationAccepted : accountCopy.invitationHandoff}</h2>
              <p>{invitationDetails.deliveryStatus === 'accepted'
                ? accountCopy.invitationAcceptedHelp
                : accountCopy.invitationHandoffHelp}</p>
            </div>
            {activationUrl && invitationDetails.deliveryStatus !== 'accepted' && (
              <div className="admin-invitation-link">
                <div>
                  <strong>{accountCopy.activationLink}</strong>
                  <code>{activationUrl}</code>
                  <small>{accountCopy.linkExpiry}</small>
                </div>
                <button type="button" className="button button-secondary" onClick={() => { void copyInvitationLink(activationUrl); }}>
                  {accountCopy.copyLink}
                </button>
              </div>
            )}
          </section>
        )}

        <section className="admin-panel" aria-label="Registered users">
          <div className="admin-panel-heading">
            <div><h2>Registered users</h2><p>Profile permissions are restricted to the selected role bundles.</p></div>
            <label className="admin-search"><span className="sr-only">Search users</span><input placeholder="Search name or username" value={filter} onChange={(event) => setFilter(event.target.value)} /></label>
          </div>
          <div className="admin-table-scroll">
            <table className="admin-users-table">
              <thead><tr><th>Staff member</th><th>Avatar</th><th>Profiles</th><th>Activation</th><th>Account</th><th>Actions</th></tr></thead>
              <tbody>
                {filteredUsers.map((item) => (
                  <tr key={item.userId}>
                    <td data-label="Staff member">
                      <strong>{item.fullName}</strong>
                      <small>{item.username} · {item.email || item.phone || 'No contact address'}</small>
                    </td>
                    <td data-label="Avatar">{item.avatarUrl ? (
                      <img src={item.avatarUrl} alt="" className="avatar-thumb" />
                    ) : (
                      <div className="avatar-placeholder">👤</div>
                    )}</td>
                    <td data-label="Profiles"><div className="admin-profile-pills">{item.profiles.map((profile) => <span key={profile}>{profile}</span>)}</div></td>
                    <td data-label="Activation"><span className={`status-pill status-${item.activationStatus.toLowerCase()}`}>{item.activationStatus}</span></td>
                    <td data-label="Account"><span className={`status-pill ${item.isActive ? 'status-active' : 'status-inactive'}`}>{item.isActive ? 'Active' : 'Inactive'}</span></td>
                    <td data-label="Actions"><div className="admin-row-actions">
                      <button type="button" className="text-button" disabled={busy} onClick={() => { void startEdit(item); }}>
                        {language === 'fr' ? 'Modifier les accès' : 'Edit access'}
                      </button>
                      {!item.isActive && <button type="button" className="text-button" disabled={busy} onClick={() => resend(item)}>Resend invite</button>}
                      {item.userId !== user.userId && user.permissions.includes('IDENTITY_RESET_PASSWORD') && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          onClick={() => { setPasswordResetTarget(item); setIssuedTemporaryPassword(null); }}
                        >
                          {language === 'fr' ? 'Réinitialiser le mot de passe' : 'Reset password'}
                        </button>
                      )}
                      {item.userId !== user.userId && <button type="button" className="text-button" disabled={busy} onClick={() => toggleActive(item)}>{item.isActive ? 'Deactivate' : 'Activate'}</button>}
                    </div></td>
                  </tr>
                ))}
                {!filteredUsers.length && <tr><td colSpan={6} className="admin-empty">No users match this search.</td></tr>}
              </tbody>
            </table>
          </div>
          {passwordResetTarget && (
            <section className="identity-reset-confirm" role="group" aria-label={language === 'fr' ? 'Confirmer la réinitialisation du mot de passe' : 'Confirm password reset'}>
              <h3>{language === 'fr' ? `Réinitialiser le mot de passe de ${passwordResetTarget.fullName} ?` : `Reset ${passwordResetTarget.fullName}’s password?`}</h3>
              <p>{language === 'fr'
                ? 'Un mot de passe temporaire à usage unique sera affiché et toutes les sessions de ce compte seront révoquées.'
                : 'A one-time temporary password will be shown, and all sessions for this account will be revoked.'}</p>
              <div className="attention-banner attention-banner-warning">
                <p>{language === 'fr'
                  ? 'Cette opération est encore marquée « À confirmer » dans le contrat API. Utilisez-la uniquement pour les tests système approuvés.'
                  : 'This operation is still marked “Needs confirmation” in the API contract. Use it only for approved system testing.'}</p>
              </div>
              <div className="patient-registration-actions">
                <button type="button" className="button button-primary" disabled={busy} onClick={() => { void resetPassword(); }}>
                  {busy ? (language === 'fr' ? 'Réinitialisation…' : 'Resetting…') : (language === 'fr' ? 'Confirmer' : 'Confirm reset')}
                </button>
                <button type="button" className="button button-secondary" disabled={busy} onClick={() => setPasswordResetTarget(null)}>
                  {language === 'fr' ? 'Annuler' : 'Cancel'}
                </button>
              </div>
            </section>
          )}
          <div className="admin-pagination" aria-label="User pages">
            <span>{userPagination.total} accounts · page {userPagination.page} of {userPagination.totalPages}</span>
            <button type="button" className="button button-secondary" disabled={userPagination.page <= 1} onClick={() => loadUsers(userPagination.page - 1)}>Previous</button>
            <button type="button" className="button button-secondary" disabled={userPagination.page >= userPagination.totalPages} onClick={() => loadUsers(userPagination.page + 1)}>Next</button>
          </div>
        </section>
        </>
      ) : activeTab === 'settings' ? (
        <section className="admin-panel" aria-label="User Settings">
          <div className="admin-panel-heading">
            <div><h2>{language === 'fr' ? 'Paramètres du profil' : 'Profile Settings'}</h2><p>{language === 'fr' ? 'Gérez votre photo de profil et vos préférences.' : 'Manage your profile photo and preferences.'}</p></div>
          </div>
          <div className="settings-panel">
            <div className="settings-section">
              <h3>{language === 'fr' ? 'Photo de profil' : 'Profile Photo'}</h3>
              <div className="avatar-upload-zone">
                {avatarPreview ? (
                  <div className="avatar-preview-wrapper">
                    <img src={avatarPreview} alt={language === 'fr' ? 'Aperçu' : 'Preview'} className="avatar-preview" />
                    {avatarUploading && (
                      <div className="upload-overlay">
                        <div className="upload-spinner" aria-label={language === 'fr' ? 'Téléchargement en cours' : 'Uploading...'} />
                        <p>{language === 'fr' ? 'Téléchargement en cours...' : 'Uploading...'}</p>
                      </div>
                    )}
                  </div>
                ) : user.avatarUrl ? (
                  <div className="avatar-preview-wrapper">
                    <img src={user.avatarUrl} alt={language === 'fr' ? 'Photo de profil actuelle' : 'Current profile photo'} className="avatar-preview" />
                  </div>
                ) : (
                  <div className="avatar-placeholder-large" aria-label={language === 'fr' ? 'Aucune photo' : 'No photo'}>👤</div>
                )}
                <div className="avatar-upload-controls">
                  <div className="drag-drop-area"
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
                    aria-label={language === 'fr' ? 'Zone de dépôt pour photo de profil' : 'Profile photo drop zone'}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      onChange={handleFileInputChange}
                      className="file-input"
                      aria-hidden="true"
                    />
                    <div className="drag-drop-content">
                      <svg aria-hidden="true" width={48} height={48} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                        <polyline points="17 8 12 3 7 8" />
                        <line x1="12" y1="3" x2="12" y2="15" />
                      </svg>
                      <p>{language === 'fr' ? 'Déposez une image ici ou cliquez pour choisir' : 'Drop an image here or click to choose'}</p>
                      <small>{language === 'fr' ? 'JPEG, PNG, WebP ou GIF · Max 5 MB' : 'JPEG, PNG, WebP, or GIF · Max 5 MB'}</small>
                    </div>
                  </div>
                  {avatarUploading && (
                    <div className="upload-progress">
                      <div className="progress-bar" role="progressbar" aria-valuenow={avatarUploadProgress} aria-valuemin={0} aria-valuemax={100} aria-label={language === 'fr' ? 'Progression du téléchargement' : 'Upload progress'}>
                        <div className="progress-fill" style={{ width: `${avatarUploadProgress}%` }}></div>
                      </div>
                      <span>{avatarUploadProgress}%</span>
                    </div>
                  )}
                  {error && activeTab === 'settings' && <p className="identity-alert identity-alert-error" role="alert">{error}</p>}
                  {message && activeTab === 'settings' && <p className="identity-alert identity-alert-success" role="status">{message}</p>}
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="admin-panel" aria-label="Audit history">
          <div className="admin-panel-heading"><div><h2>Audit history</h2><p>{auditPagination.total} events · append-only activity records.</p></div><button type="button" className="button button-secondary" onClick={() => { void exportAudit().catch((requestError) => setError(requestError instanceof Error ? requestError.message : 'Unable to export audit history.')); }}>Export CSV</button></div>
          <div className="admin-table-scroll">
            <table className="admin-users-table admin-audit-table">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Resource</th><th>Outcome</th></tr></thead>
              <tbody>
                {auditRows.map((row, index) => (
                  <tr key={String(row.auditId ?? row.id ?? index)}>
                    <td data-label="When">{String(row.createdAt ?? row.timestamp ?? '—')}</td><td data-label="Actor">{String(row.actorUsername ?? row.actorId ?? row.userId ?? 'System')}</td>
                    <td data-label="Action"><strong>{String(row.action ?? '—')}</strong></td><td data-label="Resource">{String(row.resourceType ?? '—')} {String(row.resourceId ?? '')}</td>
                    <td data-label="Outcome">{String(row.outcome ?? 'SUCCESS')}</td>
                  </tr>
                ))}
                {!auditRows.length && <tr><td colSpan={5} className="admin-empty">No audit events were returned.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="admin-pagination" aria-label="Audit pages">
            <span>Page {auditPagination.page} of {auditPagination.totalPages}</span>
            <button type="button" className="button button-secondary" disabled={auditPagination.page <= 1} onClick={() => loadAudit(auditPagination.page - 1)}>Previous</button>
            <button type="button" className="button button-secondary" disabled={auditPagination.page >= auditPagination.totalPages} onClick={() => loadAudit(auditPagination.page + 1)}>Next</button>
          </div>
        </section>
      )}
    </section>
  );
}

export function clearIdentitySession() {
  clearTokens();
}