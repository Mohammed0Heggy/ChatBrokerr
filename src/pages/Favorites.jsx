import { memo, useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faHeart } from "@fortawesome/free-regular-svg-icons";
import { Link } from "react-router-dom";
import FavoriteCard from "../components/FavoriteCard";
import Skeleton from "../components/Skeleton/Skeleton";
import { fetchFavorites } from "../store/favoritesSlice";
import { useI18n } from "../i18n";

const Favorites = () => {
  const { t } = useI18n();
  const dispatch = useDispatch();
  const authToken = useSelector((state) => state.auth.token);
  const favoriteProducts = useSelector((state) => state.favorites.list);
  const favoritesError = useSelector((state) => state.favorites.error);
  const favoritesStatus = useSelector((state) => state.favorites.status);
  // Rows in the shape of the real ones while the list is on its way. Only on
  // the first load: removing one favourite must not flash skeletons.
  const loadingFavorites =
    favoritesStatus === "loading" && favoriteProducts.length === 0;
  const [visibleItems, setVisibleItems] = useState(10);

  useEffect(() => {
    dispatch(fetchFavorites(authToken));
  }, [dispatch, authToken]);

  const visibleData = favoriteProducts.slice(0, visibleItems);

  return (
    <main className="container my-4">
      <p
        style={{
          fontSize: "1.1rem",
          fontWeight: 600,
          color: "var(--ink)",
          marginBottom: "1rem",
        }}
      >
        {t("المفضلة ({count} منتجات)", { count: favoriteProducts.length })}
      </p>

      {favoritesError && (
        <p
          style={{ fontSize: "0.9rem" }}
          className="text-danger fw-semibold text-center"
        >
          {t(favoritesError)}
        </p>
      )}

      {loadingFavorites ? (
        <div className="d-flex flex-column gap-3 mt-3">
          {[...Array(3).keys()].map((key) => (
            <div
              key={`loading-${key}`}
              className="d-flex gap-3 p-3 rounded-4"
              style={{ border: "1px solid var(--line-soft)", backgroundColor: "var(--surface-2)" }}
            >
              <Skeleton
                style={{
                  width: 150,
                  height: 150,
                  borderRadius: 12,
                  flexShrink: 0,
                }}
              />
              <div className="flex-grow-1">
                <Skeleton
                  className="mb-2"
                  style={{ height: "1.1rem", width: "70%" }}
                />
                <Skeleton className="mb-2" style={{ width: "40%" }} />
                <Skeleton style={{ width: "55%" }} />
              </div>
            </div>
          ))}
        </div>
      ) : favoriteProducts.length === 0 && !favoritesError ? (
        <div className="text-center my-5 py-5">
          <FontAwesomeIcon
            icon={faHeart}
            style={{ fontSize: "2.5rem", color: "var(--gold-ink)" }}
          />
          <p className="fw-semibold mt-3 mb-1">
            {t("مفيش حاجة في المفضلة لسه.")}
          </p>
          <Link
            to="/"
            className="d-inline-block mt-2 text-white text-decoration-none rounded-2 py-2 px-4 fw-semibold"
            style={{ backgroundColor: "var(--main-color)" }}
          >
            {t("تصفح المنتجات")}
          </Link>
        </div>
      ) : (
        <>
          <div className="d-flex flex-column gap-3 mt-3">
            {visibleData.map((product) => (
              <FavoriteCard product={product} key={product.id} />
            ))}
          </div>
          {visibleItems < favoriteProducts.length && (
            <button
              onClick={() => setVisibleItems((prev) => prev + 10)}
              className="d-block mx-auto my-4 px-4 py-2 border-0 rounded-3 fw-semibold text-white"
              style={{ backgroundColor: "var(--main-color)" }}
            >
              {t("عرض المزيد")}
            </button>
          )}
        </>
      )}
    </main>
  );
};

export default memo(Favorites);
