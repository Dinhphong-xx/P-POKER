# client/ — P-POKER standalone client (Vite + React)

## Trạng thái: PLACEHOLDER — source thật chưa về

`src/main.tsx` hiện chỉ là placeholder tối thiểu để kiểm chứng toolchain
(`npm run typecheck`, `npm run build`). Worker trích xuất sẽ thay bằng
source thật từ artifact P-POKER (App.tsx + các file khác, trích nguyên văn).

## Tài sản đã stage sẵn (xem `../ASSETS.md` để biết md5 đầy đủ)

- `src/assets/logo/p-poker-logo-chinh-thuc-v2.png` — logo chính thức v2
- `src/assets/avatars/` — 100 avatar webp (1600×1600)
- `src/assets/sounds/music/` — 5 bài nhạc nền được duyệt
- `src/assets/sounds/voice/` — tiếng thu của vua + x2/x3 + chương 10 + ván thường
- `src/assets/sounds/sfx/` — 12 SFX Kenney CC0 (mp3)
- `src/assets/sounds/extra-unverified/` — 7 file âm thanh có trên đĩa nhưng
  chưa rõ client có dùng không — CHỈ import khi worker trích xuất xác nhận
  client source tham chiếu đúng tên file đó.
- `src/fonts/` — Grandstander 900 + Be Vietnam Pro 400/700 (woff2 tự host,
  `fonts.css` import trong `main.tsx`). KHÔNG dùng Google Fonts runtime.

## Deps

`package.json` dùng đúng versions đã kiểm chứng ở bản Serenitas
(react 19.2.5, vite ^6.0.0, typescript 5.6.3, ...). Worker trích xuất điều
chỉnh theo import thật của source (bỏ `@tanstack/react-query` / tailwind
nếu source không dùng, thêm dep nếu source cần).
