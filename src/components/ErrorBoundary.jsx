import { Component } from "react";

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error("UNDUX AI console error", error);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="fatal">
          <h1 className="fatal-title">The console hit an error.</h1>
          <p className="fatal-text">
            Something in this page stopped rendering. Reload to start again with a fresh panel; your saved runs
            stay in this browser.
          </p>
          <button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
