import { Container } from "react-bootstrap";
import ProductItem from "./ProductItem";
import { memo, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import CardSkeleton from "../Skeleton/CardSkeleton";
import { fetchProducts } from "../../store/products-slice";
import { useI18n } from "../../i18n";
import { showsDuration } from "./Badge";

const MostRented = () => {
  const { t } = useI18n();
  const { products, error, loading } = useSelector((state) => state.products);
  const dispatch = useDispatch();

  // The heading used to say «الأكثر إيجارًا» over products.slice(3, 9): a fixed
  // window of the whole catalogue, presented as a ranking. Nothing the list
  // carries counts how often a listing was actually rented, so the ranking is
  // gone. What is left is honest: the rental listings themselves, which the
  // cards already mark as «متاح للإيجار» with their period.
  const rentalProducts = useMemo(
    () => (products || []).filter(showsDuration).slice(0, 6),
    [products]
  );

  useEffect(() => {
    if (!products) dispatch(fetchProducts());
  }, [dispatch, products]);

  if (!(products?.length || loading || error)) return;

  // Nothing is for rent right now, so the section stays out of the page
  // instead of leaving a heading over an empty row.
  if (products && !rentalProducts.length) return null;

  return (
    <Container className="my-5">
      <h4 className="mb-4">{t("إعلانات للإيجار")}</h4>
      <div className="d-flex gap-4 py-3 px-2 overflow-auto scrollbar-none">
        {error ? (
          <p className="flex-grow-1 text-center fw-semibold my-2">{error}</p>
        ) : rentalProducts.length ? (
          rentalProducts.map((product, index) => (
            <ProductItem
              minWidth="230px"
              fixedWidth
              key={index}
              product={product}
            />
          ))
        ) : (
          <div className="d-flex gap-4 my-4 overflow-auto scrollbar-none">
            {[...Array(3).keys()].map((key) => (
              <CardSkeleton
                delay={key}
                key={key}
                style={{ minWidth: "240px" }}
              />
            ))}
          </div>
        )}
      </div>
    </Container>
  );
};

export default memo(MostRented);
