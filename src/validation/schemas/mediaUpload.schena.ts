import { z } from "../../config/zod";
import { UuidIdScheme } from "../rules/common.rule";
import {
  contentTypeSchema,
  fileNameSchema,
  sizeSchema,
} from "../rules/mediaUpload.ruler";

const uploadFileSchema = z.object({
  fileName: fileNameSchema,
  size: sizeSchema,
  contentType: contentTypeSchema,
});

export const getUploadTokenSchema = z.object({
  files: z
    .array(uploadFileSchema)
    .min(1, "至少需要一個影片")
    .max(10, "一次最多上傳10個影片"),
});

export const uploadIdSchema = z.object({
  uploadId: UuidIdScheme,
});

export const uploadIdsSchema = z.object({
  uploadIds: z
    .array(UuidIdScheme)
    .min(1, "至少需要一個影片")
    .max(10, "一次最多查詢10個影片")
    .refine((uploadIds) => new Set(uploadIds).size === uploadIds.length, {
      message: "影片 ID 不可重複",
    }),
});
