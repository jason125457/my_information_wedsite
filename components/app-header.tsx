import Link from "next/link";
import { LogIn, LogOut, Settings } from "lucide-react";

import { signOut } from "@/app/login/actions";
import { NavLinks } from "@/components/nav-links";
import { ThemeToggle } from "@/components/theme-toggle";

const cornerButton =
  "grid size-10 shrink-0 place-items-center rounded-full border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-soft)] hover:border-[var(--line-strong)]";

/** Settings, theme and sign in/out: the corner controls at the right of the top bar. */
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

/**
 * The app shell's navigation. Tablets and computers (≥768px) get a sticky top
 * bar with the five sections; phones get a plain top bar (brand and corner
 * controls) plus a fixed bottom tab bar, within thumb reach. The phone's top bar
 * does not stick and starts below the status bar: iOS blurs whatever sits under
 * it. The body padding that keeps content clear of the tab bar is in globals.css.
 */
export function AppHeader({ email }: { email?: string }) {
  const signedIn = Boolean(email);
  return (
    <>
      <header
        id="top"
        className="z-20 border-b border-[var(--line)] pt-[env(safe-area-inset-top)] md:sticky md:top-0 md:bg-[color-mix(in_srgb,var(--background)_88%,transparent)] md:backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-6xl items-center gap-x-6 px-5 py-3 sm:px-8">
          <Link href="/" className="shrink-0 leading-none">
            <span className="block font-serif text-[21px] font-semibold tracking-[-0.01em]">Personal Feed</span>
            <span className="mt-1 block text-[11px] font-medium tracking-[0.16em] text-[var(--muted)] uppercase">Less, but better</span>
          </Link>
          <nav aria-label="主要導覽" className="hidden gap-1 md:flex">
            <NavLinks signedIn={signedIn} variant="top" />
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <CornerControls email={email} />
          </div>
        </div>
      </header>

      {signedIn ? (
        <nav
          id="app-tabbar"
          aria-label="主要導覽"
          className="fixed inset-x-0 bottom-0 z-20 flex border-t border-[var(--line)] bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
        >
          <NavLinks signedIn variant="tabbar" />
        </nav>
      ) : null}
    </>
  );
}
