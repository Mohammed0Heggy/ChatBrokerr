import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App";
import "./mock/server";
// Reads from Supabase when REACT_APP_SUPABASE_URL and
// REACT_APP_SUPABASE_ANON_KEY are set; otherwise this does nothing and the
// mock above keeps serving the app.
import "./supabase/client";
import reportWebVitals from "./reportWebVitals";
import { BrowserRouter } from "react-router-dom";
import { Provider } from "react-redux";
import store from "./store";
import { LanguageProvider } from "./i18n";

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <Provider store={store}>
    <LanguageProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </LanguageProvider>
  </Provider>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
