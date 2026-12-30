"use client";

import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faArrowRightArrowLeft,
  faMagnifyingGlass,
  faRightFromBracket,
  faSatelliteDish,
  faCloudArrowDown,
  faGear,
  type IconDefinition,
} from "@fortawesome/free-solid-svg-icons";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { springTransition } from "@/src/libs/motion";
import { twJoin } from "tailwind-merge";
import useFetch from "@/src/hooks/use-fetch";
import useModal from "@/src/hooks/useModal";
import Button from "../ui/Button";
import IconButton from "../ui/IconButton";
import Modal from "../Modal";
import Logo from "../brand/Logo";
import AlertBadge from "./AlertBadge";

const HIDDEN_PATHS = ["/login", "/setup"];

type NavItem = {
  href: string;
  label: string;
  icon: IconDefinition;
  /** Shows how many episodes are waiting. */
  hasAlerts?: boolean;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Transfers", icon: faArrowRightArrowLeft },
  { href: "/downloads", label: "Downloads", icon: faMagnifyingGlass },
  {
    href: "/trackers",
    label: "Trackers",
    icon: faSatelliteDish,
    hasAlerts: true,
  },
  { href: "/torrents", label: "Torrents", icon: faCloudArrowDown },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function Navigation() {
  const { fetchData } = useFetch();
  const logoutModal = useModal();
  const pathname = usePathname();
  const router = useRouter();

  async function handleLogout() {
    try {
      await fetchData("/api/auth/logout", { method: "POST" });
    } finally {
      logoutModal.onClose();
      router.push("/login");
      router.refresh();
    }
  }

  if (HIDDEN_PATHS.includes(pathname)) {
    return null;
  }

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border/70 glass">
        <div className="container-main h-14 px-4 flex items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Matcha"
            className="flex items-center shrink-0 -ml-1"
            tabIndex={-1}
          >
            {/* Just the mascot where the desktop tabs leave little room. */}
            <Logo className="sm:hidden md:inline-flex" />
            <Logo compact className="hidden sm:inline-flex md:hidden" />
          </Link>

          {/* Desktop tabs */}
          <nav className="hidden sm:flex items-center gap-1 rounded-full bg-surface-card/80 border border-border p-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={twJoin(
                    "relative px-3.5 h-8 flex items-center gap-2 rounded-full text-sm font-medium transition-colors duration-200",
                    active
                      ? "text-primary-foreground"
                      : "text-text-muted hover:text-text",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-pill"
                      className="absolute inset-0 rounded-full bg-primary shadow-glow"
                      transition={springTransition}
                    />
                  )}
                  <FontAwesomeIcon
                    icon={item.icon}
                    className="relative text-xs"
                  />
                  <span className="relative">{item.label}</span>
                  {item.hasAlerts && <AlertBadge className="relative" />}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-1">
            <Link
              href="/settings"
              title="Settings"
              aria-label="Settings"
              aria-current={
                isActive(pathname, "/settings") ? "page" : undefined
              }
              className="size-9 rounded-full flex items-center justify-center text-text-muted transition-colors duration-200 hover:bg-surface-hover hover:text-text aria-[current]:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-ring"
            >
              <FontAwesomeIcon icon={faGear} />
            </Link>
            <IconButton
              ariaLabel="Logout"
              icon={faRightFromBracket}
              onClick={logoutModal.onOpen}
              className="size-9 rounded-full flex items-center justify-center hover:bg-surface-hover"
            />
          </div>
        </div>
      </header>

      <Modal
        title="Log out"
        isOpen={logoutModal.isOpen}
        onClose={logoutModal.onClose}
        closeOnOutsideClick
        footer={
          <>
            <Button
              onClick={logoutModal.onClose}
              color="default"
              className="w-28"
            >
              Cancel
            </Button>
            <Button onClick={handleLogout} color="warning" className="w-28">
              Log out
            </Button>
          </>
        }
      >
        <p className="text-text-secondary">Are you sure you want to log out?</p>
      </Modal>
    </>
  );
}

/** Bottom tab bar, shown on small screens only. */
export function MobileTabBar() {
  const pathname = usePathname();

  if (HIDDEN_PATHS.includes(pathname)) {
    return null;
  }

  return (
    <nav className="sm:hidden shrink-0 border-t border-border/70 glass pb-[env(safe-area-inset-bottom)]">
      <ul className="grid grid-cols-4">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={twJoin(
                  "relative h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-200",
                  active ? "text-primary" : "text-text-muted",
                )}
              >
                {active && (
                  <motion.span
                    layoutId="tab-indicator"
                    className="absolute top-0 h-0.5 w-10 rounded-full bg-primary"
                    transition={springTransition}
                  />
                )}
                <motion.span
                  animate={{ scale: active ? 1.12 : 1 }}
                  transition={springTransition}
                >
                  <span className="relative">
                    <FontAwesomeIcon icon={item.icon} className="text-base" />
                    {item.hasAlerts && (
                      <AlertBadge className="absolute -top-2 left-3.5" />
                    )}
                  </span>
                </motion.span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
