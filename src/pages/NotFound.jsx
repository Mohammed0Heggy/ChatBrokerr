import { Link } from "react-router-dom";

const NotFound = () => (
  <main className="container my-5 text-center">
    <p className="fw-bold mb-1" style={{ fontSize: "4rem", color: "var(--main-color)" }}>
      404
    </p>
    <h5 className="text-main mb-2">الصفحة دي مش موجودة</h5>
    <p className="text-sec fw-semibold mb-4">
      يمكن اللينك قديم أو الإعلان اتشال.
    </p>
    <Link
      to="/"
      className="d-inline-block text-decoration-none rounded-2 py-2 px-4 fw-semibold text-white"
      style={{ backgroundColor: "var(--secondary-color)" }}
    >
      رجوع للرئيسية
    </Link>
  </main>
);

export default NotFound;
