import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ZonoFit | One membership, gyms across the network",
  description: "Buy a ZonoFit membership, get credits, and book visits at partner gyms.",
};

import SplashGate from "@/components/splash/SplashGate";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className="antialiased bg-background text-foreground min-h-screen flex flex-col font-sans"
      >
        <SplashGate>
          <main className="flex-1">
            {children}
          </main>
        </SplashGate>
      </body>
    </html>
  );
}
