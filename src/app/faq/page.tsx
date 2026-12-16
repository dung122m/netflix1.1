"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { Search, ChevronDown } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";

interface FAQItem {
  id: string;
  category: "guide" | "player" | "ai" | "account" | "content" | "troubleshoot";
  categoryLabel: string;
  question: string;
  answer: string;
  tips?: string;
}

const QUICK_GUIDES = [
  {
    id: "guide-pwa",
    title: "Cài Nanaflix trên iOS và Android (PWA)",
    summary: "Mở Nanaflix từ màn hình chính để xem phim toàn màn hình.",
    steps: [
      {
        device: "Dành cho iPhone / iPad (Trình duyệt Safari):",
        desc: "Mở Nanaflix trên Safari → Bấm nút Chia sẻ (biểu tượng ô vuông có mũi tên hướng lên ở thanh đáy) → Cuộn xuống và chọn 'Thêm vào MH chính' (Add to Home Screen) → Bấm 'Thêm' ở góc trên bên phải.",
      },
      {
        device: "Dành cho điện thoại Android (Trình duyệt Google Chrome):",
        desc: "Mở Nanaflix trên Chrome → Bấm vào biểu tượng 3 chấm (⋮) ở góc trên bên phải → Chọn 'Cài đặt ứng dụng' (Install App) hoặc bấm vào nút 'Cài đặt PWA' ở thanh công cụ dưới chân trang web.",
      },
      {
        device: "Trải nghiệm sau khi cài đặt:",
        desc: "Ứng dụng sẽ hoạt động độc lập, ẩn toàn bộ thanh địa chỉ URL của trình duyệt, tối ưu 100% diện tích hiển thị và tăng tốc độ tải trang nhờ bộ nhớ đệm Offline Service Worker.",
      },
    ],
  },
  {
    id: "guide-tv",
    title: "Truyền phim lên Smart TV và AirPlay",
    summary: "Chọn cách kết nối phù hợp với điện thoại và TV của bạn.",
    steps: [
      {
        device: "Cách 1: Truyền không dây qua AirPlay / Google Cast (Khuyên Dùng)",
        desc: "Đảm bảo điện thoại/máy tính và Smart TV đang kết nối vào cùng một mạng Wi-Fi. Khi đang phát phim trên Nanaflix, bấm vào biểu tượng Cast / AirPlay ngay trên thanh điều khiển của trình phát video để chuyển phát trực tiếp lên TV.",
      },
      {
        device: "Cách 2: Mở trực tiếp bằng trình duyệt trên Smart TV",
        desc: "Khởi động ứng dụng Web Browser trên TV (hỗ trợ tốt trên Samsung Tizen OS, LG webOS, Google TV, Sony Bravia và Android TV Box), nhập địa chỉ website Nanaflix và chuyển sang chế độ Toàn màn hình (Full Screen).",
      },
      {
        device: "Cách 3: Kết nối cáp HDMI / Type-C DisplayPort từ Laptop",
        desc: "Cắm dây cáp từ máy tính sang TV, bật chế độ rạp chiếu (Theater Mode) hoặc Full Screen để có chất lượng truyền dẫn bitrate cao nhất và độ trễ bằng 0.",
      },
    ],
  },
  {
    id: "guide-shortcuts",
    title: "Phím tắt trên máy tính",
    summary: "Dùng các phím sau khi xem phim trên máy tính.",
    shortcuts: [
      { key: "Space / K", desc: "Tạm dừng / Tiếp tục phát video" },
      { key: "← / →", desc: "Tua lùi / Tua tiến 10 giây" },
      { key: "J / L", desc: "Tua nhanh 10 giây (YouTube style)" },
      { key: "↑ / ↓", desc: "Tăng / Giảm âm lượng 10%" },
      { key: "F", desc: "Bật / Tắt chế độ Toàn màn hình" },
      { key: "T", desc: "Bật / Tắt chế độ rạp chiếu (Theater)" },
      { key: "M", desc: "Tắt / Mở tiếng nhanh (Mute)" },
      { key: "P / N", desc: "Chuyển Tập trước / Tập kế tiếp (Phim bộ)" },
      { key: "0 ... 9", desc: "Nhảy tới 0% ... 90% thời lượng phim" },
      { key: "> / <", desc: "Tăng / Giảm tốc độ phát (Speed)" },
    ],
  },
  {
    id: "guide-sync",
    title: "Đồng bộ tiến trình xem giữa các thiết bị",
    summary: "Xem tiếp trên thiết bị khác từ vị trí bạn đã dừng.",
    steps: [
      {
        device: "Bước 1: Đăng nhập tài khoản Nanaflix",
        desc: "Bấm nút 'Đăng nhập' ở góc trên bên phải bằng tài khoản Google hoặc Email của bạn.",
      },
      {
        device: "Bước 2: Hệ thống tự động lưu vị trí",
        desc: "Trong suốt quá trình xem phim, trình phát tự động ghi nhận vị trí giây và số tập phim hiện tại gửi lên hệ thống đám mây Supabase an toàn.",
      },
      {
        device: "Bước 3: Mở thiết bị mới và tiếp tục xem",
        desc: "Khi bạn đăng nhập cùng tài khoản trên điện thoại, tablet hay TV, thanh 'Tiếp tục xem' ở ngay đầu trang chủ sẽ hiển thị tập phim bạn đang xem dở cùng thanh tiến trình trực quan.",
      },
    ],
  },
];

