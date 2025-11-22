export const metadata = {
  title: "Agentic Desktop Assistant",
  description: "Web UI connecting to a local desktop connector",
};

import "./globals.css";

export default function RootLayout({ children }) {
  return (
    <html lang="en" dir="ltr">
      <body>{children}</body>
    </html>
  );
}

