import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = {
  title: "Điều Khoản Dịch Vụ & Chính Sách Bản Quyền DMCA | Nanaflix",
  description:
    "Quy chuẩn pháp lý, tuyên bố miễn trừ trách nhiệm về lưu trữ nội dung trực tuyến và quy trình tiếp nhận, xử lý khiếu nại bản quyền tác giả (DMCA Takedown) tại Nanaflix.",
};

const TERMS_PILLARS = [
  {
    title: "1. Nền tảng phi thương mại & nghiên cứu giao diện",
    desc: "Nanaflix được xây dựng như một dự án nghiên cứu công nghệ giao diện web điện ảnh và phân tán luồng phát trực tuyến. Dự án phục vụ cộng đồng hoàn toàn phi lợi nhuận, không thu phí dịch vụ và cam kết duy trì không gian sạch 100% không quảng cáo rác.",
  },
  {
    title: "2. Tuyên bố miễn trừ nguồn phát (Safe Harbor / No-Hosting)",
    desc: "Nanaflix KHÔNG lưu trữ (host), KHÔNG tải lên (upload) và KHÔNG sở hữu bất kỳ tệp video đa phương tiện nào trên máy chủ riêng. Tất cả luồng phát (HLS/m3u8, iframe) được tổng hợp, lập chỉ mục và nhúng từ các máy chủ lưu trữ công khai của bên thứ ba trên Internet.",
  },
  {
    title: "3. Tôn trọng bản quyền & quy trình DMCA minh bạch",
    desc: "Chúng tôi luôn tôn trọng quyền sở hữu trí tuệ hợp pháp của các hãng sản xuất, tác giả và nhà phân phối điện ảnh. Nếu bạn là chủ sở hữu bản quyền và muốn gỡ bỏ liên kết nhúng đối với nội dung thuộc quyền sở hữu của mình, chúng tôi sẽ xử lý ngay lập tức.",
    note: "Phản hồi trong 24–48h",
  },
  {
    title: "4. Chuẩn mực hành vi & an toàn không gian mạng",
    desc: "Người dùng có quyền tự do đóng góp ý kiến, đánh giá và thảo luận văn minh. Nghiêm cấm các hành vi phát ngôn thù hận, spam bot, cố tình khai thác lỗ hổng kỹ thuật hoặc sử dụng công cụ tự động (crawler/scraper) gây quá tải hạ tầng hệ thống.",
  },
];

const DETAILED_SECTIONS = [
  {
    number: "1.1",
    title: "Chấp thuận điều khoản dịch vụ",
    content:
      "Bằng việc truy cập, duyệt web hoặc sử dụng bất kỳ tính năng nào trên Nanaflix, bạn đồng ý tuân thủ toàn bộ các điều khoản được quy định tại văn bản này. Nếu bạn không đồng ý với bất kỳ nội dung nào trong bản điều khoản, vui lòng ngừng truy cập và sử dụng dịch vụ ngay lập tức.",
  },
  {
    number: "1.2",
    title: "Bản chất kỹ thuật của công cụ lập chỉ mục (Index Aggregator)",
    content:
      "Nanaflix hoạt động tương tự như một công cụ tìm kiếm và lập chỉ mục thông tin. Tất cả hình ảnh poster, thông tin diễn viên, trailer và liên kết phát trực tiếp được thu thập tự động từ các nguồn dữ liệu mở của bên thứ ba (như The Movie Database - TMDB và các máy chủ CDN công khai). Nanaflix không chịu trách nhiệm về nội dung, tính chính xác hoặc bản quyền của các tệp video được lưu trữ trên các máy chủ độc lập ngoài tầm kiểm soát của chúng tôi.",
  },
  {
    number: "1.3",
    title: "Quy định về hành vi bị nghiêm cấm",
    content:
      "Người dùng tuyệt đối không được: (a) Thực hiện các cuộc tấn công từ chối dịch vụ (DDoS), chèn mã độc hại hoặc can thiệp vào máy chủ và cơ sở dữ liệu; (b) Khai thác trái phép API hoặc sử dụng bot tự động gửi hàng loạt truy vấn gây nghẽn băng thông; (c) Sử dụng dịch vụ cho các mục đích vi phạm pháp luật hiện hành tại quốc gia sở tại.",
  },
  {
    number: "1.4",
    title: "Quyền sở hữu trí tuệ đối với giao diện và mã nguồn Nanaflix",
    content:
      "Mọi yếu tố về thiết kế giao diện (UI/UX), đồ họa, biểu tượng thương hiệu, hiệu ứng hình ảnh và mã nguồn phát triển bởi đội ngũ Nanaflix thuộc quyền sở hữu trí tuệ của tác giả. Nghiêm cấm sao chép, giả mạo giao diện nhằm mục đích thương mại hoặc lừa đảo người dùng.",
  },
  {
    number: "1.5",
    title: "Giới hạn trách nhiệm pháp lý (Limitation of Liability)",
    content:
      "Nanaflix cung cấp dịch vụ trên nguyên tắc 'nguyên trạng' (As-Is) và 'sẵn có' (As-Available). Chúng tôi không bảo đảm rằng dịch vụ sẽ không bao giờ bị gián đoạn, hoàn toàn không có lỗi kỹ thuật hoặc máy chủ phát của bên thứ ba luôn hoạt động ổn định. Trong mọi trường hợp, Nanaflix không chịu trách nhiệm đối với bất kỳ thiệt hại trực tiếp hay gián tiếp nào phát sinh từ việc sử dụng dịch vụ.",
  },
  {
    number: "1.6",
    title: "Quyền điều chỉnh và cập nhật điều khoản",
    content:
      "Chúng tôi có toàn quyền sửa đổi, bổ sung hoặc cập nhật các điều khoản này vào bất kỳ lúc nào để phù hợp với sự phát triển của công nghệ và quy định pháp lý. Các thay đổi sẽ có hiệu lực ngay khi được công bố trên trang web này.",
  },
];

