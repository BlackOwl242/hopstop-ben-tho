# Hướng dẫn đưa Hopstop lên Google Play từ A đến Z

Tài liệu dành cho chủ dự án chưa có Play Console, AdMob và email hỗ trợ; dự định phát hành ngoài Việt Nam. Các nút và yêu cầu của Google có thể thay đổi. Bản này không thay thế tư vấn thuế/pháp lý cho hoàn cảnh của bạn.

## 1. Phân biệt bản web và Android

- Bản web được build vào `dist/` và triển khai lên website. Lệnh: `npm run build:web`.
- Bản Android dùng Capacitor, đóng gói mã và tài nguyên trong ứng dụng Android; không phụ thuộc việc mở website của game. Lệnh `npm run mobile:sync` tạo `dist-android/` và đồng bộ vào thư mục `android/`. Đây là hai bản phát hành riêng nhưng vẫn chia sẻ mã trò chơi, không phải hai dự án được viết lại độc lập.
- Cập nhật website không cập nhật app đã cài. Bản Android phát hành/cập nhật qua Play Console, với `versionCode` tăng mỗi lần tải bản mới. Web có luồng cập nhật riêng.
- Android và web dùng cùng thiết lập đồ họa mặc định. Vòng lặp chính và ảnh xem 3D tạm dừng khi ứng dụng hoặc trang web xuống nền. Người chơi vẫn có thể đổi đồ họa. Chưa có số đo FPS, pin hoặc hiệu năng thực tế trên điện thoại.
- Website dùng làm trang chính sách riêng tư, hỗ trợ và `app-ads.txt`; các thay đổi nội dung đó cần triển khai lên website riêng.

## 2. Chuẩn bị thông tin

1. Một tài khoản Google do bạn kiểm soát lâu dài, có xác thực hai bước. Không gửi mật khẩu, mã OTP hoặc khóa ký cho người khác.
2. Email hỗ trợ công khai thực sự nhận được thư. Email miễn phí cũng có thể dùng nếu bạn theo dõi thường xuyên. Chưa dùng địa chỉ mẫu `support@hopstop.game` khi nó chưa hoạt động.
3. Giấy tờ thật, thông tin liên lạc và phương thức thanh toán theo màn hình Google yêu cầu; tên và địa chỉ phải xác minh được. Cân nhắc kỹ tài khoản cá nhân hay tổ chức trước khi đăng ký.
4. Điện thoại Android thật và máy tính. Tài khoản cá nhân mới cần xác minh quyền truy cập thiết bị Android trong ứng dụng Play Console trên điện thoại.
5. Tên hiển thị của nhà phát triển, tên game, mô tả, biểu tượng, ảnh chụp màn hình thật, trang website, chính sách quyền riêng tư, thông tin hỗ trợ. Kiểm tra bạn có quyền sử dụng mọi hình ảnh, âm thanh và tài nguyên trong game.
6. Quyết định game dành cho ai. Nếu có trẻ em trong nhóm đối tượng, cần đánh giá Families Policy, SDK và mọi kết nối mạng, ngay cả khi hiện không yêu cầu quảng cáo cho người có thể dưới 16 tuổi.

## 3. Tạo tài khoản Google Play Console

