# Đánh giá sẵn sàng phát hành Android — 12/12/2026

**Kết luận: Chưa sẵn sàng phát hành production hoặc bật doanh thu thật.** Có thể tiếp tục chuẩn bị nội dung quảng bá ở dạng nháp; cần hoàn thành các mục dưới trước khi chốt hồ sơ cửa hàng, xuất bản và khẳng định game đã sẵn sàng.

## Đã xác minh tại workspace

- 38/38 bài test JavaScript/TypeScript đạt trên máy phát triển; đã bổ sung kiểm thử tình huống Play Billing mất kết nối và không phản hồi. Bản web và Android đã build thành công; các giao dịch thực tế vẫn cần kiểm thử riêng.
- Android build debug; bundle release chạy được công cụ shrink/lint trong chế độ test. Bundle chưa ký bằng upload key và còn cấu hình quảng cáo thử, không phải bản nộp Play.
- Target SDK cấu hình 37; Google hiện yêu cầu tối thiểu API 36 cho app mới thông thường.
- Kiểm tra npm audit chỉ cho dependency production không ghi nhận lỗ hổng tại thời điểm chạy; điều này không phải kiểm định bảo mật toàn diện.
- Trên một giả lập Android 16, game mở được tới màn chơi, màn VIP hiển thị 100.000 xu, và quảng cáo thử mở ô phụ có báo nhận thưởng; kiểm tra hình ảnh cho thấy một ô phụ đã được mở. Không đại diện cho điện thoại thật. Trong lần thử trước giả lập đã xuất hiện thông báo ANR; lần kiểm tra lại không thấy ANR trong log lọc, nhưng lệnh chờ mở activity vẫn timeout. Chưa có số đo khởi động/FPS, crash/ANR hoặc pin trên máy thật.
- Sửa việc tạo lại state màn chơi trên mọi lần React render; sửa race điều kiện privacy khi quảng cáo cũ đang tải. Kiểm thử tự động cho consent, phần thưởng và VIP đã có; chưa thay thế test thiết bị và tài khoản.
- Sau khi thêm mã Play Billing, APK debug mới đã cài và khởi chạy trên giả lập; tiến trình còn chạy và không thấy lỗi AndroidRuntime nghiêm trọng trong log được kiểm tra. Chưa kiểm thử giao dịch Play hoặc toàn bộ luồng chơi ở bản mới.

## Chưa hoàn thành

1. **Chất lượng thiết bị:** chạy APK và bản release đã ký trên điện thoại Android thật thuộc nhiều cấu hình; đo thời gian mở, FPS, pin/nhiệt, nền/foreground, mạng lỗi, lưu dữ liệu, WebView và log ANR/crash. Điều tra startup/ANR trước đây và không mặc định nguyên nhân là do giả lập.
2. **Phần thưởng và quyền riêng tư:** kiểm tra đầy đủ bốn vị trí xem quảng cáo, hoàn tất/đóng sớm/mất mạng/không có ad, các lựa chọn consent/địa lý và thay đổi consent. Test trẻ em và SDK/network/manifest; khai báo chính xác độ tuổi và Families Policy nếu áp dụng.
3. **Sản phẩm trả tiền:** đã có mã Play Billing ở ứng dụng cho gói bỏ quảng cáo cả đời, nhận thưởng trực tiếp và khôi phục, nhưng chưa thử được với Play Console; chưa có backend xác minh và xử lý hoàn tiền theo khuyến nghị của Google. Chưa mở bán thật; xem GOI_VIP_VA_BO_QUANG_CAO.md. Quyền VIP mua bằng xu hiện lưu tại máy, có thể mất khi xóa dữ liệu/đổi thiết bị.
4. **Danh tính và AdMob:** email support@hopstop.game và Publisher ID trong app-ads.txt còn là mẫu. Chưa có ID AdMob thật, chưa cấu hình UMP messages, xác minh app-ads.txt/app readiness, hồ sơ thanh toán và thuế. Các thay đổi website phải được triển khai sau khi điền đúng thông tin.
5. **Play Console và bản phát hành:** tạo tài khoản, xác minh danh tính/thiết bị, xác nhận package ID; tạo và sao lưu upload key, ký AAB, điền Data safety/chính sách/quảng cáo/độ tuổi/rating, chọn quốc gia phân phối không gồm Việt Nam. Với tài khoản cá nhân thuộc diện áp dụng, cần 12 người opt in liên tục 14 ngày trước khi xin production.
6. **Quyền sử dụng nội dung và hồ sơ listing:** kiểm tra nguồn/gia hạn quyền với mọi hình ảnh, model, font và âm thanh; ảnh chụp dùng cho Play phải phản ánh bản Android cuối. Ảnh loading/version tạo sẵn có thể đã cũ so với luồng hiện tại; không mặc định dùng cho listing.

Tài liệu chi tiết thao tác: HUONG_DAN_ANDROID_PLAY_STORE.md. Nguồn chính thức: https://support.google.com/googleplay/android-developer/answer/11926878 ; https://support.google.com/googleplay/android-developer/answer/14151465 ; https://support.google.com/admob/answer/14538460.
