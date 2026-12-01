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
  uploadIdSchema,
  uploadIdsSchema,
  getUploadTokenSchema,
} from "../validation/schemas/mediaUpload.schena";

export const mediaUploadRouter = express.Router();

mediaUploadRouter.use(authMiddleware);

openapiRoute({
  method: "post",
  path: "/getUploadToken",
  tags: ["file"],
  needAuth: true,
  summary: "取得授權",
  schema: getUploadTokenSchema,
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
  handler: [asyncHandler(getMediaUploadStatus)],
  router: mediaUploadRouter,
});

openapiRoute({
  method: "post",
  path: "/completeMediaUpload",
  tags: ["file"],
  needAuth: true,
  summary: "完成上傳確認",
  schema: uploadIdSchema,
  handler: [asyncHandler(checkComplete)],
  router: mediaUploadRouter,
});
