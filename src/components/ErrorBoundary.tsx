import React from 'react';

interface Props { children: React.ReactNode; fallback?: React.ReactNode }
interface State { hasError: boolean; error?: Error }

/** Catch render errors inside a tab / panel so one broken query doesn't
 *  whiteout the whole page. Keep it simple — no telemetry, no reset UI. */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { hasError: false };
  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('[ErrorBoundary]', error, info.componentStack);
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? (
        <div className="text-center py-12 space-y-2">
          <p className="text-4xl">⚠️</p>
          <p className="text-sm font-bold">Something went wrong here</p>
          <p className="text-xs text-muted-foreground">Try reloading the page.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
