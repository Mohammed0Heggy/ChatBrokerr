import { Container } from "react-bootstrap";
import ProductItem from "./ProductItem";
import { memo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchProducts } from "../../store/products-slice";
import CardSkeleton from "../Skeleton/CardSkeleton";
import { useI18n } from "../../i18n";
import classes from "./Recommends.module.css";

const mySkeleton = (
  <div className="d-flex gap-4 my-4 flex-wrap">
    {[...Array(3).keys()].map((key) => (
      <CardSkeleton key={key} style={{ minWidth: "240px" }} />
    ))}
  </div>
);

const Recommends = () => {
  const { t } = useI18n();
  const { products, error, lastPage, page, loading } = useSelector(
    (state) => state.products
  );
  const dispatch = useDispatch();

  if (!(products?.length || loading || error)) return;

  return (
    <Container className="my-5">
      <h4 className="mb-4">{t("منتجات قد تعجبك")}</h4>
      {error ? (
        <p className="flex-grow-1 text-center fw-semibold my-2">{error}</p>
      ) : products ? (
        <>
          {/* min(230px, 44%) is what keeps a phone on two columns: the track
              can shrink under 230px, so two of them fit the screen instead of
              one 230px card floating in the middle of it. */}
          <div
            className={`d-grid justify-content-center ${classes.grid}`}
            style={{
              gridTemplateColumns: "repeat(auto-fit, minmax(min(230px, 44%), 1fr))",
            }}
          >
            {products.map((product, index) => (
              <ProductItem minWidth="0" key={index} product={product} />
            ))}
          </div>
          {page <= lastPage &&
            (loading ? (
              mySkeleton
            ) : (
              <button
                onClick={() => dispatch(fetchProducts(page))}
                className={`btn d-block border-0 mx-auto my-5 fw-semibold`}
                style={{
                  color: "var(--brand-ink)",
                  backgroundColor: "var(--line)",
                }}
              >
                {t("مشاهدة المزيد")}
              </button>
            ))}
        </>
      ) : (
        mySkeleton
      )}
    </Container>
  );
};

export default memo(Recommends);
