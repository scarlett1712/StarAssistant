# Báo cáo tính năng StarAssistant - Tự nhập và quản lý thông tin bằng hội thoại

## 1. Mục tiêu

Tính năng StarAssistant cho phép người dùng tự nhập, truy vấn và quản lý các thông tin cá nhân thông qua cuộc trò chuyện bằng ngôn ngữ tự nhiên thay vì thao tác riêng trên từng màn hình.

Người dùng có thể cung cấp thông tin bằng các câu như:

- “Tôi uống 300ml nước”
- “Hôm nay tôi ăn một tô phở bò”
- “Chi 50.000đ ăn sáng bằng ví Momo”
- “Thêm họp nhóm lúc 8 giờ tối mai”
- “Cập nhật cân nặng 55kg và chiều cao 165cm”
- “Hôm nay tôi đã nạp bao nhiêu calo?”

## 2. Cách hoạt động

1. Người dùng gửi tin nhắn trong màn hình chat.
2. StarAssistant phân tích ý định và tạo một phiên trò chuyện nếu chưa có.
3. Bé Sao đọc dữ liệu bối cảnh hiện tại gồm hồ sơ sức khỏe, dinh dưỡng trong ngày, lượng nước, công việc và tình hình tài chính.
4. Chatbot gọi công cụ phù hợp để truy vấn hoặc lưu dữ liệu.
5. Kết quả được lưu vào PostgreSQL thông qua use case của từng module.
6. Bé Sao phản hồi bằng ngôn ngữ thân thiện và hiển thị kết quả đã thao tác.

Luồng xử lý chính nằm trong `src/features/chat/application/chatUseCases.ts`.

## 3. Thông tin người dùng có thể nhập qua chat

| Nhóm thông tin | Ví dụ lệnh | Hành động |
|---|---|---|
| Sức khỏe | “Tôi nặng 55kg, cao 165cm, 22 tuổi” | Cập nhật hồ sơ |
| Mức độ hoạt động | “Mức độ hoạt động của tôi là trung bình” | Tính lại mục tiêu calo và nước |
| Bữa ăn | “Ăn sáng cơm gà, khoảng 450 calo” | Ghi nhật ký bữa ăn |
| Nước uống | “Uống 250ml nước” | Cập nhật lượng nước trong ngày |
| Công việc | “Nhắc tôi nộp báo cáo lúc 9 giờ mai” | Tạo công việc kèm thời hạn |
| Lịch trình | “Thêm họp nhóm từ 19 giờ đến 20 giờ” | Tạo sự kiện trong lịch |
| Chi tiêu | “Chi 45.000đ gửi xe bằng Ví Momo” | Tạo giao dịch chi tiêu |
| Thu nhập | “Nhận lương 12 triệu vào ABBank” | Tạo giao dịch thu nhập |
| Chuyển khoản | “Chuyển 500.000đ từ Momo sang Techcombank” | Tạo giao dịch chuyển khoản |

Các công cụ chat được định nghĩa trong `src/features/chat/application/chatTools.ts`.

## 4. Kiến trúc xử lý

Chatbot không ghi trực tiếp vào cơ sở dữ liệu. Mọi hành động đều đi qua use case của module sở hữu dữ liệu:

- Hồ sơ và mục tiêu: `src/features/profile/application/profileUseCases.ts`
- Nước uống: `src/features/water/application/waterUseCases.ts`
- Bữa ăn: `src/features/nutrition/application/mealUseCases.ts`
- Công việc: `src/features/tasks/application/taskUseCases.ts`
- Lịch: `src/features/calendar/application/calendarUseCases.ts`
- Tài chính: `src/features/budget/application/budgetUseCases.ts`

Bộ điều phối công cụ nằm trong `src/features/chat/application/chatToolExecutor.ts`.

## 5. Quy tắc xác nhận dữ liệu

Để tránh ghi sai dữ liệu, hệ thống áp dụng các quy tắc sau:

