"use client";

import { Message, Tag } from "@/app/lib/api";

interface ChatBubbleProps {
  message: Message;
  tags: Tag[];
  onPin?: (tagId: string, messageId: string) => void;
  onUnpin?: (tagId: string, messageId: string) => void;
  onDelete?: (messageId: string) => void;
}

export default function ChatBubble({
  message,
  tags,
  onPin,
  onUnpin,
  onDelete,
}: ChatBubbleProps) {
  const [showActions, setShowActions] = useState(false);

  return (
    <div
      className={`flex ${message.is_own ? "justify-end" : "justify-start"}`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      <div
        className={`max-w-[75%] rounded-lg px-4 py-3 border border-outline-variant ${
          message.is_own
            ? "bg-surface-container-high rounded-br-sm"
            : "bg-surface-container rounded-bl-sm"
        }`}
      >
        <p className="text-sm text-on-surface leading-relaxed">
          {message.content}
        </p>
        <div className="flex items-center justify-between mt-2">
          <span className="text-[11px] text-outline">
            {new Date(message.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          {showActions && (
            <div className="flex gap-1 ml-2">
              {onDelete && (
                <button
                  onClick={() => onDelete(message.id)}
                  className="text-[10px] text-outline-variant hover:text-error px-1 py-0.5 rounded"
                >
                  Delete
                </button>
              )}
              {onPin && tags.length > 0 && (
                <select
                  onChange={(e) => {
                    if (e.target.value === "__unpin__") {
                      onUnpin?.(e.target.value, message.id);
                    } else {
                      onPin?.(e.target.value, message.id);
                    }
                    e.target.value = "";
                  }}
                  className="text-[10px] bg-surface-container-lowest text-on-surface-variant border border-outline-variant rounded px-1 py-0.5 focus:outline-none"
                >
                  <option value="">Pin...</option>
                  {tags.map((tag) => (
                    <option key={tag.id} value={tag.id}>
                      {tag.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}