import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import { LegalDocKind, LegalModal } from './LegalModal';
import { VybeLogo } from './VybeLogo';

export function AuthModal() {
  const {
    user,
    authLoading,
    authModalOpen,
    setAuthModalOpen,
    pendingRecoveryKey,
    dismissPendingRecoveryKey,
    pendingGoogleLink,
    dismissPendingGoogleLink,
    login,
    loginWithGoogle,
    completeGoogleAccountLink,
    register,
    forgotPassword,
    resetPassword,
    updateSettings,
  } = useVybe();

  const { t, language } = useTranslation();
  const isEs = language === 'es';

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [forgotStep, setForgotStep] = useState<'request' | 'confirm'>('request');
  const [recoveryMethod, setRecoveryMethod] = useState<'key' | 'token'>('key');
  const [recoveryKeyInput, setRecoveryKeyInput] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [forgotStatusMsg, setForgotStatusMsg] = useState<string | null>(null);
  const [emailConfigured, setEmailConfigured] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  // Detect ?resetToken= deep-link parameter on initial unauthenticated visit
  useEffect(() => {
    if (authLoading || user) return;
    try {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('resetToken');
      if (token && token.trim()) {
        setResetTokenInput(token.trim());
        setRecoveryMethod('token');
        setForgotStep('confirm');
        setAuthModalOpen('forgot');
        params.delete('resetToken');
        const nextSearch = params.toString();
        const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [authLoading, setAuthModalOpen, user]);

  // Reset transient error/password state when switching modes
  useEffect(() => {
    setErrorMsg(null);
    setPassword('');
    setNewPasswordInput('');
    setShowPassword(false);
    if (authModalOpen !== 'forgot') {
      setForgotStep('request');
      setForgotStatusMsg(null);
    }
  }, [authModalOpen]);

  // Escape closes auth modal (unless showing mandatory one-time recovery key)
  useEffect(() => {
    if (!authModalOpen || pendingRecoveryKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (legalDoc) {
          setLegalDoc(null);
        } else {
          setAuthModalOpen(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalOpen, legalDoc, pendingRecoveryKey, setAuthModalOpen]);

  const showRecoveryScreen = Boolean(pendingRecoveryKey);
  const showGoogleLinkScreen = Boolean(pendingGoogleLink) && !showRecoveryScreen;
  if (!authModalOpen && !showRecoveryScreen && !showGoogleLinkScreen) {
    return null;
  }

  const handleClose = () => {
    if (pendingRecoveryKey) {
      dismissPendingRecoveryKey();
    }
    if (pendingGoogleLink) {
      dismissPendingGoogleLink();
    }
    setAuthModalOpen(null);
  };

  const handleCopyRecoveryKey = async () => {
    if (!pendingRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(pendingRecoveryKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Ignore clipboard permission denials
    }
  };

  const handleDownloadRecoveryKey = () => {
    if (!pendingRecoveryKey) return;
    const content = isEs
      ? [
          'Clave de recuperación de respaldo de VYBE',
          `Cuenta: ${user?.email || email || 'Cuenta VYBE'}`,
          `Clave de recuperación: ${pendingRecoveryKey}`,
          `Generada: ${new Date().toISOString()}`,
          '',
          'Guarda esta clave en un lugar seguro. Puedes usarla en cualquier momento en la pantalla ¿Olvidaste tu contraseña? para recuperar el acceso.',
        ].join('\n')
      : [
          'VYBE Backup Recovery Key',
          `Account: ${user?.email || email || 'VYBE Account'}`,
          `Recovery Key: ${pendingRecoveryKey}`,
          `Generated: ${new Date().toISOString()}`,
          '',
          'Store this key securely. You can use it anytime on the Forgot Password screen to regain access to your account.',
        ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vybe-recovery-key.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleGoogleSignIn = async () => {
    if (busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok && !res.needsPasswordLink) {
        setErrorMsg(res.error || t('auth.errGoogleGeneric'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !pendingGoogleLink) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await completeGoogleAccountLink(
        pendingGoogleLink.claimCode,
        password
      );
      if (!res.ok) {
        setErrorMsg(
          res.error ||
            (isEs
              ? 'No se pudo verificar la contraseña.'
              : 'Unable to verify password.')
        );
      } else {
        setPassword('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await login(email.trim(), password);
      if (!res.ok) {
        setErrorMsg(
          res.error ||
            (isEs
              ? 'No se pudo iniciar sesión.'
              : 'Unable to sign in with those credentials.')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    if (displayName.trim().length < 2) {
      setErrorMsg(
        isEs
          ? 'Introduce un nombre visible de al menos 2 caracteres.'
          : 'Please enter a display name of at least 2 characters.'
      );
      return;
    }
    if (password.length < 8) {
      setErrorMsg(
        isEs
          ? 'La contraseña debe tener al menos 8 caracteres.'
          : 'Password must be at least 8 characters.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await register(displayName.trim(), email.trim(), password);
      if (!res.ok) {
        setErrorMsg(
          res.error ||
            (isEs ? 'No se pudo crear la cuenta.' : 'Unable to create account.')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleForgotRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg(
        isEs
          ? 'Introduce un correo electrónico válido.'
          : 'Please enter a valid email address.'
      );
      return;
    }
    setBusy(true);
    try {
      const res = await forgotPassword(email.trim());
      if (!res.ok) {
        setErrorMsg(
          res.error ||
            (isEs ? 'No se pudo iniciar la recuperación.' : 'Recovery request failed.')
        );
        return;
      }
      setEmailConfigured(Boolean(res.emailConfigured));
      setForgotStatusMsg(
        res.message ||
          (res.emailConfigured
            ? isEs
              ? 'Si el correo está registrado, enviamos un código de recuperación. También puedes usar tu clave de recuperación.'
              : 'If an account matches that email, a reset link and code were sent. You can also use your Backup Recovery Key below.'
            : isEs
              ? 'El envío automático por correo no está configurado en este servidor. Usa tu clave de recuperación para restablecer tu contraseña al instante.'
              : 'Automated email dispatch is not configured on this server. Use your Backup Recovery Key below to reset your password immediately.')
      );
      setRecoveryMethod(res.emailConfigured ? 'token' : 'key');
      setForgotStep('confirm');
    } finally {
      setBusy(false);
    }
  };

  const handleResetConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    if (newPasswordInput.length < 8) {
      setErrorMsg(
        isEs
          ? 'La nueva contraseña debe tener al menos 8 caracteres.'
          : 'New password must be at least 8 characters.'
      );
      return;
    }
    if (recoveryMethod === 'key' && !recoveryKeyInput.trim()) {
      setErrorMsg(
        isEs
          ? 'Introduce tu clave de recuperación (VYBE-...).'
          : 'Enter your Backup Recovery Key (VYBE-...).'
      );
      return;
    }
    if (recoveryMethod === 'token' && !resetTokenInput.trim()) {
      setErrorMsg(
        isEs
          ? 'Introduce el código recibido por correo.'
          : 'Enter the reset code from your email.'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await resetPassword({
        email: email.trim() || undefined,
        recoveryKey:
          recoveryMethod === 'key' ? recoveryKeyInput.trim() : undefined,
        resetToken:
          recoveryMethod === 'token' ? resetTokenInput.trim() : undefined,
        newPassword: newPasswordInput,
      });
      if (!res.ok) {
        setErrorMsg(
          res.error ||
            (isEs
              ? 'No se pudo restablecer la contraseña.'
              : 'Unable to reset password.')
        );
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={
          showRecoveryScreen
            ? t('auth.recoverySavedTitle')
            : showGoogleLinkScreen
              ? t('auth.googleLinkTitle')
              : authModalOpen === 'signup'
                ? t('auth.createAccountTitle')
                : authModalOpen === 'forgot'
                  ? t('auth.forgotTitle')
                  : t('auth.loginTitle')
        }
        className="fixed inset-0 z-[200] flex items-center justify-center p-3 sm:p-4 pt-[max(12px,env(safe-area-inset-top,0px))] pb-[max(12px,env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
        onClick={() => {
          if (!showRecoveryScreen) handleClose();
        }}
      >
        <div
          className="relative w-full max-w-md max-h-[90dvh] flex flex-col rounded-3xl vybe-glass-strong border border-[#B9AEFF]/18 bg-[#100D19]/95 shadow-[0_32px_90px_rgba(0,0,0,0.85),0_0_55px_-16px_rgba(74,59,209,0.45)] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Subtle top VYBE purple atmospheric accent line */}
          <div
            aria-hidden="true"
            className="h-[2px] w-full shrink-0 bg-gradient-to-r from-transparent via-[#4A3BD1] to-[#7969F5]/80"
          />

          <div className="p-5 sm:p-7 space-y-5 overflow-y-auto vybe-scroll-purple">
            {showRecoveryScreen ? (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-[#4A3BD1]/25 border border-[#7969F5]/45 flex items-center justify-center text-[#B9AEFF] shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <VybeLogo size="xs" withWordmark className="mb-1" />
                      <h2 className="font-display text-lg font-semibold text-white">
                        {t('auth.recoverySavedTitle')}
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        {user?.email || email}
                      </p>
                    </div>
                  </div>
                </div>

                <p className="text-sm text-zinc-300 leading-relaxed">
                  {t('auth.recoverySavedBody')}
                </p>

                <div className="rounded-2xl bg-black/45 border border-[#4A3BD1]/40 px-4 py-3.5 text-center space-y-3">
                  <p className="font-mono text-base sm:text-lg font-semibold tracking-[0.12em] text-white tabular-nums select-all break-all">
                    {pendingRecoveryKey}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyRecoveryKey}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-white transition-colors whitespace-nowrap"
                    >
                      {copiedKey ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedKey
                          ? t('auth.recoveryCopied')
                          : t('auth.recoveryCopy')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadRecoveryKey}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-white transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{t('auth.recoveryDownload')}</span>
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="recovery-continue-btn"
                  onClick={() => {
                    dismissPendingRecoveryKey();
                    setAuthModalOpen(null);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] text-white shadow-[0_8px_28px_rgba(74,59,209,0.48)] transition-colors"
                >
                  {t('auth.recoveryContinue')}
                </button>
              </div>
            ) : showGoogleLinkScreen && pendingGoogleLink ? (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <VybeLogo size="sm" withWordmark />
                    <h2 className="font-display text-xl font-semibold text-white mt-2.5">
                      {t('auth.googleLinkTitle')}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                      {t('auth.googleLinkDesc', {
                        email: pendingGoogleLink.email || '',
                      })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label={t('common.close')}
                    className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-100"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <span className="leading-snug">{errorMsg}</span>
                  </div>
                )}

                <form onSubmit={handleGoogleLinkSubmit} className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="vybe-google-link-password"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        {t('auth.password')}
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          if (pendingGoogleLink.email) {
                            setEmail(pendingGoogleLink.email);
                          }
                          dismissPendingGoogleLink();
                          setAuthModalOpen('forgot');
                        }}
                        className="text-xs text-[#B9AEFF] hover:text-white transition-colors"
                      >
                        {t('auth.forgotLink')}
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="vybe-google-link-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((s) => !s)}
                        aria-label={
                          showPassword
                            ? t('auth.hidePassword')
                            : t('auth.showPassword')
                        }
                        className="p-2 rounded-lg text-zinc-400 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="auth-google-link-submit"
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-60 text-white shadow-[0_8px_28px_rgba(74,59,209,0.48)] transition-colors"
                  >
                    {busy ? t('common.loading') : t('auth.googleLinkBtn')}
                  </button>

                  <p className="text-center text-xs text-zinc-400">
                    <button
                      type="button"
                      onClick={() => {
                        dismissPendingGoogleLink();
                        setErrorMsg(null);
                      }}
                      className="text-zinc-300 hover:text-white underline underline-offset-4 transition-colors"
                    >
                      {t('auth.googleLinkCancel')}
                    </button>
                  </p>
                </form>
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <VybeLogo size="sm" withWordmark />
                    <h2 className="font-display text-xl font-semibold text-white mt-2.5">
                      {authModalOpen === 'signup'
                        ? t('auth.createAccountTitle')
                        : authModalOpen === 'forgot'
                          ? t('auth.forgotTitle')
                          : t('auth.loginTitle')}
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                      {authModalOpen === 'signup'
                        ? t('auth.createAccountSub')
                        : authModalOpen === 'forgot'
                          ? t('auth.forgotSub')
                          : t('auth.loginSub')}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      role="group"
                      aria-label={t('nav.languageLabel')}
                      className="inline-flex items-center rounded-xl bg-white/[0.05] border border-white/12 p-0.5"
                    >
                      <button
                        type="button"
                        onClick={() => updateSettings({ language: 'es' })}
                        aria-pressed={language === 'es'}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                          language === 'es'
                            ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                            : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                        }`}
                      >
                        Español
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSettings({ language: 'en' })}
                        aria-pressed={language === 'en'}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                          language === 'en'
                            ? 'bg-[#4A3BD1] text-[#F8F7FF]'
                            : 'text-[#A7A2B8] hover:text-[#F8F7FF]'
                        }`}
                      >
                        English
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleClose}
                      aria-label={t('common.close')}
                      className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl bg-rose-500/12 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-100"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                    <span className="leading-snug">{errorMsg}</span>
                  </div>
                )}

                {(authModalOpen === 'login' || authModalOpen === 'signup') && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleGoogleSignIn()}
                      data-testid="auth-google-btn"
                      className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-sm font-medium text-white flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#EA4335"
                          d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.05 3.02l3.32 2.58c1.94-1.79 3.06-4.42 3.06-7.53 0-.72-.06-1.41-.19-2.08H12z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 22c2.77 0 5.1-.92 6.8-2.5l-3.32-2.58c-.92.62-2.1.99-3.48.99-2.67 0-4.93-1.8-5.74-4.22H2.83v2.66A10 10 0 0 0 12 22z"
                        />
                        <path
                          fill="#4A90E2"
                          d="M6.26 13.69a5.98 5.98 0 0 1 0-3.38V7.65H2.83a10 10 0 0 0 0 8.7l3.43-2.66z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M12 6.09c1.51 0 2.86.52 3.92 1.54l2.94-2.94C17.09 3.04 14.77 2 12 2A10 10 0 0 0 2.83 7.65l3.43 2.66C7.07 7.89 9.33 6.09 12 6.09z"
                        />
                      </svg>
                      <span>{t('auth.continueWithGoogle')}</span>
                    </button>

                    <div className="flex items-center gap-3 text-[11px] uppercase tracking-[0.14em] text-zinc-500">
                      <span className="h-px flex-1 bg-white/10" />
                      <span>{t('auth.orDivider')}</span>
                      <span className="h-px flex-1 bg-white/10" />
                    </div>
                  </div>
                )}

                {authModalOpen === 'login' && (
                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="vybe-login-email"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        {t('auth.email')}
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="vybe-login-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={t('auth.emailPlaceholder')}
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="vybe-login-password"
                          className="block text-xs font-medium text-zinc-300"
                        >
                          {t('auth.password')}
                        </label>
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen('forgot')}
                          className="text-xs text-[#B9AEFF] hover:text-white transition-colors"
                        >
                          {t('auth.forgotLink')}
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="vybe-login-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="p-2 rounded-lg text-zinc-400 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-zinc-400">
                      {t('auth.staySignedInNote')}
                    </p>

                    <button
                      type="submit"
                      disabled={busy}
                      data-testid="auth-login-submit"
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-60 text-white shadow-[0_8px_28px_rgba(74,59,209,0.48)] transition-colors"
                    >
                      {busy ? t('common.loading') : t('auth.logIn')}
                    </button>

                    <p className="text-center text-xs text-zinc-400 pt-1">
                      {t('auth.noAccountPrompt')}{' '}
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen('signup')}
                        className="text-white font-medium hover:text-[#B9AEFF] underline underline-offset-4 transition-colors"
                      >
                        {t('auth.signUp')}
                      </button>
                    </p>
                  </form>
                )}

                {authModalOpen === 'signup' && (
                  <form onSubmit={handleSignupSubmit} className="space-y-4">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="vybe-signup-name"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        {t('auth.displayName')}
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="vybe-signup-name"
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          autoComplete="name"
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder={isEs ? 'Tu nombre' : 'Alex Rivera'}
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="vybe-signup-email"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        {t('auth.email')}
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="vybe-signup-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={t('auth.emailPlaceholder')}
                          className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="vybe-signup-password"
                        className="block text-xs font-medium text-zinc-300"
                      >
                        {t('auth.password')}
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          id="vybe-signup-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={
                            isEs ? 'Mínimo 8 caracteres' : 'Minimum 8 characters'
                          }
                          className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="p-2 rounded-lg text-zinc-400 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                        >
                          {showPassword ? (
                            <EyeOff className="w-4 h-4" />
                          ) : (
                            <Eye className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      {t('auth.privacyAgreement')}{' '}
                      <button
                        type="button"
                        onClick={() => setLegalDoc('terms')}
                        className="text-zinc-200 underline underline-offset-2 hover:text-white"
                      >
                        {t('account.termsOfService')}
                      </button>{' '}
                      ·{' '}
                      <button
                        type="button"
                        onClick={() => setLegalDoc('privacy')}
                        className="text-zinc-200 underline underline-offset-2 hover:text-white"
                      >
                        {t('account.privacyPolicy')}
                      </button>
                    </p>

                    <button
                      type="submit"
                      disabled={busy}
                      data-testid="auth-signup-submit"
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-60 text-white shadow-[0_8px_28px_rgba(74,59,209,0.48)] transition-colors"
                    >
                      {busy ? t('common.loading') : t('auth.signUp')}
                    </button>

                    <p className="text-center text-xs text-zinc-400 pt-1">
                      {t('auth.haveAccountPrompt')}{' '}
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen('login')}
                        className="text-white font-medium hover:text-[#B9AEFF] underline underline-offset-4 transition-colors"
                      >
                        {t('auth.logIn')}
                      </button>
                    </p>
                  </form>
                )}

                {authModalOpen === 'forgot' && (
                  <div className="space-y-4">
                    {forgotStep === 'request' ? (
                      <form onSubmit={handleForgotRequestSubmit} className="space-y-4">
                        <div className="space-y-1.5">
                          <label
                            htmlFor="vybe-forgot-email"
                            className="block text-xs font-medium text-zinc-300"
                          >
                            {t('auth.email')}
                          </label>
                          <div className="relative">
                            <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="vybe-forgot-email"
                              type="email"
                              required
                              autoComplete="email"
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder={t('auth.emailPlaceholder')}
                              className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                            />
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-60 text-white shadow-[0_8px_28px_rgba(74,59,209,0.48)] transition-colors"
                        >
                          {busy ? t('common.loading') : t('auth.sendResetBtn')}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleResetConfirmSubmit} className="space-y-4">
                        {forgotStatusMsg && (
                          <div className="flex items-start gap-2.5 rounded-xl bg-[#4A3BD1]/12 border border-[#4A3BD1]/35 px-3.5 py-2.5 text-xs text-zinc-200 leading-relaxed">
                            <CheckCircle2 className="w-4 h-4 text-[#B9AEFF] shrink-0 mt-0.5" />
                            <span>{forgotStatusMsg}</span>
                          </div>
                        )}

                        <div className="grid grid-cols-2 p-1 rounded-xl bg-white/[0.05] border border-white/10 gap-1">
                          <button
                            type="button"
                            onClick={() => setRecoveryMethod('key')}
                            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors truncate ${
                              recoveryMethod === 'key'
                                ? 'bg-[#4A3BD1] text-white shadow'
                                : 'text-zinc-300 hover:text-white'
                            }`}
                          >
                            {t('auth.recoveryKey')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRecoveryMethod('token')}
                            className={`py-2 px-2 rounded-lg text-xs font-medium transition-colors truncate ${
                              recoveryMethod === 'token'
                                ? 'bg-[#4A3BD1] text-white shadow'
                                : 'text-zinc-300 hover:text-white'
                            }`}
                          >
                            {t('auth.resetToken')}
                          </button>
                        </div>

                        {recoveryMethod === 'key' && (
                          <div className="space-y-1.5">
                            <label
                              htmlFor="vybe-recovery-email"
                              className="block text-xs font-medium text-zinc-300"
                            >
                              {t('auth.email')}
                            </label>
                            <input
                              id="vybe-recovery-email"
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder={t('auth.emailPlaceholder')}
                              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                            />
                          </div>
                        )}

                        {recoveryMethod === 'key' ? (
                          <div className="space-y-1.5">
                            <label
                              htmlFor="vybe-recovery-key"
                              className="block text-xs font-medium text-zinc-300"
                            >
                              {t('auth.recoveryKey')}
                            </label>
                            <div className="relative">
                              <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="vybe-recovery-key"
                                type="text"
                                required
                                value={recoveryKeyInput}
                                onChange={(e) => setRecoveryKeyInput(e.target.value)}
                                placeholder="VYBE-XXXX-XXXX-XXXX-XXXX"
                                className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <label
                              htmlFor="vybe-reset-token"
                              className="block text-xs font-medium text-zinc-300"
                            >
                              {t('auth.resetToken')}
                            </label>
                            <input
                              id="vybe-reset-token"
                              type="text"
                              required
                              value={resetTokenInput}
                              onChange={(e) => setResetTokenInput(e.target.value)}
                              placeholder={
                                emailConfigured
                                  ? t('auth.pasteEmailCodePlaceholder')
                                  : t('auth.pasteTokenPlaceholder')
                              }
                              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm font-mono text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                            />
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label
                            htmlFor="vybe-reset-new-pw"
                            className="block text-xs font-medium text-zinc-300"
                          >
                            {t('auth.newPassword')}
                          </label>
                          <div className="relative">
                            <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              id="vybe-reset-new-pw"
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              value={newPasswordInput}
                              onChange={(e) => setNewPasswordInput(e.target.value)}
                              placeholder={
                                isEs ? 'Mínimo 8 caracteres' : 'Minimum 8 characters'
                              }
                              className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#4A3BD1] transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((s) => !s)}
                              aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                              className="p-2 rounded-lg text-zinc-400 hover:text-white absolute right-1.5 top-1/2 -translate-y-1/2"
                            >
                              {showPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl text-sm font-semibold bg-[#4A3BD1] hover:bg-[#7969F5] disabled:opacity-60 text-white shadow-[0_8px_28px_rgba(74,59,209,0.48)] transition-colors"
                        >
                          {busy ? t('common.loading') : t('auth.confirmResetBtn')}
                        </button>
                      </form>
                    )}

                    <p className="text-center text-xs text-zinc-400">
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen('login')}
                        className="text-zinc-200 hover:text-white underline underline-offset-4 transition-colors"
                      >
                        {t('auth.backToLogin')}
                      </button>
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <LegalModal kind={legalDoc} onClose={() => setLegalDoc(null)} />
    </>
  );
}
