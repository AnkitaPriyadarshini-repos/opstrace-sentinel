'use client';

import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Prevents malformed logs or unexpected client render failures from crashing
 * the entire OpsTrace dashboard shell.
 */
export class DashboardErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error while parsing incident state.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('OpsTrace Dashboard ErrorBoundary caught:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen items-center justify-center bg-[#09090B] p-6 text-zinc-100">
          <div className="w-full max-w-md rounded-md border border-zinc-800 bg-[#0F0F12] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-400">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <h2 className="font-sans text-sm font-semibold text-zinc-100">
                OpsTrace Render Safeguard Triggered
              </h2>
            </div>
            <p className="font-sans text-xs leading-relaxed text-zinc-400">
              An unexpected error occurred while displaying workspace telemetry or logs. Your stored
              session data remains safe.
            </p>
            {this.state.message && (
              <pre className="overflow-x-auto rounded border border-zinc-800 bg-[#09090B] p-2.5 font-mono text-[11px] text-rose-300">
                {this.state.message}
              </pre>
            )}
            <button
              type="button"
              onClick={this.handleReset}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-zinc-700 bg-[#18181B] px-3 py-1.5 font-mono text-[11px] font-medium text-zinc-100 transition-colors hover:border-zinc-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Recover Workspace</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
