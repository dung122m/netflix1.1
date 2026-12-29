"use client";

import React, { useState } from "react";
import { Share2, Check } from "lucide-react";

interface ShareButtonProps {
  title: string;
  align?: "center" | "start" | "end";
  className?: string;
}

export function ShareButton({ title, align: _align = "end", className = "" }: ShareButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? window.location.href : "";

    // Ưu tiên Web Share API trên thiết bị di động
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: `Xem phim ${title} trên Nanaflix`,
          text: `Đang xem phim "${title}" chất lượng cao miễn phí trên Nanaflix.`,
          url,
        });
        return;
      } catch {
        // Nếu hủy chia sẻ thì tiếp tục dùng clipboard
      }
    }

    // Sao chép liên kết vào clipboard
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch {
        // Fallback
      }
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      aria-label="Chia sẻ phim"
      className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-white/[0.06] px-3 sm:px-3.5 h-9 text-xs sm:text-sm font-medium text-zinc-200 hover:bg-white/[0.12] hover:text-white transition-colors cursor-pointer active:scale-95 flex-shrink-0 whitespace-nowrap ${className}`}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-400 flex-shrink-0" />
          <span className="text-emerald-400 font-semibold whitespace-nowrap">Đã chép!</span>
        </>
      ) : (
        <>
          <Share2 className="h-3.5 w-3.5 text-zinc-300 flex-shrink-0" />
          <span className="whitespace-nowrap">Chia sẻ</span>
        </>
      )}
    </button>
  );
}

export default ShareButton;
