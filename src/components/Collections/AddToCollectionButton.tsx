"use client";

import React, { useState } from "react";
import { FolderPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { AuthModal } from "@/components/modals/AuthModal";
import { AddToCollectionModal } from "./AddToCollectionModal";

interface AddToCollectionButtonProps {
  movie: {
    slug: string;
    title: string;
    poster: string;
    year?: string | number;
    quality?: string;
    category?: string;
    itemType?: "movie" | "series" | "episode";
    seriesSlug?: string;
    seriesTitle?: string;
    episodeSlug?: string;
    episodeName?: string;
    seasonName?: string;
  };
  variant?: "default" | "player";
  className?: string;
  label?: string;
  mobileLabel?: string;
}

export const AddToCollectionButton: React.FC<AddToCollectionButtonProps> = ({
  movie,
  variant = "default",
  className = "",
  label,
  mobileLabel,
}) => {
  const { user } = useAuth();
  const [showModal, setShowModal] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (!user) {
      setShowAuthModal(true);
      return;
    }

    setShowModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={label || "Bộ sưu tập"}
        className={`inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95 flex-shrink-0 whitespace-nowrap ${
          variant === "player"
            ? "px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white text-xs font-medium"
            : "px-3 sm:px-3.5 h-9 rounded-full text-xs sm:text-sm font-medium bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 hover:text-white"
        } ${className}`}
      >
        <FolderPlus className="w-3.5 h-3.5 text-zinc-300 flex-shrink-0" />
        <span className="whitespace-nowrap sm:hidden">{mobileLabel || "Sưu tập"}</span>
        <span className="whitespace-nowrap hidden sm:inline">{label || "Bộ sưu tập"}</span>
      </button>

      {/* Modal danh sách bộ sưu tập */}
      <AddToCollectionModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        movie={movie}
      />

      {/* Modal đăng nhập */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        customTitle="Đăng nhập để tạo và lưu bộ sưu tập phim"
      />
    </>
  );
};

export default AddToCollectionButton;
