import type { Metadata, Viewport } from "next";
import "./globals.css";
import { figtree, jetbrainsMono } from "@/src/fonts";
import ConfigProvider from "@/src/providers/config-provider";
import SessionProvider from "@/src/providers/session-provider";
import Navigation, { MobileTabBar } from "../components/navigation/navigation";
import { ToastProvider } from "../providers/ToastProvider";
import { ModalProvider } from "../providers/ModalProvider";
import MotionProvider from "../providers/motion-provider";
import TrackerAlertsProvider from "../providers/tracker-alerts-provider";
import Splash from "../components/splash/Splash";

export const metadata: Metadata = {
  title: "Matcha",
  description: "Media files manager for Mochi",
};

export const viewport: Viewport = {
  themeColor: "#090b0a",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`h-lvh w-lvh font-sans ${figtree.variable} ${jetbrainsMono.variable}`}
      >
        <Splash />
        <MotionProvider>
          <ModalProvider>
            <ToastProvider>
              <ConfigProvider>
                <SessionProvider>
                  <TrackerAlertsProvider>
                    <div className="app-backdrop h-dvh w-dvw flex flex-col overflow-hidden text-text">
                      <Navigation />
                      <div className="flex-1 min-h-0 flex flex-col">
                        {children}
                      </div>
                      <MobileTabBar />
                    </div>
                  </TrackerAlertsProvider>
                </SessionProvider>
              </ConfigProvider>
            </ToastProvider>
          </ModalProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