- Bữa ăn yêu cầu người dùng xác định khẩu phần hoặc đồng ý bỏ qua phần ước lượng calo.
- Giao dịch tài chính phải được phân loại chính xác thành chi tiêu, thu nhập hoặc chuyển khoản.
- Chi tiêu yêu cầu tài khoản nguồn và danh mục.
- Thu nhập yêu cầu tài khoản nhận và danh mục.
- Chuyển khoản yêu cầu tài khoản chuyển đi và tài khoản nhận.
- Nếu tài khoản hoặc danh mục chưa tồn tại, chatbot hỏi xác nhận trước khi tạo mới.
- Thời gian công việc và sự kiện được xử lý theo múi giờ Việt Nam UTC+7.
- Số liệu sức khỏe, calo và số tiền đều được giới hạn trong phạm vi hợp lệ.

## 6. Bảo mật và giới hạn

- Dữ liệu chỉ được truy vấn và ghi theo `userId` của người dùng đăng nhập.
- Người dùng chưa đăng nhập chỉ có thể trò chuyện bằng phản hồi mẫu, không thể ghi dữ liệu.
- Chat có giới hạn 12 lượt/phút, 120 lượt/giờ và 400 lượt/ngày theo tài khoản.
- Mỗi lượt chat tối đa năm lần gọi công cụ và bốn vòng xử lý.
- Các tool trùng lặp trong cùng một lượt chỉ được thực hiện một lần.
- Nội dung tìm kiếm trên internet không được phép kích hoạt thao tác ghi dữ liệu trong cùng lượt.
- Tool ghi dữ liệu chỉ được thực thi sau khi dữ liệu đã được kiểm tra.
- Hiện chatbot chưa hỗ trợ sửa, xóa hoặc đánh dấu hoàn thành công việc.

## 7. Tính cá nhân hóa

Sau khi nhập dữ liệu, StarAssistant có thể:

- So sánh lượng nước trong ngày với mục tiêu cá nhân.
- Tính tổng calo đã nạp theo bữa ăn.
- Phân tích tiến độ công việc.
- Tổng hợp số dư và lịch sử giao dịch tài chính.
- Chủ động nhắc nhở dựa trên dữ liệu hiện tại.
- Cập nhật mục tiêu calo và nước khi hồ sơ sức khỏe thay đổi.

Nội dung cá nhân hóa được xây dựng trong `src/features/chat/domain/systemPrompt.ts`.

## 8. Kiểm thử

Hệ thống đã có test cho:

- Gọi và thực thi công cụ chat.
- Lưu lịch sử phản hồi.
- Tránh gọi trùng tool.
- Giới hạn số thao tác trong một lượt.
- Kiểm tra dữ liệu sai hoặc nằm ngoài phạm vi hợp lệ.
- Xử lý múi giờ Việt Nam.
- Chặn thao tác ghi sau khi chatbot đọc nội dung từ internet.
- Thông báo đúng khi dữ liệu đã lưu nhưng phản hồi AI gặp lỗi.

Các test chính nằm trong:

- `src/features/chat/application/chatUseCases.test.ts`
- `src/features/chat/application/chatToolExecutor.test.ts`

## 9. Kết luận

Tính năng tự nhập thông tin bằng hội thoại của StarAssistant đã tạo được một kênh nhập liệu thống nhất cho người dùng. Thay vì rời khỏi chat để thao tác trên nhiều màn hình, người dùng có thể mô tả mong muốn bằng ngôn ngữ tự nhiên. Hệ thống tự phân loại dữ liệu, kiểm tra đầu vào, lưu vào đúng module và phản hồi kết quả.

Ưu điểm quan trọng nhất là giảm thao tác nhập liệu. Giới hạn còn lại là chatbot hiện chủ yếu hỗ trợ thêm dữ liệu và chưa hỗ trợ đầy đủ các thao tác sửa hoặc xóa qua chat.
