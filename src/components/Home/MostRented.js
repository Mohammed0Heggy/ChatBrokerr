import { Container } from "react-bootstrap";
import ProductItem from "./ProductItem";
import { memo, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import CardSkeleton from "../Skeleton/CardSkeleton";
import { fetchProducts } from "../../store/products-slice";
import { useI18n } from "../../i18n";

const MostRented = () => {
  const { t } = useI18n();
  const { products, error, loading } = useSelector((state) => state.products);
  const dispatch = useDispatch();

  const mostRentedProducts = useMemo(() => products?.slice(3, 9), [products]);

  useEffect(() => {
    if (!products) dispatch(fetchProducts());
  }, [dispatch, products]);

  if (!(products?.length || loading || error)) return;

  return (
    <Container className="my-5">
      <h4 className="mb-4">{t("الأكثر إيجارًا")}</h4>
      <div className="d-flex gap-4 py-3 px-2 overflow-auto scrollbar-none">
        {error ? (
          <p className="flex-grow-1 text-center fw-semibold my-2">{error}</p>
        ) : mostRentedProducts ? (
          mostRentedProducts.map((product, index) => (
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
