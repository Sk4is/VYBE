import { FileText, ShieldCheck, X } from 'lucide-react';
import { useTranslation } from '../i18n/useTranslation';

export type LegalDocKind = 'privacy' | 'terms';

interface LegalModalProps {
  kind: LegalDocKind | null;
  onClose: () => void;
}

export function LegalModal({ kind, onClose }: LegalModalProps) {
  const { language, t } = useTranslation();
  if (!kind) return null;

  const isEs = language === 'es';
  const isPrivacy = kind === 'privacy';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isPrivacy
          ? isEs
            ? 'Política de Privacidad'
            : 'Privacy Policy'
          : isEs
            ? 'Términos del Servicio'
            : 'Terms of Service'
      }
      className="fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-4 pt-[max(12px,env(safe-area-inset-top,0px))] pb-[max(12px,env(safe-area-inset-bottom,0px))] bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90dvh] flex flex-col rounded-3xl vybe-glass-strong border border-[#B9AEFF]/18 bg-[#100D19]/95 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            {isPrivacy ? (
              <ShieldCheck className="w-5 h-5 text-[#7969F5] shrink-0" />
            ) : (
              <FileText className="w-5 h-5 text-[#7969F5] shrink-0" />
            )}
            <h2 className="font-display text-base sm:text-lg font-semibold text-white truncate">
              {isPrivacy
                ? isEs
                  ? 'Política de Privacidad de VYBE'
                  : 'VYBE Privacy Policy'
                : isEs
                  ? 'Términos del Servicio de VYBE'
                  : 'VYBE Terms of Service'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.close')}
            className="p-2 rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto vybe-scroll-purple space-y-5 text-sm text-zinc-300 leading-relaxed">
          {isPrivacy ? (
            isEs ? (
              <>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">1. Qué datos almacenamos</h3>
                  <p>
                    VYBE almacena únicamente tu nombre visible, correo electrónico, un hash criptográfico
                    irreversible de tu contraseña y clave de recuperación, tus preferencias visuales (diseños,
                    reloj, barra, letras y visualizador), playlists personales, favoritos, álbumes guardados y
                    tokens de sesión de Spotify estrictamente vinculados a tu cuenta.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">2. Aislamiento de cuentas y Spotify</h3>
                  <p>
                    Cada usuario de VYBE dispone de un almacenamiento de sesión de Spotify independiente en el
                    servidor. Tus credenciales de Spotify nunca se comparten con otras cuentas en el mismo
                    navegador ni se exponen al cliente.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">3. Cookies y persistencia</h3>
                  <p>
                    Utilizamos una cookie HTTP-only segura para mantener tu sesión iniciada entre reinicios del
                    navegador y caché local indexada por usuario para mejorar el rendimiento sin rastreo
                    publicitario ni venta de datos.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">4. Control total: exportar y eliminar</h3>
                  <p>
                    Desde Cuenta y Privacidad puedes descargar todos tus datos en JSON en cualquier momento,
                    desconectar Spotify o eliminar permanentemente tu cuenta junto con todos los registros
                    asociados.
                  </p>
                </section>
              </>
            ) : (
              <>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">1. Data We Store</h3>
                  <p>
                    VYBE stores only your display name, email address, salted scrypt password & recovery key
                    hashes, saved interface customization (stage layouts, clock, playback bar, lyrics offsets,
                    and visualizer preferences), personal playlists, liked tracks, saved albums, and OAuth tokens
                    strictly scoped to your VYBE account.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">2. Strict Per-User Spotify Isolation</h3>
                  <p>
                    Spotify accounts are linked individually per VYBE user on our server. Separate VYBE accounts
                    never share Spotify tokens, listening history, playlists, or active Connect playback devices.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">3. Session Cookies & Local Cache</h3>
                  <p>
                    VYBE uses an HttpOnly session cookie solely to keep you signed in across restarts and a
                    user-scoped browser cache for responsive performance. We never sell data or run third-party
                    advertising trackers.
                  </p>
                </section>
                <section className="space-y-1.5">
                  <h3 className="text-white font-semibold">4. Export & Permanent Deletion</h3>
                  <p>
                    You may export your complete account preferences and playlists as JSON, disconnect Spotify,
                    or permanently delete your VYBE account and all associated server records at any time from
                    Account &amp; Privacy.
                  </p>
                </section>
              </>
            )
          ) : isEs ? (
            <>
              <section className="space-y-1.5">
                <h3 className="text-white font-semibold">1. Uso del servicio</h3>
                <p>
                  VYBE es una interfaz personalizada para explorar y reproducir música usando tu propia cuenta
                  de Spotify. La reproducción completa requiere una suscripción activa de Spotify Premium según
                  las condiciones de Spotify.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-white font-semibold">2. Responsabilidad de la cuenta</h3>
                <p>
                  Eres responsable de mantener confidenciales tu contraseña y tu clave de recuperación. Puedes
                  revocar el acceso de Spotify en cualquier momento desde Cuenta y Privacidad o desde tu panel
                  de Spotify.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-white font-semibold">3. Contenido y servicios externos</h3>
                <p>
                  Los catálogos musicales, portadas y flujos de reproducción provienen directamente de Spotify y
                  las letras sincronizadas provienen de fuentes compatibles como LRCLIB. Todos los derechos
                  pertenecen a sus respectivos titulares.
                </p>
              </section>
            </>
          ) : (
            <>
              <section className="space-y-1.5">
                <h3 className="text-white font-semibold">1. Service & Spotify Requirements</h3>
                <p>
                  VYBE is a personalized visual music player built on top of official Spotify integration. Full
                  in-browser streaming and Spotify Connect playback require an active Spotify Premium account
                  under Spotify’s terms.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-white font-semibold">2. Account Security</h3>
                <p>
                  You are responsible for safeguarding your password and Backup Recovery Key. You may disconnect
                  your Spotify link or permanently delete your VYBE account at any time.
                </p>
              </section>
              <section className="space-y-1.5">
                <h3 className="text-white font-semibold">3. Third-Party Media & Rights</h3>
                <p>
                  Music catalog metadata, artwork, and playback streams are delivered through Spotify, and timed
                  lyrics are retrieved via LRCLIB. All trademarks and recordings belong to their respective
                  rights holders.
                </p>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
