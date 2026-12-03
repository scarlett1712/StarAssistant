# 🌟 STAR AI - Trợ Lý Cá Nhân Thông Minh

Chào mừng bạn đến với **Star AI** – nền tảng trợ lý cá nhân đa năng, người bạn đồng hành dễ thương giúp bạn chăm sóc sức khỏe và quản lý tài chính mỗi ngày một cách nhẹ nhàng, khoa học và thú vị.

---

## ✨ Các Tính Năng Chính

* **🧸 Trợ lý ảo Bé Sao (Star AI):**
  * Trò chuyện thân thiện, ngọt ngào và thấu hiểu.
  * Tự động nhận diện câu nói tự nhiên để ghi chép chi tiêu, bữa ăn, nước uống hoặc tạo lịch hẹn ngay tức thì.
  * Linh vật Bé Sao có thể kéo thả di động và tương tác vui vẻ trên toàn giao diện.

* **🎯 Quản lý Công việc & Deadline (Sticky Notes):**
  * Bảng điều khiển trung tâm với các tờ ghi chú dạng giấy Note sinh động, trực quan.
  * Sắp xếp thông minh theo hạn chót gần nhất và hỗ trợ thanh trượt ngang tiện lợi.
  * Cho phép kéo các đầu việc ra màn hình thành tờ note nổi để không bỏ lỡ việc quan trọng.

* **🥗 Sức Khỏe & Dinh Dưỡng:**
  * Tự động tính toán lượng calo cần nạp mỗi ngày (BMR / TDEE) theo thể trạng cá nhân.
  * Ghi chép nhật ký bữa ăn trong ngày và hỗ trợ ước lượng khẩu phần dinh dưỡng.
  * Theo dõi lượng nước uống hàng ngày với các khung giờ nhắc nhở định kỳ.

* **💰 Quản lý Tài Chính ("Xèng Xèng"):**
  * Quản lý số dư nhiều tài khoản: Tiền mặt, Ví điện tử, Ngân hàng.
  * Ghi chép nhanh các khoản Thu – Chi – Chuyển khoản với danh mục phân loại rõ ràng.
  * Thiết lập và theo dõi hạn mức ngân sách tháng để kiểm soát chi tiêu hiệu quả.

* **📅 Lịch Trình Cá Nhân:**
  * Lịch biểu tương tác theo Ngày, Tuần, Tháng.
  * Quản lý các sự kiện, lịch hẹn và các hoạt động lặp lại định kỳ.

---

## 🛠 Công Nghệ Sử Dụng

* **Nền tảng:** Next.js (App Router), React, TypeScript
* **Giao diện & Chuyển động:** Tailwind CSS, Framer Motion, Lucide Icons, Recharts
* **Cơ sở dữ liệu:** PostgreSQL, Prisma ORM
* **Xác thực:** NextAuth.js
* **Kiểm thử:** Vitest
* **Triển khai:** Vercel hoặc Docker, kiểm tra tự động bằng GitHub Actions

---

## 🏗 Kiến trúc

Mã nguồn chia theo **tính năng** (`src/features/<tên>`), mỗi tính năng có bốn lớp, mỗi lớp chỉ được phụ thuộc vào lớp bên trong nó:

```
presentation  →  application  →  domain
      ↓              ↓
 (React, API)   infrastructure (Prisma, dịch vụ ngoài)
```

| Lớp | Chứa gì |
|---|---|
| `domain` | Quy tắc nghiệp vụ thuần, không phụ thuộc framework hay DB. Có test đơn vị. |
| `application` | Use case và schema kiểm tra dữ liệu (zod). Là nơi duy nhất xử lý nghiệp vụ. |
| `infrastructure` | Truy cập cơ sở dữ liệu và dịch vụ ngoài. Chỉ lớp này được import `db`. |
| `presentation` | Màn hình React và controller API (mỏng, chỉ gọi use case). |

Mã dùng chung nằm ở `src/shared`. ESLint kiểm tra các quy tắc phụ thuộc này.

---

## 🚀 Khởi Chạy Nhanh (Local Development)

Yêu cầu: Node.js 22 và một cơ sở dữ liệu PostgreSQL.

1. Cài đặt dependencies:
   ```bash
   npm install
   ```

