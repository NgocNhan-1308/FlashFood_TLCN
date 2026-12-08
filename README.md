# FlashFood_TLCN

Ứng dụng đặt món ăn trực tuyến gồm trang dành cho khách hàng, trang quản trị và API backend.

## Công nghệ

- **Frontend:** React, Vite
- **Backend:** Node.js, Express
- **Cơ sở dữ liệu:** MongoDB với Mongoose
- **Thanh toán:** tích hợp các cổng MoMo, VNPay, ZaloPay và Stripe (cần cấu hình thông tin tương ứng)

## Cấu trúc dự án

```text
Flash-Food-Clone-main/
├── Flash-Food-Clone-BackEnd/  # API và xử lý nghiệp vụ
├── Flash-Food-Clone-main/     # Giao diện khách hàng
└── admin/                     # Giao diện quản trị
```

## Yêu cầu

- Node.js **20.19+** (hoặc phiên bản 22.12+)
- npm
- MongoDB cục bộ hoặc MongoDB Atlas

## Cài đặt và chạy

Mở ba terminal riêng tại thư mục repository đã clone.

### 1. Backend

```powershell
cd Flash-Food-Clone-main\Flash-Food-Clone-BackEnd
npm install
```

Tạo file `.env` trong thư mục backend:

```env
PORT=4000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=replace_with_a_long_random_secret
NODE_ENV=development
```

Thay các giá trị mẫu bằng cấu hình của bạn. `MONGO_URI` và `JWT_SECRET` cần được thiết lập để backend hoạt động đầy đủ.

Khởi chạy API:

```powershell
npm run dev
```

Backend mặc định chạy tại `http://localhost:4000`.

### 2. Trang khách hàng

```powershell
cd Flash-Food-Clone-main\Flash-Food-Clone-main
npm install
```

Tùy chọn, tạo file `.env` để cấu hình địa chỉ API:

```env
VITE_API_URL=http://localhost:4000
```

Khởi chạy:

```powershell
npm run dev
```

Vite mặc định phục vụ trang tại `http://localhost:5173`.

### 3. Trang quản trị

```powershell
cd Flash-Food-Clone-main\admin
npm install
```

Tùy chọn, tạo file `.env`:

```env
VITE_API_URL=http://localhost:4000
VITE_STRIPE_PUBLISHABLE_KEY=your_stripe_publishable_key
```

Khởi chạy:

```powershell
npm run dev
```

Trang quản trị được cấu hình chạy tại `http://localhost:5175`.

## Cấu hình thanh toán và dịch vụ tùy chọn

Các khóa bí mật của cổng thanh toán và dịch vụ AI được đọc từ `.env` của backend. Chỉ điền các biến cần cho dịch vụ bạn sử dụng:

- **Stripe:** `STRIPE_SECRET_KEY`; frontend dùng `VITE_STRIPE_PUBLISHABLE_KEY`.
- **MoMo:** `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY`, `MOMO_PARTNER_CODE`.
- **ZaloPay:** `ZALOPAY_APP_ID`, `ZALOPAY_KEY1`, `ZALOPAY_KEY2`.
- **VNPay:** `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`.
- **Chat AI:** `AI_API_KEY`; có thể tùy chỉnh thêm `AI_API_URL` và `AI_MODEL`.

Một số URL callback/redirect có giá trị mặc định cho môi trường local. Khi triển khai, hãy cấu hình URL public phù hợp trong `.env`.

## Build và kiểm tra

Trong thư mục frontend hoặc admin, có thể chạy:

```powershell
npm run build
npm run lint
```

Backend chạy ở chế độ phát triển bằng `npm run dev` hoặc `npm run server`.

## Lưu ý

- Cài dependencies riêng trong từng thư mục frontend, admin và backend; repository không có `package.json` ở thư mục gốc.
- Không commit file `.env` hoặc chia sẻ khóa API, mật khẩu và thông tin kết nối cơ sở dữ liệu.
- Thư mục `uploads` và các thư mục build/dependencies không được đưa lên Git; backend sẽ tạo thư mục upload khi chạy.
