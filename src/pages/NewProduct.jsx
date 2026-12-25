import React, { memo, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import classes from "./NewProduct.module.css";
import ProductPreview from "../components/Product/ProductPreview";
import { useDispatch, useSelector } from "react-redux";
import Skeleton from "../components/Skeleton/Skeleton";
import { fetchCategories } from "../store/categories-slice";
import { backend } from "../App";
import Spinner from "../UI/Spinner";
import { validateImages } from "../utils/general";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faCircleExclamation, faCheck } from "@fortawesome/free-solid-svg-icons";
import { DEALS } from "../components/Home/Badge";
import { useI18n } from "../i18n";
import { GOVS } from "../utils/govs";

const units = ["hour", "day", "week", "month", "year"];
const govs = GOVS;
// const text =
//   "She works the night by the water she is gonna astry so far away from my father's daughter. She just wants a life for her baby all on her own no one will come she's gonna save him. She tells him ooh love no one's ever gonna hurt you love I'm gonna give you all of my love nobody matters like you. She tell him your life ain't going be nothing like my life you're gonna grow and have a good life I'm gonna do what I've got to do. so rockabye baby rockabye I'm gonna rock you rockabye baby don't you cry somebody's got you. Now she gotta six-year old trying to keep him warm trying to keep out the cold. When he looks in her eyes he don't know he's safe when she says: she tells him ooh love. nobody's gonna hurt you love I'm gonna give you all of my love nobody matters like you. She tells him your life ain't going be nothing like my life you're gonna grow and have a good life I'm gonna do what I've got to do. so rockabye baby rockabye I'm gonna rock you.";

