"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  MoreHorizontal,
  ChevronRight,
  Trash2,
  LogIn,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  markNotificationAsRead,
  markAllNotificationsAsRead,
  deleteNotification,
} from "@/services/notificationService";
import { UserNotification } from "@/types/notification";
import { UserAvatar } from "@/components/ui/UserAvatar";
import {
  formatNotificationTimeAgo as formatTimeAgo,
  useUserNotificationFeed,
} from "@/hooks/useUserNotificationFeed";

export function NotificationsClient() {
  const router = useRouter();
  const { user, loading } = useAuth();

  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [showGlobalMenu, setShowGlobalMenu] = useState(false);
  const [activeItemMenuId, setActiveItemMenuId] = useState<string | null>(null);

  const globalMenuRef = useRef<HTMLDivElement>(null);
  const itemMenuRef = useRef<HTMLDivElement>(null);
  const {
    setUserNotifications,
    dedupedNotifications,
    unreadCount,
    displayedNotifications,
    timelineGroups,
    getMovieName,
  } = useUserNotificationFeed(user?.uid, filterMode);

  // Click outside để đóng menu
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (globalMenuRef.current && !globalMenuRef.current.contains(e.target as Node)) {
        setShowGlobalMenu(false);
      }
      if (itemMenuRef.current && !itemMenuRef.current.contains(e.target as Node)) {
        setActiveItemMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkAllRead = async () => {
    setShowGlobalMenu(false);
    setUserNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (user?.uid) {
      await markAllNotificationsAsRead(user.uid);
    }
  };

  const handleDeleteItem = async (e: React.MouseEvent, notifId: string) => {
    e.stopPropagation();
    setActiveItemMenuId(null);
    setUserNotifications((prev) => prev.filter((n) => n.id !== notifId));
    if (user?.uid) {
      await deleteNotification(user.uid, notifId);
    }
  };

  const handleNotificationClick = (item: UserNotification) => {
    if (user?.uid && !item.isRead) {
      setUserNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      markNotificationAsRead(user.uid, item.id);
    }

    const targetLink =
      item.link ||
      (item.movieSlug
        ? item.commentId
          ? `/movies/${item.movieSlug}?highlightComment=${item.commentId}#comment-${item.commentId}`
          : `/movies/${item.movieSlug}#comments`
        : "/");

    router.push(targetLink);

    if (item.commentId && typeof window !== "undefined") {
      const fireHighlight = () => {
        window.dispatchEvent(
          new CustomEvent("nanaflix-highlight-comment", {
            detail: { commentId: item.commentId },
          })
        );
      };
      fireHighlight();
      setTimeout(fireHighlight, 200);
      setTimeout(fireHighlight, 600);
    }
  };

  // Nội dung thông báo gọn gàng chuẩn YouTube
  const renderItemText = (item: UserNotification, actorName: string, movieName: string) => {
    const isReply = item.type === "comment_reply";
    const isReaction = item.type === "comment_reaction";

    if (isReply) {
      return (
        <p className="text-sm sm:text-[15px] text-zinc-300 leading-snug line-clamp-3">
          <strong className="font-bold text-white hover:underline">{actorName}</strong>
          {" đã phản hồi bình luận của bạn"}
          {movieName && (
            <>
              {" trong phim "}
              <strong className="font-bold text-white hover:underline">{movieName}</strong>
              {item.episodeName && <span className="text-zinc-300"> ({item.episodeName})</span>}
            </>
          )}
          {item.message ? `: "${item.message}"` : "."}
        </p>
      );
    }

    if (isReaction) {
      return (
        <p className="text-sm sm:text-[15px] text-zinc-300 leading-snug line-clamp-3">
          <strong className="font-bold text-white hover:underline">{actorName}</strong>
          {" đã thích bình luận của bạn"}
          {movieName && (
            <>
              {" trong phim "}
              <strong className="font-bold text-white hover:underline">{movieName}</strong>
            </>
          )}
          {item.message ? `: "${item.message}"` : "."}
        </p>
      );
    }

    return (
      <p className="text-sm sm:text-[15px] text-zinc-300 leading-snug line-clamp-3">
        <strong className="font-bold text-white">{item.title}</strong>
        {item.message && ` ${item.message}`}
      </p>
    );
  };

  if (loading) {
    return (
      <div className="min-h-[50dvh] flex flex-col items-center justify-center">
        <div className="w-10 h-10 border-2 border-netflix-red border-t-transparent rounded-full animate-spin mb-3" />
        <p className="text-xs text-zinc-400">Đang tải thông báo...</p>
      </div>
    );
  }

  // Màn hình khi chưa đăng nhập
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center space-y-6">
        <div className="w-20 h-20 rounded-full bg-zinc-900 flex items-center justify-center mx-auto shadow-2xl">
          <Bell className="w-10 h-10 text-netflix-red" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl font-black text-white tracking-tight">Yêu cầu đăng nhập</h1>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Vui lòng đăng nhập để xem thông báo phản hồi bình luận, biểu cảm và tương tác từ cộng đồng xem phim Nanaflix.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("open-auth-modal"));
              }
            }}
            className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-netflix-red hover:brightness-110 active:brightness-95 text-white font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập ngay</span>
          </button>
          <Link
            href="/"
            className="w-full sm:w-auto px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition text-center"
          >
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[680px] mx-auto px-4 sm:px-6 space-y-4">
      {/* 1. BREADCRUMB */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-zinc-400">
        <Link href="/" prefetch={false} className="hover:text-white transition">
          Trang chủ
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-zinc-200 font-semibold">Thông báo</span>
      </nav>

      {/* MAIN NOTIFICATIONS FEED CARD */}
      <div className="rounded-2xl bg-zinc-900/75 p-4 sm:p-6 shadow-xl space-y-4">
        {/* HEADER: TIÊU ĐỀ + NÚT 3 CHẤM MENU */}
        <div className="flex items-center justify-between pb-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Thông báo
            </h1>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded bg-white/[0.08] text-zinc-200 text-xs font-semibold font-sans tabular-nums">
                {unreadCount} mới
              </span>
            )}
          </div>

          <div ref={globalMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setShowGlobalMenu((prev) => !prev)}
              aria-label="Tùy chọn thông báo"
              className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer active:scale-95"
            >
              <MoreHorizontal size={20} />
            </button>

            {/* CONTEXT MENU */}
            {showGlobalMenu && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-zinc-950 border border-white/[0.08] rounded-xl shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="w-full flex items-center gap-3 px-3 py-2.5 text-xs font-semibold text-zinc-200 hover:text-white hover:bg-white/10 rounded-lg transition text-left cursor-pointer"
                >
                  <CheckCheck size={16} className="text-zinc-400" />
                  <span>Đánh dấu tất cả là đã đọc</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* FILTER PILLS: "Tất cả" & "Chưa đọc" */}
        <div className="flex items-center gap-2 pb-3 border-b border-white/[0.08]">
          <button
            type="button"
            onClick={() => setFilterMode("all")}
            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm transition cursor-pointer ${
              filterMode === "all"
                ? "bg-white text-zinc-950 font-semibold"
                : "bg-white/[0.06] text-zinc-300 hover:bg-white/10 hover:text-white font-medium"
            }`}
          >
            Tất cả ({dedupedNotifications.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode("unread")}
            className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm transition cursor-pointer ${
              filterMode === "unread"
                ? "bg-white text-zinc-950 font-semibold"
                : "bg-white/[0.06] text-zinc-300 hover:bg-white/10 hover:text-white font-medium"
            }`}
          >
            Chưa đọc ({unreadCount})
          </button>
        </div>

        {/* TIMELINE NOTIFICATION GROUPS */}
        <div className="space-y-4">
          {timelineGroups.map((group) => (
            <div key={group.label} className="space-y-1">
              <h2 className="text-sm font-bold text-zinc-400 px-2 pt-1 pb-1">
                {group.label}
              </h2>

              <div className="space-y-1">
                {group.items.map((item) => {
                  const itemAvatar = item.replierAvatar || item.image;
                  const actorName =
                    item.replierName ||
                    (item.title ? item.title.split(/\s+đã\s+/i)[0].trim() : "") ||
                    "Một thành viên";
                  const movieName = getMovieName(item);
                  const isItemMenuOpen = activeItemMenuId === item.id;

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleNotificationClick(item)}
                      className={`relative flex items-center gap-3.5 p-3 rounded-2xl transition-all cursor-pointer group ${
                        !item.isRead
                          ? "bg-white/[0.06] hover:bg-white/[0.1]"
                          : "hover:bg-white/[0.05]"
                      }`}
                    >
                      {/* AVATAR */}
                      <div className="relative shrink-0 w-12 h-12 sm:w-13 sm:h-13">
                        <UserAvatar
                          src={itemAvatar || undefined}
                          name={actorName}
                          sizeClassName="w-12 h-12 sm:w-13 sm:h-13 text-base font-bold"
                          className="rounded-full"
                        />
                      </div>

                      {/* INLINE FLOWING TEXT BODY */}
                      <div className="flex-1 min-w-0 pr-2">
                        {renderItemText(item, actorName, movieName)}
                        <span
                          className={`text-xs mt-1 block font-medium ${
                            !item.isRead ? "text-zinc-200 font-semibold" : "text-zinc-500"
                          }`}
                        >
                          {formatTimeAgo(item.createdAt || Date.now())}
                        </span>
                      </div>

                      {/* RIGHT ACTIONS: UNREAD DOT & 3-DOTS ACTION */}
                      <div className="flex items-center gap-2 shrink-0">
                        {!item.isRead && (
                          <span
                            className="w-2.5 h-2.5 rounded-full bg-netflix-red"
                            aria-label="Chưa đọc"
                          />
                        )}

                        <div
                          ref={isItemMenuOpen ? itemMenuRef : null}
                          className="relative"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveItemMenuId(isItemMenuOpen ? null : item.id);
                            }}
                            className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition opacity-0 group-hover:opacity-100 cursor-pointer"
                            aria-label="Tùy chọn"
                          >
                            <MoreHorizontal size={18} />
                          </button>

                          {/* ITEM DROPDOWN MENU */}
                          {isItemMenuOpen && (
                            <div className="absolute right-0 top-full mt-1.5 w-48 bg-[#242526] rounded-xl shadow-2xl p-1 z-50 animate-in fade-in zoom-in-95 duration-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveItemMenuId(null);
                                  if (user?.uid) {
                                    setUserNotifications((prev) =>
                                      prev.map((n) =>
                                        n.id === item.id ? { ...n, isRead: !n.isRead } : n
                                      )
                                    );
                                    if (!item.isRead) {
                                      markNotificationAsRead(user.uid, item.id);
                                    }
                                  }
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:text-white hover:bg-white/10 rounded-lg transition text-left cursor-pointer"
                              >
                                <CheckCheck size={14} className="text-zinc-400" />
                                <span>{item.isRead ? "Đánh dấu là chưa đọc" : "Đánh dấu là đã đọc"}</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => handleDeleteItem(e, item.id)}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition text-left cursor-pointer"
                              >
                                <Trash2 size={14} className="text-red-400" />
                                <span>Gỡ thông báo này</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {displayedNotifications.length === 0 && (
            <div className="py-16 text-center text-zinc-400 text-xs flex flex-col items-center justify-center gap-3">
              <div className="w-16 h-16 rounded-full bg-white/5 flex items-center justify-center text-zinc-500 shadow-inner">
                <Bell size={32} />
              </div>
              <div className="space-y-1">
                <span className="font-bold text-base text-zinc-200 block">
                  {filterMode === "unread"
                    ? "Không có thông báo chưa đọc nào"
                    : "Bạn không có thông báo nào"}
                </span>
                <p className="text-xs text-zinc-500 max-w-xs mx-auto">
                  Khi người khác phản hồi bình luận hoặc thả cảm xúc vào nhận xét của bạn, thông báo sẽ xuất hiện tại đây.
                </p>
              </div>
              {filterMode === "unread" && (
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className="px-4 py-1.5 rounded-full bg-[#1877f2] hover:brightness-110 text-white font-bold text-xs mt-2 transition cursor-pointer"
                >
                  Xem tất cả thông báo
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

