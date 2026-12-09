import Link from "next/link";
import { LogIn, LogOut, Settings } from "lucide-react";

import { signOut } from "@/app/login/actions";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";

const cornerButton =
  "grid size-10 shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-soft)] hover:border-[var(--line-strong)]";

/** Settings, theme and sign in/out: the corner controls, shown in the sidebar's foot and the phone's top bar. */
function CornerControls({ email }: { email?: string }) {
  return (
    <>
      {email ? (
        <Link href="/settings" aria-label="設定" title="設定" className={cornerButton}>
          <Settings aria-hidden="true" size={17} />
        </Link>
      ) : null}
      <ThemeToggle />
      {email ? (
        <form action={signOut}>
          <button type="submit" aria-label="登出" title={`登出 ${email}`} className={cornerButton}>
            <LogOut aria-hidden="true" size={16} />
          </button>
        </form>
      ) : (
        <Link href="/login" className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface)] px-4 text-sm font-medium hover:border-[var(--line-strong)]">
          <LogIn aria-hidden="true" size={15} />
          登入
        </Link>
      )}
    </>
  );
}

function Brand() {
  return (
    <Link href="/" className="leading-none">
      <span className="block font-serif text-[21px] font-semibold tracking-[-0.01em]">Personal Feed</span>
      <span className="mt-1 block text-[11px] font-medium tracking-[0.16em] text-[var(--muted)] uppercase">Less, but better</span>
    </Link>
  );
}

/**
 * The app shell's navigation. Wide screens get a fixed left sidebar, phones a
 * top bar (brand and corner controls) plus a fixed bottom tab bar. The body
 * padding that keeps content clear of both lives in globals.css.
 */
export function AppHeader({ email }: { email?: string }) {
  const signedIn = Boolean(email);
  return (
    <>
      <div id="top" />
      <header className="border-b border-[var(--line)] lg:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-3 sm:px-8">
          <Brand />
          <div className="ml-auto flex items-center gap-2">
            <CornerControls email={email} />
          </div>
        </div>
      </header>

      <aside id="app-sidebar" className="fixed inset-y-0 left-0 z-20 hidden w-56 flex-col border-r border-[var(--line)] bg-[var(--background)] px-4 py-6 lg:flex">
        <div className="px-3">
          <Brand />
        </div>
        <nav aria-label="主要導覽" className="mt-8 flex flex-col gap-1">
          <NavLinks signedIn={signedIn} variant="sidebar" />
        </nav>
        <div className="mt-auto flex items-center gap-2 px-1">
          <CornerControls email={email} />
        </div>
      </aside>

      {signedIn ? (
        <nav
          id="app-tabbar"
          aria-label="主要導覽"
          className="fixed inset-x-0 bottom-0 z-20 flex border-t border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
        >
          <NavLinks signedIn variant="tabbar" />
        </nav>
      ) : null}
    </>
  );
}