const NewProduct = () => {
  const { t, tc, lang } = useI18n();
  const {
    categories,
    loading: catsLoading,
    error,
  } = useSelector((state) => state.categories);
  const dispatch = useDispatch();
  const token = useSelector((state) => state.auth.token);
  const authedUser = useSelector((state) => state.auth.user);
  const navigate = useNavigate();

  // The same form does both jobs: /new-product creates a listing, and
  // /product/:productId/edit (the تعديل button on منتجاتي) fills it with the
  // listing as it stands and writes the change over it instead of adding a
  // second one.
  const { productId } = useParams();
  const isEdit = Boolean(productId);
  const [loadingProduct, setLoadingProduct] = useState(isEdit);
  const [loadError, setLoadError] = useState("");
  const [notOwner, setNotOwner] = useState(false);
  const [currentImages, setCurrentImages] = useState([]);
  // The prefill effect reads the translator through a ref so switching the
  // language does not throw away what the person has typed.
  const tRef = useRef(t);
  tRef.current = t;

  const [category, setCategory] = useState(null);
  // A product can be offered more than one way at once: for sale and for rent,
  // for sale and for swap, or all three. Kept in the order buy, rent, swap.
  const [deals, setDeals] = useState(["rent"]);
  const isRent = deals.includes("rent");
  const toggleDeal = (value) => {
    setDeals((current) => {
      if (current.includes(value)) {
        // One way of offering it has to stay selected.
        return current.length === 1
          ? current
          : current.filter((item) => item !== value);
      }
      return DEALS.filter((item) => item === value || current.includes(item));
    });
  };
  const [title, setTitle] = useState({ value: "", valid: true });
  const [duration, setDuration] = useState({ value: "1", valid: true });
  const [timeUnit, setTimeUnit] = useState(units[0]);
  const [price, setPrice] = useState({ value: "", valid: true });
  const [discount, setDiscount] = useState("");
  const [gov, setGov] = useState(govs[0]);
  // New or used. The search filters read this, so it is asked for on every
  // listing; «مستعمل» is the default because that is most of what is sold here.
  const [condition, setCondition] = useState("used");

  // Three steps, so a long form says where you are and what is left.
  const STEPS = [
    { key: "details", label: "التفاصيل", anchor: "title" },
    { key: "price", label: "السعر والعرض", anchor: "price" },
    { key: "terms", label: "الشروط والصور", anchor: "constraints" },
  ];
  const [step, setStep] = useState("details");
  const goToStep = (item) => {
    setStep(item.key);
    const node = document.getElementById(item.anchor);
    if (node && node.scrollIntoView) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // A draft in this browser. Photos cannot be kept - they are files, not text -
  // so the words survive and the pictures have to be picked again; the line
  // under the form says so.
  const draftKey = isEdit ? `chatBrokerDraft:edit:${productId}` : "chatBrokerDraft:new";
  const [draftRestored, setDraftRestored] = useState(false);
  const draftLoaded = useRef(false);
  const [description, setDescription] = useState({ value: "", valid: true });
  const [constraints, setConstraints] = useState({ value: "", valid: true });
  const [images, setImages] = useState({ value: [], invalid: "" });

  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState("");
  // The 3-listing cap answers with a code, so the form can offer the fix
  // instead of only saying no (supabase/admin-verification-notifications-20261220.sql).
  const [verifyNeeded, setVerifyNeeded] = useState(false);
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    if (!categories && !catsLoading && !error) dispatch(fetchCategories());
  }, [categories, catsLoading, error, dispatch]);

  useEffect(() => {
    if (!categories || !categories.length) return;
    // A listing being edited keeps its own category; it is only re-resolved to
    // the store's object so the select shows the right option.
    setCategory((prev) => {
      if (prev && prev.id) {
        return (
          categories.find((cat) => String(cat.id) === String(prev.id)) || prev
        );
      }
      return categories[0];
    });
  }, [categories]);

  // Editing: read the listing and fill the form with it.
  useEffect(() => {
    if (!isEdit) return undefined;
    let alive = true;
    setLoadingProduct(true);
    setLoadError("");
    setNotOwner(false);
    (async () => {
      try {
        const res = await fetch(`${backend}/products/${productId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        const product = data && (data.data || data);
        if (!res.ok || !product || product.id == null) throw new Error();
        if (!alive) return;
        // Only the owner edits: anyone else is sent away before the form is
        // ever filled in.
        if (
          authedUser &&
          product.user_id != null &&
          String(product.user_id) !== String(authedUser.id)
        ) {
          setNotOwner(true);
          setLoadingProduct(false);
          return;
        }
        setTitle({ value: product.title || "", valid: true });
        setDescription({
          value: product.description || product.desc || "",
          valid: true,
        });
        setConstraints({ value: product.conditions || "", valid: true });
        setCondition(product.condition === "new" ? "new" : "used");
        setPrice({
          value: product.amount != null ? String(product.amount) : "",
          valid: true,
        });
        setDiscount(
          product.discount != null && product.discount !== ""
            ? String(product.discount)
            : ""
        );
        setGov(product.city || govs[0]);
        // The listing's own ways of being offered; only a row that carries
        // none falls back to the form's default.
        const listedDeals = String(product.deal || "")
          .split(",")
          .map((item) => item.trim().toLowerCase())
          .filter((item) => ["buy", "rent", "swap"].includes(item));
        setDeals(
          Array.isArray(product.deals) && product.deals.length
            ? product.deals
            : listedDeals.length
            ? listedDeals
            : ["rent"]
        );
        setDuration({
          value: product.duration != null ? String(product.duration) : "1",
          valid: true,
        });
        setTimeUnit(
          units.includes(product.enum_durations)
            ? product.enum_durations
            : units[0]
        );
        if (product.category && product.category.id)
          setCategory({
            id: product.category.id,
            title: product.category.title,
          });
        setCurrentImages(
          (product.images || [])
            .map((image) => image.image || image.src)
            .filter(Boolean)
        );
      } catch (err) {
        if (alive) setLoadError(tRef.current("مش قادر أحمّل الإعلان ده، جرّب تاني."));
      }
      if (alive) setLoadingProduct(false);
    })();
    return () => {
      alive = false;
    };
  }, [isEdit, productId, token, authedUser]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setFormError("");
    setSaved(null);
    if (!category || !category.id) {
      setFormError(t("اختار نوع المنتج الأول."));
      return;
    }
    const areImagesInvalid =
      isEdit && !images.value.length ? null : validateImages(images.value, t);
    setImages((prev) => ({ ...prev, invalid: areImagesInvalid }));

    if (!title.value.trim()) setTitle((prev) => ({ ...prev, valid: false }));
    if (!description.value.trim())
      setDescription((prev) => ({ ...prev, valid: false }));
    if (!constraints.value.trim())
      setConstraints((prev) => ({ ...prev, valid: false }));

    if (!price.value.trim()) setPrice((prev) => ({ ...prev, valid: false }));
    if (isRent && !duration.value.trim())
      setDuration((prev) => ({ ...prev, valid: false }));
    if (
      !areImagesInvalid &&
      title.value.trim() &&
      description.value.trim() &&
      constraints.value.trim() &&
      price.value.trim() &&
      (!isRent || duration.value.trim())
    ) {
      const formData = new FormData();
      formData.append("title", title.value);
      formData.append("desc", description.value);
      formData.append("conditions", constraints.value);
      formData.append("condition", condition);
      formData.append("category_id", category.id);
      formData.append("available", 1); // Static
      formData.append("location", "123"); // Static
      formData.append("city", gov); // المحافظة المختارة
      images.value.forEach((img) => {
        formData.append(`images[]`, img.file, img.file.name);
      });
      formData.append("model", "product"); // Static
      formData.append("amount", price.value);
      formData.append("duration", isRent ? duration.value : "0");
      formData.append("city_id", 1); // Static
      formData.append("enum_durations", isRent ? timeUnit : "");
      formData.append("deal", deals.join(","));
      formData.append("discount", discount);
      try {
        setLoading(true);
        const res = await fetch(
          isEdit
            ? `${backend}/products/${productId}/update`
            : `${backend}/products/store`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
            body: formData,
          }
        );
        if (!res.ok) {
          const problem = await res.json().catch(() => ({}));
          const failure = new Error(
            problem.message || t("المنتج ماتسجلش، جرّب تاني.")
          );
          failure.code = problem.code || null;
          throw failure;
        }
        const data = await res.json();
        if (isEdit) {
          // Back to منتجاتي, which reads the profile again, so the change is
          // already there.
          setLoading(false);
          navigate("/profile/products");
          return;
        }
        try {
          window.localStorage.removeItem(draftKey);
        } catch (err) {
          // nothing to clear
        }
        setSaved({
          id: data?.saved?.id,
          category: category.title,
          city: data?.saved?.city || gov,
          deal: data?.saved?.deal || deals.join(","),
        });
      } catch (err) {
        setFormError(err.message || t("المنتج ماتسجلش، جرّب تاني."));
        setVerifyNeeded(err.code === "verification_required");
      }
      setLoading(false);
    }
  };
  // The governorate list is fixed, but an older listing may carry a city that
  // is not in it: it is kept as an option instead of being silently replaced.
  const govOptions = govs.includes(gov) ? govs : [gov, ...govs];

  // Bring back what was typed if this tab was lost.
  useEffect(() => {
    if (isEdit || draftLoaded.current) return;
    draftLoaded.current = true;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (draft.title) setTitle({ value: draft.title, valid: true });
      if (draft.description) setDescription({ value: draft.description, valid: true });
      if (draft.constraints) setConstraints({ value: draft.constraints, valid: true });
      if (draft.price) setPrice({ value: draft.price, valid: true });
      if (draft.discount) setDiscount(draft.discount);
      if (draft.gov && govs.includes(draft.gov)) setGov(draft.gov);
      if (Array.isArray(draft.deals) && draft.deals.length) setDeals(draft.deals);
      if (draft.condition === "new" || draft.condition === "used") setCondition(draft.condition);
      if (draft.duration) setDuration({ value: draft.duration, valid: true });
      if (draft.timeUnit && units.includes(draft.timeUnit)) setTimeUnit(draft.timeUnit);
      if (draft.category && draft.category.id) setCategory(draft.category);
      setDraftRestored(true);
    } catch (err) {
      // A corrupt draft is worth less than a working form.
    }
  }, [draftKey, isEdit]);

  // Keep one in this browser while the person types. Words only: the pictures
  // are files and cannot be stored here, and the line under the form says so.
  useEffect(() => {
    if (isEdit) return undefined;
    const timer = setTimeout(() => {
      try {
        const empty =
          !title.value &&
          !description.value &&
          !price.value &&
          !constraints.value &&
          !category;
        if (empty) {
          window.localStorage.removeItem(draftKey);
          return;
        }
        window.localStorage.setItem(
          draftKey,
          JSON.stringify({
            title: title.value,
            description: description.value,
            constraints: constraints.value,
            price: price.value,
            discount,
            gov,
            deals,
            condition,
            duration: duration.value,
            timeUnit,
            category,
          })
        );
      } catch (err) {
        // Private mode: no draft, and nothing else breaks.
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [
    isEdit,
    draftKey,
    title.value,
    description.value,
    constraints.value,
    price.value,
    discount,
    gov,
    deals,
    condition,
    duration.value,
    timeUnit,
    category,
  ]);

  if (isEdit && loadingProduct) {
    return (
      <main className="container my-5">
        <Spinner
          side={50}
          stroke={4}
          color="var(--secondary-color)"
          className="mx-auto my-4"
        />
      </main>
    );
  }

  if (isEdit && notOwner) {
    return (
      <main className="container my-5">
        <p className="text-center fw-semibold text-danger">
          {t("الإعلان ده مش بتاعك، مش هتقدر تعدّله.")}
        </p>
        <Link
          to="/"
          className="d-block text-center text-sec fw-semibold text-decoration-none"
        >
          {t("رجوع للرئيسية")}
        </Link>
      </main>
    );
  }

  if (isEdit && loadError) {
    return (
      <main className="container my-5">
        <p className="text-center fw-semibold text-danger">{loadError}</p>
        <Link
          to="/profile/products"
          className="d-block text-center text-sec fw-semibold text-decoration-none"
        >
          {t("رجوع لمنتجاتي")}
        </Link>
      </main>
    );
  }

  return (
    <main>
      <h4 className="text-main container mt-4">
        {isEdit ? t("تعديل المنتج") : t("إضافة منتج")}
      </h4>
      <div className="container d-flex gap-5 my-4 flex-wrap flex-lg-nowrap">
        <ProductPreview
          setImages={setImages}
          images={images.value}
          invalid={images.invalid}
        />
        <form className="flex-grow-1" onSubmit={handleSubmit}>
          {/* Where you are in the form, and a way to jump. */}
          <div
            className="d-flex gap-2 my-3 p-2 rounded-3 flex-wrap"
            style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
          >
            {STEPS.map((item, index) => (
              <button
                key={item.key}
                type="button"
                onClick={() => goToStep(item)}
                className="btn btn-sm border-0 rounded-pill px-3 fw-semibold"
                style={
                  step === item.key
                    ? { backgroundColor: "var(--secondary-color)", color: "var(--ink-on-inverse)" }
                    : { backgroundColor: "var(--surface-2)", color: "var(--brand-ink)" }
                }
              >
                {index + 1}. {t(item.label)}
              </button>
            ))}
          </div>
          {draftRestored && (
            <div
              className="d-flex align-items-center gap-2 rounded-3 p-2 mb-2"
              style={{ backgroundColor: "var(--success-bg)", border: "1px solid var(--line)" }}
            >
              <span style={{ fontSize: "0.82rem", color: "var(--success)" }}>
                {t("رجّعنا اللي كتبته آخر مرة. الصور مش بتتحفظ، اختارها تاني.")}
              </span>
              <button
                type="button"
                onClick={() => {
                  try {
                    window.localStorage.removeItem(draftKey);
                  } catch (err) {
                    // nothing to clear
                  }
                  setDraftRestored(false);
                }}
                className="btn btn-sm border-0 bg-transparent fw-semibold me-auto"
                style={{ color: "var(--danger)", fontSize: "0.8rem" }}
              >
                {t("امسح المسودة")}
              </button>
            </div>
          )}
          {isEdit && !!currentImages.length && (
            <div
              className="my-4 p-2 rounded-2"
              style={{ backgroundColor: "var(--gold-wash)" }}
            >
              <p className="fw-semibold mb-2" style={{ fontSize: "0.9rem" }}>
                {t("الصور الحالية")}
              </p>
              <div className="d-flex gap-2 overflow-auto scrollbar-none">
                {currentImages.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt=""
                    className="rounded-2 border"
                    style={{ width: 64, height: 64, objectFit: "cover" }}
                  />
                ))}
              </div>
              <p
                className="text-sec fw-semibold mt-2 mb-0"
                style={{ fontSize: "0.8rem" }}
              >
                {t(
                  "لو ضفت صور جديدة من خانة الصور، هتستبدل دي كلها. سيبها فاضية لو مش عايز تغيّرها."
                )}
              </p>
            </div>
          )}
          {error ? (
            <p
              style={{ fontSize: "0.9rem" }}
              className="text-center text-danger fw-semibold"
            >
              {t(error)}
              {lang === "ar" ? "،" : ","}{" "}
              <button
                className="border-0 bg-transparent text-sec fw-semibold"
                type="button"
                onClick={() => dispatch(fetchCategories())}
              >
                {t("حاول مرة أخرى")}
              </button>
            </p>
          ) : catsLoading ? (
            <Skeleton className="my-3" style={{ height: "1.3rem" }} />
          ) : (
            categories && (
              <div className="my-4">
                <label htmlFor="category" className="mb-2">
                  {t("نوع المنتج")}
                </label>
                <select
                  id="category"
                  className={`d-block p-2 rounded-2 outline-none border transition-main w-100 ${classes.input}`}
                  onChange={(e) => setCategory(JSON.parse(e.target.value))}
                  value={JSON.stringify(category)}
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={JSON.stringify(cat)}>
                      {tc(cat.title)}
                    </option>
                  ))}
                </select>
              </div>
            )
          )}
          <div className="my-4">
            <label htmlFor="title" className="mb-2">
              {t("اسم المنتج")}
            </label>
            <input
              type="text"
              id="title"
              onChange={(e) => setTitle({ value: e.target.value, valid: true })}
              value={title.value}
              placeholder={t("اكتب هنا..")}
              className={`d-block p-2 rounded-2 outline-none border ${
                title.valid ? "" : "invalid"
              } transition-main w-100 ${classes.input}`}
            />
            {!title.valid && (
              <p
                style={{ fontSize: "0.9rem" }}
                className="d-flex gap-1 align-items-center mt-1 mb-0 fw-semibold text-danger"
              >
                <FontAwesomeIcon icon={faCircleExclamation} />
                <span className="d-block">{t("برجاء أدخل اسم المنتج.")}</span>
              </p>
            )}
          </div>
          <div className="my-4">
            <label htmlFor="deal" className="mb-2">
              {t("نوع العرض")}
            </label>
            <div
              className="d-flex gap-2"
              role="group"
              aria-label={t("نوع العرض")}
            >
              {[
                { value: "buy", label: "بيع" },
                { value: "rent", label: "إيجار" },
                { value: "swap", label: "استبدال" },
              ].map((option) => {
                const active = deals.includes(option.value);
                return (
                  <button
                    type="button"
                    key={option.value}
                    aria-pressed={active}
                    onClick={() => toggleDeal(option.value)}
                    className="flex-grow-1 p-2 rounded-2 border transition-main fw-semibold d-flex align-items-center justify-content-center gap-1"
                    style={{
                      backgroundColor: active ? "var(--main-color)" : "var(--gold-wash)",
                      color: active ? "var(--ink-on-inverse)" : "var(--brand-ink)",
                      borderColor: active ? "var(--main-color)" : "#F0D8BE",
                    }}
                  >
                    {active && <FontAwesomeIcon icon={faCheck} />}
                    {t(option.label)}
                  </button>
                );
              })}
            </div>
            <p
              style={{ fontSize: "0.85rem" }}
              className="text-sec fw-semibold mt-2 mb-0"
            >
              {t("تقدر تختار أكتر من نوع، مثلاً بيع وإيجار مع بعض.")}
            </p>
          </div>
          <div className="my-4">
            <label htmlFor="condition" className="mb-2">
              {t("حالة المنتج")}
            </label>
            <div className="d-flex gap-2">
              {[
                { value: "used", label: "مستعمل" },
                { value: "new", label: "جديد" },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setCondition(option.value)}
                  aria-pressed={condition === option.value}
                  className="border rounded-3 px-3 py-2 fw-semibold transition-main"
                  style={
                    condition === option.value
                      ? {
                          backgroundColor: "var(--secondary-color)",
                          color: "var(--ink-on-inverse)",
                          borderColor: "var(--secondary-color)",
                        }
                      : {
                          backgroundColor: "var(--surface-2)",
                          color: "var(--brand-ink)",
                          borderColor: "var(--line-soft)",
                        }
                  }
                >
                  {t(option.label)}
                </button>
              ))}
            </div>
          </div>
          {isRent && (
          <div className="my-4">
            <label htmlFor="duration" className="mb-2">
              {t("مدة الحجز")}
            </label>
            <div className="d-flex gap-2">
              <input
                type="number"
                id="duration"
                onChange={(e) =>
                  setDuration({ value: e.target.value, valid: true })
                }
                value={duration.value}
                placeholder={t("اكتب هنا..")}
                className={`d-block p-2 w-50 ${
                  duration.valid ? "" : "invalid"
                } rounded-2 outline-none border transition-main ${
                  classes.input
                }`}
              />
              <select
                id="unit"
                className={`d-block flex-grow-1 p-2 rounded-2 outline-none border transition-main ${classes.input}`}
                onChange={(e) => setTimeUnit(e.target.value)}
                value={timeUnit}
              >
                {units.map((u, i) => (
                  <option key={i} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
            {!duration.valid && (
              <p
                style={{ fontSize: "0.9rem" }}
                className="d-flex gap-1 align-items-center mt-1 mb-0 fw-semibold text-danger"
              >
                <FontAwesomeIcon icon={faCircleExclamation} />
                <span className="d-block">{t("برجاء أدخل مدة الحجز.")}</span>
              </p>
            )}
          </div>
          )}
          <div className="my-4">
            <div className="d-flex gap-2 align-items-end">
              <div className="flex-grow-1">
                <label htmlFor="price" className="mb-2">
                  {t("سعر الحجز")}{" "}
                  <span className="d-inline-block me-1 text-black-50">
                    {t("(بالجنيه المصري)")}
                  </span>
                </label>
                <input
                  type="number"
                  id="price"
                  onChange={(e) =>
                    setPrice({ value: e.target.value, valid: true })
                  }
                  value={price.value}
                  placeholder={t("اكتب هنا..")}
                  className={`d-block p-2 rounded-2 outline-none ${
                    price.valid ? "" : "invalid"
                  } border transition-main w-100 ${classes.input}`}
                />
              </div>
              <div className="flex-grow-1">
                <label htmlFor="discount" className="mb-2">
                  {t("خصم")}
                  <span className="d-inline-block me-1 text-black-50">
                    {t("(اختياري)")}
                  </span>
                </label>
                <input
                  type="number"
                  id="discount"
                  onChange={(e) => setDiscount(e.target.value)}
                  value={discount}
                  placeholder={t("اكتب هنا..")}
                  className={`d-block p-2 rounded-2 outline-none border transition-main w-100 ${classes.input}`}
                />
              </div>
            </div>
            {!price.valid && (
              <p
                style={{ fontSize: "0.9rem" }}
                className="d-flex gap-1 align-items-center mt-1 mb-0 fw-semibold text-danger"
              >
                <FontAwesomeIcon icon={faCircleExclamation} />
                <span className="d-block">{t("برجاء أدخل قيمة الحجز.")}</span>
              </p>
            )}
          </div>
          <div className="my-4">
            <label htmlFor="gov" className="mb-2">
              {t("المحافظة")}
            </label>
            <select
              id="gov"
              className={`d-block p-2 rounded-2 outline-none border transition-main w-100 ${classes.input}`}
              onChange={(e) => setGov(e.target.value)}
              value={gov}
            >
              {govOptions.map((g, i) => (
                <option key={i} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
          <div className="my-4">
            <label htmlFor="desc" className="mb-2">
              {t("وصف المنتج")}
            </label>
            <textarea
              id="desc"
              cols="30"
              rows="10"
              onChange={(e) =>
                setDescription({ value: e.target.value, valid: true })
              }
              value={description.value}
              placeholder={t("اكتب هنا..")}
              className={`d-block scrollbar-none p-2 rounded-2 outline-none ${
                description.valid ? "" : "invalid"
              } border transition-main w-100 ${classes.input}`}
            ></textarea>
            {!description.valid && (
              <p
                style={{ fontSize: "0.9rem" }}
                className="d-flex gap-1 align-items-center mt-1 mb-0 fw-semibold text-danger"
              >
                <FontAwesomeIcon icon={faCircleExclamation} />
                <span className="d-block">{t("برجاء أدخل وصف المنتج.")}</span>
              </p>
            )}
          </div>
          <div className="my-4">
            <label htmlFor="constraints" className="mb-2">
              {t("شروط المنتج")}
            </label>
            <textarea
              cols="30"
              rows="10"
              id="constraints"
              onChange={(e) =>
                setConstraints({ value: e.target.value, valid: true })
              }
              value={constraints.value}
              placeholder={t("اكتب هنا..")}
              className={`d-block scrollbar-none p-2 rounded-2 outline-none ${
                constraints.valid ? "" : "invalid"
              } border transition-main w-100 ${classes.input}`}
            ></textarea>
            {!constraints.valid && (
              <p
                style={{ fontSize: "0.9rem" }}
                className="d-flex gap-1 align-items-center mt-1 mb-0 fw-semibold text-danger"
              >
                <FontAwesomeIcon icon={faCircleExclamation} />
                <span className="d-block">{t("برجاء أدخل شروط المنتج.")}</span>
              </p>
            )}
          </div>
          {formError && (
            <p
              style={{ fontSize: "0.9rem" }}
              className="d-flex gap-1 align-items-center justify-content-center mt-3 mb-0 fw-semibold text-danger"
            >
              <FontAwesomeIcon icon={faCircleExclamation} />
              <span className="d-block">{formError}</span>
            </p>
          )}
          {verifyNeeded && (
            <div
              className="mt-3 p-3 rounded-3 text-center"
              style={{ backgroundColor: "var(--gold-wash)", border: "1px solid var(--line-soft)" }}
            >
              <p className="mb-2 fw-semibold" style={{ color: "var(--brand-ink)" }}>
                {t("الحساب الموثّق بينشر من غير حد، وبياخد علامة «موثّق» جنب اسمه.")}
              </p>
              <Link
                to="/profile/verification"
                className="btn text-white fw-bold rounded-3 px-3 py-2"
                style={{ backgroundColor: "var(--main-color)" }}
              >
                {t("اطلب توثيق حسابك")}
              </Link>
            </div>
          )}
          {saved && (
            <div
              className="mt-4 p-3 rounded-3"
              style={{ backgroundColor: "var(--gold-wash)", fontSize: "0.9rem" }}
            >
              <p className="fw-semibold text-main mb-2">
                {t("تم إضافة المنتج رقم {id}", { id: saved.id })}
              </p>
              <p className="mb-1">
                {t("التصنيف: {category}", { category: tc(saved.category) })}
              </p>
              <p className="mb-1">{t("المكان: {city}", { city: saved.city })}</p>
              <p className="mb-0">{t("نوع العرض: {deal}", { deal: saved.deal })}</p>
            </div>
          )}
          {loading ? (
            <Spinner color="var(--secondary-color)" className="mx-auto" />
          ) : (
            <>
              <button className="text-white bg-sec border-0 py-2 rounded-2 px-4 d-block mx-auto my-4">
                {isEdit ? t("احفظ التعديل") : t("أضف الآن")}
              </button>
              {isEdit && (
                <Link
                  to="/profile/products"
                  className="d-block text-center text-sec fw-semibold text-decoration-none mb-4"
                >
                  {t("إلغاء")}
                </Link>
              )}
            </>
          )}
        </form>
      </div>
    </main>
  );
};

export default memo(NewProduct);
