import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center px-5 py-24 text-center text-white">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Không tìm thấy trang</h1>
      <p className="mt-3 text-base text-zinc-400">Đường dẫn này có thể đã thay đổi hoặc không còn tồn tại.</p>
      <div className="mt-7 flex flex-col items-center gap-2 text-sm font-semibold">
        <Link href="/browse" className="rounded-lg bg-netflix-red px-6 py-3 hover:brightness-110">
          Khám phá phim
        </Link>
        <Link href="/" className="px-4 py-3 text-zinc-300 hover:text-white hover:underline">
          Về trang chủ
        </Link>
      </div>
    </main>
  );
}
