import { Worker } from "bullmq";
import { randomUUID } from "node:crypto";
import { writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRedisConnection } from "../config/redis.js";
import { supabase } from "../config/supabase.js";
import {
  mediaUploadVideosByIds,
  updateMediaUploadVerification,
  updateMediaUploadsVerification,
} from "../repository/mediaUpload_Repository.js";
import { MediaUploadStatus } from "@prisma/client";
import { AppError } from "../utils/errors.js";
import type { MediaVerificationJob } from "../queues/mediaUpload.queue.js";
import { validateVideoFile } from "../utils/video/videoValidation.js";
import { deleteCourseFile } from "../utils/supabase/removeSupabaseStorage.js";

export const mediaUploadWorker = new Worker<MediaVerificationJob>(
  "media-upload-verification",
  async (job) => {
    const { uploadIds, userId } = job.data;
    console.log(`收到影片批次驗證工作：${uploadIds.join(", ")}`);

    const uploads = await mediaUploadVideosByIds(uploadIds, userId);
    const byId = new Map(uploads.map((upload) => [upload.uploadId, upload]));
    let failedIndex = 0;

    try {
      // 同批影片各自驗證；allSettled 會等所有影片完成，失敗時再統一清理整批。
      const results = await Promise.allSettled(
        uploadIds.map(async (uploadId) => {
          const upload = byId.get(uploadId);
          if (!upload) throw new AppError("找不到上傳紀錄", 404);
          if (upload.status === MediaUploadStatus.READY) return;
          if (
            upload.status !== MediaUploadStatus.PENDING_VERIFICATION &&
            upload.status !== MediaUploadStatus.VERIFYING
          ) {
            throw new AppError(`目前狀態不可驗證：${upload.status}`, 409);
          }

          await updateMediaUploadVerification(
            uploadId,
            MediaUploadStatus.VERIFYING,
          );

          let tempPath: string | undefined;
          try {
            const { data, error } = await supabase.storage
              .from(upload.bucket)
              .download(upload.path);
            if (error || !data) throw new Error("下載影片失敗");

            const extension =
              upload.contentType === "video/mp4" ? ".mp4" : ".webm";
            tempPath = join(tmpdir(), `${randomUUID()}${extension}`);
            await writeFile(tempPath, Buffer.from(await data.arrayBuffer()));
            const duration = await validateVideoFile(
              tempPath,
              upload.contentType,
            );
            await updateMediaUploadVerification(
              uploadId,
              MediaUploadStatus.READY,
              String(Math.floor(duration)),
              null,
            );
          } finally {
            if (tempPath) await rm(tempPath, { force: true });
          }
        }),
      );

      failedIndex = results.findIndex((result) => result.status === "rejected");
      if (failedIndex !== -1) {
        const failedResult = results[failedIndex];
        if (failedResult.status === "rejected") throw failedResult.reason;
      }

      return { uploadIds, status: MediaUploadStatus.READY };
    } catch (error) {
      const reason =
        error instanceof Error ? error.message : "影片驗證發生未知錯誤";
      const message = `第 ${failedIndex + 1} 部影片錯誤：${reason}`;

      await updateMediaUploadsVerification(
        uploadIds,
        userId,
        MediaUploadStatus.FAILED,
        message,
      );

      try {
        await deleteCourseFile(
          "videos",
          uploads.map((upload) => upload.path),
        );
      } catch (deleteError) {
        console.error("影片驗證失敗後刪除整批 Storage 檔案失敗", {
          uploadIds,
          error: deleteError,
        });
      }

      throw new AppError(
        message,
        error instanceof AppError ? error.statusCode : 500,
        "videos",
      );
    }
  },
  {
    connection: createRedisConnection(),
  },
);

mediaUploadWorker.on("completed", (job) => {
  console.log(`影片批次驗證工作完成：${job.id}`);
});

mediaUploadWorker.on("failed", (job, error) => {
  console.error(`影片批次驗證工作失敗：${job?.id}`, error);
});

mediaUploadWorker.on("error", (error) => {
  console.error("影片驗證 Worker 發生錯誤：", error);
});
