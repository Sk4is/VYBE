import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { translate } from '../i18n/translations';
import { AppLanguage } from '../types/music';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  sectionName?: string;
  compact?: boolean;
  fallback?: React.ReactNode;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(
      `[VYBE ErrorBoundary${this.props.sectionName ? `: ${this.props.sectionName}` : ''}]`,
      error,
      info?.componentStack
    );
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: null });
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: null });
  };

  private getLang(): AppLanguage {
    if (
      typeof document !== 'undefined' &&
      document.documentElement.lang?.toLowerCase().startsWith('es')
    ) {
      return 'es';
    }
    return 'en';
  }

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    const lang = this.getLang();
    const title = translate(lang, 'error.boundaryTitle');
    const body = translate(lang, 'error.boundaryBody');
    const retryLabel = translate(lang, 'error.boundaryRetry');

    if (this.props.compact) {
      return (
        <div
          role="alert"
          className="w-full h-full min-h-[56px] rounded-2xl vybe-glass-subtle border border-amber-400/25 px-3 py-2 flex items-center justify-between gap-2 text-xs text-zinc-200 pointer-events-auto"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="truncate">
              {this.props.sectionName
                ? `${this.props.sectionName} · ${title}`
                : title}
            </span>
          </div>
          <button
            type="button"
            onClick={this.handleReset}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-medium shrink-0 transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{retryLabel}</span>
          </button>
        </div>
      );
    }

    return (
      <div
        role="alert"
        className="w-full max-w-md mx-auto my-auto rounded-3xl vybe-glass-floating border border-amber-400/25 p-5 flex flex-col items-center text-center gap-3 pointer-events-auto"
      >
        <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
          <AlertTriangle className="w-5 h-5 text-amber-300" />
        </div>
        <div>
          <h2 className="font-display text-sm font-semibold text-white">
            {this.props.sectionName
              ? `${this.props.sectionName} · ${title}`
              : title}
          </h2>
          <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
            {this.state.errorMessage || body}
          </p>
        </div>
        <button
          type="button"
          onClick={this.handleReset}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{retryLabel}</span>
        </button>
      </div>
    );
  }
}