const FAQ_DATA: FAQItem[] = [
  // 1. HƯỚNG DẪN & SỬ DỤNG
  {
    id: "g1",
    category: "guide",
    categoryLabel: "Hướng dẫn & sử dụng",
    question: "Làm sao để tìm kiếm phim nhanh hoặc lọc theo nhiều tiêu chí?",
    answer:
      "Bạn có thể sử dụng tổ hợp phím tắt Ctrl + K (hoặc Cmd + K trên macOS) tại bất kỳ trang nào để mở thanh tìm kiếm thông minh hỗ trợ gõ tiếng Việt có dấu hoặc không dấu. Nếu muốn duyệt phim chuyên sâu, hãy truy cập trang 'Khám Phá' (/browse) — nơi trang bị bộ lọc đa chiều kết hợp cùng lúc: Thể loại, Quốc gia sản xuất, Năm phát hành, Loại phim (Phim lẻ / Phim bộ) và Trạng thái hoàn thành.",
    tips: "Mẹo nhỏ: Bạn cũng có thể tìm kiếm phim theo tên diễn viên hoặc đạo diễn để xem toàn bộ danh mục tác phẩm có họ tham gia.",
  },
  {
    id: "g2",
    category: "guide",
    categoryLabel: "Hướng dẫn & sử dụng",
    question: "Làm thế nào để lưu phim vào danh sách yêu thích cá nhân?",
    answer:
      "Khi xem chi tiết bất kỳ bộ phim nào, bạn chỉ cần bấm vào nút 'Lưu vào danh sách' (biểu tượng Bookmark / Dấu trang). Bộ phim sẽ ngay lập tức được đưa vào trang 'Danh sách của tôi' (/my-list) để bạn dễ dàng theo dõi lại khi có thời gian rảnh.",
  },
  {
    id: "g3",
    category: "guide",
    categoryLabel: "Hướng dẫn & sử dụng",
    question: "Nanaflix có chức năng xem lại lịch sử xem không?",
    answer:
      "Có. Tại trang cá nhân và mục 'Tiếp tục xem' trên trang chủ, hệ thống hiển thị danh sách toàn bộ các bộ phim bạn đã từng bấm xem cùng mốc thời gian xem gần nhất. Bạn có thể bấm vào thẻ phim để xem tiếp ngay, hoặc bấm nút biểu tượng Thùng rác để gỡ bỏ khỏi lịch sử nếu không muốn theo dõi nữa.",
  },

  // 2. TRÌNH PHÁT & VIDEO
  {
    id: "p1",
    category: "player",
    categoryLabel: "Trình phát & video",
    question: "Tại sao video bị đứng hình hoặc tải chậm (buffering) khi đang xem?",
    answer:
      "Tốc độ tải phim phụ thuộc vào 2 yếu tố chính: Tốc độ đường truyền Internet nội mạng của bạn và băng thông của máy chủ phát lúc cao điểm. Trình phát của Nanaflix được tích hợp công nghệ HLS Adaptive Bitrate tự động cân chỉnh độ nét theo tốc độ mạng tức thời để tránh đứng hình.",
    tips: "Cách xử lý nhanh: Bấm vào nút 'Server phát' trên thanh điều khiển của video để chuyển sang Server Dự Phòng (Backup HLS Server) hoặc hạ độ phân giải từ 1080p xuống 720p.",
  },
  {
    id: "p2",
    category: "player",
    categoryLabel: "Trình phát & video",
    question: "Nanaflix hỗ trợ những chuẩn chất lượng video nào?",
    answer:
      "Hầu hết các bộ phim điện ảnh và series truyền hình nổi bật trên Nanaflix đều được cung cấp nguồn phát chất lượng Full HD 1080p và HD 720p với tốc độ tải nhanh, hình ảnh sắc nét và âm thanh rõ ràng.",
  },
  {
    id: "p3",
    category: "player",
    categoryLabel: "Trình phát & video",
    question: "Nếu video bị mất âm thanh hoặc lệch tiếng thì xử lý như thế nào?",
    answer:
      "Khi video tự động phát, một số chính sách bảo mật của trình duyệt web (Autoplay Policy trên Chrome/Safari) có thể tạm thời tắt tiếng (Mute). Bạn chỉ cần bấm vào biểu tượng chiếc Loa ở góc dưới video để bật lại. Nếu âm thanh bị lệch so với khẩu hình diễn viên do sự cố mã hóa nguồn phát, hãy bấm đổi sang Server Dự Phòng khác trong danh sách tập phim.",
  },
  {
    id: "p4",
    category: "player",
    categoryLabel: "Trình phát & video",
    question: "Nanaflix có các phiên bản Vietsub, Thuyết minh và Lồng tiếng không?",
    answer:
      "Có! Các bộ phim nước ngoài trên Nanaflix chủ yếu được phát với bản Phụ đề tiếng Việt (Vietsub) chất lượng cao hiển thị sắc nét. Ngoài ra, bạn có thể chọn các bản Thuyết minh hoặc Lồng tiếng bằng cách sử dụng bộ lọc tại trang Khám Phá (/browse) hoặc chọn server tương ứng trong danh sách tập phim.",
  },
  {
    id: "p5",
    category: "player",
    categoryLabel: "Trình phát & video",
    question: "Chế độ 'Theater Mode' (Rạp chiếu) khác gì với Toàn màn hình?",
    answer:
      "Theater Mode mở rộng khung video chiếm trọn chiều rộng của cửa sổ trình duyệt nhưng vẫn giữ lại các thông tin mô tả phim, danh sách tập và đề xuất bên dưới để bạn vừa xem vừa có thể đổi tập nhanh chóng mà không cần thoát khỏi chế độ Full Screen.",
  },

  // 3. GỢI Ý & TÌM KIẾM THÔNG MINH
  {
    id: "ai1",
    category: "ai",
    categoryLabel: "Gợi Ý & tìm kiếm",
    question: "Hệ thống gợi ý phim thông minh hoạt động như thế nào?",
    answer:
      "Nanaflix tự động ghi nhận lịch sử xem và danh sách yêu thích của bạn để xây dựng hồ sơ sở thích (Taste Profile). Từ đó, danh mục 'Dành Riêng Cho Bạn' (For You) trên trang chủ sẽ ưu tiên đề xuất các tác phẩm điện ảnh tương thích cao nhất về thể loại, phong cách và diễn viên yêu thích.",
    tips: "Mẹo nhỏ: Càng xem và lưu nhiều phim yêu thích, hệ thống gợi ý càng hiểu đúng gu thưởng thức của bạn.",
  },
  {
    id: "ai2",
    category: "ai",
    categoryLabel: "Gợi Ý & tìm kiếm",
    question: "Tôi có thể tìm kiếm phim theo diễn viên hoặc đạo diễn không?",
    answer:
      "Có! Bạn chỉ cần gõ tên diễn viên hoặc đạo diễn vào thanh tìm kiếm. Nanaflix tích hợp cơ sở dữ liệu tra cứu đa ngôn ngữ và tiểu sử nghệ sĩ, giúp bạn nhanh chóng xem toàn bộ danh sách các tác phẩm có sự tham gia của thần tượng.",
  },
  {
    id: "ai3",
    category: "ai",
    categoryLabel: "Gợi Ý & tìm kiếm",
    question: "Tính năng tóm tắt cốt truyện không tiết lộ nội dung (No Spoilers) là gì?",
    answer:
      "Mỗi bộ phim trên Nanaflix đều được cung cấp phần tóm tắt ngắn gọn, làm nổi bật thông điệp chính và dàn diễn viên mà không làm lộ các tình tiết bất ngờ hay kết thúc phim, giúp bạn an tâm tham khảo trước khi bấm xem.",
  },

  // 4. TÀI KHOẢN & BẢO MẬT
  {
    id: "a1",
    category: "account",
    categoryLabel: "Tài khoản & bảo mật",
    question: "Không đăng ký tài khoản có thể xem phim được không?",
    answer:
      "Hoàn toàn được! Bạn có thể xem toàn bộ kho phim không giới hạn dưới tư cách Khách (Guest). Tuy nhiên, việc đăng ký tài khoản miễn phí (chỉ mất 10 giây qua nút Google Sign-In) sẽ mở khóa các tính năng cao cấp: Lưu lịch sử xem lên đám mây, Đồng bộ tiến trình đa thiết bị, Đánh giá phim và Lưu bộ sưu tập cá nhân.",
  },
  {
    id: "a2",
    category: "account",
    categoryLabel: "Tài khoản & bảo mật",
    question: "Làm thế nào để đổi ảnh đại diện hoặc tên hiển thị?",
    answer:
      "Bấm vào biểu tượng ảnh đại diện tài khoản ở góc trên cùng bên phải màn hình để mở bảng Hồ sơ cá nhân (Profile Modal). Tại đây, bạn có thể chọn các bộ Avatar phong cách điện ảnh có sẵn, tùy chỉnh Tên hiển thị và quản lý các thiết bị đang đăng nhập.",
  },
  {
    id: "a3",
    category: "account",
    categoryLabel: "Tài khoản & bảo mật",
    question: "Nếu tôi muốn xóa hoàn toàn tài khoản và dữ liệu thì làm thế nào?",
    answer:
      "Chúng tôi tôn trọng tuyệt đối quyền tự chủ dữ liệu của bạn theo tiêu chuẩn GDPR. Tại mục Cài đặt tài khoản, bạn có thể chọn 'Xóa vĩnh viễn tài khoản'. Toàn bộ thông tin hồ sơ, lịch sử xem và danh sách phim của bạn trong cơ sở dữ liệu sẽ bị xóa sạch ngay lập tức.",
  },

  // 5. NGUỒN PHIM & NỘI DUNG
  {
    id: "c1",
    category: "content",
    categoryLabel: "Nguồn phim & nội dung",
    question: "Các bộ phim truyền hình đang chiếu được cập nhật bao lâu sau khi phát sóng?",
    answer:
      "Đối với các series phim bộ Hàn Quốc, Trung Quốc, US-UK hay Anime đang phát sóng, tập phim mới thường được tự động đồng bộ và cập nhật chỉ sau 1 đến 3 giờ kể từ thời điểm phát sóng chính thức tại nước sở tại.",
  },
  {
    id: "c2",
    category: "content",
    categoryLabel: "Nguồn phim & nội dung",
    question: "Phim trên Nanaflix là bản Phụ đề (Vietsub) hay Thuyết minh/Lồng tiếng?",
    answer:
      "Hầu hết các phim đều có sẵn bản Phụ đề tiếng Việt (Vietsub) chuẩn nét. Nhiều phim hoạt hình chiếu rạp bom tấn hoặc phim bộ đình đám có hỗ trợ thêm các tùy chọn luồng âm thanh Thuyết minh hoặc Lồng tiếng giọng chuẩn để phục vụ khán giả mọi lứa tuổi.",
  },
  {
    id: "c3",
    category: "content",
    categoryLabel: "Nguồn phim & nội dung",
    question: "Tôi có thể yêu cầu bổ sung bộ phim mà mình muốn xem không?",
    answer:
      "Rất hoan nghênh! Bạn có thể gửi tên bộ phim mong muốn qua mục 'Trợ giúp & Báo lỗi' (/about#contact) hoặc gửi email trực tiếp tới contact@nanaflix.id.vn. Chúng tôi sẽ cố gắng tìm kiếm nguồn phát chất lượng cao nhất để bổ sung vào hệ thống trong thời gian sớm nhất.",
  },

  // 6. XỬ LÝ SỰ CỐ & TRÌNH DUYỆT
  {
    id: "t1",
    category: "troubleshoot",
    categoryLabel: "Xử lý sự cố kỹ thuật",
    question: "Tại sao trình phát hiện màn hình đen hoặc thông báo 'Không thể tải luồng video'?",
    answer:
      "Lỗi này thường xảy ra do: 1) Một số tiện ích mở rộng chặn quảng cáo (AdBlock) bên ngoài bị cấu hình quá nghiêm ngặt chặn nhầm tệp dữ liệu HLS (.m3u8); 2) Bộ nhớ đệm trình duyệt bị lỗi thời; hoặc 3) Nguồn phát video tạm thời bảo trì. Hãy thử tắt AdBlock cho tên miền nanaflix, tải lại trang bằng Ctrl + F5 hoặc chuyển sang Server Dự Phòng.",
  },
  {
    id: "t2",
    category: "troubleshoot",
    categoryLabel: "Xử lý sự cố kỹ thuật",
    question: "Nên sử dụng trình duyệt web nào để có trải nghiệm xem phim tốt nhất?",
    answer:
      "Nanaflix được tối ưu hóa hoàn hảo cho các trình duyệt hiện đại: Google Chrome, Apple Safari, Microsoft Edge, Brave và Mozilla Firefox. Khuyến nghị cập nhật trình duyệt lên phiên bản mới nhất để tận dụng phần cứng GPU tăng tốc giải mã video HLS mượt mà và tiết kiệm pin.",
  },
];

