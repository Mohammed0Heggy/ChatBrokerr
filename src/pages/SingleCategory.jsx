import MostRented from "../components/Home/MostRented";
import ProductItem from "../components/Home/ProductItem";
import CardSkeleton from "../components/Skeleton/CardSkeleton";
import SCategory from "./SingleCategory.module.css";
import { useParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchCategories } from "../store/categories-slice";
import { backend } from "../App";
import { useI18n } from "../i18n";

const SingleCategory = () => {
  const { t, tc } = useI18n();
  const { categoryId } = useParams();
  const dispatch = useDispatch();
  const { categories } = useSelector((state) => state.categories);
  const [products, setProducts] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!categories) dispatch(fetchCategories());
  }, [categories, dispatch]);

  useEffect(() => {
    setLoading(true);
    setProducts(null);
    fetch(`${backend}/products?category=${categoryId}`)
      .then((res) => {
        if (!res.ok) throw new Error("Network error");
        return res.json();
      })
      .then((data) => {
        setProducts(data.data || []);
        setLoading(false);
      })
      .catch(() => {
        setProducts([]);
        setLoading(false);
      });
  }, [categoryId]);

  const category = categories?.find(
    (item) => String(item.id) === String(categoryId)
  );

  return (
    <>
      <p className={SCategory.title}>
        {category ? tc(category.title) : t("المنتجات")}
      </p>
      <div className={SCategory.offersContainer}>
        {loading &&
          [...Array(8).keys()].map((key) => (
            <div className={SCategory.card} key={`loading-${key}`}>
              <CardSkeleton delay={key % 4} style={{ width: "100%" }} />
            </div>
          ))}
        {!loading && products && products.length === 0 && (
          <p>{t("لا توجد منتجات في هذه الفئة حالياً")}</p>
        )}
        {!loading &&
          products &&
          products.map((product) => (
            <div className={SCategory.card} key={product.productId}>
              <ProductItem product={product} />
            </div>
          ))}
      </div>
      <MostRented />
    </>
  );
};

export default SingleCategory;
