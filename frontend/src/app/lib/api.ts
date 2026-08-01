const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
    ...options,
  });

  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }

  return res.json();
}

export interface Chat {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface Message {
  id: string;
  chat_id: string;
  content: string;
  is_own: boolean;
  created_at: string;
}

export interface Tag {
  id: string;
  chat_id: string;
  name: string;
  created_at: string;
}

export interface CreateChatRequest {
  name: string;
}

export interface CreateMessageRequest {
  content: string;
  is_own: boolean;
}

export interface CreateTagRequest {
  name: string;
}

export const api = {
  getChats: () => request<Chat[]>("/api/chats"),
  createChat: (data: CreateChatRequest) =>
    request<Chat>("/api/chats", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  getChat: (id: string) => request<Chat>(`/api/chats/${id}`),
  updateChat: (id: string, data: Partial<CreateChatRequest>) =>
    request<Chat>(`/api/chats/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteChat: (id: string) =>
    request<void>(`/api/chats/${id}`, { method: "DELETE" }),
  getMessages: (chatId: string) =>
    request<Message[]>(`/api/chats/${chatId}/messages`),
  createMessage: (chatId: string, data: CreateMessageRequest) =>
    request<Message>(`/api/chats/${chatId}/messages`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteMessage: (chatId: string, messageId: string) =>
    request<void>(`/api/chats/${chatId}/messages/${messageId}`, {
      method: "DELETE",
    }),
  createTag: (chatId: string, data: CreateTagRequest) =>
    request<Tag>(`/api/chats/${chatId}/tags`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteTag: (chatId: string, tagId: string) =>
    request<void>(`/api/chats/${chatId}/tags/${tagId}`, {
      method: "DELETE",
    }),
  pinMessage: (chatId: string, tagId: string, messageId: string) =>
    request<void>(`/api/chats/${chatId}/tags/${tagId}/messages/${messageId}`, {
      method: "POST",
    }),
  unpinMessage: (chatId: string, tagId: string, messageId: string) =>
    request<void>(`/api/chats/${chatId}/tags/${tagId}/messages/${messageId}`, {
      method: "DELETE",
    }),
  getSummary: (chatId: string) =>
    request<{ summary: string; message_count: number }>(
      `/api/chats/${chatId}/summary`
    ),
};