const CATEGORIES = [
  { id: "all", label: "Tất cả" },
  { id: "guide", label: "Hướng dẫn & sử dụng" },
  { id: "player", label: "Trình phát & video" },
  { id: "ai", label: "Gợi ý & tìm kiếm" },
  { id: "account", label: "Tài khoản & bảo mật" },
  { id: "content", label: "Nguồn phim & lịch chiếu" },
  { id: "troubleshoot", label: "Xử lý sự cố" },
];

export default function FAQPage() {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [openGuideId, setOpenGuideId] = useState<string | null>("guide-pwa");
  const [openItems, setOpenItems] = useState<Record<string, boolean>>({
    g1: true,
    p1: true,
    ai1: true,
    a1: true,
  });

  const toggleItem = (id: string) => {
    setOpenItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const filteredFAQs = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return FAQ_DATA.filter((item) => {
      const matchCategory = selectedCategory === "all" || item.category === selectedCategory;
      const matchSearch =
        !q ||
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.categoryLabel.toLowerCase().includes(q);
      return matchCategory && matchSearch;
    });
  }, [selectedCategory, searchQuery]);

  return (
    <div className="flex-1 bg-[#050505] text-zinc-100 flex flex-col selection:bg-netflix-red selection:text-white font-sans antialiased overflow-x-clip">

      <main className="reading-page">
        <PageHeader title="Bạn cần trợ giúp gì?" />
        <div className="relative flex items-center">
          <Search size={18} className="absolute left-4 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Tìm câu hỏi"
            placeholder="Tìm câu hỏi về Nanaflix"
            className="w-full rounded-xl border border-white/15 bg-zinc-900 py-3 pl-11 pr-16 text-base text-white placeholder-zinc-400 focus:border-white/60 focus:outline-none"
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery("")} className="absolute right-2 p-3 text-sm hover:text-white">
              Xóa
            </button>
          )}
        </div>

        {(!searchQuery || searchQuery.length === 0) && (selectedCategory === "all" || selectedCategory === "guide") && (
          <section>
            <h2 className="mb-3">Hướng dẫn nhanh</h2>
            <div className="divide-y divide-white/10">
              {QUICK_GUIDES.map((guide) => {
                const isExpanded = openGuideId === guide.id;
                return (
                  <div key={guide.id}>
                    <h3>
                      <button
                        type="button"
                        onClick={() => setOpenGuideId(isExpanded ? null : guide.id)}
                        aria-expanded={isExpanded}
                        className="flex w-full items-center justify-between gap-4 py-4 text-left font-semibold text-zinc-200 hover:text-white"
                      >
                        {guide.title}
                        <ChevronDown size={18} className={isExpanded ? "rotate-180 shrink-0" : "shrink-0"} />
                      </button>
                    </h3>
                    {isExpanded && (
                      <div className="space-y-4 pb-5">
                        <p>{guide.summary}</p>
                        {guide.steps && (
                          <div className="space-y-2.5">
                            {guide.steps.map((s, idx) => (
                              <div key={idx} className="space-y-1">
                                <div className="font-semibold text-white">
                                  <span>{s.device}</span>
                                </div>
                                <div className="text-zinc-300">{s.desc}</div>
                              </div>
                            ))}
                          </div>
                        )}

                        {guide.shortcuts && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            {guide.shortcuts.map((sc, idx) => (
                              <div
                                key={idx}
                                className="py-2 flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-sm text-zinc-300">{sc.desc}</span>
                                <kbd className="px-2 py-0.5 rounded bg-zinc-800 text-white font-sans tabular-nums text-xs font-bold shrink-0">
                                  {sc.key}
                                </kbd>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <section className="space-y-4">
          <h2>Câu hỏi thường gặp</h2>
          <div className="flex items-center gap-x-5 gap-y-1 flex-wrap border-b border-white/10">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`py-3 border-b text-sm transition-colors cursor-pointer ${
                    active
                      ? "border-netflix-red text-white font-semibold"
                      : "border-transparent text-zinc-400 hover:text-white font-medium"
                  }`}
                >
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>

          {/* ================= 4. ACCORDION FAQ LIST ================= */}
          <div className="space-y-4">
            {filteredFAQs.length === 0 ? (
              <div className="py-8 text-center text-zinc-400 space-y-3">
                <p className="text-sm font-medium">Không tìm thấy câu hỏi phù hợp với từ khóa &ldquo;{searchQuery}&rdquo;.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedCategory("all");
                  }}
                  className="text-sm text-white hover:underline font-semibold cursor-pointer"
                >
                  Xem toàn bộ danh mục câu hỏi
                </button>
              </div>
            ) : (
              <div className="divide-y divide-white/10">
                {filteredFAQs.map((faq) => {
                  const isOpen = Boolean(openItems[faq.id]);
                  return (
                    <div key={faq.id}>
                      <h3>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => toggleItem(faq.id)}
                          className="flex w-full items-center justify-between gap-4 py-4 text-left font-semibold text-zinc-200 hover:text-white"
                        >
                          <span>
                            {selectedCategory === "all" && (
                              <span className="mb-1 block text-xs font-normal text-zinc-400">{faq.categoryLabel}</span>
                            )}
                            {faq.question}
                          </span>
                          <ChevronDown size={18} className={isOpen ? "rotate-180 shrink-0" : "shrink-0"} />
                        </button>
                      </h3>
                      {isOpen && (
                        <div className="space-y-3 pb-5">
                          <p>{faq.answer}</p>
                          {faq.tips && <p className="text-zinc-400">{faq.tips}</p>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        <section className="space-y-4 border-t border-white/10 pt-8">
          <h2>Bạn vẫn cần trợ giúp?</h2>
          <div className="flex flex-wrap gap-5 text-sm font-semibold text-white">
            <Link href="/about#contact" className="underline underline-offset-4">Báo lỗi và liên hệ</Link>
            <Link href="/about" className="text-zinc-300 hover:text-white">Giới thiệu Nanaflix</Link>
          </div>
        </section>
      </main>
    </div>
  );
}
