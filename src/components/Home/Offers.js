import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { fetchOffers } from "../../store/offers-slice";
import { Container } from "react-bootstrap";
import OfferItem from "./OfferItem";
import { Link } from "react-router-dom";
import OfferSkeleton from "../Skeleton/OfferSkeleton";
import { useI18n } from "../../i18n";

const Offers = () => {
  const { t } = useI18n();
  const { offers, error, loading } = useSelector((state) => state.offers);
  const dispatch = useDispatch();

  console.log(offers);

  useEffect(() => {
    if (!offers) dispatch(fetchOffers());
  }, [dispatch, offers]);

  if (!(offers?.most_offers?.length || error || loading)) return;

  return (
    <Container className="my-5">
      <div className="my-4 gap-3 d-flex justify-content-between align-items-center">
        <h4>{t("العروض المتاحة")}</h4>
        <Link
          to="/offers"
          style={{
            color: "var(--main-color)",
            border: "2px solid var(--main-color)",
          }}
          className="btn text-decoration-none fw-semibold"
        >
          {t("جميع العروض")}
        </Link>
      </div>
      {error ? (
        <p className="flex-grow-1 text-center fw-semibold my-2">{error}</p>
      ) : offers ? (
        <div className="d-flex gap-3 overflow-x-auto py-3 px-2 scrollbar-none">
          {offers.most_offers.map((offer) => (
            <OfferItem
              key={offer.id}
              id={offer.id}
              discount={offer.discount}
              img={offer.image}
              title={offer.title}
            />
          ))}
        </div>
      ) : (
        <div className="d-flex gap-3 overflow-auto scrollbar-none">
          {[...Array(3).keys()].map((key) => (
            <OfferSkeleton
              delay={key}
              style={{ minWidth: "200px" }}
              key={key}
            />
          ))}
        </div>
      )}
    </Container>
  );
};

export default Offers;
