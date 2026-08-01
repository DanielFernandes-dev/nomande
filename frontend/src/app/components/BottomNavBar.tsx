"use client";

import { usePathname } from "next/navigation";

const navItems = [
  { href: "/", label: "Inicio", icon: "chat-bubble" },
  { href: "/explore", label: "Explorar", icon: "search" },
  { href: "/profile", label: "Perfil", icon: "person" },
];

export default function BottomNavBar() {
  const pathname = usePathname();

  return (
    <nav className="fixed bottom-0 left-0 right-0 h-16 bg-surface border-t border-outline-variant flex items-center justify-around z-20">
      {navItems.map((item) => {
        const isActive = pathname === item.href;
        return (
          <a
            key={item.href}
            href={item.href}
            className="flex flex-col items-center gap-1 px-3 py-1 rounded-full transition-colors"
            style={{
              backgroundColor: isActive
                ? "var(--secondary-container)"
                : "transparent",
            }}
          >
            <span
              className={`text-sm ${
                isActive
                  ? "text-on-secondary-container"
                  : "text-on-surface-variant"
              }`}
            >
              {item.label}
            </span>
          </a>
        );
      })}
    </nav>
  );
}