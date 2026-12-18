// Live updates for the chat.
//
// Messages are rows in public.messages, and the table is published to
// Supabase Realtime (see supabase/chat.sql). This file opens one websocket for
// the whole app and hands every new message to whoever is listening; the page
// still reads its data through the normal client, so nothing else changes.
//
// Needs the package once:  npm install @supabase/supabase-js

import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = (process.env.REACT_APP_SUPABASE_URL || "").replace(
  /\/+$/,
  ""
);
const SUPABASE_KEY = process.env.REACT_APP_SUPABASE_ANON_KEY || "";
const SESSION_KEY = "chatBrokerSession";

let client = null;

const token = () => {
  try {
    const session = JSON.parse(window.localStorage.getItem(SESSION_KEY) || "null");
    return (session && session.access_token) || null;
  } catch (err) {
    return null;
  }
};

export const realtime = () => {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
};

// Returns a function that stops the subscription.
export const subscribeToNewMessages = (onMessage) => {
  const supabase = realtime();
  if (!supabase) return () => {};

  // Realtime enforces the same row-level security as the tables, so the socket
  // has to carry the signed-in person's token or every message is filtered out.
  const accessToken = token();
  if (accessToken) supabase.realtime.setAuth(accessToken);

  const channel = supabase
    .channel(`chat-broker-messages-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "messages" },
      (payload) => {
        if (payload && payload.new) onMessage(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

// A message that changed: edited, deleted, delivered or read. The ticks and
// the bubble update from here, without a refresh.
export const subscribeToMessageChanges = (onChange) => {
  const supabase = realtime();
  if (!supabase) return () => {};

  const accessToken = token();
  if (accessToken) supabase.realtime.setAuth(accessToken);

  const channel = supabase
    .channel(`chat-broker-changes-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "UPDATE", schema: "public", table: "messages" },
      (payload) => {
        if (payload && payload.new) onChange(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

// "Typing" is a broadcast, not a row: nothing to store, nothing to clean up.
// Returns a handle with notify() and close().
export const openTypingChannel = (conversationId, meId, onTyping) => {
  const supabase = realtime();
  if (!supabase) return { notify: () => {}, close: () => {} };

  const accessToken = token();
  if (accessToken) supabase.realtime.setAuth(accessToken);

  const channel = supabase.channel(`typing-${conversationId}`, {
    config: { broadcast: { self: false } },
  });

  channel.on("broadcast", { event: "typing" }, (message) => {
    const sender = message && message.payload && message.payload.sender;
    if (sender && String(sender) === String(meId)) return;
    onTyping();
  });

  channel.subscribe();

  let lastSent = 0;
  const notify = () => {
    const now = Date.now();
    if (now - lastSent < 1500) return; // one broadcast per 1.5s while typing
    lastSent = now;
    channel.send({
      type: "broadcast",
      event: "typing",
      payload: { sender: meId },
    });
  };

  return {
    notify,
    close: () => {
      supabase.removeChannel(channel);
    },
  };
};

// Any published table, row by row. Used by the notification bell.
export const subscribeToTable = (table, onRow) => {
  const supabase = realtime();
  if (!supabase) return () => {};

  const accessToken = token();
  if (accessToken) supabase.realtime.setAuth(accessToken);

  const channel = supabase
    .channel(`${table}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table },
      (payload) => {
        if (payload && payload.new) onRow(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};
