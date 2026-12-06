"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCheck,
  MoreHorizontal,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import {
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from "@/services/notificationService";
import { UserNotification } from "@/types/notification";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { Tooltip } from "@/components/ui/Tooltip";
import {
  formatNotificationTimeAgo as formatTimeAgo,
  useUserNotificationFeed,
} from "@/hooks/useUserNotificationFeed";

export const NavNotifications: React.FC = React.memo(function NavNotifications() {
  const router = useRouter();
  const { user } = useAuth();

  const [showNotifications, setShowNotifications] = useState(false);
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);

  const notificationRef = useRef<HTMLDivElement>(null);
  const {
    setUserNotifications,
    unreadCount: userUnreadCount,
    displayedNotifications,
    timelineGroups,
    getMovieName,
  } = useUserNotificationFeed(user?.uid, filterMode);

  // Click outside to close cả popup và options menu
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        notificationRef.current &&
        !notificationRef.current.contains(e.target as Node)
      ) {
        setShowNotifications(false);
        setShowOptionsMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const renderNotificationContent = (
    item: UserNotification,
    actorName: string,
    movieName: string
  ) => {
    const isReply = item.type === "comment_reply";
    const isReaction = item.type === "comment_reaction";

    if (isReply) {
      return (
        <p className="text-[13px] text-zinc-300 leading-snug line-clamp-3">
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
        <p className="text-[13px] text-zinc-300 leading-snug line-clamp-3">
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
      <p className="text-[13px] text-zinc-300 leading-snug line-clamp-3">
        <strong className="font-bold text-white">{item.title}</strong>
        {item.message && ` ${item.message}`}
      </p>
    );
  };

  return (
    <div ref={notificationRef} className="relative flex-shrink-0">
      <Tooltip content="Thông báo" side="bottom">
        <button
          type="button"
          onClick={() => {
            setShowNotifications((prev) => !prev);
            setShowOptionsMenu(false);
          }}
          aria-label="Thông báo"
          className="relative flex items-center justify-center h-9 w-9 rounded-full bg-transparent hover:bg-white/[0.08] text-zinc-300 hover:text-white transition-colors cursor-pointer flex-shrink-0 active:scale-95"
        >
          <Bell size={17} className="sm:hidden" />
          <Bell size={18} className="hidden sm:block" />
          {userUnreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 px-1 min-w-[15px] h-[15px] rounded-full bg-netflix-red text-white text-[9px] font-bold tabular-nums flex items-center justify-center shadow-sm">
              {userUnreadCount > 9 ? "9+" : userUnreadCount}
            </span>
          )}
        </button>
      </Tooltip>

      {/* NOTIFICATION POPUP DROPDOWN */}
      {showNotifications && (
        <div className="fixed sm:absolute top-[52px] sm:top-full mt-0 sm:mt-2 left-2 right-2 sm:left-auto sm:right-0 w-auto sm:w-[380px] md:w-[400px] max-w-sm sm:max-w-none mx-auto sm:mx-0 bg-zinc-950/98 border border-white/[0.08] backdrop-blur-2xl rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.95)] p-3.5 z-50 animate-in fade-in zoom-in-95 duration-150">
          {/* HEADER (TIÊU ĐỀ + NÚT 3 CHẤM ...) */}
          <div className="flex items-center justify-between px-1 pb-2">
            <h3 className="text-lg font-bold text-white tracking-tight">Thông báo</h3>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowOptionsMenu((prev) => !prev)}
                aria-label="Tùy chọn thông báo"
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <MoreHorizontal size={18} />
              </button>

              {/* THREE-DOTS CONTEXT MENU */}
              {showOptionsMenu && (
                <div className="absolute right-0 top-full mt-1.5 w-56 bg-zinc-900 border border-white/[0.08] rounded-xl shadow-2xl p-1 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <button
                    type="button"
                    onClick={async () => {
                      setShowOptionsMenu(false);
                      setUserNotifications((prev) =>
                        prev.map((item) => ({ ...item, isRead: true }))
                      );
                      if (user?.uid) await markAllNotificationsAsRead(user.uid);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-zinc-200 hover:text-white hover:bg-white/10 rounded-lg transition text-left cursor-pointer"
                  >
                    <CheckCheck size={15} className="text-zinc-400" />
                    <span>Đánh dấu tất cả là đã đọc</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* FILTER PILLS: "Tất cả" & "Chưa đọc" */}
          <div className="flex items-center gap-1.5 px-1 mb-2.5">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`px-3 py-1 rounded-full text-xs transition cursor-pointer ${
                filterMode === "all"
                  ? "bg-white text-zinc-950 font-semibold"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/10 hover:text-white font-medium"
              }`}
            >
              Tất cả
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("unread")}
              className={`px-3 py-1 rounded-full text-xs transition cursor-pointer ${
                filterMode === "unread"
                  ? "bg-white text-zinc-950 font-semibold"
                  : "bg-white/[0.06] text-zinc-300 hover:bg-white/10 hover:text-white font-medium"
              }`}
            >
              Chưa đọc
            </button>
          </div>

          {/* TIMELINE NOTIFICATION LIST */}
          <div className="space-y-3 max-h-[420px] overflow-y-auto overscroll-contain pr-0.5 scrollbar-none">
            {timelineGroups.map((group) => (
              <div key={group.label} className="space-y-0.5">
                <div className="flex items-center justify-between px-2 pt-1 pb-1">
                  <span className="text-base font-bold text-white">
                    {group.label}
                  </span>
                  {group.hasViewAll && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowNotifications(false);
                        router.push("/notifications");
                      }}
                      className="text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                    >
                      Xem tất cả
                    </button>
                  )}
                </div>

                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const itemAvatar = item.replierAvatar || item.image;
                    const actorName =
                      item.replierName ||
                      (item.title ? item.title.split(/\s+đã\s+/i)[0].trim() : "") ||
                      "Một thành viên";
                    const movieName = getMovieName(item);

                    return (
                      <div
                        key={item.id}
                        onClick={() => {
                          if (user && !item.isRead) {
                            setUserNotifications((prev) =>
                              prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
                            );
                            markNotificationAsRead(user.uid, item.id);
                          }
                          setShowNotifications(false);
                          const targetLink =
                            item.movieSlug && item.commentId
                              ? `/movies/${item.movieSlug}?highlightComment=${item.commentId}#comment-${item.commentId}`
                              : item.link ||
                                (item.movieSlug ? `/movies/${item.movieSlug}#comments` : "/");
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
                        }}
                        className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-pointer group relative"
                      >
                        {/* AVATAR */}
                        <div className="relative shrink-0 w-11 h-11 sm:w-12 sm:h-12">
                          <UserAvatar
                            src={itemAvatar || undefined}
                            name={actorName}
                            sizeClassName="w-11 h-11 sm:w-12 sm:h-12 text-sm font-bold"
                            className="rounded-full"
                          />
                        </div>

                        {/* INLINE FLOWING TEXT BODY */}
                        <div className="flex-1 min-w-0 pr-1">
                          {renderNotificationContent(item, actorName, movieName)}
                          <span
                            className={`text-xs mt-0.5 block font-medium ${
                              !item.isRead ? "text-zinc-200 font-semibold" : "text-zinc-500"
                            }`}
                          >
                            {formatTimeAgo(item.createdAt || Date.now())}
                          </span>
                        </div>

                        {/* UNREAD DOT */}
                        {!item.isRead && (
                          <span
                            className="w-2 h-2 rounded-full bg-netflix-red shrink-0 self-center mr-1"
                            aria-label="Chưa đọc"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            {displayedNotifications.length === 0 && (
              <div className="py-12 text-center text-zinc-400 text-xs flex flex-col items-center justify-center gap-2">
                <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center text-zinc-500">
                  <Bell size={24} />
                </div>
                <span className="font-semibold text-sm text-zinc-300">
                  {filterMode === "unread"
                    ? "Không có thông báo chưa đọc nào"
                    : "Bạn không có thông báo nào"}
                </span>
                {filterMode === "unread" && (
                  <button
                    type="button"
                    onClick={() => setFilterMode("all")}
                    className="text-xs text-zinc-200 hover:underline font-semibold mt-1 cursor-pointer"
                  >
                    Xem tất cả thông báo
                  </button>
                )}
              </div>
            )}
          </div>

          {/* BOTTOM BUTTON: "Xem thông báo trước đó" (CHUẨN FACEBOOK) */}
          {displayedNotifications.length > 0 && (
            <div className="pt-2 px-1">
              <button
                type="button"
                onClick={() => {
                  setShowNotifications(false);
                  router.push("/notifications");
                }}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-sm transition text-center cursor-pointer"
              >
                Xem thông báo trước đó
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
