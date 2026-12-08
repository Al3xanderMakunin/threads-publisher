import type { ReactNode } from "react";
import Link from "next/link";
import "./styles.css";

export const metadata = {
  title: "Threads Publisher",
  description: "Рабочее пространство для подготовки публикаций в Threads.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <a className="skip-link" href="#main-content">К содержанию</a>
        <header className="site-header">
          <nav className="site-nav frame" aria-label="Основная навигация">
            <Link className="brand" href="/">
              <span className="brand-mark" aria-hidden="true">@</span>
              Threads Publisher
            </Link>
            <Link className="nav-account" href="/account">Учётная запись <span aria-hidden="true">↗</span></Link>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
