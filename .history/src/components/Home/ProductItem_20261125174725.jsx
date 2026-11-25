import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import classes from "./ProductItem.module.css";
import {
  faLocationDot,
  faStar,
  faTag,
} from "@fortawesome/free-solid-svg-icons";
import { memo } from "react";
import { faHeart } from "@fortawesome/free-regular-svg-icons";
import { faHeart as heart } from "@fortawesome/free-solid-svg-icons";
import { useNavigate } from "react-router-dom";
import Badge from "./Badge";
import { useDispatch, useSelector } from "react-redux";
import {
  addToFavorites,
  removeFromFavorites,
} from "../../store/favoritesSlice";

const ProductItem = ({ minWidth, product }) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const favoritesList = useSelector((state) => state.favorites.list);
  const isFavorite = favoritesList.find(
    (singleProduct) => singleProduct.productId === product.productId
  );

  if (!product)
    product = {
      total_rate: 4.7,
      image: require("../../assets/prod3.png"),
      title: "طقم حلل جرانيت 10 قطع",
      desc: "طقم حلل جرانيت ألوان مميزة، توزيع حرارة ممتاز وسهل التنظيف.",
      city: "الدقهلية/طلخا",
      amount: 2200,
      duration: 0,
      enum_durations: "",
    };

  const handleToggleFavorites = () => {
    if (isFavorite) {
      dispatch(removeFromFavorites(product));
    } else {
      dispatch(addToFavorites(product));
    }
  };

  return (
    <div
      style={{ minWidth }}
      onClick={() => navigate(`/product/1`)}
      className={`${classes.product} d-flex flex-column rounded-3`}
    >
      <div className={`position-relative overflow-hidden ${classes.head}`}>
        <div className="position-absolute p-2 z-1 w-100 d-flex justify-content-between align-items-center">
          <div className={`${classes.rate} text-white rounded-pill ps-2 pe-1`}>
            <span className={`${classes["average-rate"]} align-text-bottom`}>
              <FontAwesomeIcon icon={faStar} /> {product.total_rate}
            </span>{" "}
            <span className=" align-text-bottom">(495)</span>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              handleToggleFavorites();
            }}
            className={`border-0 rounded-circle ${classes["add-to-fav"]}`}
            title="أضف إلى المفضلة"
            style={{ color: "#707070", backgroundColor: "var(--card-color)" }}
          >
            {isFavorite ? (
              <FontAwesomeIcon icon={heart} style={{ color: "#f00" }} />
            ) : (
              <FontAwesomeIcon icon={faHeart} />
            )}
          </button>
        </div>
        <img
          className={`w-100 h-100 object-fit-cover ${classes.image}`}
          src={product.image}
          alt={product.title}
        />
      </div>
      <div className={`${classes.body} flex-grow-1 d-flex flex-column p-2`}>
        <h5>{product.title}</h5>
        <p className="fw-semibold overflow-hidden text-ellipsis mt-2 mb-1">
          {product.desc}
        </p>
        <div className={classes.location}>
          <FontAwesomeIcon className="ms-1" icon={faLocationDot} />
          {product.city}{" "}
        </div>
        <div className={`d-flex gap-2 my-1 align-items-center ${classes.deal}`}>
          <FontAwesomeIcon icon={faTag} />
          <span className="fw-semibold">{product.amount} جنيه</span>
          <span className={classes.duration}>
            لمدة {product.duration} {product.enum_durations}
          </span>
        </div>
        <div className="flex-grow-1 d-flex align-items-end">
          <Badge className="" swap />
          <Badge className="" />
        </div>
      </div>
    </div>
  );
};

export default memo(ProductItem);
