import express from "express";
import cors from "cors";
import { AppError, errorHandler } from "./utils/errors.js";
import { auth_router } from "./routes/auth_router.js";
import { nav_router } from "./routes/nav_router.js";
import { profile_router } from "./routes/profile_router.js";
import { course_router } from "./routes/course_router.js";
import { homePage_router } from "./routes/homePage_router.js";
import { backStage_router } from "./routes/backstage_router.js";
import { mediaUploadRouter } from "./routes/mediaUpload_router.js";

import swaggerUi from "swagger-ui-express";
import { swaggerSpec } from "./config/swagger.js";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimitFactory } from "./middlewares/rateLimitFactory.js";

const app = express();
//解析ip
app.set("trust proxy", 1);
//header 防護 (helmet 套件)
app.use(helmet());
app.disable("x-powered-by");
//跨網域設定
app.use(
  cors({
    origin: [
      "http://localhost:5173",
      "https://54877.github.io",
      "http://localhost:5174",
    ],
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  }),
);

//refresh token
app.use(cookieParser());

// 解析 JSON 格式的請求體
app.use(express.json({ limit: "256kb" }));

// 最寬鬆的規則：依 IP 統計整個 App 的請求總量。
app.use(rateLimitFactory.application());

//swagger
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

//api
app.use("/tangy", rateLimitFactory.apiEndpoint());
app.use("/tangy", auth_router);
app.use("/tangy", course_router);
app.use("/tangy", homePage_router);
app.use("/tangy", profile_router);
app.use("/tangy", nav_router);
app.use("/tangy", backStage_router);
app.use("/tangy", mediaUploadRouter);

//統一處理不存在的路由
app.use((req, res, next) => {
  next(new AppError("找不到此 API", 404));
});

//統一處理錯誤
app.use(errorHandler);
export default app;