2. Tạo file `.env` từ mẫu và điền giá trị (xem [Biến môi trường](#-biến-môi-trường)):
   ```bash
   cp .env.example .env
   ```

3. Tạo cơ sở dữ liệu:
   ```bash
   npm run prisma:generate
   npm run prisma:migrate
   ```

4. Chạy ứng dụng:
   ```bash
   npm run dev
   ```
   Mở trình duyệt tại `http://localhost:3000` để trải nghiệm cùng Bé Sao! 🌟

### Các lệnh thường dùng

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy máy chủ phát triển |
| `npm run build` / `npm start` | Build và chạy bản production |
| `npm test` | Chạy toàn bộ test |
| `npm run test:coverage` | Chạy test và đo độ phủ (có ngưỡng tối thiểu) |
| `npm run lint` | Kiểm tra ESLint |
| `npx tsc --noEmit` | Kiểm tra kiểu TypeScript |
| `npm run prisma:deploy` | Áp migration lên cơ sở dữ liệu (dùng cho production) |

> `prisma:migrate` (`migrate dev`) chỉ dành cho máy phát triển. Trên production luôn dùng `prisma:deploy`.

---

## 🔐 Biến môi trường

Mẫu đầy đủ, có chú thích, nằm ở [`.env.example`](.env.example). File `.env` thật **không bao giờ** được commit.

| Biến | Bắt buộc | Dùng để |
|---|---|---|
| `DATABASE_URL` | Có | Chuỗi kết nối PostgreSQL |
| `NEXTAUTH_SECRET` | Có | Ký phiên đăng nhập. Dùng giá trị ngẫu nhiên dài và khác nhau ở mỗi môi trường |
| `NEXTAUTH_URL` | Có | Địa chỉ công khai của site |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Cho thông báo | Khóa Web Push (`npx web-push generate-vapid-keys`) |
| `CRON_SECRET` | Trên production | Bảo vệ `/api/cron/reminders`. Thiếu biến này thì cron bị từ chối |
| `GEMINI_API_KEY`, `OPENCLAW_GATEWAY_URL`, `OPENCLAW_TOKEN` | Cho trợ lý AI | Dịch vụ mô hình ngôn ngữ |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Trên production | Gửi mã đặt lại mật khẩu |
| `MOBILE_TOKEN_SECRET` | Khuyến nghị | Ký token của ứng dụng di động, tách khỏi `NEXTAUTH_SECRET` |
| `CSP_ENFORCE` | Tùy chọn | Đặt `true` để Content-Security-Policy chặn thật (mặc định chỉ báo cáo) |

---

## 🧪 Kiểm thử và CI

* `npm test` chạy hơn 500 test (Vitest) cho domain, use case, schema và các thành phần dùng chung.
* Mỗi lần push và mỗi pull request, [GitHub Actions](.github/workflows/ci.yml) tự động chạy: kiểm tra kiểu, lint, test, áp migration lên một PostgreSQL trống, build, rồi khởi động bản build và gọi `/api/health`.

---

## 🌐 Triển khai

### Vercel

1. Kết nối repo với Vercel và đặt các biến môi trường ở bảng trên.
2. Áp migration lên cơ sở dữ liệu production **trước khi** triển khai bản mới:
   ```bash
   DATABASE_URL="<chuỗi kết nối production>" npm run prisma:deploy
   ```
3. Nhắc nhở cần một lịch chạy gọi `GET /api/cron/reminders` kèm header `Authorization: Bearer <CRON_SECRET>` (ví dụ Vercel Cron, hoặc dịch vụ như cron-job.org). Khi người dùng mở ứng dụng, nhắc nhở của họ cũng được gửi bù, nên cron chỉ cần để gửi lúc họ không mở app.

**Cơ sở dữ liệu đã có sẵn từ trước khi có migration `20260211120000_baseline`:** bảng đã tồn tại nên `migrate deploy` sẽ báo lỗi "already exists". Đánh dấu baseline là đã áp dụng một lần rồi chạy lại:
```bash
npx prisma migrate resolve --applied 20260211120000_baseline
npm run prisma:deploy
```

### Docker

```bash
cp .env.example .env        # đặt NEXTAUTH_SECRET và các khóa cần dùng
docker compose up --build
```

Lệnh trên dựng PostgreSQL, chạy migration, rồi khởi động ứng dụng tại `http://localhost:3000`. Container chạy bằng người dùng thường (không phải root) và tự báo "unhealthy" khi `/api/health` không trả về 200. Đặt `POSTGRES_PASSWORD` trong `.env` trước khi dùng ngoài máy cá nhân.

Muốn đặt sau một reverse proxy (Nginx, Caddy), chỉ cần trỏ về cổng 3000 và để proxy lo HTTPS. Không công khai cổng của cơ sở dữ liệu.

### Kiểm tra sức khỏe

`GET /api/health` trả `200` khi ứng dụng và cơ sở dữ liệu hoạt động, `503` khi cơ sở dữ liệu không phản hồi. Dùng cho Docker, load balancer và dịch vụ giám sát uptime.

---

## 🛡 Bảo mật

* Mọi truy vấn dữ liệu đều ràng buộc theo `userId` của người đăng nhập.
* Mật khẩu băm bằng bcrypt. Mã OTP đặt lại mật khẩu có giới hạn 5 lần thử, kiểm tra nguyên tử trong cơ sở dữ liệu.
* Giới hạn tần suất dùng bộ đếm chung trong PostgreSQL nên đúng trên mọi instance serverless.
* Phản hồi có `Content-Security-Policy`, `X-Frame-Options`, `Strict-Transport-Security` và các header bảo vệ khác.
* Trợ lý AI không thể ghi dữ liệu sau khi đọc nội dung từ internet trong cùng một lượt trả lời.
