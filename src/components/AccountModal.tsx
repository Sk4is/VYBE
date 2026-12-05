import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Music2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  disconnectSpotify,
  startSpotifyAuthPopup,
} from '../services/spotifyProvider';
import { LegalDocKind, LegalModal } from './LegalModal';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AccountModal() {
  const {
    user,
    accountModalOpen,
    setAccountModalOpen,
    updateProfile,
    exportAccountData,
    deleteAccount,
    logout,
    spotifyStatus,
    refreshSpotifyStatus,
  } = useVybe();

  const { t, language } = useTranslation();
  const isEs = language === 'es';

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [regenBusy, setRegenBusy] = useState(false);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyMsg, setSpotifyMsg] = useState<string | null>(null);

  const [exportBusy, setExportBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  useEffect(() => {
    if (user && accountModalOpen) {
      setDisplayName(user.displayName);
      setEmail(user.email);
      setProfileNotice(null);
      setPasswordNotice(null);
      setCurrentPassword('');
      setNewPassword('');
      setDeleteOpen(false);
      setDeletePassword('');
      setDeleteError(null);
      setSpotifyMsg(null);
    }
  }, [accountModalOpen, user]);

  useEffect(() => {
    if (!accountModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (legalDoc) {
          setLegalDoc(null);
        } else {
          setAccountModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountModalOpen, legalDoc, setAccountModalOpen]);

  if (!accountModalOpen || !user) {
    return null;
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileBusy) return;
    setProfileNotice(null);
    setProfileBusy(true);
    try {
      const res = await updateProfile({
        displayName: displayName.trim(),
        email: email.trim(),
      });
      if (!res.ok) {
        setProfileNotice({
          type: 'err',
          text: res.error || (isEs ? 'Error al actualizar.' : 'Update failed.'),
        });
      } else {
        setProfileNotice({ type: 'ok', text: t('account.profileSaved') });
      }
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordBusy) return;
    setPasswordNotice(null);
    if (newPassword.length < 8) {
      setPasswordNotice({
        type: 'err',
        text: isEs
          ? 'La nueva contraseña debe tener al menos 8 caracteres.'
          : 'New password must be at least 8 characters.',
      });
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await updateProfile({ currentPassword, newPassword });
      if (!res.ok) {
        setPasswordNotice({
          type: 'err',
          text: res.error || (isEs ? 'Contraseña actual incorrecta.' : 'Unable to update password.'),
        });
      } else {
        setCurrentPassword('');
        setNewPassword('');
        setPasswordNotice({ type: 'ok', text: t('account.passwordUpdated') });
      }
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleRegenerateKey = async () => {
    if (regenBusy) return;
    setRegenBusy(true);
    try {
      const res = await updateProfile({ regenerateRecoveryKey: true });
      if (res.ok && res.recoveryKey) {
        setNewRecoveryKey(res.recoveryKey);
        setCopiedKey(false);
      }
    } finally {
      setRegenBusy(false);
    }
  };

  const handleCopyKey = async () => {
    if (!newRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(newRecoveryKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleDownloadKey = () => {
    if (!newRecoveryKey) return;
    const blob = new Blob(
      [
        `VYBE Backup Recovery Key\nAccount: ${user.email}\nRecovery Key: ${newRecoveryKey}\nGenerated: ${new Date().toISOString()}\n`,
      ],
      { type: 'text/plain;charset=utf-8' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vybe-recovery-key.txt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSpotifyConnect = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyMsg(null);
    try {
      const res = await startSpotifyAuthPopup();
      setSpotifyMsg(res.message);
      await refreshSpotifyStatus();
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleSpotifyDisconnect = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyMsg(null);
    try {
      await disconnectSpotify();
      await refreshSpotifyStatus();
      setSpotifyMsg(t('settings.spotifyDisconnectedMsg'));
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleExport = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    try {
      await exportAccountData();
    } finally {
      setExportBusy(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (deleteBusy) return;
    setDeleteError(null);
    setDeleteBusy(true);
    try {
      const res = await deleteAccount(deletePassword);
      if (!res.ok) {
        setDeleteError(
          res.error || (isEs ? 'Contraseña incorrecta.' : 'Unable to verify password.')
        );
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const memberSince = new Date(user.createdAt).toLocaleDateString(
    isEs ? 'es-ES' : 'en-US',
    { year: 'numeric', month: 'short', day: 'numeric' }
  );

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('account.title')}
        className="fixed inset-0 z-[190] flex items-center justify-center p-3 sm:p-4 pt-[max(12px,env(safe-area-inset-top,0px))] pb-[max(12px,env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
        onClick={() => setAccountModalOpen(false)}
      >
        <div
          className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-3xl vybe-glass-strong border border-white/15 bg-[#0a0c16]/95 shadow-[0_32px_90px_rgba(0,0,0,0.85)] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10">
            <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
              <div
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center text-sm font-display font-semibold text-white shrink-0 border border-white/20 shadow-inner"
                style={{ backgroundColor: user.avatarColor || '#4800FF' }}
              >
                {getInitials(user.displayName)}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
                  {t('account.title')}
                </h2>
                <p className="text-xs text-zinc-400 truncate tabular-nums">
                  {user.email} · {isEs ? `Desde ${memberSince}` : `Member since ${memberSince}`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={t('auth.logOut')}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/12 text-zinc-200 transition-colors whitespace-nowrap min-h-[38px] sm:min-h-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('auth.logOut')}</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                aria-label={t('common.close')}
                className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className="p-4 sm:p-6 overflow-y-auto vybe-scroll space-y-6 sm:space-y-7">
            {/* 1. Profile Details */}
            <section className="space-y-3.5">
              <h3 className="font-display text-sm font-semibold text-white">
                {t('account.profileSection')}
              </h3>
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="acct-display-name"
                      className="block text-xs font-medium text-zinc-300"
                    >
                      {t('auth.displayName')}
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="acct-display-name"
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white focus:outline-none focus:border-[#4800FF]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="acct-email"
                      className="block text-xs font-medium text-zinc-300"
                    >
                      {t('auth.email')}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="acct-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white focus:outline-none focus:border-[#4800FF]"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {profileNotice ? (
                    <span
                      className={`flex items-center gap-1.5 text-xs ${
                        profileNotice.type === 'ok'
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {profileNotice.type === 'ok' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {profileNotice.text}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={profileBusy}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#4800FF] hover:bg-[#591aff] disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                  >
                    {profileBusy ? t('common.loading') : t('account.saveProfile')}
                  </button>
                </div>
              </form>
            </section>

            {/* 2. Password */}
            <section className="pt-6 border-t border-white/10 space-y-3.5">
              <h3 className="font-display text-sm font-semibold text-white">
                {t('account.passwordSection')}
              </h3>
              <form onSubmit={handleChangePassword} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="acct-cur-pw"
                      className="block text-xs font-medium text-zinc-300"
                    >
                      {t('auth.currentPassword')}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="acct-cur-pw"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white focus:outline-none focus:border-[#4800FF]"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="acct-new-pw"
                      className="block text-xs font-medium text-zinc-300"
                    >
                      {t('auth.newPassword')}
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="acct-new-pw"
                        type="password"
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-white focus:outline-none focus:border-[#4800FF]"
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {passwordNotice ? (
                    <span
                      className={`flex items-center gap-1.5 text-xs ${
                        passwordNotice.type === 'ok'
                          ? 'text-emerald-300'
                          : 'text-rose-300'
                      }`}
                    >
                      {passwordNotice.type === 'ok' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {passwordNotice.text}
                    </span>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    disabled={passwordBusy}
                    className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/12 hover:bg-white/20 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                  >
                    {passwordBusy ? t('common.loading') : t('account.changePassword')}
                  </button>
                </div>
              </form>
            </section>

            {/* 3. Backup Recovery Key */}
            <section className="pt-6 border-t border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="max-w-md space-y-1">
                  <h3 className="font-display text-sm font-semibold text-white">
                    {t('account.recoverySection')}
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {t('account.recoveryDesc')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRegenerateKey}
                  disabled={regenBusy}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{t('account.regenerateKey')}</span>
                </button>
              </div>
              {newRecoveryKey && (
                <div className="rounded-2xl bg-black/45 border border-[#4800FF]/45 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <code className="font-mono text-sm text-white tracking-wider tabular-nums select-all">
                    {newRecoveryKey}
                  </code>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyKey}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white"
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
                      onClick={handleDownloadKey}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/20 text-white"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.txt</span>
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 4. Spotify Integration */}
            <section className="pt-6 border-t border-white/10 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 max-w-md">
                  <div className="flex items-center gap-2">
                    <Music2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <h3 className="font-display text-sm font-semibold text-white">
                      {t('account.spotifySection')}
                    </h3>
                  </div>
                  <p className="text-xs text-zinc-300">
                    {spotifyStatus?.authenticated
                      ? `${spotifyStatus.displayName || t('settings.spotifyUserFallback')} · ${
                          spotifyStatus.product === 'premium'
                            ? 'Spotify Premium'
                            : spotifyStatus.product || t('settings.freeTier')
                        }`
                      : t('account.menuSpotifyDisconnected')}
                  </p>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {t('account.spotifyPremiumNote')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {spotifyStatus?.authenticated ? (
                    <>
                      <button
                        type="button"
                        onClick={handleSpotifyConnect}
                        disabled={spotifyBusy}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-white disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{t('settings.spotifyReconnect')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleSpotifyDisconnect}
                        disabled={spotifyBusy}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 disabled:opacity-50 whitespace-nowrap"
                      >
                        {t('settings.spotifyDisconnect')}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSpotifyConnect}
                      disabled={!spotifyStatus?.configured || spotifyBusy}
                      className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-zinc-950 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{t('nav.connectSpotify')}</span>
                    </button>
                  )}
                </div>
              </div>
              {spotifyMsg && (
                <p className="text-xs text-zinc-300">{spotifyMsg}</p>
              )}
            </section>

            {/* 5. Data & Privacy */}
            <section className="pt-6 border-t border-white/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#a78bfa]" />
                  <h3 className="font-display text-sm font-semibold text-white">
                    {t('account.privacyDataSection')}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setLegalDoc('privacy')}
                    className="text-zinc-300 hover:text-white underline underline-offset-4"
                  >
                    {t('account.privacyPolicy')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalDoc('terms')}
                    className="text-zinc-300 hover:text-white underline underline-offset-4"
                  >
                    {t('account.termsOfService')}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExport}
                  disabled={exportBusy}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-white disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t('account.exportData')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteOpen((v) => !v)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/25 text-rose-200 transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('account.deleteTitle')}</span>
                </button>
              </div>

              {deleteOpen && (
                <form
                  onSubmit={handleDeleteAccount}
                  className="mt-3 rounded-2xl bg-rose-500/10 border border-rose-400/30 p-4 space-y-3"
                >
                  <p className="text-xs text-rose-100 leading-relaxed">
                    {t('account.deleteDesc')}
                  </p>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="acct-delete-pw"
                      className="block text-xs font-medium text-rose-200"
                    >
                      {t('account.deleteConfirmLabel')}
                    </label>
                    <input
                      id="acct-delete-pw"
                      type="password"
                      required
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-black/40 border border-rose-400/30 text-base sm:text-sm text-white focus:outline-none focus:border-rose-400"
                    />
                  </div>
                  {deleteError && (
                    <p className="text-xs text-rose-200">{deleteError}</p>
                  )}
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeleteOpen(false)}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-zinc-200"
                    >
                      {t('common.cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={deleteBusy}
                      data-testid="confirm-delete-account-btn"
                      className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white"
                    >
                      {deleteBusy ? t('common.loading') : t('account.deleteBtn')}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>
      </div>

      <LegalModal kind={legalDoc} onClose={() => setLegalDoc(null)} />
    </>
  );
}
