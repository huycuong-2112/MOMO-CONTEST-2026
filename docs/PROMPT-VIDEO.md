# Prompt tạo video giới thiệu MoCare

Mở một phiên Claude Code mới trong thư mục repo `/data/lngu/MOMO-CONTEST-2026`. Đăng nhập HeyGen trước nếu muốn có giọng đọc: gõ `! npx hyperframes auth login`. Rồi dán nguyên khối bên dưới.

---

```text
Làm video giới thiệu sản phẩm MoCare dài tối đa 3 phút, 1920x1080, tiếng Việt, để nộp MoMo Tech Contest 2026.

## Nguồn
- Kịch bản và lời thoại: docs/KICH-BAN-DEMO.md (làm đúng thứ tự cảnh, thời lượng và lời thoại trong đó).
- Logo, màu: docs/brand/assets (mocare-horizontal.svg, mocare-app-icon.svg), màu chính #A50064, tím mận #562143.
- Banner tham khảo: docs/images/showcase-hero.png.
- App chạy ở http://127.0.0.1:8010 (nếu chưa chạy: build frontend rồi chạy backend theo README, mục Cách chạy).

## Cách làm
1. Quay màn hình thật bằng Playwright (đã cài trong frontend/, dùng Chromium, recordVideo 1920x1080):
   - Viết một script riêng trong thư mục tạm, KHÔNG sửa code app hay test có sẵn.
   - Bấm Bắt đầu lại, bật máy Mai và Lan, mở bảng Dùng thử MoCare.
   - Quay 3 đoạn riêng, mỗi đoạn một tính năng, đúng thao tác trong kịch bản:
     ① Chuyển tiền QR ngay trên màn hình (gồm cả cảnh nói 200k bị từ chối),
     ② Tự động tạo bill (dùng ô nhập thay cho mic, gõ chậm từng chữ cho người xem kịp đọc),
     ③ AI quản lý các khoản thu chi (Tôi còn nợ ai?, Ai còn nợ tôi?, hỏi số dư của người khác bị dừng).
   - Thao tác chậm như người thật: dừng 1–2 giây sau mỗi bước để bảng Tiến trình kỹ thuật kịp cập nhật.
   - Nhắn cách nhau ít nhất 8 giây để không hết lượt Groq. Nếu câu trả lời ghi "Bộ luật" thay vì "Groq" thì quay lại đoạn đó.
2. Dùng skill hyperframes để dựng video:
   - Cảnh mở đầu 0:00–0:20 và cảnh kết 2:45–3:00 dựng bằng HTML: logo MoCare, tên ba tính năng, câu "AI hiểu, code kiểm tra, bạn quyết định".
   - Ghép 3 đoạn quay màn hình vào giữa. Trước mỗi đoạn có thẻ tiêu đề 2 giây: "① Trợ lý thanh toán", "② Tự động tạo hóa đơn nhóm", "③ Trợ lý quản lý thu chi".
   - Khi bảng Tiến trình kỹ thuật cập nhật, phóng to (zoom) vào bảng 2–3 giây để người xem đọc được.
   - Phụ đề tiếng Việt theo lời thoại, chữ trắng viền tối, ở dưới.
   - Ưu tiên khối có sẵn trong hyperframes-registry (tiêu đề, chuyển cảnh, phụ đề) thay vì tự dựng.
3. Giọng đọc: dùng giọng tiếng Việt của HeyGen (media-use), đọc lời thoại trong kịch bản. Nếu chưa đăng nhập HeyGen thì bỏ giọng, chỉ để phụ đề, và báo tôi.
4. Nhạc nền nhẹ, nhỏ hơn giọng đọc nhiều.
5. Xuất MP4 vào docs/video/mocare-demo.mp4. Không commit file video lên Git.

## Giới hạn để tiết kiệm quota
- Kiểm tra khung hình tối đa 2 vòng, mỗi vòng chỉ xem vài khung ở chỗ chuyển cảnh.
- Không tự thêm cảnh ngoài kịch bản.
- Hỏi tôi một lần trước khi dùng bất kỳ dịch vụ trả phí nào.
- Xong thì báo: đường dẫn file, thời lượng, những gì chưa làm được.
```

---

## Nếu muốn tự quay tay (không tốn quota)

1. Mở app, phóng trình duyệt toàn màn hình, bấm **Bắt đầu lại**, bật máy Mai và Lan.
2. Quay bằng OBS Studio (miễn phí) hoặc Win+Alt+R trên Windows, đọc theo [KICH-BAN-DEMO.md](KICH-BAN-DEMO.md).
3. Quay từng tính năng thành một đoạn riêng, sai thì quay lại đoạn đó.
4. Ghép bằng CapCut hoặc DaVinci Resolve. Có thể chỉ nhờ Claude làm cảnh mở đầu và kết bằng hyperframes, rồi ghép vào.
