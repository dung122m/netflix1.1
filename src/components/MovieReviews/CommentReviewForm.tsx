"use client";

import React, { useState } from "react";
import {
  Send,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { UserAvatar } from "@/components/ui/UserAvatar";
import { MovieComment } from "@/types/comment";

const QUICK_TAGS = [
  "Siêu phẩm đáng xem",
  "Xúc động",
  "Giải trí cuối tuần",
  "Hài hước",
  "Diễn xuất 10/10",
  "Plot twist bất ngờ",
];

interface CommentReviewFormProps {
  formRef: React.RefObject<HTMLFormElement | null>;
  content: string;
  setContent: React.Dispatch<React.SetStateAction<string>>;
  scopeEpisode: "all" | "episode";
  setScopeEpisode: (s: "all" | "episode") => void;
  currentEpisodeName?: string;
  isSeries?: boolean;
  isSubmitting: boolean;
  editingComment: MovieComment | null;
  effectiveAvatar?: string;
  effectiveDisplayName: string;
  onSubmit: (e: React.FormEvent) => void;
  onCancelEdit: () => void;
}

export const CommentReviewForm: React.FC<CommentReviewFormProps> = ({
  formRef,
  content,
  setContent,
  scopeEpisode,
  setScopeEpisode,
  currentEpisodeName,
  isSeries = false,
  isSubmitting,
  editingComment,
  effectiveAvatar,
  effectiveDisplayName,
  onSubmit,
  onCancelEdit,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const showEpisodeScope = Boolean(isSeries && currentEpisodeName);
  const isExpanded = Boolean(isFocused || editingComment || content.trim().length > 0);

  return (
    <form
      ref={formRef}
      onSubmit={onSubmit}
      onFocusCapture={() => setIsFocused(true)}
      className="transition-all"
    >
      {/* Existing Comment Editing Banner */}
      {editingComment && (
        <div className="flex items-center justify-between gap-2 bg-white/[0.06] rounded-xl px-3.5 py-2 mb-3 text-xs text-zinc-200">
          <span>Đang chỉnh sửa bình luận của bạn.</span>
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-zinc-400 hover:text-white transition underline underline-offset-2 shrink-0 cursor-pointer"
          >
            Hủy
          </button>
        </div>
      )}

      {/* Compact inline avatar + textarea */}
      <div className="flex items-start gap-3">
        <UserAvatar
          src={effectiveAvatar || undefined}
          name={effectiveDisplayName}
          sizeClassName="w-8 h-8 sm:w-9 sm:h-9 text-xs font-bold shrink-0 mt-0.5"
        />

        <div className="flex-1 min-w-0">
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              showEpisodeScope && scopeEpisode === "episode" && currentEpisodeName
                ? `Viết bình luận về ${currentEpisodeName}...`
                : "Viết bình luận..."
            }
            rows={isExpanded ? 3 : 1}
            className={`w-full bg-zinc-900/70 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/25 resize-none transition-all ${
              isExpanded ? "min-h-[84px]" : "min-h-[42px]"
            }`}
            maxLength={1000}
          />

          {isExpanded && (
            <div className="mt-2 space-y-2.5">
              {/* Quick Tag chips + character count */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-nowrap sm:flex-wrap min-w-0">
                  {QUICK_TAGS.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setContent((prev) =>
                          prev ? `${prev} ${tag}` : tag,
                        )
                      }
                      className="px-2.5 py-1 rounded-full text-xs bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-white transition cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {tag}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-zinc-500 shrink-0 font-sans tabular-nums">
                  {content.length}/1000
                </span>
              </div>

              {/* Options Row: Episode scope (only for series) + Actions */}
              <div
                className={`flex flex-wrap items-center gap-2 ${
                  showEpisodeScope ? "justify-between" : "justify-end"
                }`}
              >
                {showEpisodeScope && (
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-900 text-xs w-fit shrink-0">
                    <button
                      type="button"
                      onClick={() => setScopeEpisode("all")}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        scopeEpisode === "all"
                          ? "bg-white/[0.12] text-white font-semibold"
                          : "text-zinc-400 hover:text-zinc-200 font-medium"
                      }`}
                    >
                      Cả bộ
                    </button>
                    <button
                      type="button"
                      onClick={() => setScopeEpisode("episode")}
                      className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        scopeEpisode === "episode"
                          ? "bg-white/[0.12] text-white font-semibold"
                          : "text-zinc-400 hover:text-zinc-200 font-medium"
                      }`}
                    >
                      {currentEpisodeName}
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  {!editingComment && !content.trim() && (
                    <button
                      type="button"
                      onClick={() => setIsFocused(false)}
                      className="px-3 py-1.5 rounded-full text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.06] transition cursor-pointer"
                    >
                      Hủy
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSubmitting || !content.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full font-semibold text-xs sm:text-sm bg-netflix-red hover:brightness-110 text-white transition-all active:scale-95 shrink-0 cursor-pointer disabled:bg-zinc-800 disabled:text-zinc-500 disabled:cursor-not-allowed"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>{editingComment ? "Đang lưu..." : "Đang gửi..."}</span>
                      </>
                    ) : editingComment ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Cập nhật</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Gửi</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </form>
  );
};
