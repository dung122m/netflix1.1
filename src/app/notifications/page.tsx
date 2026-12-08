import type { Metadata } from "next";
import { Suspense } from "react";
import { NotificationsClient } from "@/components/Notifications/NotificationsClient";

export const metadata: Metadata = {
  title: "Thông Báo - Nanaflix",
  description: "Xem tất cả thông báo phản hồi bình luận, biểu cảm và tương tác tài khoản trên Nanaflix.",
};

export default function NotificationsPage() {
  return (
    <div className="flex-1 bg-black text-white flex flex-col selection:bg-netflix-red selection:text-white">
      <main className="flex-1 w-full pt-20 sm:pt-24 pb-16">
        <Suspense
          fallback={
            <div className="min-h-[50svh] flex flex-col items-center justify-center">
              <div className="w-8 h-8 border-2 border-white/20 border-t-netflix-red rounded-full animate-spin mb-3" />
              <p className="text-xs text-zinc-500">Đang tải...</p>
            </div>
          }
        >
          <NotificationsClient />
        </Suspense>
      </main>
    </div>
  );
}
