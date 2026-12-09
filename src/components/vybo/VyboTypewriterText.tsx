import { useEffect, useRef, useState } from 'react';

interface VyboTypewriterTextProps {
  text: string;
  reducedMotion?: boolean;
  charDelayMs?: number;
  fadeOutBeforeSwap?: boolean;
  showCursor?: boolean;
  className?: string;
  onTypingComplete?: (completedText: string) => void;
  testId?: string;
}

export function VyboTypewriterText({
  text,
  reducedMotion = false,
  charDelayMs = 28,
  fadeOutBeforeSwap = true,
  showCursor = true,
  className = '',
  onTypingComplete,
  testId,
}: VyboTypewriterTextProps) {
  const [renderedText, setRenderedText] = useState<string>(text);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const [isTyping, setIsTyping] = useState(false);

  const displayedRef = useRef<string>(text);
  const onCompleteRef = useRef(onTypingComplete);
  onCompleteRef.current = onTypingComplete;

  useEffect(() => {
    if (reducedMotion) {
      setIsFadingOut(false);
      setIsTyping(false);
      displayedRef.current = text;
      setRenderedText(text);
      onCompleteRef.current?.(text);
      return;
    }

    let cancelled = false;
    let fadeTimer: number | null = null;
    let typeTimer: number | null = null;

    const startTyping = () => {
      if (cancelled) return;
      setIsFadingOut(false);
      if (!text) {
        displayedRef.current = '';
        setRenderedText('');
        setIsTyping(false);
        onCompleteRef.current?.('');
        return;
      }

      setIsTyping(true);
      let idx = 0;
      displayedRef.current = '';
      setRenderedText('');

      const step = () => {
        if (cancelled) return;
        idx += 1;
        const slice = text.slice(0, idx);
        displayedRef.current = slice;
        setRenderedText(slice);

        if (idx >= text.length) {
          setIsTyping(false);
          onCompleteRef.current?.(text);
          return;
        }

        const ch = text[idx - 1];
        const pauseExtra =
          ch === '.' || ch === '!' || ch === '?' || ch === '…'
            ? 90
            : ch === ','
              ? 45
              : 0;
        const jitter = Math.round((Math.random() - 0.5) * 14);
        const delay = Math.max(14, charDelayMs + jitter + pauseExtra);
        typeTimer = window.setTimeout(step, delay);
      };

      typeTimer = window.setTimeout(step, Math.max(16, charDelayMs));
    };

    const hadPriorText = Boolean(displayedRef.current && displayedRef.current !== text);
    if (fadeOutBeforeSwap && hadPriorText) {
      setIsFadingOut(true);
      fadeTimer = window.setTimeout(startTyping, 175);
    } else {
      startTyping();
    }

    return () => {
      cancelled = true;
      if (fadeTimer !== null) window.clearTimeout(fadeTimer);
      if (typeTimer !== null) window.clearTimeout(typeTimer);
    };
  }, [text, reducedMotion, charDelayMs, fadeOutBeforeSwap]);

  return (
    <p
      role="status"
      aria-live="polite"
      data-testid={testId}
      className={`min-h-[1.6em] transition-opacity duration-200 ${
        isFadingOut ? 'opacity-0' : 'opacity-100'
      } ${className}`}
    >
      <span>{renderedText}</span>
      {showCursor && !reducedMotion && (isTyping || renderedText.length > 0) && (
        <span
          aria-hidden="true"
          className={`inline-block w-[2px] h-[0.95em] align-[-0.12em] ml-1 rounded-full ${
            isTyping ? 'opacity-90' : 'animate-pulse opacity-65'
          }`}
          style={{
            backgroundColor: 'rgb(var(--vybe-accent-text-rgb, 241, 245, 249))',
          }}
        />
      )}
    </p>
  );
}
