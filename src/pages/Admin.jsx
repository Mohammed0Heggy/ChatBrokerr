import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faFlag,
  faTrashCan,
  faCheck,
  faBan,
} from "@fortawesome/free-solid-svg-icons";
import Spinner from "../UI/Spinner";
import { backend } from "../App";

const Admin = () => {
  const authedUser = useSelector((state) => state.auth.user);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    const res = await fetch(`${backend}/admin/reports`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "مش قادر أجيب البلاغات");
    setReports(data.data || []);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!authedUser) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError("");
      try {
        await load();
      } catch (err) {
        if (alive) setError(err.message || "حصل خطأ");
      }
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [authedUser, load]);

  const close = async (id) => {
    setBusy(id);
    await fetch(`${backend}/admin/reports/${id}/close`, { method: "POST" }).catch(
      () => {}
    );
    setReports((prev) =>
      prev.map((item) => (item.id === id ? { ...item, status: "closed" } : item))
    );
    setBusy(null);
  };

  const removeProduct = async (id, reportId) => {
    setBusy(reportId);
    await fetch(`${backend}/admin/products/${id}`, { method: "DELETE" }).catch(
      () => {}
    );
    setReports((prev) =>
      prev.map((item) =>
        item.id === reportId
          ? { ...item, status: "closed", product: null }
          : item
      )
    );
    setBusy(null);
  };

  const toggleBlock = async (owner, reportId) => {
    if (!owner) return;
    setBusy(reportId);
    const action = owner.isBlocked ? "unblock" : "block";
    await fetch(`${backend}/admin/users/${owner.id}/${action}`, {
      method: "POST",
    }).catch(() => {});
    setReports((prev) =>
      prev.map((item) =>
        item.product && item.product.owner && item.product.owner.id === owner.id
          ? {
              ...item,
              product: {
                ...item.product,
                owner: { ...item.product.owner, isBlocked: !owner.isBlocked },
              },
            }
          : item
      )
    );
    setBusy(null);
  };

  if (!authedUser) {
    return (
      <main className="container my-5 text-center">
        <p className="fw-semibold">سجّل الدخول الأول.</p>
        <Link to="/?auth=login" className="text-main fw-semibold">
          تسجيل الدخول
        </Link>
      </main>
    );
  }

  return (
    <main className="container my-4">
      <h4 className="text-main mb-4">لوحة الإدارة — البلاغات</h4>

      {loading ? (
        <Spinner side={40} color="var(--secondary-color)" className="mx-auto" />
      ) : error ? (
        <p className="text-danger fw-semibold text-center">{error}</p>
      ) : reports.length === 0 ? (
        <p className="text-sec fw-semibold text-center my-5">
          مفيش بلاغات — كله تمام.
        </p>
      ) : (
        <div className="d-flex flex-column gap-3">
          {reports.map((report) => (
            <div
              key={report.id}
              className="p-3 rounded-3"
              style={{
                border: "1px solid #EADFD2",
                backgroundColor: report.status === "open" ? "#fff" : "#f7f7f7",
                opacity: report.status === "open" ? 1 : 0.7,
              }}
            >
              <div className="d-flex gap-3 align-items-start flex-wrap">
                {report.product && (
                  <Link to={`/product/${report.product.id}`}>
                    <img
                      src={report.product.image}
                      alt=""
                      style={{
                        width: "64px",
                        height: "64px",
                        objectFit: "cover",
                        borderRadius: "10px",
                      }}
                    />
                  </Link>
                )}
                <div className="flex-grow-1" style={{ minWidth: "200px" }}>
                  <p className="fw-bold text-main mb-1">
                    <FontAwesomeIcon icon={faFlag} className="ms-1" />
                    {report.reason}
                  </p>
                  {report.product ? (
                    <Link
                      to={`/admin/product/${report.product.id}`}
                      className="text-decoration-none fw-semibold"
                      style={{ fontSize: "0.9rem" }}
                    >
                      {report.product.title}
                    </Link>
                  ) : (
                    <p className="text-sec fw-semibold mb-0" style={{ fontSize: "0.9rem" }}>
                      الإعلان اتشال
                    </p>
                  )}
                  {report.details && (
                    <p
                      className="mb-1 mt-1"
                      style={{ fontSize: "0.85rem", color: "var(--address-color)" }}
                    >
                      {report.details}
                    </p>
                  )}
                  <p
                    className="mb-0"
                    style={{ fontSize: "0.75rem", color: "var(--address-color)" }}
                  >
                    {report.product && report.product.owner && (
                      <span>
                        صاحب الإعلان: {report.product.owner.name}
                        {report.product.owner.isBlocked ? " (محظور)" : ""} —{" "}
                      </span>
                    )}
                    من {report.reporter ? report.reporter.name : "مستخدم"} —{" "}
                    {new Date(report.at).toLocaleString("ar-EG")}
                  </p>
                </div>
                <div className="d-flex gap-2 flex-wrap">
                  {report.status === "open" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => close(report.id)}
                        disabled={busy === report.id}
                        className="border-0 rounded-2 py-2 px-3 fw-semibold text-white"
                        style={{ backgroundColor: "var(--main-color)" }}
                      >
                        <FontAwesomeIcon icon={faCheck} className="ms-1" />
                        اقفل البلاغ
                      </button>
                      {report.product && (
                        <button
                          type="button"
                          onClick={() => removeProduct(report.product.id, report.id)}
                          disabled={busy === report.id}
                          className="border-0 rounded-2 py-2 px-3 fw-semibold text-white"
                          style={{ backgroundColor: "#d00" }}
                        >
                          <FontAwesomeIcon icon={faTrashCan} className="ms-1" />
                          احذف الإعلان
                        </button>
                      )}
                      {report.product && report.product.owner && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleBlock(report.product.owner, report.id)
                          }
                          disabled={busy === report.id}
                          className="border-0 rounded-2 py-2 px-3 fw-semibold"
                          style={{
                            backgroundColor: report.product.owner.isBlocked
                              ? "#eee"
                              : "#4a2c2a",
                            color: report.product.owner.isBlocked
                              ? "#333"
                              : "#fff",
                          }}
                        >
                          <FontAwesomeIcon icon={faBan} className="ms-1" />
                          {report.product.owner.isBlocked
                            ? "شيل الحظر"
                            : "حظر المستخدم"}
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="fw-semibold text-sec">مقفول</span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
};

export default Admin;
