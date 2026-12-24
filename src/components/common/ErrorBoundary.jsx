import React, { Component } from "react";
import { exportAllDataAsJSON } from "../../utils/storage";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
    };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Critical Application Crash caught by ErrorBoundary:", error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleSafeReset = () => {
    if (
      window.confirm(
        "Clear browser local application cache and reload? Your backup was downloaded automatically if you clicked the backup button."
      )
    ) {
      localStorage.clear();
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-screen animate-fade">
          <div className="error-boundary-card">
            <h1 className="error-boundary-title">Something went wrong</h1>
            <p className="error-boundary-desc">
              The app hit an unexpected error. Your shop records on this device and in the cloud are safe. Reloading usually fixes it.
            </p>

            <div className="error-boundary-actions">
              <button
                type="button"
                className="ui-btn ui-btn--primary ui-btn--block"
                onClick={this.handleReload}
              >
                Reload the app
              </button>

              <button
                type="button"
                className="ui-btn ui-btn--secondary ui-btn--block"
                onClick={() => exportAllDataAsJSON()}
              >
                Download a backup first
              </button>
            </div>

            <div className="error-boundary-details">
              <details>
                <summary>
                  <span>Technical details</span>
                </summary>
                <pre className="error-stack-trace">
                  {this.state.error?.toString()}
                  {"\n\nComponent Stack:\n"}
                  {this.state.errorInfo?.componentStack}
                </pre>
                <button
                  type="button"
                  className="btn-copy-error"
                  style={{
                    marginTop: "8px",
                    padding: "6px 12px",
                    fontSize: "0.78rem",
                    background: "#f1f5f9",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    cursor: "pointer",
                  }}
                  onClick={() => {
                    const text = `${this.state.error?.toString()}\n\n${this.state.errorInfo?.componentStack}`;
                    navigator.clipboard?.writeText(text);
                    alert("Error diagnostics copied to clipboard!");
                  }}
                >
                  Copy Error to Clipboard
                </button>
              </details>
            </div>

            <button
              type="button"
              className="btn-safe-reset-link"
              onClick={this.handleSafeReset}
            >
              Clear this device and start fresh
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
