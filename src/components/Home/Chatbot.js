import classes from "./Chatbot.module.css";
import RobotIcon from "../../Icons/RobotIcon";
import chatbotMascot from "../../assets/Chatbot2x.png";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faClose, faPaperPlane } from "@fortawesome/free-solid-svg-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import ProductItem from "./ProductItem";
import {
  createSession,
  greeting,
  handleMessage,
  loadCatalog,
  loadErrorMessage,
} from "../../utils/product-finder";
import { useLocation } from "react-router-dom";
import { useI18n } from "../../i18n";
import { track } from "../../lib/analytics";

let messageCounter = 0;
const nextId = () => (messageCounter += 1);

const toMessage = (reply) => ({
  id: nextId(),
  from: "bot",
  text: reply.text,
  chips: reply.chips || [],
  results: reply.results || [],
});

const Chatbot = () => {
  const { t, tc, lang } = useI18n();
  // A listing page pins its own buy bar to the bottom of the screen, so the
  // launcher steps up above it there instead of sitting on the bar.
  const { pathname } = useLocation();
  const aboveBuyBar = pathname.startsWith("/product/");
  const [isChatting, setIsChatting] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // The rule-based answer is instant; the optional model is not, so the box
  // says it is thinking instead of looking frozen.
  const [thinking, setThinking] = useState(false);
  // The launcher steps out of the way while the page is scrolling down and
  // comes back the moment the page stops or turns up, so it never sits on the
  // content the shopper is reading.
  const [scrolledAway, setScrolledAway] = useState(false);
  const wrapperRef = useRef();
  const chatRef = useRef();
  const chatButtonRef = useRef();
  const listRef = useRef();
  const sessionRef = useRef(createSession(lang));
  const catalogRef = useRef(null);
  const startedRef = useRef(false);
  const sendingRef = useRef(false);
  const scrollTargetRef = useRef("bottom");

  // A product card in an answer opens the listing's own page. This panel is
  // rendered by the app shell, so it is still mounted after that route change
  // and used to stay open on top of the listing; the card asks for this to
  // close it, the same way the X does, so the page arrives clean. Kept stable
  // so the cards (which are memoised) are not re-rendered on every keystroke.
  const closeChatHandler = useCallback(() => {
    chatButtonRef.current?.classList.remove(classes.active);
    setIsChatting(false);
  }, []);

  // A phone keyboard covers the bottom of the screen without changing 100vh,
  // so the panel follows the visual viewport instead: it lifts, and its height
  // shrinks with it, which keeps the field and the send button above the
  // keyboard. A browser toolbar sliding away is not a keyboard, hence the floor.
  useEffect(() => {
    const viewport = window.visualViewport;
    // Held in a local so the cleanup below touches the same node the effect
    // set up, not whatever the ref points at when the effect is torn down.
    const wrapper = wrapperRef.current;
    if (!isChatting || !viewport || !wrapper) return undefined;
    const sync = () => {
      const covered = Math.max(
        0,
        window.innerHeight - viewport.height - viewport.offsetTop
      );
      const keyboard = covered > 140 ? Math.round(covered) : 0;
      wrapper.style.setProperty("--cb-keyboard", `${keyboard}px`);
      // With the keyboard up the panel is short, so the greeting picture
      // gives its room to the conversation.
      wrapper.classList.toggle(classes.keyboardOpen, keyboard > 0);
    };
    sync();
    viewport.addEventListener("resize", sync);
    viewport.addEventListener("scroll", sync);
    return () => {
      viewport.removeEventListener("resize", sync);
      viewport.removeEventListener("scroll", sync);
      wrapper.style.removeProperty("--cb-keyboard");
      wrapper.classList.remove(classes.keyboardOpen);
    };
  }, [isChatting]);

  const toggleChatHandler = () => {
    if (isChatting) {
      chatRef.current.classList.add(classes.hide);
      chatButtonRef.current.classList.remove(classes.active);
      let timeout;
      timeout = setTimeout(() => {
        setIsChatting(false);
        clearTimeout(timeout);
      }, 100);
    } else {
      chatButtonRef.current.classList.add(classes.active);
      setIsChatting(true);
      track("assistant_open");
    }
  };

  // The assistant starts in the language the site is in, and follows it when
  // the visitor switches: a chip or a number carries no language of its own, so
  // without this an English visitor tapping "10000" was answered in Arabic.
  useEffect(() => {
    sessionRef.current = { ...sessionRef.current, lang };
  }, [lang]);

  // Down the page hides the launcher, up or standing still brings it back. The
  // timer is what makes "stopped scrolling" count as still: a finger that lifts
  // leaves no event, so the launcher would stay hidden for good.
  useEffect(() => {
    let last = window.scrollY;
    let idle;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) setScrolledAway(false);
      else if (y > last + 6) setScrolledAway(true);
      else if (y < last - 6) setScrolledAway(false);
      last = y;
      clearTimeout(idle);
      idle = setTimeout(() => setScrolledAway(false), 320);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      clearTimeout(idle);
    };
  }, []);

  // Load the app's own products the first time the box is opened.
  useEffect(() => {
    if (!isChatting || startedRef.current) return;
    startedRef.current = true;
    setLoading(true);
    loadCatalog()
      .then((catalog) => {
        catalogRef.current = catalog;
        setMessages([toMessage(greeting(catalog, lang))]);
      })
      .catch(() => {
        setMessages([toMessage(loadErrorMessage(lang))]);
      })
      .finally(() => setLoading(false));
  }, [isChatting, lang]);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    // After a batch of results, bring the first card into view instead of
    // jumping to the bottom of a long list.
    if (scrollTargetRef.current === "results") {
      const rows = list.querySelectorAll('[data-results="true"]');
      const target = rows[rows.length - 1];
      scrollTargetRef.current = "bottom";
      if (target) {
        list.scrollTop +=
          target.getBoundingClientRect().top - list.getBoundingClientRect().top - 6;
        return;
      }
    }
    list.scrollTop = list.scrollHeight;
  }, [messages, loading]);

  const send = async (value) => {
    const text = String(value ?? input).trim();
    if (!text || !catalogRef.current || sendingRef.current) return;
    sendingRef.current = true;
    // السؤال نفسه بس (مقطوع عند ١٦٠ حرف) — عشان صاحب الموقع يعرف الناس
    // بتسأل عن إيه، من غير ما يتخزن أي حاجة عن اللي بيسأل.
    track("assistant_ask", { term: text });
    setInput("");
    setMessages((prev) => [
      ...prev,
      { id: nextId(), from: "user", text, chips: [], results: [] },
    ]);
    setThinking(true);
    try {
      const { session, replies } = await handleMessage(
        sessionRef.current,
        text,
        catalogRef.current
      );
      sessionRef.current = session;
      if (replies.some((reply) => reply.results && reply.results.length)) {
        scrollTargetRef.current = "results";
      }
      setMessages((prev) => [...prev, ...replies.map(toMessage)]);
    } catch (err) {
      // handleMessage already falls back to the rule-based answer; this is the
      // last resort so a broken turn never leaves the box silent.
      setMessages((prev) => [
        ...prev,
        toMessage({ text: t("حصلت مشكلة مؤقتة، جرّب تاني.") }),
      ]);
    } finally {
      setThinking(false);
      sendingRef.current = false;
    }
  };

  const submitHandler = (e) => {
    e.preventDefault();
    send();
  };

  return (
    <div
      ref={wrapperRef}
      className={`${classes.chatbot} ${
        aboveBuyBar ? classes.aboveBuyBar : ""
      } ${scrolledAway && !isChatting ? classes.scrolledAway : ""}`}
    >
      {isChatting && (
        <div
          ref={chatRef}
          className={`position-absolute bg-white p-3 rounded-3 ${classes.box}`}
        >
          <button
            onClick={toggleChatHandler}
            className="position-absolute start-100 top-0 translate-middle bg-white border-0 rounded-circle"
          >
            <FontAwesomeIcon icon={faClose} />
          </button>
          <div className="d-flex justify-content-center align-items-center flex-column">
            {messages.length <= 1 && !loading && (
              <img className={classes.mascot} src={chatbotMascot} alt="Robot" />
            )}
            <div className="d-flex gap-2 align-items-end my-2">
              <div className={`rounded-circle d-block ${classes.bullet}`}>
                <img src={chatbotMascot} alt="" />
              </div>
              <p className="mb-0">{t("مساعد Chat Broker")}</p>
            </div>
            <div ref={listRef} className={`w-100 ${classes.messages}`}>
              {messages.map((message) => (
                <div
                  key={message.id}
                  data-results={message.results.length > 0 ? "true" : "false"}
                  className={`${classes.row} ${
                    message.from === "user" ? classes.user : classes.bot
                  }`}
                >
                  <div
                    className={`${classes.bubble} ${
                      message.from === "user"
                        ? classes.userBubble
                        : classes.botBubble
                    }`}
                  >
                    {message.text}
                  </div>
                  {message.chips.length > 0 && (
                    <div className={classes.chips}>
                      {message.chips.map((chip) => (
                        <button
                          type="button"
                          key={chip}
                          className={classes.chip}
                          disabled={thinking}
                          onClick={() => send(chip)}
                        >
                          {tc(chip)}
                        </button>
                      ))}
                    </div>
                  )}
                  {message.results.length > 0 && (
                    <div className={classes.results}>
                      {message.results.map(({ product, reason }) => (
                        <div
                          className={classes.result}
                          key={product.productId ?? product.id ?? product.title}
                        >
                          <ProductItem
                            minWidth="150px"
                            product={product}
                            onOpen={closeChatHandler}
                          />
                          {reason && (
                            <p className={`mb-0 ${classes.reason}`}>{reason}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <p className={`mb-0 ${classes.loading}`}>
                  {t("بيدور على المنتجات...")}
                </p>
              )}
              {thinking && (
                <div
                  className={`${classes.row} ${classes.bot}`}
                  aria-live="polite"
                >
                  <div className={`${classes.bubble} ${classes.botBubble}`}>
                    <span className={classes.typing} role="status">
                      <span className={classes.dot} />
                      <span className={classes.dot} />
                      <span className={classes.dot} />
                      <span className="visually-hidden">{t("بيفكر...")}</span>
                    </span>
                  </div>
                </div>
              )}
            </div>
            <form
              onSubmit={submitHandler}
              className={`d-flex border rounded-pill px-2 overflow-hidden mt-2 ${classes.form}`}
            >
              <input
                type="text"
                className="flex-grow-1 p-2 border-0 outline-none"
                placeholder={t("اكتب اللي بتدور عليه")}
                value={input}
                onChange={(e) => setInput(e.target.value)}
              />
              <button
                type="submit"
                disabled={thinking}
                className={`bg-transparent border-0 p-2 ${classes.send}`}
              >
                <FontAwesomeIcon icon={faPaperPlane} />
              </button>
            </form>
          </div>
        </div>
      )}
      <button
        ref={chatButtonRef}
        onClick={toggleChatHandler}
        className="chatbot-launcher rounded-circle border-0"
      >
        <RobotIcon />
      </button>
    </div>
  );
};

export default Chatbot;
