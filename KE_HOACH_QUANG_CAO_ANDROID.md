# Kế hoạch quảng cáo Android — Hopstop

## Bản thử nghiệm ban đầu

Game dùng quảng cáo rewarded tự nguyện của AdMob tại bốn thời điểm:

1. Khi thất bại: xem quảng cáo để cứu nguy, giữ lượt chơi. Người chơi vẫn có thể dùng xu hoặc chơi lại.
2. Khi hết tim: xem quảng cáo để nhận tối đa 2 tim. Người chơi có thể chờ hồi tim hoặc dùng xu.
3. Khi chạm ô đón khóa: xem quảng cáo để mở thêm 1 ô cho màn hiện tại, hoặc dùng 45 xu; tối đa 3 ô phụ. Dùng 3 ô phụ ảnh hưởng đánh giá sao.
4. Khi thắng: xem quảng cáo để nhận thêm đúng số xu của màn đó, một lần cho mỗi chiến thắng. Người chơi có thể đi tiếp mà không xem.

Phần thưởng được cấp khi SDK báo đã đạt điều kiện nhận thưởng. Không có quảng cáo banner, quảng cáo khởi động hoặc quảng cáo xen kẽ trong bản này. Không ép người chơi xem quảng cáo và không tự chuyển sang quảng cáo khi họ nhấn nút tiếp tục. Với người có thể dưới 16 tuổi, ứng dụng không chủ động khởi tạo hoặc yêu cầu quảng cáo và ẩn các nút quảng cáo; vẫn cần kiểm tra kỹ SDK, lưu lượng mạng và Families Policy trên bản release.

Khi cân nhắc thêm interstitial sau này, thử ở điểm nghỉ rõ ràng trước màn tổng kết, không ngay sau nút Tiếp theo; giới hạn tần suất và đánh giá tỉ lệ quay lại. Hiện không có số liệu đủ để dự đoán doanh thu hay tần suất tối ưu.

## Thử trước khi xuất bản

- Bản debug mặc định dùng ID quảng cáo mẫu chính thức của Google; quảng cáo mẫu không tạo doanh thu. Cần kết nối mạng và UMP cho phép yêu cầu quảng cáo. Nếu UMP không thể xác định consent, quảng cáo không tải; không bỏ qua bước này để ép quảng cáo chạy.
- Để thử 4 điểm, chọn tuổi từ 17 trở lên theo năm sinh (phân loại bảo thủ theo năm), chơi đến các tình huống tương ứng; xem quảng cáo đầy đủ rồi kiểm tra phần thưởng. Thử đóng quảng cáo trước khi hoàn tất: không được cấp thưởng. Thử mất mạng và chọn tuổi trẻ hơn: chơi tiếp được, không có nút quảng cáo.
- Xác minh trên máy thật: UMP/địa lý, quay lại sau nền, tương tác, không có quảng cáo ngoài dự kiến. Tài khoản AdMob riêng và Privacy & messaging phải được cấu hình trước khi phát hành quảng cáo thật.
- Sau khi có App ID và rewarded unit ID thật, cấu hình theo `HUONG_DAN_ANDROID_PLAY_STORE.md`; cập nhật `app-ads.txt`, chính sách riêng tư và Data safety, liên kết Play và hoàn tất xét duyệt AdMob. Không dùng ID mẫu để phát hành bản tạo doanh thu.

Nguồn: https://developers.google.com/admob/android/test-ads ; https://support.google.com/admob/answer/6201350 ; https://developers.google.com/admob/android/privacy.
