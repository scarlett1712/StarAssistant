# Giới thiệu về NextAuth.js (và cách áp dụng trong dự án StarAssistant)

## 1. NextAuth.js là gì?

**NextAuth.js** là một giải pháp xác thực (authentication) mã nguồn mở được thiết kế chuyên biệt cho **Next.js**. Thư viện này hỗ trợ nhiều phương thức đăng nhập (Credentials, OAuth, Email) và quản lý phiên làm việc (session) linh hoạt thông qua **JWT (JSON Web Token)** hoặc **Database Session**.

Các thành phần cốt lõi của NextAuth.js gồm:

1. **Auth Options (`authOptions`)**: Cấu hình tập trung cho provider đăng nhập, chiến lược session, trang đăng nhập tùy chỉnh và các hàm `callbacks`.
2. **Route Handler (`/api/auth/[...nextauth]`)**: Điểm đầu cuối API xử lý toàn bộ luồng xác thực (`/api/auth/signin`, `/api/auth/signout`, `/api/auth/session`...).
3. **Session & Client Hooks**: Cung cấp `getServerSession` cho phía server (Server Components, API Routes) và `SessionProvider` / `useSession` / `signIn` cho phía client (React).

---

## 2. Vì sao dùng NextAuth.js trong phát triển Web?

- **Tích hợp tự nhiên với Next.js App Router**: Hoạt động mượt mà trên cả Server Components, Route Handlers và Client Components.
- **Bảo mật cookie & JWT mặc định**: Phiên đăng nhập được mã hóa và ký bằng `NEXTAUTH_SECRET`, tự động xử lý HTTP-only cookie, giảm rủi ro lộ token qua JavaScript phía trình duyệt.
- **Mở rộng linh hoạt qua Callbacks**: Dễ dàng gắn thêm thông tin tùy chỉnh (`id`, `role`, `tokenVersion`) vào `JWT` và `Session`, hoặc kiểm tra trạng thái tài khoản trước khi cấp quyền truy cập.
- **Tương thích tốt với kiến trúc đa nền tảng**: Có thể kết hợp song song cookie session cho trình duyệt web và cơ chế Bearer token riêng cho ứng dụng di động trên cùng một hệ thống API.

---

## 3. Cách NextAuth.js được cấu hình và sử dụng trong dự án `StarAssistant`

Trong `StarAssistant` (`health-assistant-app`), dự án sử dụng **`next-auth` (`^4.24.15`)** kết hợp với **`bcryptjs` (`^3.0.2`)** và **Prisma ORM** để xác thực người dùng bằng email và mật khẩu.

### 3.1. Gói phụ thuộc và biến môi trường

- **Dependency trong `package.json`**: `next-auth` (`^4.24.15`).
- **Biến môi trường bắt buộc (`.env.example`, `README.md`)**:
  - `NEXTAUTH_SECRET`: Khóa bí mật dùng để ký phiên đăng nhập (khác nhau ở từng môi trường).
  - `NEXTAUTH_URL`: Địa chỉ công khai của ứng dụng web.

### 3.2. Mở rộng kiểu dữ liệu TypeScript (`src/types/next-auth.d.ts`)

Để TypeScript nhận diện được các trường tùy chỉnh ngoài mặc định của NextAuth, dự án mở rộng module `next-auth` và `next-auth/jwt`:

- `Session.user` và `User`: Bổ sung `id`, `role` và `tokenVersion`.
- `JWT`: Bổ sung `id`, `role` và `tokenVersion` phục vụ việc kiểm tra thu hồi phiên (session revocation).

### 3.3. Cấu hình xác thực và bảo mật (`src/shared/infrastructure/auth.ts`)

`authOptions` được cấu hình với chiến lược **`session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 }`** (30 ngày) và `CredentialsProvider`:

1. **Giới hạn tần suất đăng nhập (Rate Limiting)**:
   Trong `authorize(credentials, req)`, hệ thống gọi `checkSharedRateLimit` đồng thời theo cặp `(ip, email)` (tối đa 10 lần / 15 phút) và theo `email` (tối đa 50 lần / 15 phút). Nếu vượt ngưỡng, hàm ném lỗi `LOGIN_RATE_LIMITED_ERROR` (`"LoginRateLimited"`).
2. **Chống dò email qua thời gian phản hồi (Timing Attack Mitigation)**:
   Khi truy vấn `db.user.findUnique({ where: { email } })`, nếu tài khoản chưa tồn tại, hệ thống vẫn thực hiện `compare(password, TIMING_DECOY_HASH)` với một mã băm bcrypt giả hợp lệ để thời gian xử lý tương đương nhau.
3. **Thu hồi phiên khi đổi mật khẩu hoặc xóa tài khoản (`callbacks.session`)**:
   Mỗi lần kiểm tra session, callback `session` truy vấn lại `db.user.findUnique` để lấy `tokenVersion` hiện tại. Nếu tài khoản không còn tồn tại, `token.tokenVersion < dbUser.tokenVersion` (người dùng đã đổi mật khẩu), hoặc kết nối CSDL gặp lỗi (fail-closed), phiên làm việc sẽ bị hủy (trả về session rỗng).

Ngoài ra, file này export helper `getAuthSession = () => getServerSession(authOptions)` để các thành phần server tái sử dụng thống nhất.

### 3.4. Khai báo Route Handler (`src/app/api/auth/[...nextauth]/route.ts`)

Điểm đầu cuối NextAuth trong App Router được giữ tối giản:

```ts
import NextAuth from "next-auth";
import { authOptions } from "@/shared/infrastructure/auth";

const handler = NextAuth(authOptions);

export { handler as GET, handler as POST };
```

### 3.5. Kiểm soát truy cập ở API và giao diện Client

- **Phía Server / API (`src/shared/presentation/requireUser.ts`)**:
  Hàm `requireUserId(req)` ưu tiên kiểm tra `Authorization: Bearer <token>` (cho mobile app, vẫn đối chiếu `tokenVersion` qua `findUserTokenVersion`), sau đó fallback sang `getAuthSession()` của NextAuth để lấy `session.user.id`. Nếu không hợp lệ, API trả về HTTP `401`.
- **Phía Client (`src/shared/ui/providers/SessionProvider.tsx` & `src/features/auth/presentation/LoginScreen.tsx`)**:
  - `AppSessionProvider` bọc ứng dụng bằng `<SessionProvider>` và gắn `CacheScopeGuard` dùng `useSession()` để gọi `setCacheScope(userId)`, tránh lẫn cache giữa các tài khoản.
  - `LoginScreen` gọi `signIn("credentials", { email: email.trim(), password, redirect: false })`, hiển thị thông báo tương ứng khi sai thông tin hoặc bị `LOGIN_RATE_LIMITED_ERROR`, và xóa cache cũ trước khi chuyển hướng.

---

## 4. Tóm tắt

NextAuth.js đóng vai trò là **trung tâm xác thực web** của `StarAssistant`: kết hợp tính gọn nhẹ của `CredentialsProvider` và `JWT` với các lớp bảo vệ thực tế như rate limiting, so sánh mật khẩu hằng thời gian (decoy hash), cơ chế thu hồi phiên theo `tokenVersion` và tích hợp đồng bộ vào `requireUserId` lẫn `AppSessionProvider`.
