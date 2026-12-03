"use client";

import React from "react";
import { ThumbsUp } from "lucide-react";
import { CommentReactionType, MovieComment } from "@/types/comment";

interface ReactionPickerProps {
  comment: MovieComment;
  currentUserId?: string | null;
  onReact: (reactionType: CommentReactionType | null) => void;
  onRequireAuth?: () => void;
  isCompact?: boolean;
}

export const ReactionPicker: React.FC<ReactionPickerProps> = ({
  comment,
  currentUserId,
  onReact,
  onRequireAuth,
  isCompact = false,
}) => {
  const isLiked = Boolean(
    currentUserId &&
      (comment.reactions?.[currentUserId] || comment.likedBy?.includes(currentUserId)),
  );

  const totalLikes = Math.max(
    comment.likes || 0,
    comment.reactions ? Object.keys(comment.reactions).length : 0,
  );

  const handleToggleLike = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!currentUserId) {
      onRequireAuth?.();
      return;
    }
    onReact(isLiked ? null : "like");
  };

  return (
    <button
      type="button"
      onClick={handleToggleLike}
      aria-pressed={isLiked}
      aria-label={isLiked ? "Bỏ thích bình luận" : "Thích bình luận"}
      className={`inline-flex items-center gap-1.5 rounded-full transition-colors cursor-pointer active:scale-95 select-none ${
        isCompact ? "px-2 py-1 text-[11px]" : "px-2.5 py-1 text-xs"
      } ${
        isLiked
          ? "bg-white/[0.12] text-white font-semibold"
          : "text-zinc-400 hover:text-white hover:bg-white/[0.06] font-medium"
      }`}
    >
      <ThumbsUp
        className={`${isCompact ? "w-3 h-3" : "w-3.5 h-3.5"} ${
          isLiked ? "fill-white text-white" : ""
        }`}
      />
      {totalLikes > 0 ? (
        <span className="font-sans tabular-nums">{totalLikes}</span>
      ) : (
        <span>Thích</span>
      )}
    </button>
  );
};
