import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ReduxProvider } from "@/frontend/store/ReduxProvider";
import { APP_DESCRIPTION, APP_NAME } from "@/shared/constants/app";
import "./globals.css";

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0e1515",
};

interface RootLayoutProps {
  children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en">
      <body>
        <ReduxProvider>{children}</ReduxProvider>
      </body>
    </html>
  );
}
