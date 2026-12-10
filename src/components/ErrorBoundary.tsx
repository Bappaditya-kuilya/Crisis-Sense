import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected operational interface error occurred.",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F6F9] dark:bg-[#0B111A] p-6">
          <div className="max-w-md w-full rounded-2xl bg-white dark:bg-[#131B26] border border-slate-200 dark:border-slate-800 p-6 shadow-xs">
            <div className="flex items-center gap-2.5 text-[#E54D3D] font-display font-bold text-base">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>CrisisSense Interface Recovery</span>
            </div>
            <p className="mt-2.5 text-[13.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
              A component encountered an unexpected runtime error. Your triage queue and backend
              records remain safe.
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: "" })}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#121720] dark:bg-slate-100 text-white dark:text-slate-900 px-4 py-2 text-[13px] font-semibold"
            >
              <RotateCcw className="w-4 h-4" />
              Recover View
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
