import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = {
  title: "Giới Thiệu Nanaflix | Dự Án Điện Ảnh Trực Tuyến Phi Thương Mại",
  description:
    "Tìm hiểu về Nanaflix — Nền tảng xem phim trực tuyến phi thương mại tối ưu tốc độ, không quảng cáo chen ngang và tự động đồng bộ tiến trình xem đa thiết bị.",
};

export default function AboutPage() {
  return (
    <main className="reading-page">
      <header className="space-y-5">
        <PageHeader title="Giới thiệu Nanaflix" />
        <p className="text-lg leading-relaxed text-zinc-200">
          Nanaflix là dự án xem phim trực tuyến phi thương mại do DT xây dựng từ năm 2026.
        </p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm font-semibold text-white">
          <Link href="/" className="rounded-lg bg-netflix-red px-5 py-3 hover:brightness-110">Xem phim</Link>
          <a href="#contact" className="py-3 underline-offset-4 hover:underline">Trợ giúp và báo lỗi</a>
        </div>
      </header>

      <section className="space-y-4">
        <h2>Câu chuyện Nanaflix</h2>
        <p>
          Sau giờ làm việc, nhiều người muốn mở một bộ phim mà không phải đóng quảng cáo cá cược
          hay những tab tự bật lên. Nanaflix ra đời từ nhu cầu đó.
        </p>
        <div className="flex items-center gap-3">
          <Image src="/images/vietnam-flag.svg" alt="Cờ Việt Nam" width={40} height={40}
            unoptimized className="size-10 rounded-full object-cover" />
          <div className="text-sm text-zinc-400">
            <strong className="block text-white">DT</strong>
            Người sáng lập và phát triển Nanaflix
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <h2>Trải nghiệm xem phim</h2>
        <p>
          Trình phát tự điều chỉnh độ phân giải theo tốc độ mạng, hỗ trợ phím tắt
          và ghi nhớ âm lượng. Khi gặp sự cố, trình phát có thể chuyển sang máy chủ dự phòng.
        </p>
        <p>
          Bạn có thể xem tiếp từ tập và phút đã dừng trên thiết bị khác, hoặc tìm phim
          tương tự theo diễn viên, đạo diễn và thể loại bạn thường xem.
        </p>
      </section>

      <section id="contact" className="scroll-mt-24 space-y-4 border-t border-white/10 pt-8">
        <h2>Liên hệ</h2>
        <p>Khi báo lỗi, hãy ghi rõ tên phim, số tập và sự cố bạn gặp phải.</p>
        <div className="flex flex-wrap gap-x-6 gap-y-3 text-white underline decoration-zinc-600 underline-offset-4 [&_a:hover]:decoration-white">
          <a href="mailto:contact@nanaflix.id.vn?subject=[Bao%20Loi%20Phim]%20Nanaflix%20Issue%20Report">Báo lỗi phim</a>
          <a href="mailto:contact@nanaflix.id.vn?subject=[Yeu%20Cau%20Phim]%20De%20xuat%20noi%20dung%20moi">Góp ý hoặc yêu cầu phim</a>
          <Link href="/terms">Quy trình DMCA</Link>
        </div>
        <p>
          Với yêu cầu về tài khoản hoặc bảo mật, hãy gửi email đến{" "}
          <a className="text-white hover:underline" href="mailto:contact@nanaflix.id.vn">contact@nanaflix.id.vn</a>.
          Thời gian phản hồi thường từ 1 đến 24 giờ làm việc.
        </p>
      </section>

      <nav aria-label="Thông tin liên quan" className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-zinc-300 [&_a:hover]:text-white">
        <Link href="/faq">Câu hỏi thường gặp</Link>
        <Link href="/privacy">Chính sách bảo mật</Link>
        <Link href="/terms">Điều khoản dịch vụ</Link>
      </nav>
    </main>
  );
}