1. Mở https://play.google.com/console/signup bằng tài khoản Google của bạn. Đọc điều kiện, chọn loại tài khoản phù hợp và hoàn tất đăng ký. Tại thời điểm kiểm tra, Google quy định người đăng ký đủ 18 tuổi và phí đăng ký một lần 25 USD; số tiền và phương thức thực tế hiển thị khi thanh toán có thể khác theo hoàn cảnh.
2. Nhập đúng tên pháp lý, địa chỉ, thông tin liên hệ và xác minh danh tính theo yêu cầu. Email công khai cho người dùng có thể khác email Google dùng để liên hệ với bạn; xem kỹ thông tin nào sẽ công khai.
3. Nếu Google yêu cầu xác minh điện thoại, cài ứng dụng Play Console chính thức và làm theo hướng dẫn trên tài khoản chủ sở hữu.
4. Trong Play Console, chọn **Create app**, đặt tên, ngôn ngữ mặc định, loại game và miễn phí; xác nhận các khai báo cần thiết. Chưa nhấn phát hành.
5. Package hiện tại: `com.hopstop.bunnyjam`. Xác nhận đây là mã bạn muốn giữ trước khi tải bản đầu tiên; package của ứng dụng đã tạo/phát hành không thể tùy ý đổi. Tên thương mại nên kiểm tra khả năng sử dụng và quyền sở hữu trước.

Nguồn: https://support.google.com/googleplay/android-developer/answer/6112435 ; https://support.google.com/googleplay/android-developer/answer/13628312 ; https://support.google.com/googleplay/android-developer/answer/14316361.

## 4. Hoàn thiện website, chính sách và hồ sơ cửa hàng

1. Thay email mẫu trong `public/privacy.html` và `public/support.html` bằng email thật; kiểm tra tên nhà phát triển và các tuyên bố trong chính sách phản ánh đúng chủ sở hữu và bản phát hành.
2. Triển khai lại website. Mở bằng cửa sổ ẩn danh và kiểm tra `/privacy`, `/support` tải được công khai; chính sách không bị chặn bởi đăng nhập hoặc file PDF. Kiểm tra liên kết tới chính sách trong cài đặt của app.
3. Điền trang cửa hàng bằng nội dung và ảnh chụp đúng game, cung cấp website nhà phát triển và email hỗ trợ. Thư mục `store-assets/google-play/` có tài nguyên dự thảo; cần kiểm tra tính chính xác trước khi dùng.
4. Hoàn thành mục **App content** theo thực tế: quảng cáo, đối tượng mục tiêu, chính sách quyền riêng tư, quyền truy cập, phân loại nội dung và Data safety. Khai báo mọi SDK và hoạt động thu thập/chia sẻ dữ liệu của bản build thực tế. Không sao chép máy móc một câu trả lời mẫu.
5. Nếu phát hành ở EEA/UK hoặc nơi khác có quy định riêng, hoàn thiện thông tin nhà phát triển/trader và quyền riêng tư theo lời nhắc của Google và tình huống của bạn. Không dùng việc bỏ chọn Việt Nam để mặc định rằng không còn nghĩa vụ pháp luật hay thuế.

Nguồn: https://support.google.com/googleplay/android-developer/answer/10144311 ; https://support.google.com/googleplay/android-developer/answer/9893335.

## 5. Chọn nước phát hành, không gồm Việt Nam

Trong từng kênh phù hợp, tìm **Countries / regions**. Với production: **Test and release → Production → Countries / regions**, chọn các nước mong muốn, bỏ Việt Nam. Xem riêng cài đặt internal/closed/open test vì các kênh có thể có danh sách khác nhau. Kiểm tra lại trước khi gửi xét duyệt và khi Google thêm quốc gia mới. Việc này kiểm soát phân phối qua Play, không bảo đảm không có bản cài qua kênh khác.

Nguồn: https://support.google.com/googleplay/android-developer/answer/7550024.

## 6. Tạo khóa tải lên và bản Android thử nghiệm

Có thể dùng Android Studio trên máy hoặc workflow GitHub Actions của dự án. Cấu hình hiện cần Node.js 24+, Java 21, Android SDK tương thích và quyền chạy Gradle. Máy hiện tại đã được cài JDK 21 và Android SDK, và đã build APK debug thành công. Android Studio chưa được cài; có thể dùng lệnh bên dưới hoặc cài Android Studio nếu muốn giao diện quản lý.

