"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  User,
  MessageSquare,
  ShieldCheck,
  LogOut,
  Smartphone,
  History,
  ChevronRight,
  Info,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { isUserAdmin } from "@/lib/adminConfig";
import { subscribeUserProfile, getCachedUserProfile } from "@/services/userService";
import { UserProfile } from "@/types/user";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { useBodyScrollLock } from "@/lib/scrollLock";

interface NavLinkItem {
  name: string;
  href: string;
  type: string | null;
  icon: LucideIcon;
  isLive: boolean;
  hideOnLg?: boolean;
}

interface NavMobileMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAuthModal: () => void;
  navLinks: NavLinkItem[];
  isLinkActive: (type: string | null) => boolean;
}

export const NavMobileMenu: React.FC<NavMobileMenuProps> = React.memo(function NavMobileMenu({
  isOpen,
  onClose,
  onOpenAuthModal,
  navLinks,
  isLinkActive,
}) {
  const { user, cachedUser, loading, logout } = useAuth();
  const currentUser = user || cachedUser;
  const activeUid = user?.uid || cachedUser?.uid;

  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    if (typeof window !== "undefined" && activeUid) {
      return getCachedUserProfile(activeUid);
    }
    return null;
  });

  useBodyScrollLock(isOpen);

  useEffect(() => {
    setUserProfile(activeUid ? getCachedUserProfile(activeUid) : null);
    if (!activeUid) {
      return;
    }
    const unsub = subscribeUserProfile(activeUid, (p) => {
      setUserProfile(p);
    });
    return () => unsub();
  }, [activeUid]);

  if (!isOpen) return null;

  const effectiveAvatar =
    userProfile?.customAvatar ||
    userProfile?.photoURL ||
    user?.photoURL ||
    cachedUser?.photoURL ||
    "";
  const effectiveDisplayName =
    userProfile?.displayName ||
    user?.displayName ||
    cachedUser?.displayName ||
    "Hồ sơ";
  const effectiveEmail = user?.email || cachedUser?.email || "";
  const isAdmin = isUserAdmin(effectiveEmail);

  return (
    <>
      {/* BACKDROP: Phủ toàn bộ màn hình phía dưới Navbar, trên page content nhưng dưới menu */}
      <div
        className="fixed inset-0 top-[calc(3.5rem+env(safe-area-inset-top,0px))] sm:top-[calc(4rem+env(safe-area-inset-top,0px))] bg-black/75 backdrop-blur-xs z-40 overscroll-none touch-none lg:hidden animate-in fade-in duration-150 transform-gpu"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        data-mobile-menu
        role="navigation"
        aria-label="Menu điều hướng di động"
        className="relative w-full z-50 lg:hidden bg-zinc-950/98 backdrop-blur-xl px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] animate-in slide-in-from-top-2 fade-in duration-200 transform-gpu will-change-transform overflow-y-auto shadow-[0_24px_48px_rgba(0,0,0,0.85)] overscroll-contain max-h-[calc(100dvh-3.5rem-env(safe-area-inset-top,0px))] scroll-momentum"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        <div className="flex flex-col gap-3">
          {/* 1. TÀI KHOẢN NGƯỜI DÙNG */}
          <div className="p-3.5 rounded-2xl bg-zinc-900/80">
            {loading && !currentUser ? (
              <div className="flex items-center gap-3 animate-pulse py-0.5">
                <div className="w-10 h-10 rounded-full bg-white/10 shrink-0" />
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="h-4 w-28 bg-white/10 rounded" />
                  <div className="h-3 w-40 bg-white/5 rounded" />
                </div>
              </div>
            ) : currentUser ? (
              <div>
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <UserAvatar
                      src={effectiveAvatar || undefined}
                      name={effectiveDisplayName || effectiveEmail}
                      sizeClassName="w-10 h-10 text-sm font-bold"
                      className="shadow-md shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-white truncate leading-snug">
                        {effectiveDisplayName}
                      </p>
                      <p className="text-[11px] text-zinc-400 truncate leading-snug">
                        {effectiveEmail}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      onClose();
                      await logout();
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-xl text-xs font-medium text-zinc-400 hover:text-red-400 hover:bg-white/[0.06] transition-colors active:scale-95 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    <LogOut size={13} className="shrink-0" />
                    <span>Đăng xuất</span>
                  </button>
                </div>

                <div
                  className={`grid gap-1.5 mt-3 pt-2.5 border-t border-white/[0.06] ${
                    isAdmin ? "grid-cols-3" : "grid-cols-2"
                  }`}
                >
                  <Link
                    href="/profile"
                    prefetch={false}
                    onClick={onClose}
                    className="flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-zinc-200 bg-white/[0.05] hover:bg-white/[0.1] hover:text-white transition-colors active:scale-95 cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    <User size={13} className="text-zinc-400 shrink-0" />
                    <span className="truncate">
                      {isAdmin ? "Hồ sơ" : "Hồ sơ & Cài đặt"}
                    </span>
                  </Link>
                  <Link
                    href="/my-list?tab=comments"
                    prefetch={false}
                    onClick={onClose}
                    className="flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-zinc-200 bg-white/[0.05] hover:bg-white/[0.1] hover:text-white transition-colors active:scale-95 cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                  >
                    <MessageSquare size={13} className="text-zinc-400 shrink-0" />
                    <span className="truncate">Bình luận</span>
                  </Link>
                  {isAdmin && (
                    <Link
                      href="/admin"
                      prefetch={false}
                      onClick={onClose}
                      className="flex items-center justify-center gap-1.5 min-h-[38px] px-2.5 rounded-xl text-xs font-semibold text-zinc-200 bg-white/[0.05] hover:bg-white/[0.1] hover:text-white transition-colors active:scale-95 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                    >
                      <ShieldCheck size={13} className="text-zinc-400 shrink-0" />
                      <span className="truncate">Admin</span>
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <p className="text-xs text-zinc-300 mb-3 leading-relaxed">
                  Đăng nhập để lưu tiến trình &amp; đồng bộ xem phim
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuthModal();
                  }}
                  className="w-full min-h-[42px] py-2.5 px-3 rounded-xl bg-white text-zinc-950 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-md hover:bg-zinc-100 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  <span>Đăng nhập với Google</span>
                </button>
              </div>
            )}
          </div>

          {/* 2. DANH MỤC ĐIỀU HƯỚNG CHÍNH (NHÓM TRONG 1 SURFACE) */}
          <div className="grid grid-cols-2 gap-1 p-1.5 rounded-2xl bg-zinc-900/55">
            {navLinks.map((link) => {
              const active = isLinkActive(link.type);
              const IconComp = link.icon;
              const displayName =
                link.name === "Danh sách của tôi" ? "Danh sách" : link.name;
              return (
                <Link
                  key={link.name}
                  href={link.href}
                  prefetch={false}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={`min-h-[42px] px-3 text-xs transition-colors flex items-center gap-2.5 rounded-xl min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 ${
                    active
                      ? "bg-white/[0.11] text-white font-bold"
                      : "text-zinc-300 hover:text-white hover:bg-white/[0.06] font-medium"
                  }`}
                >
                  <IconComp
                    size={15}
                    className={`shrink-0 ${
                      active ? "text-netflix-red" : "text-zinc-400"
                    }`}
                  />
                  <span className="truncate whitespace-nowrap">{displayName}</span>
                  {link.isLive && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded-md bg-netflix-red text-white font-bold uppercase ml-auto tracking-wider shrink-0">
                      LIVE
                    </span>
                  )}
                </Link>
              );
            })}
          </div>

          {/* 3. TIỆN ÍCH & THÔNG TIN */}
          <div className="p-1.5 rounded-2xl bg-zinc-900/55">
            <div className="grid grid-cols-2 gap-1">
              <Link
                href="/my-list?tab=history"
                prefetch={false}
                onClick={onClose}
                className="flex items-center gap-2.5 min-h-[48px] px-3 py-2 rounded-xl hover:bg-white/[0.07] text-white transition-colors text-left active:scale-[0.98] min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <History size={16} className="text-zinc-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zinc-100 truncate leading-snug">
                    Lịch sử xem
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate leading-snug">
                    Đã xem gần đây
                  </div>
                </div>
              </Link>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  if (typeof window !== "undefined") {
                    window.dispatchEvent(new CustomEvent("open-pwa-install"));
                  }
                }}
                className="flex items-center gap-2.5 min-h-[48px] px-3 py-2 rounded-xl hover:bg-white/[0.07] text-white transition-colors text-left active:scale-[0.98] cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <Smartphone size={16} className="text-zinc-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-zinc-100 truncate leading-snug">
                    Cài đặt App
                  </div>
                  <div className="text-[11px] text-zinc-400 truncate leading-snug">
                    Mobile &amp; PC
                  </div>
                </div>
              </button>
            </div>

            <div className="mt-1 pt-1 border-t border-white/[0.06]">
              <Link
                href="/about"
                prefetch={false}
                onClick={onClose}
                className="min-h-[40px] px-3 text-xs font-medium text-zinc-300 hover:text-white flex items-center justify-between rounded-xl hover:bg-white/[0.07] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <div className="flex items-center gap-2.5">
                  <Info size={14} className="text-zinc-400 shrink-0" />
                  <span>Giới thiệu Nanaflix</span>
                </div>
                <ChevronRight size={14} className="text-zinc-500 shrink-0" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
});
