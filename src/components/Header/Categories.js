import { memo, useEffect } from "react";
import classes from "./Categories.module.css";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { fetchCategories } from "../../store/categories-slice";
import Skeleton from "../Skeleton/Skeleton";
import { useI18n } from "../../i18n";

const Categories = (props) => {
  const { t, tc } = useI18n();
  const { categories, error } = useSelector((state) => state.categories);
  const dispatch = useDispatch();

  useEffect(() => {
    if (!categories) {
      dispatch(fetchCategories());
    }
  }, [dispatch, categories]);

  return (
    <div
      className={`${classes.categories} ${props.className} scrollbar-none py-1`}
    >
      {error ? (
        <p className="flex-grow-1 text-center fw-semibold my-2">{t(error)}</p>
      ) : categories ? (
        categories.map((cat) => (
          <Link
            key={cat.id}
            className="text-decoration-none d-block text-nowrap p-2 d-inline-block"
            to={`/category/${cat.id}`}
          >
            {tc(cat.title)}
          </Link>
        ))
      ) : (
        [...Array(10).keys()].map((item) => (
          <Skeleton
            delay={item}
            className={`w-title my-3 my-md-2`}
            key={item}
          />
        ))
      )}
    </div>
  );
};

export default memo(Categories);
