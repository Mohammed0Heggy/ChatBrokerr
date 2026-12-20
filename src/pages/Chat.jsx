import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faClose, faComments } from "@fortawesome/free-solid-svg-icons";
import ChatArea from "../components/Chat/ChatArea";
import Person from "../components/Chat/Person";
import Spinner from "../UI/Spinner";
import classes from "./Chat.module.css";
import { backend } from "../App";
import { mediaFor } from "../supabase/client";
import {
  openTypingChannel,
  subscribeToMessageChanges,
  subscribeToNewMessages,
} from "../supabase/realtime";

const chatAreaStyle = { flexBasis: "66%" };

const Chat = () => {
  const authedUser = useSelector((state) => state.auth.user);
  const [params] = useSearchParams();
  const productId = params.get("product");
  const conversationParam = params.get("c");

  const [conversations, setConversations] = useState([]);
  const [me, setMe] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [error, setError] = useState("");
  const [asideDisplayed, setAsideDisplayed] = useState(false);
  const [typing, setTyping] = useState(false);
  const [features, setFeatures] = useState({ messageTools: false });
  const typingTimer = useRef(null);
  const typingChannel = useRef(null);
  const activeIdRef = useRef(null);
  activeIdRef.current = activeId;

  const handleToggleAside = useCallback(
    () => setAsideDisplayed((prev) => !prev),
    []
  );

  const loadConversations = useCallback(async () => {
    const res = await fetch(`${backend}/conversations`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "مش قادر أجيب المحادثات");
    setConversations(data.data || []);
    setMe(data.me ?? null);
    if (data.features) setFeatures(data.features);
    return data.data || [];
  }, []);

  const openThread = useCallback(async (id) => {
    setActiveId(id);
    setThreadLoading(true);
    try {
      const res = await fetch(`${backend}/conversations/${id}/messages`);
      const data = await res.json();
      setMessages(data.data || []);
      if (data.features) setFeatures(data.features);
      fetch(`${backend}/conversations/${id}/read`, { method: "POST" }).catch(
        () => {}
      );
      setConversations((prev) =>
        prev.map((item) => (item.id === id ? { ...item, unread: 0 } : item))
      );
    } catch (err) {
      setMessages([]);
    }
    setThreadLoading(false);
  }, []);

  useEffect(() => {
    if (!authedUser) {
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const list = await loadConversations();
        if (!alive) return;
        if (productId) {
          const res = await fetch(`${backend}/conversations`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ product_id: productId }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.message || "مش قادر أفتح المحادثة");
          await loadConversations();
          if (alive) openThread(data.data.id);
        } else if (conversationParam) {
          const wanted = list.find(
            (item) => String(item.id) === String(conversationParam)
          );
          openThread(wanted ? wanted.id : list.length ? list[0].id : null);
        } else if (list.length) {
          openThread(list[0].id);
        }
      } catch (err) {
        if (alive) setError(err.message || "حصل خطأ في تحميل المحادثات");
      }
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [authedUser, productId, conversationParam, loadConversations, openThread]);

  // Live: a message from the other side lands here without a refresh.
  useEffect(() => {
    if (!authedUser) return () => {};
    const stop = subscribeToNewMessages(async (row) => {
      const mine = String(row.sender_id) === String(me);
      const inThread = String(row.conversation_id) === String(activeIdRef.current);
      // A chat picture or voice note is private now: the row carries the
      // stable URL and the browser asks for a signed one before showing it.
      const mediaUrl = row.media_url ? await mediaFor(row.media_url) : null;
      if (inThread) {
        setMessages((prev) =>
          prev.some((item) => String(item.id) === String(row.id))
            ? prev
            : [
                ...prev,
                {
                  id: row.id,
                  text: row.body || "",
                  kind: row.kind || "text",
                  mediaUrl,
                  at: row.created_at,
                  senderId: row.sender_id,
                  me: mine,
                  deliveredAt: row.delivered_at || null,
                  readAt: row.read_at || null,
                  editedAt: null,
                  deletedAt: null,
                },
              ]
        );
        if (!mine) {
          fetch(`${backend}/conversations/${row.conversation_id}/read`, {
            method: "POST",
          }).catch(() => {});
        }
      } else if (!mine) {
        // On the chat page but reading another conversation: it reached the
        // app, so it counts as delivered (two checks, still grey).
        fetch(`${backend}/conversations/${row.conversation_id}/delivered`, {
          method: "POST",
        }).catch(() => {});
      }
      loadConversations().catch(() => {});
    });
    return stop;
  }, [authedUser, me, loadConversations]);

  // Live: a message edited, deleted, delivered or read on the other side.
  useEffect(() => {
    if (!authedUser) return () => {};
    const stop = subscribeToMessageChanges(async (row) => {
      const signed =
        row.media_url && !row.deleted_at ? await mediaFor(row.media_url) : null;
      setMessages((prev) =>
        prev.map((item) =>
          String(item.id) === String(row.id)
            ? {
                ...item,
                text: row.deleted_at ? "" : row.body || "",
                kind: row.kind || item.kind,
                mediaUrl: row.deleted_at ? null : signed || item.mediaUrl || null,
                deliveredAt: row.delivered_at || item.deliveredAt || null,
                readAt: row.read_at || item.readAt || null,
                editedAt: row.edited_at || item.editedAt || null,
                deletedAt: row.deleted_at || null,
              }
            : item
        )
      );
      if (row.deleted_at || row.edited_at) loadConversations().catch(() => {});
    });
    return stop;
  }, [authedUser, loadConversations]);

  const handleSend = useCallback(
    async (text, file, kind) => {
      if (!activeId) return;
      if (!text.trim() && !file) return;
      const form = new FormData();
      if (text.trim()) form.append("body", text.trim());
      if (file) {
        form.append("media", file, file.name || `voice-${Date.now()}.webm`);
        form.append("kind", kind || "image");
      }
      const res = await fetch(`${backend}/conversations/${activeId}/messages`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "الرسالة مابعتتش");
      const sent = data.data;
      setMessages((prev) =>
        prev.some((item) => String(item.id) === String(sent.id))
          ? prev
          : [...prev, sent]
      );
      loadConversations().catch(() => {});
    },
    [activeId, loadConversations]
  );

  // تعديل رسالة: السيرفر بيرفضها لو عدّت ٥ دقايق أو لو مش بتاعتك.
  const handleEdit = useCallback(
    async (messageId, text) => {
      const res = await fetch(`${backend}/messages/${messageId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "الرسالة ماتعدلتش");
      const updated = data.data;
      setMessages((prev) =>
        prev.map((item) =>
          String(item.id) === String(updated.id) ? { ...item, ...updated } : item
        )
      );
      loadConversations().catch(() => {});
    },
    [loadConversations]
  );

  const handleDelete = useCallback(
    async (messageId) => {
      const res = await fetch(`${backend}/messages/${messageId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "الرسالة ماتحذفتش");
      const removed = data.data;
      setMessages((prev) =>
        prev.map((item) =>
          String(item.id) === String(removed.id) ? { ...item, ...removed } : item
        )
      );
      loadConversations().catch(() => {});
    },
    [loadConversations]
  );

  // "Typing" rides on a broadcast channel per conversation.
  useEffect(() => {
    if (!authedUser || !activeId) return () => {};
    if (typingChannel.current) typingChannel.current.close();
    typingChannel.current = openTypingChannel(activeId, me, () => {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 2500);
    });
    return () => {
      clearTimeout(typingTimer.current);
      setTyping(false);
      if (typingChannel.current) {
        typingChannel.current.close();
        typingChannel.current = null;
      }
    };
  }, [authedUser, activeId, me]);

  const active = conversations.find((item) => item.id === activeId) || null;

  if (!authedUser) {
    return (
      <main className={`container d-flex mb-4 ${classes.page}`}>
        <div className="w-100 text-center my-5 py-5">
          <FontAwesomeIcon
            icon={faComments}
            style={{ fontSize: "2.5rem", color: "var(--secondary-color)" }}
          />
          <p className="fw-semibold mt-3">سجّل الدخول الأول علشان تكلّم البائع.</p>
          <a
            href="?auth=login"
            className="d-inline-block mt-2 text-white text-decoration-none rounded-2 py-2 px-4 fw-semibold"
            style={{ backgroundColor: "var(--main-color)" }}
          >
            تسجيل الدخول
          </a>
        </div>
      </main>
    );
  }

  return (
    <main className={`container d-flex mb-4 ${classes.page}`}>
      <aside
        className={`d-flex flex-column align-items-start border-start d-lg-block bg-white overflow-auto scrollbar-none ${
          classes.aside
        } ${asideDisplayed ? "" : classes.hide}`}
      >
        <button
          className="px-2 py-1 mt-3 me-3 border-0 bg-transparent d-lg-none"
          style={{ fontSize: "1.2rem" }}
          onClick={handleToggleAside}
        >
          <FontAwesomeIcon icon={faClose} />
        </button>

        <div className="pt-lg-4 pt-2 flex-grow-1 overflow-auto scrollbar-none w-100">
          {loading ? (
            <Spinner
              side={36}
              color="var(--secondary-color)"
              className="mx-auto my-4"
            />
          ) : error ? (
            <p
              className="text-danger fw-semibold text-center px-3"
              style={{ fontSize: "0.9rem" }}
            >
              {error}
            </p>
          ) : conversations.length === 0 ? (
            <p
              className="text-sec fw-semibold text-center px-3 my-4"
              style={{ fontSize: "0.9rem" }}
            >
              مفيش محادثات لسه. افتح منتج ودوس «تواصل معي».
            </p>
          ) : (
            conversations.map((conversation) => (
              <Person
                key={conversation.id}
                conversation={conversation}
                active={active}
                setActive={openThread}
                onToggleAside={handleToggleAside}
              />
            ))
          )}
        </div>
      </aside>
      {active ? (
        <ChatArea
          style={chatAreaStyle}
          className="flex-grow-1"
          conversation={active}
          messages={messages}
          loading={threadLoading}
          typing={typing}
          tools={features.messageTools}
          onSend={handleSend}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onTyping={() =>
            typingChannel.current && typingChannel.current.notify()
          }
          onToggleAside={handleToggleAside}
        />
      ) : (
        <div
          className="position-relative flex-grow-1"
          style={{ flexBasis: "66%" }}
        >
          <button
            onClick={handleToggleAside}
            className="btn bg-sec text-white border-0 d-lg-none position-absolute start-50 top-50 translate-middle"
          >
            اضغط لبدء المحادثة
          </button>
          <h4 className="position-absolute d-none d-lg-block text-secondary start-50 top-50 translate-middle">
            اضغط لبدء المحادثة
          </h4>
        </div>
      )}
    </main>
  );
};

export default Chat;
