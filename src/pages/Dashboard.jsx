import StatisticsCard from "../components/Dashbaord/StatisticsCard";
import StatisticsPerMonth from "../components/Dashbaord/StatisticsPerMonth";
import TrendingSearch from "../components/Dashbaord/TrendingSearch";
import LastReview from "../components/Dashbaord/lastReview";
import styles from "./Dashbaord.module.css";

const color = { exchangeColor: "#6ce5a9", soldColor: "#8884d8", earningsColor: "#71dfff" };

const growth = (monthly, key) => {
  if (!Array.isArray(monthly) || monthly.length < 2) return "";
  const now = monthly[monthly.length - 1];
  const before = monthly[monthly.length - 2];
  const a = Number(before[key]) || 0;
  const b = Number(now[key]) || 0;
  if (a === 0) return b === 0 ? "" : "+100%";
  const change = Math.round(((b - a) / a) * 100);
  return `${change > 0 ? "+" : ""}${change}%`;
};

const Dashboard = ({ stats }) => {
  const data = stats || {};
  const titles = {
    t1: "المحادثات",
    t2: "الرسائل",
    t3: "المفضلة",
  };
  const value = {
    exchangeValue: data.conversations ?? 0,
    soldValue: data.messages ?? 0,
    earningsValue: data.favorites ?? 0,
  };
  const ChangeInValue = {
    exchangeChangeInValue: growth(data.monthly, "chats"),
    soldChangeInValue: growth(data.monthly, "messages"),
    earningsChangeInValue: "",
  };

  return (
    <div className={`d-flex flex-column ${styles.mainPage} pb-4`} dir="ltr">
      <div className="d-flex flex-row m-4 gap-3 justify-content-between flex-wrap">
        <StatisticsCard
          statisticsTitle={titles.t1}
          color={color.exchangeColor}
          value={value.exchangeValue}
          ChangeInValue={ChangeInValue.exchangeChangeInValue}
        />
        <StatisticsCard
          statisticsTitle={titles.t2}
          color={color.soldColor}
          value={value.soldValue}
          ChangeInValue={ChangeInValue.soldChangeInValue}
        />
        <StatisticsCard
          statisticsTitle={titles.t3}
          color={color.earningsColor}
          value={value.earningsValue}
          ChangeInValue={ChangeInValue.earningsChangeInValue}
        />
      </div>

      <div className="" dir="ltr">
        <StatisticsPerMonth data={data.monthly || []} />
      </div>

      <div className="container mt-4">
        <div className="row g-3">
          <div className="col-md-8">
            <LastReview items={data.recent_reviews || []} />
          </div>
          <div className="col-md-4">
            <TrendingSearch items={data.top_category || []} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
