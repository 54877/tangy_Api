import { randomUUID } from "node:crypto";
import { MediaUploadStatus } from "@prisma/client";
import { supabase } from "../config/supabase";
import { mediaUploadQueue } from "../queues/mediaUpload.queue.js";
import { deleteCourseFile } from "../utils/supabase/removeSupabaseStorage";
import {
  createMediaUploadDb,
  deletePendingMediaUploads,
  getMediaUploadStatus as getMediaUploadStatusDb,
  mediaUploadVideosByIds,
  updateMediaUploadsVerification,
} from "../repository/mediaUpload_Repository";
import { AppError } from "../utils/errors";

type UploadFileInput = {
  fileName: string;
  size: number;
  contentType: "video/mp4" | "video/webm";
};

type GetUploadTokenInput = {
  userId: string;
  videos: UploadFileInput[];
};

const VIDEO_BUCKET = "videos";
const STANDARD_UPLOAD_TTL_MS = 2 * 60 * 60 * 1000;

export const getMediaUploadStatus = async (
  uploadIds: string[],
  userId: string,
) => {
  const uploads = await getMediaUploadStatusDb(uploadIds, userId);
  const uploadsById = new Map(
    uploads.map((upload) => [upload.uploadId, upload]),
  );
  if (uploadIds.some((uploadId) => !uploadsById.has(uploadId))) {
    throw new AppError("找不到這筆上傳紀錄", 404);
  }
  return { uploads: uploadIds.map((uploadId) => uploadsById.get(uploadId)) };
};

//影片傳送supabase token建立
const getSingleUploadToken = async (
  input: UploadFileInput & { userId: string; sortOrder: number },
) => {
  const uploadId = randomUUID();
  const extension = input.contentType === "video/mp4" ? "mp4" : "webm";
  const path = `video/${uploadId}.${extension}`;
  const method = "standard";

  try {
    const { data, error } = await supabase.storage
      .from(VIDEO_BUCKET)
      .createSignedUploadUrl(path);

    if (error) {
      throw new AppError("建立影片上傳授權失敗", 500);
    }

    const expiresAt = new Date(Date.now() + STANDARD_UPLOAD_TTL_MS);
    await createMediaUploadDb({
      userId: input.userId,
      uploadId,
      bucket: VIDEO_BUCKET,
      path,
      expectedSize: BigInt(input.size),
      contentType: input.contentType,
      method,
      expiresAt,
      sortOrder: input.sortOrder,
      fileName: input.fileName,
    });

    return {
      uploadId,
      method,
      bucket: VIDEO_BUCKET,
      path,
      token: data.token,
    };
  } catch (error) {
    // 若單筆 token／DB 建立失敗，盡量回收該筆可能建立的 DB 紀錄與 Storage 物件。
    await deletePendingMediaUploads([uploadId], input.userId).catch(
      (cleanupError) => {
        console.error("上傳授權失敗後刪除 DB 紀錄", {
          uploadId,
          error: cleanupError,
        });
      },
    );
    await deleteCourseFile(VIDEO_BUCKET, path).catch((cleanupError) => {
      console.error("上傳授權失敗後刪除 Storage 檔案失敗", {
        uploadId,
        path,
        error: cleanupError,
      });
    });
    throw error;
  }
};

// 依照 videos 陣列順序回傳每支影片的上傳授權。
export const getUploadTokenLogic = async (input: GetUploadTokenInput) => {
  const results = await Promise.allSettled(
    input.videos.map((video, sortOrder) =>
      getSingleUploadToken({ ...video, userId: input.userId, sortOrder }),
    ),
  );

  const failedIndex = results.findIndex(
    (result) => result.status === "rejected",
  );

  //失敗處理：刪除成功的 DB 紀錄與 Storage 物件，並回傳錯誤訊息。
  if (failedIndex !== -1) {
    const successfulUploads = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : [],
    );

    const successfulIds = successfulUploads.map((upload) => upload.uploadId);

    //刪除已經成功的DB
    const cleanupResults = await Promise.allSettled([
      deletePendingMediaUploads(successfulIds, input.userId),
      ...successfulUploads.map((upload) =>
        deleteCourseFile(VIDEO_BUCKET, upload.path),
      ),
    ]);

    cleanupResults.forEach((result) => {
      if (result.status === "rejected") {
        console.error("批次建立上傳授權失敗後清理資源失敗", result.reason);
      }
    });

    const failedResult = results[failedIndex];
    const reason =
      failedResult.status === "rejected" ? failedResult.reason : undefined;
    const message =
      reason instanceof Error ? reason.message : "建立影片上傳授權失敗";
    throw new AppError(
      `第 ${failedIndex + 1} 部影片：${message}`,
      500,
      "videos",
    );
  }

  return {
    uploads: results.map((result) => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    }),
  };
};

