"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  ChevronDown,
  ShieldCheck,
  User,
  Bookmark,
  Smartphone,
  LogOut,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { isUserAdmin } from "@/lib/adminConfig";
import { subscribeUserProfile, getCachedUserProfile } from "@/services/userService";
import { UserProfile } from "@/types/user";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { Tooltip } from "@/components/ui/Tooltip";

interface NavUserMenuProps {
  onOpenAuthModal: () => void;
}

export const NavUserMenu: React.FC<NavUserMenuProps> = React.memo(function NavUserMenu({
  onOpenAuthModal,
}) {
  const { user, cachedUser, loading, logout } = useAuth();
  const currentUser = user || cachedUser;
  const activeUid = user?.uid || cachedUser?.uid;

  // Khởi tạo userProfile từ cache ngay lập tức để render avatar 0ms, không biến mất khi reload
  const [userProfile, setUserProfile] = useState<UserProfile | null>(() => {
    if (typeof window !== "undefined" && activeUid) {
      return getCachedUserProfile(activeUid);
    }
    return null;
  });
  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const userDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setUserProfile(activeUid ? getCachedUserProfile(activeUid) : null);
    if (!activeUid) {
      return;
    }
    const unsubProfile = subscribeUserProfile(activeUid, (p) => {
      setUserProfile(p);
    });
    return () => unsubProfile();
  }, [activeUid]);

  // Click outside and Escape key to close
  useEffect(() => {
    if (!showUserDropdown) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        userDropdownRef.current &&
        !userDropdownRef.current.contains(e.target as Node)
      ) {
        setShowUserDropdown(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowUserDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showUserDropdown]);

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
    "Thành viên Nanaflix";
  const effectiveEmail = user?.email || cachedUser?.email || "";

  if (loading && !currentUser) {
    return (
      <div
        className="hidden sm:inline-flex items-center w-[96px] h-8 sm:h-[34px] rounded-full bg-white/5 animate-pulse flex-shrink-0"
        aria-hidden="true"
      />
    );
  }

  if (!currentUser) {
    return (
      <div className="hidden sm:inline-flex items-center flex-shrink-0">
        <Tooltip
          content={
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Đăng nhập để lưu lịch sử, danh sách và bình luận</span>
            </div>
          }
          side="bottom"
          align="end"
        >
          <button
            type="button"
            onClick={onOpenAuthModal}
            aria-label="Đăng nhập tài khoản"
            className="inline-flex items-center gap-1.5 h-8 sm:h-[34px] px-3 rounded-full bg-white hover:bg-zinc-100 active:scale-[0.98] hover:-translate-y-0.5 active:translate-y-0 text-zinc-950 text-xs font-bold transition-all duration-200 shadow-md shadow-white/10 hover:shadow-lg hover:shadow-white/20 cursor-pointer flex-shrink-0 outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-black"
          >
            <svg className="w-3.5 h-3.5 flex-shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
            <span className="tracking-tight">Đăng nhập</span>
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <div ref={userDropdownRef} className="relative hidden sm:block flex-shrink-0" suppressHydrationWarning>
      <Tooltip
        content={effectiveDisplayName || effectiveEmail || "Tài khoản"}
        side="bottom"
        align="end"
        disabled={showUserDropdown}
      >
        <button
          type="button"
          onClick={() => setShowUserDropdown(!showUserDropdown)}
          aria-label={effectiveDisplayName || effectiveEmail || "Tài khoản"}
          className="group flex items-center gap-1.5 py-1 px-1 rounded-full hover:bg-white/[0.06] transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-netflix-red focus-visible:ring-offset-2 focus-visible:ring-offset-black"
        >
          <UserAvatar
            src={effectiveAvatar || undefined}
            name={effectiveDisplayName || effectiveEmail}
            sizeClassName="w-7 h-7 sm:w-8 sm:h-8 text-xs font-bold"
          />
          <ChevronDown
            size={13}
            className={`text-zinc-400 group-hover:text-white transition-transform duration-200 ${
              showUserDropdown ? "rotate-180 text-white" : ""
            }`}
          />
        </button>
      </Tooltip>

      {showUserDropdown && (
        <div className="absolute right-0 mt-2 w-56 bg-zinc-950/98 rounded-2xl shadow-2xl p-1.5 z-[100] backdrop-blur-xl animate-in fade-in zoom-in-95 duration-150 space-y-0.5">
          {/* HEADER: USER CARD & QUICK PROFILE ACCESS */}
          <Link
            href="/profile"
            onClick={() => setShowUserDropdown(false)}
            className="block px-2.5 py-2 mb-1 rounded-xl hover:bg-white/5 transition group"
          >
            <p className="text-xs font-bold text-white truncate group-hover:text-netflix-red transition">
              {effectiveDisplayName}
            </p>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">{effectiveEmail}</p>
            <div className="mt-1.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/[0.06] text-[10px] text-zinc-300 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Cloud Sync</span>
            </div>
          </Link>

          {isUserAdmin(effectiveEmail) && (
            <Link
              href="/admin"
              onClick={() => setShowUserDropdown(false)}
              className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-200 hover:text-white hover:bg-white/10 transition group"
            >
              <ShieldCheck size={14} className="text-zinc-400 group-hover:text-white shrink-0 transition-colors" />
              <span>Admin Panel</span>
            </Link>
          )}

          {/* 1. HỒ SƠ & CÀI ĐẶT TRÌNH PHÁT CLOUD (GOM THÀNH 1 ĐƯỜNG DẪN RIÊNG) */}
          <Link
            href="/profile"
            onClick={() => setShowUserDropdown(false)}
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:text-white hover:bg-white/10 transition font-medium group"
          >
            <User size={14} className="text-zinc-400 group-hover:text-white shrink-0 transition-colors" />
            <span>Hồ sơ & Cài đặt Cloud</span>
          </Link>

          {/* 2. DANH SÁCH & LỊCH SỬ XEM (MY-LIST) */}
          <Link
            href="/my-list"
            onClick={() => setShowUserDropdown(false)}
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:text-white hover:bg-white/10 transition font-medium group"
          >
            <Bookmark size={14} className="text-zinc-400 group-hover:text-white shrink-0 transition-colors" />
            <span>Danh sách & Lịch sử</span>
          </Link>

          {/* 3. CÀI ĐẶT ỨNG DỤNG PWA */}
          <button
            type="button"
            onClick={() => {
              setShowUserDropdown(false);
              if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("open-pwa-install"));
              }
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/10 transition cursor-pointer text-left group"
          >
            <Smartphone size={14} className="text-zinc-400 group-hover:text-white shrink-0 transition-colors" />
            <span>Cài đặt ứng dụng PWA</span>
          </button>

          {/* 4. ĐĂNG XUẤT */}
          <div className="border-t border-white/10 mt-1 pt-1">
            <button
              type="button"
              onClick={async () => {
                setShowUserDropdown(false);
                await logout();
              }}
              className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-red-400 hover:bg-white/[0.06] transition cursor-pointer text-left font-medium"
            >
              <LogOut size={14} className="shrink-0" />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
