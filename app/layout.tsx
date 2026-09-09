import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoadPace",
  description: "Paid-by-the-mile trucking scoreboard for mileage, gross pay, and pace.",
  applicationName: "RoadPace",
  appleWebApp: {
    capable: true,
    title: "RoadPace",
    statusBarStyle: "black-translucent"
  },
  icons: {
    icon: "/icons/roadpace.svg",
    apple: "/icons/roadpace.svg"
  }
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
