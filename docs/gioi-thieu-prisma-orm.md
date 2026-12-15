# Giới thiệu về Prisma ORM (và cách áp dụng trong dự án StarAssistant)

## 1. Prisma ORM là gì?

**Prisma** là một **ORM (Object-Relational Mapping)** thế hệ mới dành cho Node.js và TypeScript. Thay vì phải viết thủ công nhiều câu lệnh SQL dễ sai sót hoặc tự định nghĩa kiểu dữ liệu (type) cho kết quả truy vấn, Prisma giúp lập trình viên làm việc với cơ sở dữ liệu thông qua mô hình hướng đối tượng **an toàn kiểu (type-safe)**.

Bộ công cụ cốt lõi của Prisma gồm 3 thành phần chính:

1. **Prisma Schema (`schema.prisma`)**: Tệp khai báo tập trung cấu trúc bảng (model), trường dữ liệu, kiểu dữ liệu, khóa ngoại và các chỉ mục (index).
2. **Prisma Migrate**: Công cụ quản lý phiên bản lược đồ cơ sở dữ liệu (database migration), tự động sinh các tệp SQL migration khi schema thay đổi.
3. **Prisma Client**: Trình tạo truy vấn (query builder) được sinh tự động từ `schema.prisma`, cung cấp gợi ý code (autocomplete) và kiểm tra lỗi kiểu dữ liệu ngay lúc biên dịch TypeScript.

---

## 2. Vì sao dùng Prisma ORM trong phát triển Web?

- **Type-safety toàn diện**: Mọi hàm `findMany`, `findFirst`, `create`, `updateMany`... đều được TypeScript kiểm tra chặt chẽ dựa trên schema thực tế.
- **Giảm code lặp (boilerplate)**: Không cần tự viết mapper chuyển đổi dòng dữ liệu SQL sang object TypeScript.
- **Quản lý Migration rõ ràng**: Lịch sử thay đổi bảng được lưu theo từng bước trong thư mục `prisma/migrations/`, giúp đồng bộ dễ dàng giữa máy cá nhân (dev), CI và môi trường production.
- **Tích hợp tốt với PostgreSQL & Next.js**: Hỗ trợ driver adapter (như `@prisma/adapter-pg`), connection pooling và mô hình singleton tránh rò rỉ kết nối khi hot-reload trong môi trường phát triển.

---

## 3. Cách Prisma ORM được cấu hình và sử dụng trong dự án `StarAssistant`

Trong `StarAssistant` (`health-assistant-app`), nhóm sử dụng **Prisma v7 (`^7.10.1`)** kết hợp cùng cơ sở dữ liệu **PostgreSQL**.

### 3.1. Các gói phụ thuộc và scripts (`StarAssistant/package.json`)

- **Dependencies**:
  - `prisma` (`^7.10.1`)
  - `@prisma/client` (`^7.10.1`)
  - `@prisma/adapter-pg` (`^7.10.1`) — Driver adapter kết nối trực tiếp tới PostgreSQL.
- **Scripts hỗ trợ**:
  - `npm run prisma:generate` (`prisma generate`): Sinh lại Prisma Client (cũng tự chạy ở bước `postinstall`).
  - `npm run prisma:migrate` (`prisma migrate dev`): Tạo và áp migration trong lúc phát triển local.
  - `npm run prisma:deploy` (`prisma migrate deploy`): Áp các migration đã có lên cơ sở dữ liệu production.

### 3.2. Cấu hình tập trung (`StarAssistant/prisma.config.ts`)

Dự án sử dụng tệp cấu hình `prisma.config.ts` của Prisma 7 để chỉ định vị trí schema, thư mục migrations và biến môi trường `DATABASE_URL`:

```ts
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
```

### 3.3. Định nghĩa dữ liệu và Migration (`StarAssistant/prisma/`)

- Trong `prisma/schema.prisma`, cơ sở dữ liệu được khai báo với `provider = "postgresql"` và generator `prisma-client-js`.
- Các thực thể phục vụ đầy đủ tính năng của trợ lý cá nhân đều được mô hình hóa tại đây, ví dụ: `User`, `Profile`, `CalorieGoal`, `MealEntry`, `TaskItem`, `BudgetAccount`, `BudgetTransaction`, `CalendarEvent`, `DiaryEntry`, `ChatSession`, `WaterLog`...
- Thư mục `prisma/migrations/` lưu toàn bộ tiến trình thay đổi schema qua từng giai đoạn (như `20260211120000_baseline`, `20260514021847_add_budget_models`, `20261125000000_add_diary`, `20261203010000_integrity_constraints`, ...).

### 3.4. Khởi tạo `PrismaClient` theo mô hình Singleton (`StarAssistant/src/shared/infrastructure/db.ts`)

Khi chạy Next.js ở chế độ `dev`, Hot Module Replacement (HMR) có thể làm module bị nạp lại nhiều lần. Để tránh tạo quá nhiều kết nối tới PostgreSQL, dự án lưu instance `db` vào `globalThis` khi `NODE_ENV !== "production"` và truyền `PrismaPg` adapter:

```ts
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  const adapter = new PrismaPg(url);
  return new PrismaClient({
    adapter,
    log: ["error", "warn"],
  });
}

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}
```

### 3.5. Tổ chức truy vấn theo kiến trúc phân lớp (`infrastructure`)

Theo kiến trúc 4 lớp của `StarAssistant` (`presentation` → `application` → `domain` và `infrastructure`), **chỉ lớp `infrastructure` mới được phép import `db`** để tách biệt logic nghiệp vụ khỏi chi tiết cơ sở dữ liệu:

- **Truy vấn CRUD có ràng buộc `userId`** (ví dụ trong `src/features/tasks/infrastructure/taskRepository.ts`):
  Sử dụng `db.taskItem.findMany`, `findFirst`, `create`, `updateMany` và luôn lọc theo `userId` để đảm bảo cô lập dữ liệu giữa các người dùng.
- **Truy vấn SQL thuần khi cần thiết** (ví dụ trong `src/features/health/infrastructure/healthRepository.ts`):
  Dùng `db.$queryRaw\`SELECT 1\`` kết hợp giới hạn thời gian `3000ms` để kiểm tra trạng thái sống của cơ sở dữ liệu cho endpoint `/api/health`.

---

## 4. Tóm tắt

Prisma ORM đóng vai trò là **cầu nối dữ liệu trung tâm** trong `StarAssistant`: vừa giúp mô tả cấu trúc dữ liệu PostgreSQL trực quan qua `schema.prisma`, vừa đảm bảo an toàn kiểu cho TypeScript ở lớp `infrastructure`, đồng thời hỗ trợ triển khai và bảo trì cơ sở dữ liệu nhất quán qua hệ thống migration.
