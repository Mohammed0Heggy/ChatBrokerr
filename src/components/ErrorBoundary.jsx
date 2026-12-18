import { Component } from "react";

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    // Kept for the console only: the user gets a readable screen, not a white page.
    console.error("Page crashed:", error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="container my-5 text-center">
          <h5 className="text-main mb-2">حصل خطأ في الصفحة دي</h5>
          <p className="text-sec fw-semibold mb-4">
            جرّب تحديث الصفحة، ولو المشكلة فضلت ارجع للرئيسية.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="border-0 rounded-2 py-2 px-4 fw-semibold text-white ms-2"
            style={{ backgroundColor: "var(--secondary-color)" }}
          >
            تحديث
          </button>
          <button
            type="button"
            onClick={() => {
              window.location.href = "/";
            }}
            className="border-0 rounded-2 py-2 px-4 fw-semibold text-main ms-2"
            style={{ backgroundColor: "#eee" }}
          >
            الرئيسية
          </button>
        </main>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
