"use client";

import {
  Clapperboard,
  ChevronRight,
  ExternalLink,
  FileJson,
  LayoutDashboard,
  Library,
  ListPlus,
  LogOut,
  Menu,
  Users,
  Trophy,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, useRef } from "react";

const sections = [
  { href: "/admin", label: "Обзор", icon: LayoutDashboard },
  { href: "/admin/topics", label: "Квизы", icon: Library },
  { href: "/admin/topics?import=1", label: "Импорт JSON", icon: FileJson },
  { href: "/admin/questions", label: "Добавить вопрос", icon: ListPlus },
  { href: "/admin/teams", label: "Команды", icon: Trophy },
  { href: "/admin/profile", label: "Администраторы", icon: Users },
];

export function AdminNav({ username }: { username: string }) {
  const pathname = usePathname();
  const isImport =
    useSearchParams().get("import") === "1" && pathname === "/admin/topics";
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const section = isImport
    ? sections[2]
    : (sections.find(
        ({ href }) =>
          pathname === href ||
          (href !== "/admin" && pathname.startsWith(href + "/")),
      ) ?? sections[0]);
  const title = pathname.endsWith("/preview")
    ? "Предпросмотр"
    : pathname.endsWith("/new")
      ? "Создание"
      : pathname.startsWith("/admin/topics/")
        ? "Редактор квиза"
        : pathname.startsWith("/admin/questions/")
          ? "Редактор вопроса"
          : "";

  return (
    <>
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:bg-black focus:p-3"
        href="#admin-content"
      >
        К содержимому
      </a>
      <aside
        className="studio-rail"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            trigger.current?.focus();
          }
        }}
      >
        <div className="studio-logo">
          <Link href="/admin" onClick={() => setOpen(false)}>
            <Clapperboard size={22} /> CINEMUSIC
          </Link>
          <button
            ref={trigger}
            aria-label="Меню студии"
            aria-controls="studio-links"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <nav id="studio-links" aria-label="Студия" data-open={open}>
          <span className="studio-caption">Студия</span>
          {sections.map((item) => (
            <Link
              href={item.href}
              key={item.href}
              onClick={() => setOpen(false)}
              aria-current={section === item ? "page" : undefined}
            >
              <item.icon size={18} />
              {item.label}
            </Link>
          ))}
          <div className="mt-auto" />
          <Link href="/" target="_blank" rel="noopener noreferrer">
            <ExternalLink size={17} />
            На сайт
          </Link>
          <form action="/api/admin/logout" method="post">
            <button type="submit">
              <LogOut size={17} />
              Выйти
            </button>
          </form>
        </nav>
      </aside>
      <header className="studio-bar">
        <div className="flex items-center gap-2 min-w-0">
          <Link href="/admin">Студия</Link>
          <ChevronRight size={14} />
          <Link href={section.href}>{section.label}</Link>
          {title && (
            <>
              <ChevronRight size={14} />
              <span className="truncate">{title}</span>
            </>
          )}
        </div>
        <Link
          href="/admin/profile"
          className="flex items-center gap-3 max-w-[30%]"
        >
          <span className="truncate">{username}</span>
          <b>{username[0].toUpperCase()}</b>
        </Link>
      </header>
    </>
  );
}