// 批次失敗處理：更新資料庫狀態、刪除 Supabase Storage 檔案，並回傳錯誤訊息。
const failUploadBatch = async (
  uploadIds: string[],
  userId: string,
  failedIndex: number,
  error: unknown,
) => {
  const reason =
    error instanceof AppError
      ? error
      : new AppError("目前無法確認影片上傳狀態", 500);
  const message = `第 ${failedIndex + 1} 部影片錯誤：${reason.message}`;
  const records = await mediaUploadVideosByIds(uploadIds, userId);

  await updateMediaUploadsVerification(
    uploadIds,
    userId,
    MediaUploadStatus.FAILED,
    message,
  );
  try {
    await deleteCourseFile(
      VIDEO_BUCKET,
      records.map((record) => record.path),
    );
  } catch (deleteError) {
    console.error("影片驗證失敗後刪除整批 Storage 檔案失敗", {
      uploadIds,
      error: deleteError,
    });
  }
  return message;
};

class IndexedUploadError extends AppError {
  constructor(
    readonly uploadIndex: number,
    message: string,
    statusCode: number,
  ) {
    super(message, statusCode, "videos");
  }
}

//驗證單筆上傳紀錄與 Supabase 物件是否一致，並回傳目前影片狀態。
const validateUploadedRecord = async (
  uploadId: string,
  index: number,
  record:
    | Awaited<ReturnType<typeof mediaUploadVideosByIds>>[number]
    | undefined,
) => {
  const fail = (message: string, statusCode: number): never => {
    throw new IndexedUploadError(index, message, statusCode);
  };

  if (!record) return fail("找不到這筆上傳紀錄", 404);

  if (record.status === MediaUploadStatus.READY) {
    return { uploadId, status: record.status };
  }

  if (
    record.status === MediaUploadStatus.PENDING_VERIFICATION ||
    record.status === MediaUploadStatus.VERIFYING
  ) {
    return { uploadId, status: record.status };
  }

  if (record.status !== MediaUploadStatus.PENDING_UPLOAD) {
    fail("這筆上傳目前無法確認完成", 409);
  }

  if (Date.now() > record.expiresAt.getTime()) {
    fail("上傳授權已逾時，請重新上傳", 410);
  }

  const { data, error } = await supabase.storage
    .from(record.bucket)
    .info(record.path);
  if (error) {
    fail(
      error.statusCode === "404"
        ? "Storage 中尚未找到已上傳的檔案"
        : "目前無法確認 Storage 檔案狀態",
      error.statusCode === "404" ? 409 : 502,
    );
  }
  if (data?.size === undefined || BigInt(data.size) !== record.expectedSize) {
    fail("Storage 檔案大小與申請時不符", 409);
  }
  if (data?.contentType && data.contentType !== record.contentType) {
    fail("Storage 檔案格式與申請時不符", 409);
  }
  return { uploadId, status: MediaUploadStatus.PENDING_UPLOAD };
};

// 批次確認檔案已上傳，全部通過初步檢查後只加入一個批次工作。
export const checkCompleteBatchLogic = async (
  uploadIds: string[],
  userId: string,
) => {
  const records = await mediaUploadVideosByIds(uploadIds, userId);
  const byId = new Map(records.map((record) => [record.uploadId, record]));

  try {
    // 每筆 Supabase 檢查並行執行
    const results = await Promise.allSettled(
      uploadIds.map((uploadId, index) =>
        validateUploadedRecord(uploadId, index, byId.get(uploadId)),
      ),
    );

    const failedResult = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failedResult) throw failedResult.reason;

    const uploads = results.map(
      (result) =>
        (
          result as PromiseFulfilledResult<{
            uploadId: string;
            status: MediaUploadStatus;
          }>
        ).value,
    );

    const pendingIds = uploadIds.filter(
      (id) => byId.get(id)?.status === MediaUploadStatus.PENDING_UPLOAD,
    );
    if (pendingIds.length > 0) {
      const updated = await updateMediaUploadsVerification(
        pendingIds,
        userId,
        MediaUploadStatus.PENDING_VERIFICATION,
      );
      if (updated.count !== pendingIds.length) {
        throw new AppError("上傳狀態已變更，請重新查詢", 409);
      }
      const batchKey = [...uploadIds]
        .sort((left, right) => left.localeCompare(right))
        .join("-");

      await mediaUploadQueue.add(
        "verify-upload-batch",
        { uploadIds, userId },
        { jobId: `batch-${batchKey}` },
      );

      for (const upload of uploads) {
        if (pendingIds.includes(upload.uploadId)) {
          upload.status = MediaUploadStatus.PENDING_VERIFICATION;
        }
      }
    }

    return { uploads };
  } catch (error) {
    const failedIndex =
      error instanceof IndexedUploadError
        ? error.uploadIndex
        : Math.max(0, uploadIds.length - 1);
    const message = await failUploadBatch(
      uploadIds,
      userId,
      failedIndex,
      error,
    );
    const reason =
      error instanceof AppError ? error : new AppError(message, 500);
    throw new AppError(message, reason.statusCode, "videos");
  }
};
