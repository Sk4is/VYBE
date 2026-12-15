import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Loader2, MessageSquareText, Minus, Plus, Star, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useVybe } from '../context/VybeContext';
import { useTranslation } from '../i18n/useTranslation';
import {
  formatSongScore,
  getRatingCategoryForScore,
  getRatingCategoryLabel,
  quantizeScore,
  RATING_CATEGORIES,
  resolveCanonicalTrackIdentity,
  type RatingCategoryId,
} from '../utils/rankingsLogic';
import { getRatingColorSpec } from '../utils/ratingColors';
import { ArtworkImage } from './ArtworkImage';

const CATEGORY_ORDER: RatingCategoryId[] = [
  'mala',
  'regular',
  'buena',
  'genial',
  'excelente',
];

const DEFAULT_INITIAL_SCORE = 7.5;

export function TrackRatingModal() {
  const {
    ratingModalTarget,
    closeRatingModal,
    getTrackRating,
    saveTrackRating,
    deleteTrackRating,
    getRankingReview,
    saveRankingReview,
    deleteRankingReview,
    rankingsSaving,
    settings,
    setMenuInteracting,
  } = useVybe();
  const { t, language } = useTranslation();

  const targetTrack = ratingModalTarget?.track ?? null;
  const canonicalTrackKey = useMemo(
    () =>
      targetTrack
        ? resolveCanonicalTrackIdentity(targetTrack).canonicalTrackKey
        : null,
    [targetTrack]
  );
  const existingRating = useMemo(
    () => (targetTrack ? getTrackRating(targetTrack) : null),
    [getTrackRating, targetTrack]
  );
  const existingReview = useMemo(
    () => (canonicalTrackKey ? getRankingReview('song', canonicalTrackKey) : null),
    [getRankingReview, canonicalTrackKey]
  );

  const [draftScore, setDraftScore] = useState<number>(DEFAULT_INITIAL_SCORE);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [shortReview, setShortReview] = useState('');
  const [longNotes, setLongNotes] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [failedAction, setFailedAction] = useState<'save' | 'delete' | null>(null);
  const [busyAction, setBusyAction] = useState<'save' | 'delete' | null>(null);

  useEffect(() => {
    if (!targetTrack) return;
    setDraftScore(
      existingRating ? quantizeScore(existingRating.score) : DEFAULT_INITIAL_SCORE
    );
    setShortReview(existingReview?.shortReview || '');
    setLongNotes(existingReview?.longNotes || '');
    setReviewOpen(Boolean(existingReview?.shortReview || existingReview?.longNotes));
    setLocalError(null);
    setFailedAction(null);
    setBusyAction(null);
  }, [
    targetTrack?.id,
    existingRating?.canonicalTrackKey,
    existingRating?.ratingTenths,
    existingReview?.shortReview,
    existingReview?.longNotes,
  ]);

  useEffect(() => {
    if (!ratingModalTarget) return;
    setMenuInteracting(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) {
        closeRatingModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      setMenuInteracting(false);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [ratingModalTarget, busyAction, closeRatingModal, setMenuInteracting]);

  if (typeof document === 'undefined') return null;

  const currentScore = quantizeScore(draftScore);
  const category = getRatingCategoryForScore(currentScore);
  const categoryLabel = getRatingCategoryLabel(category, language);
  const colorSpec = getRatingColorSpec(currentScore);
  const sliderPct = Math.max(0, Math.min(100, (currentScore / 10) * 100));

  const adjustBy = (delta: number) => {
    setLocalError(null);
    setDraftScore((prev) => quantizeScore(prev + delta));
  };

  const handleSave = async () => {
    if (!targetTrack || busyAction) return;
    setBusyAction('save');
    setLocalError(null);
    setFailedAction(null);
    const res = await saveTrackRating(
      targetTrack,
      currentScore,
      ratingModalTarget?.albumContext
    );
    if (!res.ok) {
      setBusyAction(null);
      setFailedAction('save');
      setLocalError(res.error || t('rankings.saveError'));
      return;
    }

    const trimmedShort = shortReview.trim();
    const trimmedNotes = longNotes.trim();
    if (canonicalTrackKey) {
      if (trimmedShort || trimmedNotes) {
        const revRes = await saveRankingReview({
          entityType: 'song',
          canonicalEntityKey: res.rating?.canonicalTrackKey || canonicalTrackKey,
          title: targetTrack.title,
          artistName: targetTrack.artistName,
          artwork: targetTrack.artwork,
          shortReview: trimmedShort || trimmedNotes.slice(0, 120),
          longNotes: trimmedNotes,
        });
        if (!revRes.ok) {
          setBusyAction(null);
          setFailedAction('save');
          setLocalError(revRes.error || t('rankings.saveError'));
          return;
        }
      } else if (existingReview) {
        const delRevRes = await deleteRankingReview('song', canonicalTrackKey);
        if (!delRevRes.ok) {
          setBusyAction(null);
          setFailedAction('save');
          setLocalError(delRevRes.error || t('rankings.saveError'));
          return;
        }
      }
    }

    setBusyAction(null);
    const callback = ratingModalTarget?.onAfterSave;
    closeRatingModal();
    if (callback && res.rating) {
      callback(res.rating);
    }
  };

  const handleDelete = async () => {
    if (!targetTrack || !existingRating || busyAction) return;
    setBusyAction('delete');
    setLocalError(null);
    setFailedAction(null);
    const res = await deleteTrackRating(existingRating.canonicalTrackKey);
    setBusyAction(null);
    if (!res.ok) {
      setFailedAction('delete');
      setLocalError(res.error || t('rankings.deleteError'));
      return;
    }
    const callback = ratingModalTarget?.onAfterDelete;
    closeRatingModal();
    if (callback) callback();
  };

  return createPortal(
    <AnimatePresence>
      {ratingModalTarget && targetTrack && (
        <motion.div
          initial={settings.reducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label={
            existingRating
              ? t('rankings.editRatingTitle')
              : t('rankings.rateSongTitle')
          }
          data-portal-menu="true"
          className="fixed inset-0 z-[210] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md p-0 sm:p-4"
          onClick={() => {
            if (!busyAction) closeRatingModal();
          }}
        >
          <motion.div
            initial={
              settings.reducedMotion ? false : { opacity: 0, y: 20, scale: 0.98 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              settings.reducedMotion ? undefined : { opacity: 0, y: 14, scale: 0.98 }
            }
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md vybe-glass border border-white/15 rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] shadow-2xl space-y-5"
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 ring-1 ring-white/15 shrink-0">
                  <ArtworkImage
                    src={targetTrack.artwork}
                    alt={targetTrack.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    {existingRating
                      ? t('rankings.editRatingTitle')
                      : t('rankings.rateSongTitle')}
                  </p>
                  <h2 className="font-display text-base font-semibold text-white truncate">
                    {targetTrack.title}
                  </h2>
                  <p className="text-xs text-zinc-400 truncate">
                    {targetTrack.artistName}
                    {targetTrack.albumTitle ? ` · ${targetTrack.albumTitle}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeRatingModal}
                disabled={Boolean(busyAction)}
                aria-label={t('common.close')}
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] -mr-1 -mt-1 rounded-xl flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Score & Category Display */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 flex items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-medium text-zinc-400 block">
                  {t('rankings.yourRatingLabel')}
                </span>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span
                    className="font-display font-mono-tabular text-4xl font-semibold tracking-tight"
                    style={{
                      color: colorSpec.onDarkTextHex,
                      textShadow: `0 0 18px ${colorSpec.glowRgba}`,
                    }}
                  >
                    {formatSongScore(currentScore)}
                  </span>
                  <span className="text-sm font-mono-tabular text-zinc-500">
                    / 10
                  </span>
                </div>
              </div>

              <div
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl font-bold text-xs shadow-sm"
                style={{
                  backgroundColor: colorSpec.hex,
                  color: colorSpec.solidTextHex,
                  boxShadow: colorSpec.isPerfect
                    ? `0 0 16px ${colorSpec.strongGlowRgba}`
                    : undefined,
                }}
              >
                <span>{categoryLabel}</span>
              </div>
            </div>

            {/* Interactive Slider + Fine Controls */}
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => adjustBy(-0.1)}
                  disabled={currentScore <= 0 || Boolean(busyAction)}
                  aria-label={t('rankings.decreaseRating')}
                  className="min-w-[44px] min-h-[44px] rounded-xl vybe-glass-subtle hover:bg-white/15 flex items-center justify-center text-white disabled:opacity-35 transition-colors touch-manipulation"
                >
                  <Minus className="w-4 h-4" />
                </button>

                <div className="flex-1 flex flex-col justify-center min-h-[44px]">
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.1}
                    value={currentScore}
                    aria-label={t('rankings.ratingSliderAria')}
                    onChange={(e) => {
                      setLocalError(null);
                      setDraftScore(quantizeScore(Number(e.target.value)));
                    }}
                    className="w-full h-2.5 rounded-full appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
                    style={{
                      accentColor: colorSpec.hex,
                      background: `linear-gradient(to right, ${colorSpec.hex} 0%, ${colorSpec.hex} ${sliderPct}%, rgba(255,255,255,0.14) ${sliderPct}%, rgba(255,255,255,0.14) 100%)`,
                    }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => adjustBy(0.1)}
                  disabled={currentScore >= 10 || Boolean(busyAction)}
                  aria-label={t('rankings.increaseRating')}
                  className="min-w-[44px] min-h-[44px] rounded-xl vybe-glass-subtle hover:bg-white/15 flex items-center justify-center text-white disabled:opacity-35 transition-colors touch-manipulation"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* Clean 5-category indicator strip */}
              <div className="grid grid-cols-5 gap-1.5">
                {CATEGORY_ORDER.map((catId) => {
                  const meta = RATING_CATEGORIES[catId];
                  const isActive = category.id === catId;
                  return (
                    <div
                      key={catId}
                      className={`px-1.5 py-1.5 rounded-lg text-center border transition-colors ${
                        isActive
                          ? 'text-white border-white/35'
                          : 'border-white/5 bg-white/[0.02] text-zinc-500'
                      }`}
                      style={
                        isActive
                          ? {
                              backgroundColor: colorSpec.softBgRgba,
                              borderColor: colorSpec.borderRgba,
                              color: colorSpec.onDarkTextHex,
                            }
                          : undefined
                      }
                    >
                      <span className="block text-[10px] font-medium truncate">
                        {getRatingCategoryLabel(meta, language)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {existingRating && (
              <p className="text-[11px] text-zinc-400">
                {t('rankings.currentlySavedScore', {
                  score: formatSongScore(existingRating.score),
                })}
              </p>
            )}

            {/* Optional Personal Song Review & Notes */}
            <div className="rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setReviewOpen((o) => !o)}
                aria-expanded={reviewOpen}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-zinc-200 hover:bg-white/[0.04] transition-colors"
              >
                <span className="flex items-center gap-2">
                  <MessageSquareText className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{t('rankings.reviewsSectionTitle')}</span>
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${
                    reviewOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {reviewOpen && (
                <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-white/8">
                  <input
                    type="text"
                    value={shortReview}
                    maxLength={220}
                    onChange={(e) => setShortReview(e.target.value)}
                    placeholder={t('rankings.reviewShortPlaceholder')}
                    aria-label={t('rankings.reviewShortLabel')}
                    className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
                  />
                  <textarea
                    rows={2}
                    value={longNotes}
                    maxLength={1200}
                    onChange={(e) => setLongNotes(e.target.value)}
                    placeholder={t('rankings.reviewLongNotesPlaceholder')}
                    aria-label={t('rankings.reviewLongNotesLabel')}
                    className="w-full px-3 py-2 rounded-xl bg-black/35 border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30 resize-none"
                  />
                </div>
              )}
            </div>

            {localError && (
              <div className="text-xs text-rose-200 bg-rose-500/12 border border-rose-400/25 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span>{localError}</span>
                {failedAction && (
                  <button
                    type="button"
                    onClick={() =>
                      failedAction === 'delete'
                        ? void handleDelete()
                        : void handleSave()
                    }
                    className="px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-white font-semibold shrink-0"
                  >
                    {t('common.retry')}
                  </button>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {existingRating ? (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={Boolean(busyAction) || rankingsSaving}
                  className="min-h-[44px] px-3.5 rounded-xl border border-rose-400/25 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-200 flex items-center gap-1.5 transition-colors disabled:opacity-50 touch-manipulation"
                >
                  {busyAction === 'delete' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  <span>{t('rankings.deleteRating')}</span>
                </button>
              ) : (
                <span className="text-[11px] text-zinc-400">
                  {t('rankings.albumAutoHint')}
                </span>
              )}

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={closeRatingModal}
                  disabled={Boolean(busyAction)}
                  className="min-h-[44px] px-4 rounded-xl vybe-glass-subtle hover:bg-white/15 text-xs font-medium text-zinc-200 transition-colors touch-manipulation"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={Boolean(busyAction) || rankingsSaving}
                  className="min-h-[44px] px-5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-[transform,opacity] active:scale-95 disabled:opacity-50 touch-manipulation"
                  style={{
                    backgroundColor: 'var(--music-accent)',
                    color: 'var(--music-accent-contrast)',
                  }}
                >
                  {busyAction === 'save' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Star className="w-3.5 h-3.5 fill-current" />
                  )}
                  <span>
                    {busyAction === 'save'
                      ? t('rankings.statusSaving')
                      : t('rankings.saveRating')}
                  </span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
