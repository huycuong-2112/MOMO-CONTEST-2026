# Bộ nhận diện MoCare

MoCare là trợ lý thanh toán hằng ngày. Câu giới thiệu dùng trên web demo là **Chuyển tiền từ QR ngay trên màn hình**.

![Logo ngang và icon ứng dụng MoCare](assets/mocare-preview.png)

Biểu tượng ghép ba mảng bo góc. Các chấm hồng trong góc quét là họa tiết tự vẽ, gợi bố cục QR. Dùng bản có chấm khi có đủ diện tích và dùng bản giản lược ở các vị trí nhỏ.

## Chọn tệp theo vị trí

| Vị trí | Tệp |
| --- | --- |
| Đầu trang web, trang bìa hoặc slide ngang | [Logo ngang](assets/mocare-horizontal.svg) |
| Bố cục căn giữa hoặc cột hẹp | [Logo dọc](assets/mocare-stacked.svg) |
| Biểu tượng đứng riêng từ 64 px | [Biểu tượng đầy đủ](assets/mocare-symbol.svg) |
| Nút nhỏ và biểu tượng từ 16 đến 63 px | [Biểu tượng giản lược](assets/mocare-symbol-small.svg) |
| Tab trình duyệt | [Favicon](assets/mocare-favicon.svg) |
| Icon ứng dụng | [SVG](assets/mocare-app-icon.svg) · [PNG 1024 px](assets/mocare-app-icon.png) |
| Ấn phẩm một màu hoặc nền tối | [Đơn sắc đậm](assets/mocare-symbol-mono.svg) · [Đảo trắng](assets/mocare-symbol-white.svg) |
| Điểm nhấn trong slide hoặc khu vực demo | [Nhịp quét SVG](assets/mocare-scan.svg) · [GIF](assets/mocare-scan.gif) |

## Màu và cách trình bày

| Màu | HEX | Dùng cho |
| --- | --- | --- |
| Tím mận | `#562143` | Hai mảng chính |
| Hồng mận | `#B83979` | Góc quét và cụm chấm |
| Than | `#201C25` | Chữ MoCare |
| Hồng nhạt | `#F8EBF3` | Nền icon ứng dụng |

- Đặt logo màu trên nền trắng hoặc hồng nhạt. Trên nền tối, dùng biểu tượng đảo trắng.
- Chừa khoảng trống quanh hình ít nhất bằng bề dày góc hồng. Đặt logo ngang từ 180 px và giữ nguyên tỷ lệ của tệp.
- Viết tên là **MoCare**. Phần chữ trong hai bản logo đã được chuyển thành đường vector. Giao diện dùng Inter như bản demo.
- Khi đưa bản động lên web, dùng bản tĩnh cho người đã bật chế độ giảm chuyển động.

Thư mục này là bản gốc để nhóm dùng chung. Khi tích hợp UI, đặt các tệp ứng dụng thực sự dùng vào `frontend/public/`.
