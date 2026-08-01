"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { api, Chat } from "@/app/lib/api";
import ChatListTile from "@/app/components/ChatListTile";

export default function ChatGeralPage() {
  const router = useRouter();
  const [chats, setChats] = useState<Chat[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadChats();
  }, []);

  async function loadChats() {
    try {
      const data = await api.getChats();
      setChats(data);
    } catch (e) {
      console.error("Failed to load chats:", e);
    } finally {
      setLoading(false);
    }
  }

  const filtered = chats.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex-1 flex flex-col bg-surface">
      <header className="sticky top-0 z-10 bg-surface/80 backdrop-blur-md border-b border-outline-variant">
        <div className="flex items-center h-14 px-4">
          <h1 className="text-xl font-semibold text-primary tracking-tight">
            Nomade
          </h1>
          <div className="flex-1 mx-4">
            <input
              type="text"
              placeholder="Filter conversations..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-surface-container-lowest border border-outline-variant rounded-lg px-4 py-2 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary"
            />
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto p-4 pb-20">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <p className="text-on-surface-variant">Loading...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-64 gap-3">
            <p className="text-on-surface-variant text-lg">No conversations yet</p>
            <p className="text-on-surface-variant text-sm">
              Start a new chat to organize your knowledge
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((chat) => (
              <ChatListTile
                key={chat.id}
                chat={chat}
                onTap={() => router.push(`/chat/${chat.id}`)}
              />
            ))}
          </div>
        )}

        <div className="mt-8 flex flex-col items-center gap-2 py-8">
          <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center border border-outline-variant">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="w-5 h-5 text-primary"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
              />
            </svg>
          </div>
          <p className="text-outline text-xs tracking-widest font-semibold">
            END OF RECENT HISTORY
          </p>
        </div>
      </main>
    </div>
  );
}