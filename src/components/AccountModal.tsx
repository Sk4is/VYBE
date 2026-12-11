import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Minus,
  Music2,
  Palette,
  RefreshCw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  disconnectSpotify,
  fetchSpotifyStatusStrict,
  startSpotifyAuthPopup,
} from '../services/spotifyProvider';
import { AvatarEditorModal } from './AvatarEditorModal';
import { LegalDocKind, LegalModal } from './LegalModal';
import { PWAInstallTrigger } from './PWAInstallControl';
import { UserAvatar } from './UserAvatar';

type AccountSectionId =
  | 'profile'
  | 'security'
  | 'spotify'
  | 'privacy'
  | 'preferences';

const VYBE_AVATAR_SWATCHES = [
  '#4A3BD1',
  '#7969F5',
  '#4800FF',
  '#5B21B6',
  '#4F46E5',
  '#7C3AED',
  '#2563EB',
  '#6D28D9',
];

export function AccountModal() {
  const {
    user,
    accountModalOpen,
    setAccountModalOpen,
    updateProfile,
    deleteAvatar,
    exportAccountData,
    deleteAccount,
    logout,
    spotifyStatus,
    isSpotifyPremium,
    isSpotifyFree,
    refreshSpotifyStatus,
    switchSpotifyAccount,
    settings,
    updateSettings,
    navigateTo,
    setIsEditingLayout,
    cancelPreviewLayoutPreset,
  } = useVybe();

  const { t, language } = useTranslation();
  const isEs = language === 'es';
  const reducedMotion = Boolean(settings.reducedMotion);

  const [activeSection, setActiveSection] = useState<AccountSectionId>('profile');

  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || '#334155');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [regenConfirmOpen, setRegenConfirmOpen] = useState(false);
  const [regenBusy, setRegenBusy] = useState(false);
  const [newRecoveryKey, setNewRecoveryKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);

  const [spotifyBusy, setSpotifyBusy] = useState(false);
  const [spotifyMsg, setSpotifyMsg] = useState<string | null>(null);
  const [spotifySwitchConfirmOpen, setSpotifySwitchConfirmOpen] = useState(false);
  const [spotifyAvatarFailed, setSpotifyAvatarFailed] = useState(false);

  const [avatarEditorOpen, setAvatarEditorOpen] = useState(false);
  const [avatarEditorInitialUrl, setAvatarEditorInitialUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  const [exportBusy, setExportBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeletePassword, setShowDeletePassword] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [legalDoc, setLegalDoc] = useState<LegalDocKind | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setSpotifyAvatarFailed(false);
  }, [spotifyStatus?.avatarUrl]);

  useEffect(() => {
    if (user && accountModalOpen) {
      setActiveSection('profile');
      setDisplayName(user.displayName);
      setEmail(user.email);
      setAvatarColor(user.avatarColor || '#334155');
      setProfileNotice(null);
      setPasswordNotice(null);
      setCurrentPassword('');
      setNewPassword('');
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setRegenConfirmOpen(false);
      setNewRecoveryKey(null);
      setCopiedKey(false);
      setDeleteOpen(false);
      setDeletePassword('');
      setShowDeletePassword(false);
      setDeleteError(null);
      setSpotifyMsg(null);
      setSpotifySwitchConfirmOpen(false);
      setAvatarEditorOpen(false);
      setAvatarEditorInitialUrl(null);
    }
  }, [accountModalOpen, user]);

  // Body scroll lock & focus management
  useEffect(() => {
    if (!accountModalOpen) return;

    restoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const raf = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(raf);
      document.body.style.overflow = prevOverflow;
      const prevEl = restoreFocusRef.current;
      if (prevEl && prevEl.isConnected) {
        prevEl.focus();
      }
      restoreFocusRef.current = null;
    };
  }, [accountModalOpen]);

  // Keyboard Escape + Tab focus trap
  useEffect(() => {
    if (!accountModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (avatarEditorOpen) return;
      if (e.key === 'Escape') {
        if (legalDoc) {
          setLegalDoc(null);
        } else if (spotifySwitchConfirmOpen) {
          setSpotifySwitchConfirmOpen(false);
        } else if (regenConfirmOpen) {
          setRegenConfirmOpen(false);
        } else if (deleteOpen) {
          setDeleteOpen(false);
        } else {
          setAccountModalOpen(false);
        }
        return;
      }

      if (e.key === 'Tab' && !legalDoc && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    accountModalOpen,
    avatarEditorOpen,
    deleteOpen,
    legalDoc,
    regenConfirmOpen,
    setAccountModalOpen,
    spotifySwitchConfirmOpen,
  ]);

  if (typeof document === 'undefined' || !user) {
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
        avatarColor,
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
      const hasPw = user.hasPassword !== false;
      const res = await updateProfile({
        ...(hasPw ? { currentPassword } : {}),
        newPassword,
      });
      if (!res.ok) {
        setPasswordNotice({
          type: 'err',
          text: res.error || (isEs ? 'Contraseña actual incorrecta.' : 'Unable to update password.'),
        });
      } else {
        setCurrentPassword('');
        setNewPassword('');
        setShowCurrentPassword(false);
        setShowNewPassword(false);
        setPasswordNotice({ type: 'ok', text: t('account.passwordUpdated') });
      }
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleConfirmRegenerateKey = async () => {
    if (regenBusy) return;
    setRegenBusy(true);
    try {
      const res = await updateProfile({ regenerateRecoveryKey: true });
      if (res.ok && res.recoveryKey) {
        setNewRecoveryKey(res.recoveryKey);
        setCopiedKey(false);
        setRegenConfirmOpen(false);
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
    setSpotifySwitchConfirmOpen(false);
    try {
      const res = await startSpotifyAuthPopup();
      setSpotifyMsg(res.message);
      await refreshSpotifyStatus();
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleConfirmSwitchSpotify = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyMsg(null);
    try {
      const res = await switchSpotifyAccount();
      setSpotifySwitchConfirmOpen(false);
      if (res.cancelled) {
        setSpotifyMsg(t('account.spotifySwitchCancelled'));
        return;
      }
      if (!res.ok) {
        setSpotifyMsg(res.message || t('account.spotifySwitchCancelled'));
        return;
      }
      const latest = await fetchSpotifyStatusStrict();
      if (latest?.authenticated && latest.displayName) {
        setSpotifyMsg(
          t('account.spotifySwitchSuccess', { name: latest.displayName })
        );
      } else {
        setSpotifyMsg(t('account.spotifySwitchSuccessGeneric'));
      }
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleSpotifyDisconnect = async () => {
    if (spotifyBusy) return;
    setSpotifyBusy(true);
    setSpotifyMsg(null);
    setSpotifySwitchConfirmOpen(false);
    try {
      await disconnectSpotify();
      await refreshSpotifyStatus();
      setSpotifyMsg(t('settings.spotifyDisconnectedMsg'));
    } finally {
      setSpotifyBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (avatarBusy) return;
    setAvatarBusy(true);
    setProfileNotice(null);
    try {
      const res = await deleteAvatar();
      if (!res.ok) {
        setProfileNotice({
          type: 'err',
          text: res.error || t('auth.errProfileGeneric'),
        });
      } else {
        setProfileNotice({ type: 'ok', text: t('account.avatarRemoved') });
      }
    } finally {
      setAvatarBusy(false);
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
    const hasPw = user.hasPassword !== false;
    if (!hasPw && deletePassword.trim().toLowerCase() !== user.email.toLowerCase()) {
      setDeleteError(
        isEs
          ? 'El correo escrito no coincide con tu cuenta.'
          : 'Entered email does not match your account.'
      );
      return;
    }
    setDeleteBusy(true);
    try {
      const res = hasPw
        ? await deleteAccount(deletePassword)
        : await deleteAccount('', deletePassword.trim());
      if (!res.ok) {
        setDeleteError(
          res.error || (isEs ? 'No se pudo confirmar la eliminación.' : 'Unable to confirm deletion.')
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

  const navItems: {
    id: AccountSectionId;
    label: string;
    icon: typeof User;
  }[] = [
    { id: 'profile', label: t('account.navProfile'), icon: User },
    { id: 'security', label: t('account.navSecurity'), icon: Lock },
    { id: 'spotify', label: t('account.navSpotify'), icon: Music2 },
    { id: 'privacy', label: t('account.navPrivacy'), icon: ShieldCheck },
    { id: 'preferences', label: t('account.navPreferences'), icon: SlidersHorizontal },
  ];

  const activeAvatarColor = avatarColor || user.avatarColor || '#334155';
  const spotifyTierDisplay = spotifyStatus?.authenticated
    ? isSpotifyPremium
      ? 'Premium'
      : isSpotifyFree
        ? 'Free'
        : spotifyStatus.product || t('settings.freeTier')
    : t('account.menuSpotifyDisconnected');
  const spotifyPlanLabel = spotifyStatus?.authenticated
    ? `Spotify ${spotifyTierDisplay}`
    : t('account.menuSpotifyDisconnected');

  const inputClass =
    'w-full min-h-[46px] rounded-2xl bg-white/[0.05] border border-white/12 text-base sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/40 focus:ring-2 focus:ring-white/15 transition-colors';

  return createPortal(
    <>
      <AnimatePresence>
        {accountModalOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('account.title')}
            className="fixed inset-0 z-[190] flex items-end sm:items-center justify-center sm:p-4 lg:p-6"
          >
            {/* Atmospheric Obsidian Backdrop */}
            <motion.div
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setAccountModalOpen(false)}
              className="absolute inset-0 bg-zinc-950/82 backdrop-blur-md"
            />

            {/* Main Account Shell */}
            <motion.div
              ref={dialogRef}
              initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: 14, scale: 0.985 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[88dvh] sm:max-w-4xl flex flex-col sm:rounded-3xl bg-zinc-950/96 border-0 sm:border sm:border-white/15 shadow-[0_36px_110px_rgba(0,0,0,0.88)] overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)] sm:pt-0 sm:pb-0"
            >
              {/* Subtle Adaptive Ambient Lighting */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-28 -left-24 w-72 h-72 rounded-full opacity-35 blur-3xl transition-colors duration-500"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--vybe-accent-primary-rgb),0.36) 0%, rgba(var(--vybe-primary),0.12) 45%, transparent 75%)',
                }}
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-28 -right-24 w-80 h-80 rounded-full opacity-30 blur-3xl transition-colors duration-500"
                style={{
                  background:
                    'radial-gradient(circle, rgba(var(--vybe-accent-text-rgb),0.28) 0%, rgba(var(--vybe-secondary),0.16) 50%, transparent 75%)',
                }}
              />

              {/* Top Profile Header */}
              <header className="relative z-10 flex items-center justify-between gap-3 px-4 sm:px-6 py-4 sm:py-5 border-b border-white/12 bg-white/[0.03] backdrop-blur-xl shrink-0">
                <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarEditorInitialUrl(null);
                      setAvatarEditorOpen(true);
                    }}
                    aria-label={
                      user.hasCustomAvatar
                        ? t('account.avatarEditBtn')
                        : t('account.avatarUploadBtn')
                    }
                    title={
                      user.hasCustomAvatar
                        ? t('account.avatarEditBtn')
                        : t('account.avatarUploadBtn')
                    }
                    className="group relative shrink-0 rounded-2xl focus:outline-none vybe-adaptive-ring"
                  >
                    <UserAvatar
                      user={user}
                      displayNameOverride={displayName}
                      colorOverride={activeAvatarColor}
                      sizeClass="w-12 h-12 sm:w-14 sm:h-14"
                      roundedClass="rounded-2xl"
                      textClass="text-base sm:text-lg"
                      className="border border-white/20 ring-1 ring-white/20 shadow-[0_8px_28px_rgba(0,0,0,0.5)] transition-all"
                    />
                    <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-zinc-900 group-hover:bg-white/20 border border-white/25 flex items-center justify-center text-white shadow transition-colors">
                      <Camera className="w-3 h-3" />
                    </span>
                  </button>
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <h2 className="font-display text-base sm:text-xl font-semibold text-white truncate">
                        {user.displayName}
                      </h2>
                    </div>
                    <p className="text-xs text-zinc-400 truncate tabular-nums">
                      {user.email} · {t('account.memberSince', { date: memberSince })}
                    </p>
                    <p className="text-[11px] text-zinc-400 flex items-center gap-1.5 truncate">
                      <Music2
                        className={`w-3 h-3 shrink-0 ${
                          spotifyStatus?.authenticated
                            ? 'text-emerald-400'
                            : 'text-zinc-500'
                        }`}
                      />
                      <span className="truncate">
                        {spotifyStatus?.authenticated
                          ? `${spotifyStatus.displayName || t('settings.spotifyUserFallback')} · ${spotifyPlanLabel}`
                          : t('account.menuSpotifyDisconnected')}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void logout()}
                    aria-label={t('auth.logOut')}
                    className="md:hidden flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl text-xs font-medium bg-white/[0.06] hover:bg-white/12 border border-white/12 text-zinc-100 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5 text-zinc-300" />
                    <span className="hidden xs:inline">{t('auth.logOut')}</span>
                  </button>
                  <button
                    ref={closeBtnRef}
                    type="button"
                    onClick={() => setAccountModalOpen(false)}
                    aria-label={t('common.close')}
                    className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/12 border border-white/12 text-zinc-300 hover:text-white transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Mobile Horizontal Section Tabs */}
              <nav
                aria-label={t('account.title')}
                className="relative z-10 md:hidden flex items-center gap-1.5 px-3 py-2.5 border-b border-white/10 bg-zinc-950/90 overflow-x-auto vybe-scroll shrink-0"
              >
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`min-h-[40px] px-3 rounded-xl flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                        active
                          ? 'vybe-adaptive-selected'
                          : 'bg-white/[0.05] border-transparent text-zinc-400 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Body Grid: Desktop Vertical Sidebar + Section Viewport */}
              <div className="relative z-10 flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
                {/* Desktop Sidebar Navigation */}
                <aside className="hidden md:flex w-60 shrink-0 flex-col justify-between p-4 border-r border-white/10 bg-white/[0.02]">
                  <nav aria-label={t('account.title')} className="space-y-1">
                    {navItems.map((item) => {
                      const Icon = item.icon;
                      const active = activeSection === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveSection(item.id)}
                          aria-current={active ? 'page' : undefined}
                          className={`relative w-full min-h-[44px] px-3.5 rounded-xl flex items-center gap-3 text-sm font-medium transition-all whitespace-nowrap text-left border ${
                            active
                              ? 'vybe-adaptive-selected'
                              : 'text-zinc-400 hover:text-white hover:bg-white/[0.06] border-transparent'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </nav>

                  <div className="pt-4 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="w-full min-h-[42px] px-3.5 rounded-xl flex items-center gap-3 text-xs font-medium text-zinc-400 hover:text-rose-200 hover:bg-rose-500/12 transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>{t('auth.logOut')}</span>
                    </button>
                  </div>
                </aside>

                {/* Active Section Content */}
                <div className="flex-1 min-h-0 overflow-y-auto vybe-scroll p-4 sm:p-6 lg:p-7">
                  {/* SECTION 1: MY PROFILE */}
                  {activeSection === 'profile' && (
                    <div className="space-y-6 max-w-xl">
                      <div className="space-y-1">
                        <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                          {t('account.navProfile')}
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {t('account.profileSubtitle')}
                        </p>
                      </div>

                      <form onSubmit={handleSaveProfile} className="space-y-5">
                        {/* Profile Picture Customization Card */}
                        <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                          <UserAvatar
                            user={user}
                            displayNameOverride={displayName}
                            colorOverride={activeAvatarColor}
                            sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                            roundedClass="rounded-2xl"
                            textClass="text-xl sm:text-2xl"
                            className="border border-white/20 ring-1 ring-white/20 shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
                          />
                          <div className="min-w-0 flex-1 space-y-2.5">
                            <div className="space-y-0.5">
                              <h4 className="font-display text-sm font-semibold text-white">
                                {t('account.avatarSection')}
                              </h4>
                              <p className="text-xs text-zinc-400 leading-relaxed">
                                {t('account.avatarHint')}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={avatarBusy}
                                onClick={() => {
                                  setAvatarEditorInitialUrl(null);
                                  setAvatarEditorOpen(true);
                                }}
                                className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                {user.hasCustomAvatar ? (
                                  <Camera className="w-3.5 h-3.5" />
                                ) : (
                                  <Upload className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {user.hasCustomAvatar
                                    ? t('account.avatarChangeBtn')
                                    : t('account.avatarUploadBtn')}
                                </span>
                              </button>

                              {spotifyStatus?.authenticated && spotifyStatus.avatarUrl && (
                                <button
                                  type="button"
                                  disabled={avatarBusy}
                                  onClick={() => {
                                    setAvatarEditorInitialUrl(
                                      `/api/thumbnail?url=${encodeURIComponent(
                                        spotifyStatus.avatarUrl!
                                      )}`
                                    );
                                    setAvatarEditorOpen(true);
                                  }}
                                  className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/14 border border-emerald-400/25 text-emerald-200 disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <Music2 className="w-3.5 h-3.5 text-emerald-400" />
                                  <span>{t('account.avatarUseSpotify')}</span>
                                </button>
                              )}

                              {user.hasCustomAvatar && (
                                <button
                                  type="button"
                                  disabled={avatarBusy}
                                  onClick={() => void handleRemoveAvatar()}
                                  className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/25 text-rose-200 disabled:opacity-50 transition-colors whitespace-nowrap"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>{t('account.avatarRemoveBtn')}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Avatar Accent Color Picker */}
                        <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 space-y-3">
                          <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
                            <Palette className="w-3.5 h-3.5 vybe-adaptive-text" />
                            <span>{t('account.avatarColorLabel')}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5">
                            {VYBE_AVATAR_SWATCHES.map((swatch) => {
                              const selected =
                                activeAvatarColor.toUpperCase() === swatch.toUpperCase();
                              return (
                                <button
                                  key={swatch}
                                  type="button"
                                  onClick={() => setAvatarColor(swatch)}
                                  aria-label={swatch}
                                  aria-pressed={selected}
                                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-transform ${
                                    selected
                                      ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105'
                                      : 'opacity-80 hover:opacity-100 hover:scale-105'
                                  }`}
                                  style={{ backgroundColor: swatch }}
                                >
                                  {selected && (
                                    <Check className="w-4 h-4 text-white" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="acct-display-name"
                              className="block text-xs font-medium text-zinc-300"
                            >
                              {t('auth.displayName')}
                            </label>
                            <div className="relative">
                              <User className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="acct-display-name"
                                type="text"
                                required
                                minLength={2}
                                maxLength={60}
                                value={displayName}
                                onChange={(e) => setDisplayName(e.target.value)}
                                className={`${inputClass} pl-10 pr-3.5`}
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
                              <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="acct-email"
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className={`${inputClass} pl-10 pr-3.5`}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          {profileNotice ? (
                            <span
                              className={`flex items-center gap-1.5 text-xs ${
                                profileNotice.type === 'ok'
                                  ? 'text-emerald-300'
                                  : 'text-rose-300'
                              }`}
                            >
                              {profileNotice.type === 'ok' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{profileNotice.text}</span>
                            </span>
                          ) : (
                            <span />
                          )}
                          <button
                            type="submit"
                            disabled={profileBusy}
                            className="min-h-[44px] px-5 py-2.5 rounded-2xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-50 transition-colors whitespace-nowrap"
                          >
                            {profileBusy ? t('common.loading') : t('account.saveProfile')}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* SECTION 2: SECURITY */}
                  {activeSection === 'security' && (
                    <div className="space-y-6 max-w-xl">
                      <div className="space-y-1">
                        <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                          {t('account.navSecurity')}
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {t('account.securitySubtitle')}
                        </p>
                      </div>

                      {/* Password Update Card */}
                      <form
                        onSubmit={handleChangePassword}
                        className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-display text-sm font-semibold text-white">
                            {user.hasPassword === false
                              ? t('account.setPasswordSection')
                              : t('account.passwordSection')}
                          </h4>
                          <span className="text-[11px] text-zinc-400">
                            {t('account.passwordMinHint')}
                          </span>
                        </div>
                        {user.hasPassword === false && (
                          <p className="text-xs text-zinc-300">
                            {t('account.googleLinkedNote')}
                          </p>
                        )}

                        <div
                          className={`grid grid-cols-1 ${
                            user.hasPassword === false ? '' : 'sm:grid-cols-2'
                          } gap-3.5`}
                        >
                          {user.hasPassword !== false && (
                            <div className="space-y-1.5">
                              <label
                                htmlFor="acct-cur-pw"
                                className="block text-xs font-medium text-zinc-300"
                              >
                                {t('auth.currentPassword')}
                              </label>
                              <div className="relative">
                                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  id="acct-cur-pw"
                                  type={showCurrentPassword ? 'text' : 'password'}
                                  required
                                  autoComplete="current-password"
                                  value={currentPassword}
                                  onChange={(e) => setCurrentPassword(e.target.value)}
                                  className={`${inputClass} pl-10 pr-11`}
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowCurrentPassword((v) => !v)}
                                  aria-label={
                                    showCurrentPassword
                                      ? t('auth.hidePassword')
                                      : t('auth.showPassword')
                                  }
                                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                                >
                                  {showCurrentPassword ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="space-y-1.5">
                            <label
                              htmlFor="acct-new-pw"
                              className="block text-xs font-medium text-zinc-300"
                            >
                              {t('auth.newPassword')}
                            </label>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                id="acct-new-pw"
                                type={showNewPassword ? 'text' : 'password'}
                                required
                                minLength={8}
                                autoComplete="new-password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className={`${inputClass} pl-10 pr-11`}
                              />
                              <button
                                type="button"
                                onClick={() => setShowNewPassword((v) => !v)}
                                aria-label={
                                  showNewPassword
                                    ? t('auth.hidePassword')
                                    : t('auth.showPassword')
                                }
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                              >
                                {showNewPassword ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          {passwordNotice ? (
                            <span
                              className={`flex items-center gap-1.5 text-xs ${
                                passwordNotice.type === 'ok'
                                  ? 'text-emerald-300'
                                  : 'text-rose-300'
                              }`}
                            >
                              {passwordNotice.type === 'ok' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{passwordNotice.text}</span>
                            </span>
                          ) : (
                            <span />
                          )}
                          <button
                            type="submit"
                            disabled={passwordBusy}
                            className="min-h-[44px] px-4 py-2 rounded-2xl text-xs font-semibold bg-white/10 hover:bg-white/18 border border-white/15 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                          >
                            {passwordBusy ? t('common.loading') : t('account.changePassword')}
                          </button>
                        </div>
                      </form>

                      {/* Backup Recovery Key Card (Confirm before Regenerating) */}
                      <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 max-w-md">
                            <div className="flex items-center gap-2">
                              <KeyRound className="w-4 h-4 vybe-adaptive-text shrink-0" />
                              <h4 className="font-display text-sm font-semibold text-white">
                                {t('account.recoverySection')}
                              </h4>
                            </div>
                            <p className="text-xs text-zinc-400 leading-relaxed">
                              {t('account.recoveryDesc')}
                            </p>
                            {user.hasRecoveryKey && (
                              <p className="text-[11px] text-emerald-300/90 flex items-center gap-1.5 pt-0.5">
                                <Shield className="w-3.5 h-3.5 shrink-0" />
                                <span>{t('account.recoveryActiveStatus')}</span>
                              </p>
                            )}
                          </div>

                          {!regenConfirmOpen && (
                            <button
                              type="button"
                              onClick={() => setRegenConfirmOpen(true)}
                              disabled={regenBusy}
                              className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 border border-white/15 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{t('account.regenerateKey')}</span>
                            </button>
                          )}
                        </div>

                        {/* Confirmation Step before Regenerating Recovery Key */}
                        {regenConfirmOpen && (
                          <div className="rounded-2xl bg-white/[0.06] border border-white/20 p-4 space-y-3">
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-white">
                                {t('account.recoveryConfirmTitle')}
                              </p>
                              <p className="text-xs text-zinc-300 leading-relaxed">
                                {t('account.recoveryConfirmBody')}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setRegenConfirmOpen(false)}
                                className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/14 text-zinc-200 transition-colors whitespace-nowrap"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="button"
                                onClick={handleConfirmRegenerateKey}
                                disabled={regenBusy}
                                className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                {regenBusy
                                  ? t('common.loading')
                                  : t('account.recoveryConfirmBtn')}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Newly Issued Key (Only shown immediately after explicit regeneration) */}
                        {newRecoveryKey && (
                          <div className="rounded-2xl bg-black/50 border border-white/20 p-4 space-y-3">
                            <p className="text-xs text-zinc-300">
                              {t('account.recoveryGeneratedNotice')}
                            </p>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <code className="font-mono text-sm text-white tracking-wider tabular-nums select-all">
                                {newRecoveryKey}
                              </code>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={handleCopyKey}
                                  className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-white transition-colors"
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
                                  className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/15 border border-white/15 text-white transition-colors"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>.txt</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SECTION 3: SPOTIFY CONNECTION */}
                  {activeSection === 'spotify' && (
                    <div className="space-y-6 max-w-xl">
                      <div className="space-y-1">
                        <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                          {t('account.spotifySection')}
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {t('account.spotifySubtitle')}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-5 space-y-5">
                        <div className="flex items-start gap-3.5">
                          <div
                            className={`w-14 h-14 rounded-2xl overflow-hidden flex items-center justify-center shrink-0 border ${
                              spotifyStatus?.authenticated
                                ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-400'
                                : 'bg-white/[0.06] border-white/12 text-zinc-400'
                            }`}
                          >
                            {spotifyStatus?.authenticated &&
                            spotifyStatus.avatarUrl &&
                            !spotifyAvatarFailed ? (
                              <img
                                src={spotifyStatus.avatarUrl}
                                alt={
                                  spotifyStatus.displayName ||
                                  t('settings.spotifyUserFallback')
                                }
                                referrerPolicy="no-referrer"
                                onError={() => setSpotifyAvatarFailed(true)}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Music2 className="w-6 h-6" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="font-display text-sm sm:text-base font-semibold text-white truncate">
                              {spotifyStatus?.authenticated
                                ? spotifyStatus.displayName || t('settings.spotifyUserFallback')
                                : t('account.menuSpotifyDisconnected')}
                            </p>
                            {spotifyStatus?.authenticated && (
                              <>
                                <p className="text-xs text-emerald-300/90 tabular-nums">
                                  {t('account.menuSpotifyConnected')} · {t('account.spotifyPlanLabel')}:{' '}
                                  {spotifyTierDisplay}
                                </p>
                                {spotifyStatus.userId && (
                                  <p className="text-[11px] font-mono text-zinc-400 truncate">
                                    {t('account.spotifyIdLabel', { id: spotifyStatus.userId })}
                                  </p>
                                )}
                              </>
                            )}
                            <p className="text-xs text-zinc-300/90 leading-relaxed pt-1">
                              {spotifyStatus?.authenticated
                                ? isSpotifyPremium
                                  ? t('account.spotifyTierPremiumSummary')
                                  : t('account.spotifyTierFreeSummary')
                                : t('account.spotifyPremiumNote')}
                            </p>
                            {spotifyStatus?.authenticated && (
                              <p className="text-[11px] text-zinc-400 leading-relaxed">
                                {t('account.spotifyPersistentNote')}
                              </p>
                            )}
                          </div>
                        </div>

                        {spotifyStatus?.authenticated && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-white/10">
                            {(
                              [
                                {
                                  label: t('account.spotifyCapSearch'),
                                  enabled: Boolean(
                                    (spotifyStatus.capabilities?.canSearchCatalog ?? true) &&
                                      !spotifyStatus.apiAccessError
                                  ),
                                },
                                {
                                  label: t('account.spotifyCapLibrary'),
                                  enabled: Boolean(
                                    (spotifyStatus.capabilities?.canBrowseLibrary ?? true) &&
                                      !spotifyStatus.apiAccessError
                                  ),
                                },
                                {
                                  label: t('account.spotifyCapPreviews'),
                                  enabled: Boolean(
                                    (spotifyStatus.capabilities?.canPlayTrackPreviews ?? true) &&
                                      !spotifyStatus.apiAccessError
                                  ),
                                },
                                {
                                  label: t('account.spotifyCapFullPlayback'),
                                  enabled: Boolean(
                                    isSpotifyPremium && !spotifyStatus.apiAccessError
                                  ),
                                },
                              ] as const
                            ).map((cap) => (
                              <div
                                key={cap.label}
                                className="flex items-center gap-2 text-xs py-1"
                              >
                                {cap.enabled ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                ) : (
                                  <Minus className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                                )}
                                <span
                                  className={
                                    cap.enabled ? 'text-zinc-100' : 'text-zinc-500'
                                  }
                                >
                                  {cap.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}

                        {(spotifyStatus?.developerModeLimited ||
                          Boolean(spotifyStatus?.apiAccessError)) && (
                            <div
                              role="alert"
                              data-testid="spotify-dev-mode-alert"
                              className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 flex items-start gap-2.5"
                            >
                              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                              <div className="space-y-1 min-w-0">
                                <p className="text-xs font-semibold text-amber-200">
                                  {t('account.spotifyDevModeTitle')}
                                </p>
                                <p className="text-xs text-amber-100/85 leading-relaxed">
                                  {spotifyStatus?.apiAccessError?.message ||
                                    t('account.spotifyDevModeDesc')}
                                </p>
                              </div>
                            </div>
                          )}

                        <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                          {spotifyStatus?.authenticated ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setSpotifySwitchConfirmOpen(true)}
                                disabled={spotifyBusy}
                                className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                                <span>{t('account.spotifySwitchBtn')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSpotifyConnect}
                                disabled={spotifyBusy}
                                className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold bg-white/10 hover:bg-white/18 border border-white/15 text-white disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>{t('settings.spotifyReconnect')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleSpotifyDisconnect}
                                disabled={spotifyBusy}
                                className="min-h-[44px] px-4 py-2 rounded-2xl text-xs font-medium bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/25 text-rose-200 disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                {t('settings.spotifyDisconnect')}
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={handleSpotifyConnect}
                              disabled={!spotifyStatus?.configured || spotifyBusy}
                              className="min-h-[44px] flex items-center gap-2 px-5 py-2.5 rounded-2xl text-xs font-semibold bg-[#1DB954] hover:bg-[#1ed760] text-zinc-950 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>{t('nav.connectSpotify')}</span>
                            </button>
                          )}
                        </div>

                        {spotifySwitchConfirmOpen && spotifyStatus?.authenticated && (
                          <div
                            role="alertdialog"
                            aria-labelledby="spotify-switch-confirm-title"
                            className="rounded-2xl bg-white/[0.06] border border-white/20 p-4 space-y-3"
                          >
                            <div className="space-y-1">
                              <p
                                id="spotify-switch-confirm-title"
                                className="text-xs sm:text-sm font-semibold text-white"
                              >
                                {t('account.spotifySwitchConfirmTitle')}
                              </p>
                              <p className="text-xs text-zinc-300 leading-relaxed">
                                {t('account.spotifySwitchConfirmBody')}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <button
                                type="button"
                                disabled={spotifyBusy}
                                onClick={() => setSpotifySwitchConfirmOpen(false)}
                                className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white/[0.07] hover:bg-white/14 text-zinc-200 disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="button"
                                disabled={spotifyBusy}
                                onClick={() => void handleConfirmSwitchSpotify()}
                                className="min-h-[40px] flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold vybe-adaptive-accent disabled:opacity-50 transition-colors whitespace-nowrap"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                                <span>
                                  {spotifyBusy
                                    ? t('common.loading')
                                    : t('account.spotifySwitchProceed')}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}

                        {spotifyMsg && (
                          <p className="text-xs text-zinc-300 leading-relaxed">
                            {spotifyMsg}
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SECTION 4: PRIVACY & DATA */}
                  {activeSection === 'privacy' && (
                    <div className="space-y-6 max-w-xl">
                      <div className="space-y-1">
                        <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                          {t('account.privacyDataSection')}
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {t('account.privacySubtitle')}
                        </p>
                      </div>

                      {/* Export Data */}
                      <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1 max-w-sm">
                          <h4 className="font-display text-sm font-semibold text-white">
                            {t('account.exportData')}
                          </h4>
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            {t('account.exportDataDesc')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleExport}
                          disabled={exportBusy}
                          className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold bg-white/10 hover:bg-white/18 border border-white/15 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{exportBusy ? t('common.loading') : t('account.exportData')}</span>
                        </button>
                      </div>

                      {/* Legal Policies */}
                      <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 space-y-3">
                        <h4 className="font-display text-sm font-semibold text-white">
                          {t('account.legalSection')}
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => setLegalDoc('privacy')}
                            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-black/40 hover:bg-white/10 border border-white/12 flex items-center justify-between gap-2 text-xs font-medium text-white transition-colors"
                          >
                            <span className="flex items-center gap-2">
                              <ShieldCheck className="w-4 h-4 vybe-adaptive-text shrink-0" />
                              <span>{t('account.privacyPolicy')}</span>
                            </span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setLegalDoc('terms')}
                            className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-black/40 hover:bg-white/10 border border-white/12 flex items-center justify-between gap-2 text-xs font-medium text-white transition-colors"
                          >
                            <span className="flex items-center gap-2">
                              <FileText className="w-4 h-4 vybe-adaptive-text shrink-0" />
                              <span>{t('account.termsOfService')}</span>
                            </span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          </button>
                        </div>
                      </div>

                      {/* Danger Zone: Account Deletion */}
                      <div className="rounded-2xl bg-rose-950/20 border border-rose-500/25 p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1 max-w-sm">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-rose-300/80">
                              {t('account.dangerZoneTitle')}
                            </p>
                            <h4 className="font-display text-sm font-semibold text-rose-100">
                              {t('account.deleteTitle')}
                            </h4>
                            <p className="text-xs text-rose-200/70 leading-relaxed">
                              {t('account.deleteDesc')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeleteOpen((v) => !v)}
                            className="min-h-[42px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 transition-colors whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{t('account.deleteTitle')}</span>
                          </button>
                        </div>

                        {deleteOpen && (
                          <form
                            onSubmit={handleDeleteAccount}
                            className="pt-3 border-t border-rose-500/20 space-y-3"
                          >
                            <div className="space-y-1.5">
                              <label
                                htmlFor="acct-delete-pw"
                                className="block text-xs font-medium text-rose-200"
                              >
                                {user.hasPassword === false
                                  ? t('account.deleteConfirmEmailLabel', { email: user.email })
                                  : t('account.deleteConfirmLabel')}
                              </label>
                              <div className="relative">
                                <input
                                  id="acct-delete-pw"
                                  type={
                                    user.hasPassword === false
                                      ? 'email'
                                      : showDeletePassword
                                        ? 'text'
                                        : 'password'
                                  }
                                  required
                                  placeholder={
                                    user.hasPassword === false ? user.email : undefined
                                  }
                                  value={deletePassword}
                                  onChange={(e) => setDeletePassword(e.target.value)}
                                  className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-xl bg-black/50 border border-rose-400/35 text-base sm:text-sm text-white focus:outline-none focus:border-rose-400"
                                />
                                {user.hasPassword !== false && (
                                  <button
                                    type="button"
                                    onClick={() => setShowDeletePassword((v) => !v)}
                                    aria-label={
                                      showDeletePassword
                                        ? t('auth.hidePassword')
                                        : t('auth.showPassword')
                                    }
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-rose-200/70 hover:text-white"
                                  >
                                    {showDeletePassword ? (
                                      <EyeOff className="w-4 h-4" />
                                    ) : (
                                      <Eye className="w-4 h-4" />
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                            {deleteError && (
                              <p className="text-xs text-rose-200">{deleteError}</p>
                            )}
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setDeleteOpen(false)}
                                className="min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/18 text-zinc-200"
                              >
                                {t('common.cancel')}
                              </button>
                              <button
                                type="submit"
                                disabled={deleteBusy}
                                data-testid="confirm-delete-account-btn"
                                className="min-h-[40px] px-4 py-1.5 rounded-xl text-xs font-semibold bg-rose-500 hover:bg-rose-400 disabled:opacity-50 text-white"
                              >
                                {deleteBusy ? t('common.loading') : t('account.deleteBtn')}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    </div>
                  )}

                  {/* SECTION 5: ACCOUNT PREFERENCES */}
                  {activeSection === 'preferences' && (
                    <div className="space-y-5 max-w-xl">
                      <div className="space-y-1">
                        <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                          {t('account.preferencesSection')}
                        </h3>
                        <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                          {t('account.preferencesSubtitle')}
                        </p>
                      </div>

                      {/* Language Selector */}
                      <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1 max-w-xs">
                          <div className="flex items-center gap-2">
                            <Globe className="w-4 h-4 vybe-adaptive-text shrink-0" />
                            <h4 className="font-display text-sm font-semibold text-white">
                              {t('nav.languageLabel')}
                            </h4>
                          </div>
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            {t('account.languageDesc')}
                          </p>
                        </div>
                        <div
                          role="group"
                          aria-label={t('nav.languageLabel')}
                          className="inline-flex rounded-xl bg-black/50 p-1 border border-white/12 shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => updateSettings({ language: 'es' })}
                            aria-pressed={language === 'es'}
                            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              language === 'es'
                                ? 'vybe-adaptive-selected'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            Español
                          </button>
                          <button
                            type="button"
                            onClick={() => updateSettings({ language: 'en' })}
                            aria-pressed={language === 'en'}
                            className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                              language === 'en'
                                ? 'vybe-adaptive-selected'
                                : 'text-zinc-400 hover:text-white'
                            }`}
                          >
                            English
                          </button>
                        </div>
                      </div>

                      {/* Reduced Motion Toggle */}
                      <div className="rounded-2xl bg-white/[0.04] border border-white/12 p-4 sm:p-5 flex items-center justify-between gap-4">
                        <div className="space-y-1 max-w-sm">
                          <h4 className="font-display text-sm font-semibold text-white">
                            {t('account.reducedMotionLabel')}
                          </h4>
                          <p className="text-xs text-zinc-400 leading-relaxed">
                            {t('account.reducedMotionDesc')}
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={reducedMotion}
                          aria-label={t('account.reducedMotionLabel')}
                          onClick={() =>
                            updateSettings({ reducedMotion: !reducedMotion })
                          }
                          className={`relative w-12 h-7 rounded-full transition-colors shrink-0 border ${
                            reducedMotion
                              ? 'vybe-adaptive-selected'
                              : 'bg-white/10 border-white/20'
                          }`}
                        >
                          <span
                            className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                              reducedMotion ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Subtle App Installation Card (auto-hidden when standalone) */}
                      <PWAInstallTrigger variant="card" />

                      {/* Appearance Studio Shortcut */}
                      <div className="rounded-2xl vybe-adaptive-surface border p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
                        <div className="space-y-1 max-w-sm">
                          <div className="flex items-center gap-2">
                            <Sparkles className="w-4 h-4 vybe-adaptive-text shrink-0" />
                            <h4 className="font-display text-sm font-semibold text-white">
                              {t('account.appearanceShortcutTitle')}
                            </h4>
                          </div>
                          <p className="text-xs text-zinc-300 leading-relaxed">
                            {t('account.appearanceShortcutDesc')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingLayout(false);
                            cancelPreviewLayoutPreset();
                            setAccountModalOpen(false);
                            navigateTo('settings');
                          }}
                          className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-2xl text-xs font-semibold vybe-adaptive-accent transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>{t('account.openAppearanceBtn')}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AvatarEditorModal
        open={avatarEditorOpen}
        onClose={() => {
          setAvatarEditorOpen(false);
          setAvatarEditorInitialUrl(null);
        }}
        initialSourceUrl={avatarEditorInitialUrl}
        onSaved={(kind) => {
          setProfileNotice({
            type: 'ok',
            text:
              kind === 'saved'
                ? t('account.avatarSaved')
                : t('account.avatarRemoved'),
          });
        }}
      />

      <LegalModal kind={legalDoc} onClose={() => setLegalDoc(null)} />
    </>,
    document.body
  );
}