**Khóa:** bật/thiết lập Play App Signing theo Play Console. Tạo **upload key** bằng Android Studio (Build → Generate Signed Bundle / APK → Android App Bundle → Create new), lưu keystore, alias và mật khẩu ở nơi an toàn, sao lưu riêng; không commit hoặc gửi mật khẩu qua chat. Play App Signing key và upload key là hai khóa khác nhau; xử lý mất khóa theo hướng dẫn Google. https://support.google.com/googleplay/android-developer/answer/9842756.

**Tự build trên Windows:** cài Node 24+, JDK 21 và Android Studio/SDK phù hợp, mở terminal tại thư mục dự án:

```powershell
npm ci
npm run mobile:sync
npm run mobile:open:android
```

Trong Android Studio, để Gradle sync xong, kiểm tra SDK, chạy debug trên máy thật. Tạo AAB release đã ký bằng upload key qua menu Generate Signed Bundle / APK. Tên file AAB có thể khác tùy Android Studio. Kiểm tra lại AAB, manifest hợp nhất, SDK, package, version code và chữ ký trước khi tải lên.

**Qua GitHub Actions:** nếu bạn quản lý repo GitHub, trước tiên phải đưa các thay đổi hiện tại lên repo của mình. Thêm GitHub Actions Secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. `ANDROID_KEYSTORE_BASE64` là nội dung keystore mã hóa base64, vẫn là bí mật. Có thể tạo base64 trên máy an toàn bằng PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes('DUONG_DAN_KEYSTORE'))` — chỉ dán kết quả vào GitHub Secret, không gửi vào chat, không commit. Đặt repository private nếu phù hợp, giới hạn người có quyền chạy workflow và quản lý secrets.

Mở **Actions → Build Android (APK & Play Store AAB) → Run workflow**, chọn `admob_env=test`, `version_code=1`, `version_name=1.0.0`. Tải artifact AAB sau khi job thành công; kiểm tra AAB thực sự đã ký bằng upload key trước khi tải lên Play. Workflow cho phép tạo AAB không ký nếu thiếu keystore trong test mode: file đó không dùng được để tải lên Play. Bản APK debug chỉ dùng kiểm tra trực tiếp, không thay AAB release cho Play.

## 7. Kiểm thử trên điện thoại và closed test

1. Cài và chơi trên ít nhất một máy yếu/tầm trung và một máy mạnh, nhiều kích thước màn hình. Đo FPS/giật, thời gian tải, nhiệt, pin và bộ nhớ trong các phiên chơi dài; chuyển nền/quay lại, xoay trạng thái hệ thống, từ chối quyền, mất mạng và khởi động lại. Thử chế độ đồ họa, âm thanh, rung và nút Back. Không giả định mọi máy đạt 60 FPS.
2. Thử tuổi ở các mốc 13/16, khởi động lại sau khi chọn tuổi, đồng ý/từ chối/chỉnh lại quyền riêng tư, lỗi consent, rewarded nhận thưởng đúng và không nhận khi xem chưa hoàn tất. Kiểm tra không yêu cầu quảng cáo ở nhóm có thể dưới 16 tuổi; kiểm tra SDK/manifest thực tế và lưu lượng mạng.
3. Đưa AAB đã ký lên **Internal testing** trước. Nếu tài khoản cá nhân tạo sau 13/11/2023, Google hiện yêu cầu closed test tối thiểu 12 người **opt in liên tục 14 ngày** trước khi nộp đơn xin production. Thu phản hồi và sửa lỗi; Google có thể yêu cầu kiểm thử thêm. https://support.google.com/googleplay/android-developer/answer/14151465.
4. Trong thử nghiệm dùng quảng cáo demo/test theo hướng dẫn của Google; không bấm quảng cáo thật của chính mình. Demo/test ads không tạo doanh thu. https://support.google.com/admob/answer/9388275.

## 8. Tạo AdMob và bật quảng cáo thật

1. Truy cập https://admob.google.com, đăng ký bằng thông tin thật. Chọn đúng loại tài khoản và điền danh tính, địa chỉ, thanh toán, thuế theo chính màn hình Google yêu cầu. Thông tin thuế, tỷ lệ khấu trừ và ngân hàng phụ thuộc hoàn cảnh của bạn; không tự áp dụng một mẫu thuế/tuyên bố hiệp định được sao chép sẵn. https://support.google.com/admob/answer/11601831.
2. Thêm app Android, sử dụng đúng package; có thể bắt đầu với trạng thái chưa xuất bản nếu Google hỗ trợ. Tạo một ad unit rewarded. Bản hiện tại không hiển thị interstitial. Lưu **App ID** dạng `ca-app-pub-…~…`, **Ad unit ID** dạng `ca-app-pub-…/…`, và **Publisher ID** dạng `pub-…`.
3. Cấu hình và xuất bản các thông điệp phù hợp trong **Privacy & messaging**. Test UMP ở các vùng áp dụng và lựa chọn đồng ý/từ chối. Code không tự tạo thông điệp thay bạn. https://developers.google.com/admob/android/privacy.
4. Thay publisher ID mẫu trong `public/app-ads.txt`, triển khai lại website, khai báo developer website tương ứng trên trang Play; kiểm tra URL công khai và xác minh trong AdMob. https://support.google.com/admob/answer/14538460.
5. Thêm `ADMOB_ANDROID_APP_ID`, `VITE_ADMOB_ANDROID_REWARDED_ID` vào GitHub Secrets. Sửa email mẫu trước khi chạy workflow production. Tuyệt đối không đưa khóa ký/mật khẩu vào mã nguồn.
6. Sau closed test và khi đủ điều kiện production, build bản production với version code mới, AAB đã ký và ad units thật; theo dõi xét duyệt Play. Sau khi app đã công khai trên cửa hàng hỗ trợ, liên kết listing với AdMob, xác minh app-ads.txt và theo dõi **app readiness**. Google cho biết quảng cáo có thể bị hạn chế cho tới khi xác minh và duyệt xong. https://support.google.com/admob/answer/10564477.

## 9. Sau phát hành

- Theo dõi Android Vitals, crash, ANR, đánh giá, phản hồi và AdMob Policy Center. Không hứa doanh thu cố định.
- Theo dõi số người chơi quay lại, tần suất xem quảng cáo và doanh thu thực nhận. Không thúc ép bấm quảng cáo, không tự bấm quảng cáo thật và không mua lượt tương tác gian lận.
- Khi sửa game Android, build lại AAB và tăng version code. Khi sửa riêng website, triển khai website; app Android không tự nhận mã mới. Sau mỗi thay đổi SDK/quảng cáo, rà soát Data safety, chính sách riêng tư và thử lại consent.

## Gói bỏ quảng cáo

Thực hiện hướng dẫn cấu hình sản phẩm `hopstop_no_ads_lifetime`, khóa `PLAY_BILLING_PUBLIC_KEY`, license tester và các bài thử tại GOI_VIP_VA_BO_QUANG_CAO.md. Giá do bạn chọn trong Play Console và được ứng dụng lấy trực tiếp từ Google Play. Phần backend xác minh giao dịch và kiểm thử thanh toán còn thiếu; chưa bật bán thật cho đến khi hoàn thành.

## Tình trạng hiện tại

Chưa có email hỗ trợ/AdMob, chưa thiết lập Play Console hoặc quốc gia phân phối, chưa xác minh ký AAB, chưa kiểm thử trên điện thoại thật và chưa được Google duyệt. APK debug đã mở tới hướng dẫn màn 1 trên trình giả lập Android 16. Các thao tác trong tài khoản cần chủ tài khoản thực hiện. Cấu hình production sẽ báo lỗi cho tới khi thay thông tin mẫu và cung cấp secrets cần thiết; việc vượt kiểm tra đó không đồng nghĩa được Google chấp thuận.
