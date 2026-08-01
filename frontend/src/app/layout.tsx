import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import BottomNavBar from "@/app/components/BottomNavBar";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Nomade",
  description: "Knowledge management based on conversations",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full">
      <body className={`${inter.className} h-full flex flex-col`}>
        <div className="flex-1 flex flex-col pb-16">
          {children}
        </div>
        <BottomNavBar />
      </body>
    </html>
  );
}