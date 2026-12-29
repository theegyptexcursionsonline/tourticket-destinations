'use client';

import { useTranslations } from 'next-intl';
import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Client-side error boundary that catches React rendering errors
 * and reports them to /api/client-errors for server-side logging.
 *
 * Wrap any subtree that might fail during hydration or rendering:
 *   <ClientErrorBoundary>
 *     <SomeClientComponent />
 *   </ClientErrorBoundary>
 */
/** The error itself goes to our log; a guest gets words in their own language and a way on. */
function PartNotLoaded({ onAgain }: { onAgain: () => void }) {
  const g = useTranslations('guest');
  return (
    <div role="alert" className="p-6 bg-red-50 border border-red-200 rounded-lg m-4">
      <p className="text-red-800 mb-4">{g('pageFailedText')}</p>
      <button type="button" onClick={onAgain} className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm hover:bg-red-700">
        {g('tryAgain')}
      </button>
    </div>
  );
}

export default class ClientErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    const payload = {
      message: error.message,
      stack: error.stack?.slice(0, 2000),
      componentStack: errorInfo.componentStack?.slice(0, 2000),
      url: typeof window !== 'undefined' ? window.location.href : '',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      timestamp: new Date().toISOString(),
    };

    // Log to console for browser DevTools
    console.error('[ClientErrorBoundary]', payload);

    // Report to server
    try {
      fetch('/api/client-errors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {
        // Silently fail — don't crash the error boundary
      });
    } catch {
      // Ignore fetch errors
    }
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <PartNotLoaded onAgain={() => this.setState({ hasError: false, error: null })} />
      );
    }

    return this.props.children;
  }
}
