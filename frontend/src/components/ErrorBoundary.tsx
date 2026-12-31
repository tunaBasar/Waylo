'use client';

import { Component, ReactNode } from 'react';
import { useT } from '@/lib/i18n-context';

/** The texts of the fallback, in a function component so they can use the translation helper. */
function Txt({ text }: { text: string }) {
  const { t } = useT();
  return <>{t(text)}</>;
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error) {
    // the raw JavaScript text is for the console only, the customer reads the friendly sentence
    console.error(error);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;

      return (
        <div className="flex flex-col items-center justify-center py-16 px-4">
          <div className="w-16 h-16 bg-error-container rounded-full flex items-center justify-center mb-4">
            <span aria-hidden="true" className="material-symbols-outlined text-error text-3xl">warning</span>
          </div>
          <h2 className="text-xl font-semibold text-on-surface mb-2"><Txt text="Bir Hata Oluştu" /></h2>
          <p className="text-sm text-on-surface-variant mb-6 text-center max-w-md">
            <Txt text="Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin." />
          </p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="inline-flex min-h-11 items-center gap-2 px-4 py-2.5 bg-primary text-on-primary rounded-xl text-sm font-medium shadow-md hover:shadow-lg active:scale-[0.98] transition-all"
          >
            <span aria-hidden="true" className="material-symbols-outlined text-[16px]">refresh</span> <Txt text="Tekrar Dene" />
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}