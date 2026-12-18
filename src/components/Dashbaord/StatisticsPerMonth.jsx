import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";

const months = {
  "01": "يناير",
  "02": "فبراير",
  "03": "مارس",
  "04": "أبريل",
  "05": "مايو",
  "06": "يونيو",
  "07": "يوليو",
  "08": "أغسطس",
  "09": "سبتمبر",
  "10": "أكتوبر",
  "11": "نوفمبر",
  "12": "ديسمبر",
};

const label = (month) => {
  const [, mm] = String(month || "").split("-");
  return months[mm] || month;
};

const StatisticsPerMonth = ({ data = [] }) => (
  <div className="bg-white rounded-4 p-3 mx-4" style={{ boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}>
    <p className="fw-bold mb-3" style={{ color: "#1f2937" }}>
      آخر ٦ شهور
    </p>
    <div style={{ width: "100%", height: 260 }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={4}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eee" vertical={false} />
          <XAxis dataKey="month" tickFormatter={label} tick={{ fontSize: 12 }} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
          <Tooltip labelFormatter={label} />
          <Legend />
          <Bar dataKey="messages" name="رسائل" fill="#8884d8" radius={[6, 6, 0, 0]} />
          <Bar dataKey="chats" name="محادثات" fill="#6ce5a9" radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  </div>
);

export default StatisticsPerMonth;
