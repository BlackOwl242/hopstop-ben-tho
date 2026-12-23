# Gói VIP và bỏ quảng cáo — quyết định sản phẩm

- Android: mở ô VIP bằng **100.000 xu trong game** một lần; sau đó có thể đưa xe vào ô VIP miễn phí mỗi khi ô trống. Giao dịch xu này không thay đổi quyền xem quảng cáo.
- Quyền VIP bằng xu hiện lưu cục bộ trên thiết bị cùng tiến trình chơi. Xóa dữ liệu/cài lại hoặc đổi thiết bị có thể mất quyền và số xu; hiện chưa có tài khoản game hoặc đồng bộ. Không mô tả như quyền được khôi phục trên mọi thiết bị.
- Số khinh khí cầu VIP còn trong kho không bị trừ khi dùng ô VIP đã mở trên Android. Trước màn chơi, vật phẩm đó vẫn có thể dùng để mở một ô phụ theo chức năng hiện tại. Trên web, cơ chế VIP cũ được giữ nguyên.
- Quyền lợi đã thống nhất: trả tiền một lần để bỏ quảng cáo và nhận trực tiếp các phần thưởng tự nguyện tương ứng, không cần xem video. VIP bằng xu và bỏ quảng cáo bằng tiền là hai quyền độc lập. Không bật bán thật cho đến khi hoàn thành các bước dưới.

## Các bước còn thiếu trước khi bật mua bằng tiền thật

1. Tạo Play Console và hồ sơ thanh toán; tạo sản phẩm mua một lần không tiêu hao, xác định product ID, giá/đơn vị tiền, khu vực, mô tả và hỗ trợ người dùng. Đây là sản phẩm số: tuân thủ Play Billing và các ngoại lệ theo vùng nếu áp dụng. https://support.google.com/googleplay/android-developer/answer/9858738
2. Ứng dụng đã có mã Play Billing cho sản phẩm `hopstop_no_ads_lifetime`: chỉ cấp quyền sau khi kiểm tra chữ ký giao dịch PURCHASED và acknowledge, hỗ trợ pending và khôi phục. Cần thử đầy đủ với Play Console. Phần xác minh và xử lý hoàn tiền/thu hồi ở backend với Google Play Developer API và thông báo thời gian thực vẫn chưa có; xác minh trên máy khách có thể bị can thiệp và không đáp ứng đầy đủ khuyến nghị bảo mật của Google. https://developer.android.com/google/play/billing/security ; https://developer.android.com/google/play/billing/lifecycle/one-time
3. Triển khai khôi phục quyền mua khi cài lại/đổi máy bằng tài khoản Play và quy định rõ hành vi khi offline. Không coi một cờ localStorage đơn lẻ là bằng chứng giao dịch.
4. Với tài khoản có quyền bỏ quảng cáo đã xác thực, bỏ tải/hiện quảng cáo và cho nhận trực tiếp các phần thưởng tùy chọn với giới hạn chống nhận trùng. Tránh nút giả báo mua thành công khi chưa thanh toán hoặc khi giao dịch đang chờ.
5. Chạy test sản phẩm một lần với license tester và thẻ thử: mua thành công, từ chối, hủy, pending, mất mạng, khởi động lại, restore, hoàn tiền và thu hồi; xác nhận UI giá lấy từ Google Play. https://developer.android.com/google/play/billing/test/one-time

Chưa có backend xác minh, sản phẩm Play Console hay kiểm thử thanh toán thật. Mã mua bằng xu không tự kích hoạt gói bỏ quảng cáo. Nút mua chỉ hiện khi có cấu hình hợp lệ, giá lấy từ Google Play và người chơi đã khai báo đủ 18 tuổi theo cách tính thận trọng từ năm sinh; người đã mua vẫn có thể khôi phục.

## Cấu hình Play Billing

1. Tạo sản phẩm mua một lần không tiêu hao với ID chính xác `hopstop_no_ads_lifetime`, chọn giá và kích hoạt tại những nước dự định bán. Không tự đổi ID sau khi phát hành.
2. Lấy khóa công khai Base64 của ứng dụng tại Play Console (mục kiếm tiền/thiết lập cấp phép ứng dụng). Đặt biến môi trường `PLAY_BILLING_PUBLIC_KEY` khi chạy Gradle, hoặc đặt GitHub Actions Secret cùng tên. Đây là khóa công khai xác minh chữ ký, không phải khóa ký AAB hay mật khẩu.
3. Tạo bản AAB đã ký và tải lên internal testing, thêm tài khoản license tester. Kiểm thử mua, chờ thanh toán, hủy, mạng lỗi, khôi phục sau cài lại, hoàn tiền và thu hồi theo tài liệu Google. APK cài trực tiếp từ máy không chứng minh được luồng thanh toán Play hoạt động.
4. Thiết kế backend xác thực với Play Developer API, bảo vệ tài khoản dịch vụ và xử lý thông báo giao dịch trước khi mở bán; đối chiếu tình trạng quyền khi hoàn tiền/thu hồi và lựa chọn chính sách offline.
