"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { api, Chat, Message, Tag } from "@/app/lib/api";
import ChatBubble from "@/app/components/ChatBubble";

export default function ChatDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const router = useRouter();
  const [chat, setChat] = useState<Chat | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, [params.id]);

  async function loadData() {
    try {
      const [chatData, messagesData] = await Promise.all([
        api.getChat(params.id),
        api.getMessages(params.id),
      ]);
      setChat(chatData);
      setMessages(messagesData);
    } catch (e) {
      console.error("Failed to load chat:", e);
    } finally {
      setLoading(false);
    }
  }

  async function sendMessage() {
    const text = input.trim();
    if (!text) return;

    setInput("");
    try {
      const newMsg = await api.createMessage(params.id, {
        content: text,
        is_own: true,
      });
      setMessages((prev) => [...prev, newMsg]);
    } catch (e) {
      console.error("Failed to send message:", e);
    }
  }

  async function handlePin(tagId: string, messageId: string) {
    try {
      await api.pinMessage(params.id, tagId, messageId);
    } catch (e) {
      console.error("Failed to pin message:", e);
    }
  }

  async function handleUnpin(tagId: string, messageId: string) {
    try {
      await api.unpinMessage(params.id, tagId, messageId);
    } catch (e) {
      console.error("Failed to unpin message:", e);
    }
  }

  async function handleDeleteMessage(messageId: string) {
    try {
      await api.deleteMessage(params.id, messageId);
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (e) {
      console.error("Failed to delete message:", e);
    }
  }

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface">
        <p className="text-on-surface-variant">Loading...</p>
      </div>
    );
  }

  if (!chat) {
    return (
      <div className="flex-1 flex items-center justify-center bg-surface">
        <p className="text-on-surface-variant">Chat not found</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col bg-surface">
      <header className="sticky top-0 z-10 bg-surface/80 backdrop-blur-md border-b border-outline-variant">
        <div className="flex items-center h-14 px-4">
          <button
            onClick={() => router.back()}
            className="p-2 -ml-2 text-on-surface-variant hover:text-on-surface"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-6 h-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>
          <h2 className="text-lg font-semibold text-on-surface flex-1 truncate">
            {chat.name}
          </h2>
          <div className="flex gap-2">
            <button className="p-2 text-on-surface-variant hover:text-on-surface">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
            </button>
            <button className="p-2 text-on-surface-variant hover:text-on-surface">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z"
                />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg) => (
          <ChatBubble
            key={msg.id}
            message={msg}
            tags={tags}
            onPin={handlePin}
            onUnpin={handleUnpin}
            onDelete={handleDeleteMessage}
          />
        ))}
      </main>

      <footer className="border-t border-outline-variant bg-surface-container-low p-4">
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            placeholder="Write a note..."
            className="flex-1 bg-surface-container-high border border-outline-variant rounded-lg px-4 py-3 text-on-surface placeholder:text-outline text-sm focus:outline-none focus:border-primary"
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim()}
            className="p-3 rounded-full bg-primary text-on-primary hover:bg-primary/80 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
              />
            </svg>
          </button>
        </div>
      </footer>
    </div>
  );
}