"use client";

import React from "react";
import Link from "next/link";
import { User, Clapperboard } from "lucide-react";
import { normalizeForMatch } from "@/lib/stringUtils";

interface ActorChipProps {
  name: string;
  isDirector?: boolean;
  variant?: "chip" | "plain";
}

function toActorSlug(name: string): string {
  return normalizeForMatch(name).replace(/\s+/g, "-");
}

export const ActorChipClient: React.FC<ActorChipProps> = ({
  name,
  isDirector = false,
  variant = "chip",
}) => {
  const slug = toActorSlug(name);
  const label = `Xem hồ sơ & danh sách phim của ${name}`;

  if (variant === "plain") {
    return (
      <Link
        href={`/dien-vien/${slug}`}
        prefetch={false}
        title={label}
        aria-label={label}
        className="text-zinc-300 hover:text-white transition-colors cursor-pointer"
      >
        {name}
      </Link>
    );
  }

  return (
    <Link
      href={`/dien-vien/${slug}`}
      prefetch={false}
      title={label}
      aria-label={label}
      className="group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs bg-zinc-900/90 hover:bg-zinc-800 text-zinc-300 hover:text-white transition cursor-pointer active:scale-95"
    >
      {isDirector ? (
        <Clapperboard className="w-3 h-3 text-zinc-400 group-hover:text-white group-hover:scale-110 transition-transform flex-none" />
      ) : (
        <User className="w-3 h-3 text-zinc-400 group-hover:text-white group-hover:scale-110 transition-transform flex-none" />
      )}
      <span className="font-medium">{name}</span>
    </Link>
  );
};

export default ActorChipClient;