const DMCA_REQUIREMENTS = [
  {
    step: "01",
    title: "Xác định tác phẩm có bản quyền",
    desc: "Cung cấp tên chính xác của bộ phim, tập phim hoặc tác phẩm điện ảnh mà bạn cho rằng quyền sở hữu trí tuệ đang bị ảnh hưởng.",
  },
  {
    step: "02",
    title: "Đường dẫn (URL) cụ thể trên Nanaflix",
    desc: "Cung cấp đường link chính xác dẫn đến trang phát phim trên Nanaflix (ví dụ: https://nanaflix.id.vn/movies/ten-phim).",
  },
  {
    step: "03",
    title: "Bằng chứng sở hữu hoặc quyền đại diện",
    desc: "Văn bản, giấy chứng nhận quyền tác giả hoặc ủy quyền hợp pháp chứng minh bạn là chủ sở hữu hoặc đại diện được ủy quyền hợp pháp của chủ sở hữu.",
  },
  {
    step: "04",
    title: "Thông tin liên hệ & cam kết pháp lý",
    desc: "Họ tên, đơn vị công tác, email và số điện thoại liên hệ chính thức, kèm lời cam kết các thông tin khai báo là hoàn toàn trung thực.",
  },
];

export default function TermsPage() {
  return (
    <div className="flex-1 bg-[#050505] text-zinc-100 flex flex-col selection:bg-netflix-red selection:text-white font-sans antialiased overflow-x-clip">

      <main className="reading-page">

        {/* ================= 1. HEADER SECTION DÙNG CHUNG ================= */}
        <header className="space-y-3">
          <PageHeader
            backHref="/"
            backLabel="Quay lại trang chủ"
            title="Điều khoản dịch vụ và chính sách bản quyền DMCA"
          />
          <p>Bản quy định chi tiết về quyền hạn, trách nhiệm và cam kết của Nanaflix đối với người dùng, cùng tuyên bố miễn trừ bản quyền và cơ chế tiếp nhận khiếu nại sở hữu trí tuệ minh bạch.</p>
          <div className="flex flex-col gap-x-5 gap-y-1 text-sm sm:flex-row sm:flex-wrap text-zinc-400 tabular-nums">
            <span>Phiên bản: <strong className="text-zinc-300">2.6</strong></span>
            <span>Hiệu lực từ: <strong className="text-zinc-300">Tháng 09/2026</strong></span>
          </div>
        </header>

        {/* ================= 2. 4 CORE PILLARS ================= */}
        <section className="space-y-6">
          <div className="text-left">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              4 nguyên tắc cốt lõi tại Nanaflix
            </h2>
            <p className="text-[15px] sm:text-base text-zinc-400 mt-1">
              Khung quy chuẩn xác định cách thức vận hành và phạm vi trách nhiệm của hệ thống.
            </p>
          </div>

          <div className="space-y-7">
            {TERMS_PILLARS.map((pillar) => (
              <div key={pillar.title} className="space-y-2">
                <h3 className="text-lg font-semibold text-white">{pillar.title}</h3>
                <p>{pillar.desc}</p>
                {pillar.note && <p className="text-sm text-zinc-400">{pillar.note}</p>}
              </div>
            ))}
          </div>
        </section>

        {/* ================= 3. DETAILED LEGAL ARTICLES ================= */}
        <section className="space-y-6">
          <div className="text-left">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Nội dung chi tiết & phạm vi miễn trừ pháp lý
            </h2>
            <p className="text-[15px] sm:text-base text-zinc-400 mt-1">
              Hiểu rõ quyền lợi và nghĩa vụ của bạn khi tham gia trải nghiệm trên hệ thống.
            </p>
          </div>

          <div className="space-y-4">
            {DETAILED_SECTIONS.map((sec, idx) => (
              <div
                key={idx}
                className="space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-sans font-semibold text-zinc-400">
                    {sec.number}
                  </span>
                  <span className="text-zinc-600">•</span>
                  <h3 className="text-base sm:text-lg font-semibold text-white">{sec.title}</h3>
                </div>
                <p className="text-[15px] sm:text-base text-zinc-300 leading-relaxed">
                  {sec.content}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ================= 4. DMCA TAKEDOWN PROCEDURE ================= */}
        <section className="space-y-6">
          <div className="text-left">
            <span className="inline-block text-zinc-400 text-xs font-semibold mb-1.5">
              Bảo vệ quyền sở hữu trí tuệ
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Quy trình tiếp nhận & xử lý khiếu nại bản quyền (DMCA Takedown)
            </h2>
            <p className="text-[15px] sm:text-base text-zinc-400 mt-1">
              Nếu bạn phát hiện nội dung liên kết nhúng vi phạm quyền sở hữu của mình, hãy gửi yêu cầu theo 4 bước sau:
            </p>
          </div>

          <div className="space-y-7">
            {DMCA_REQUIREMENTS.map((req) => (
              <div
                key={req.step}
                className="flex items-start gap-3.5"
              >
                <span className="text-xs font-semibold font-sans tabular-nums text-zinc-400 pt-0.5 shrink-0">
                  {req.step}
                </span>
                <div className="space-y-1">
                  <h3 className="text-base font-bold text-white">{req.title}</h3>
                  <p className="text-zinc-300 leading-relaxed">{req.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* DMCA CONTACT BOX */}
          <div className="space-y-4 border-t border-white/10 pt-6">
            <div className="space-y-2 text-left">
              <div className="text-red-400 font-semibold text-xs">
                Hộp thư hỗ trợ bản quyền & pháp lý
              </div>
              <h3 className="text-xl sm:text-2xl font-bold text-white">
                Gửi thông báo DMCA tới quản trị viên
              </h3>
              <p className="text-[15px] sm:text-base text-zinc-300 max-w-xl">
                Chúng tôi sẽ xác thực và gỡ bỏ ngay lập tức đường dẫn nhúng nội dung bị ảnh hưởng trong vòng <strong>24 đến 48 giờ</strong> làm việc.
              </p>
            </div>

            <a
              href="mailto:contact@nanaflix.id.vn?subject=[DMCA%20Takedown%20Request]%20Yeu%20cau%20go%20bo%20noi%20dung"
              className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-netflix-red hover:brightness-110 active:brightness-95 text-white font-bold text-sm transition-colors shrink-0"
            >
              <span>Gửi thông báo DMCA</span>
            </a>
          </div>
        </section>

        {/* ================= 5. CROSS LINKS ================= */}
        <section className="border-t border-white/[0.08] pt-10 space-y-7">
          <Link
            href="/privacy"
            className="py-1 flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="text-left">
                <div className="text-base font-semibold text-white group-hover:underline transition-colors">Chính sách bảo mật</div>
                <div className="text-sm text-zinc-400">Không lưu IP, mã hóa RLS</div>
              </div>
            </div>
          </Link>

          <Link
            href="/about"
            className="py-1 flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="text-left">
                <div className="text-base font-semibold text-white group-hover:underline transition-colors">Giới thiệu Nanaflix</div>
                <div className="text-sm text-zinc-400">Câu chuyện & đội ngũ sáng lập</div>
              </div>
            </div>
          </Link>

          <Link
            href="/about#contact"
            className="py-1 flex items-center justify-between group"
          >
            <div className="flex items-center gap-3">
              <div className="text-left">
                <div className="text-base font-semibold text-white group-hover:underline transition-colors">Trợ giúp & báo lỗi</div>
                <div className="text-sm text-zinc-400">Báo lỗi link phim, góp ý</div>
              </div>
            </div>
          </Link>
        </section>

      </main>
    </div>
  );
}
