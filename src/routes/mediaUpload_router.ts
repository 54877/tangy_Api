import express from "express";
import { authMiddleware } from "../middlewares/auth";
import { openapiRoute } from "../utils/openapiRoute";
import { asyncHandler } from "../utils/asyncHandler";
import {
  checkComplete,
  getMediaUploadStatus,
  getToken,
} from "../controllers/mediaUpload_controller";
import {
  uploadIdsSchema,
  getUploadTokenSchema,
} from "../validation/schemas/mediaUpload.schena";
import { rateLimitFactory } from "../middlewares/rateLimitFactory";

export const mediaUploadRouter = express.Router();

mediaUploadRouter.use(authMiddleware);

openapiRoute({
  method: "post",
  path: "/getUploadToken",
  tags: ["file"],
  needAuth: true,
  summary: "取得授權",
  schema: getUploadTokenSchema,
  middlewares: rateLimitFactory.limits("upload-token", { user: "level4" }),
  handler: [asyncHandler(getToken)],
  router: mediaUploadRouter,
});

openapiRoute({
  method: "post",
  path: "/getMediaUploadStatus",
  tags: ["file"],
  needAuth: true,
  summary: "查詢多個影片驗證狀態",
  schema: uploadIdsSchema,
  middlewares: rateLimitFactory.limits("upload-status", { user: "level2" }),
  handler: [asyncHandler(getMediaUploadStatus)],
  router: mediaUploadRouter,
});

openapiRoute({
  method: "post",
  path: "/completeMediaUpload",
  tags: ["file"],
  needAuth: true,
  summary: "批次完成影片上傳確認",
  schema: uploadIdsSchema,
  middlewares: rateLimitFactory.limits(
    "upload-verification",
    { user: "level4" },
  ),
  handler: [asyncHandler(checkComplete)],
  router: mediaUploadRouter,
});
