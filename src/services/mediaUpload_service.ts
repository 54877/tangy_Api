import { randomUUID } from "node:crypto";
import { MediaUploadStatus } from "@prisma/client";
import { supabase } from "../config/supabase";
import { mediaUploadQueue } from "../queues/mediaUpload.queue.js";
import { deleteCourseFile } from "../utils/supabase/removeSupabaseStorage";
import {
  createMediaUploadDb,
  getMediaUploadStatus as getMediaUploadStatusDb,
  mediaUploadVideo,
  mediaUploadVideosByIds,
  markMediaUploadsFailed,
  updateMediaUploadState,
} from "../repository/mediaUpload_Repository";
import { AppError } from "../utils/errors";

type UploadFileInput = {
  size: number;
  contentType: "video/mp4" | "video/webm";
};

type GetUploadTokenInput = {
  userId: string;
  files: UploadFileInput[];
};

const TUS_BYTES = 6 * 1024 * 1024;
const CHUNK_SIZE = 6 * 1024 * 1024;
const VIDEO_BUCKET = "videos";
const STANDARD_UPLOAD_TTL_MS = 2 * 60 * 60 * 1000;
const TUS_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;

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
  input: UploadFileInput & { userId: string },
) => {
  const uploadId = randomUUID();
  const extension = input.contentType === "video/mp4" ? "mp4" : "webm";
  const path = `video/${uploadId}.${extension}`;
  const method = input.size > TUS_BYTES ? "tus" : "standard";

  let endpoint: string | undefined;
  if (method === "tus") {
    const supabaseUrl = process.env.SUPABASE_URL;
    if (!supabaseUrl) {
      throw new AppError("系統異常，請通知IT", 500);
    }

    try {
      const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
      endpoint = `https://${projectRef}.storage.supabase.co/storage/v1/upload/resumable`;
    } catch {
      throw new AppError("Supabase URL 設定格式錯誤", 500);
    }
  }

  const { data, error } = await supabase.storage
    .from(VIDEO_BUCKET)
    .createSignedUploadUrl(path);

  if (error) {
    throw new AppError("建立影片上傳授權失敗", 500);
  }

  const expiresAt = new Date(
    Date.now() +
      (method === "tus" ? TUS_UPLOAD_TTL_MS : STANDARD_UPLOAD_TTL_MS),
  );

  await createMediaUploadDb({
    userId: input.userId,
    uploadId,
    bucket: VIDEO_BUCKET,
    path,
    expectedSize: BigInt(input.size),
    contentType: input.contentType,
    method,
    expiresAt,
  });

  if (method === "tus") {
    return {
      uploadId,
      method,
      endpoint,
      bucket: VIDEO_BUCKET,
      path,
      token: data.token,
      signatureHeader: "x-signature",
      chunkSize: CHUNK_SIZE,
    };
  }

  return {
    uploadId,
    method,
    bucket: VIDEO_BUCKET,
    path,
    token: data.token,
  };
};

// 依照 files 陣列順序回傳每支影片的上傳授權。
export const getUploadTokenLogic = async (input: GetUploadTokenInput) => {
  const uploads = await Promise.all(
    input.files.map((file) =>
      getSingleUploadToken({ ...file, userId: input.userId }),
    ),
  );
  return { uploads };
};

//將API加入序列
const addQueue = async (uploadId: string) => {
  await mediaUploadQueue.add(
    "verify-upload",
    { uploadId },
    { jobId: uploadId },
  );
};

//驗證db檔案
const mediaValidation = async (uploadId: string, userId: string) => {
  const data = await mediaUploadVideo(uploadId);
  if (data?.userId !== userId) {
    throw new AppError("找不到這筆上傳紀錄", 404);
  }

  if (
    data.status === MediaUploadStatus.PENDING_VERIFICATION ||
    data.status === MediaUploadStatus.VERIFYING
  ) {
    await addQueue(uploadId);
    return { uploadId, status: data.status };
  }

  if (data.status === MediaUploadStatus.READY) {
    return { uploadId, status: data.status };
  }

  if (Date.now() > data.expiresAt.getTime()) {
    await updateMediaUploadState(uploadId, MediaUploadStatus.FAILED);
    throw new AppError("上傳授權已逾時，請重新上傳", 410);
  }

  if (data.status !== MediaUploadStatus.PENDING_UPLOAD) {
    throw new AppError("這筆上傳目前無法確認完成", 409);
  }

  const { data: fileInfo, error } = await supabase.storage
    .from(data.bucket)
    .info(data.path);

  if (error) {
    if (error.statusCode === "404") {
      throw new AppError("Storage 中尚未找到已上傳的檔案", 409);
    }
    throw new AppError("目前無法確認 Storage 檔案狀態", 502);
  }

  if (
    fileInfo.size === undefined ||
    BigInt(fileInfo.size) !== data.expectedSize
  ) {
    throw new AppError("Storage 檔案大小與申請時不符", 409);
  }

  if (fileInfo.contentType && fileInfo.contentType !== data.contentType) {
    throw new AppError("Storage 檔案格式與申請時不符", 409);
  }
};

//單筆驗證流程
export const checkCompleteLogic = async (uploadId: string, userId: string) => {
  //驗證db檔案
  const state = await mediaValidation(uploadId, userId);

  if (state) {
    return state;
  }
  //更新狀態
  const updated = await updateMediaUploadState(
    uploadId,
    MediaUploadStatus.PENDING_VERIFICATION,
  );

  // 處理併發確認完成的情況
  if (updated.count !== 1) {
    const latest = await mediaUploadVideo(uploadId);
    const currentUserUpload = latest?.userId === userId;
    if (
      currentUserUpload &&
      (latest.status === MediaUploadStatus.PENDING_VERIFICATION ||
        latest.status === MediaUploadStatus.VERIFYING ||
        latest.status === MediaUploadStatus.READY)
    ) {
      if (latest.status !== MediaUploadStatus.READY) {
        await addQueue(uploadId);
      }
      return {
        uploadId,
        status: latest.status,
      };
    }
    throw new AppError("上傳狀態已變更，請重新查詢", 409);
  }

  await addQueue(uploadId);

  return { uploadId, status: MediaUploadStatus.PENDING_VERIFICATION };
};

//video刪除與修改db流程
const deleteVideo = async (
  records: Awaited<ReturnType<typeof mediaUploadVideosByIds>>,
  userId: string,
) => {
  const paths = records.map((record) => record.path);
  const failedUploadIds = records.map((record) => record.uploadId);
  if (records.length > 0) {
    try {
      await deleteCourseFile(VIDEO_BUCKET, paths);
    } catch (err) {
      console.error("批次影片驗證失敗後，刪除 Supabase 影片檔案失敗", {
        uploadIds: failedUploadIds,
        paths,
        error: err,
      });
    }
    try {
      await markMediaUploadsFailed(failedUploadIds, userId);
    } catch (err) {
      console.error("批次影片驗證失敗後，更新影片狀態失敗", {
        uploadIds: failedUploadIds,
        error: err,
      });
    }
  }
};

export const checkCompleteBatchLogic = async (
  uploadIds: string[],
  userId: string,
) => {
  const records = await mediaUploadVideosByIds(uploadIds, userId);
  let failedIndex = 0;

  try {
    const uploads: Array<{
      uploadId: string;
      status: MediaUploadStatus;
    }> = [];

    const results = await Promise.allSettled(
      uploadIds.map((uploadId) => checkCompleteLogic(uploadId, userId)),
    );

    for (const [index, result] of results.entries()) {
      failedIndex = index;
      if (result.status === "rejected") {
        throw result.reason;
      }
      if (!result.value) {
        throw new AppError("目前無法確認上傳狀態", 500);
      }
      uploads.push(result.value);
    }

    return { uploads };
  } catch (error) {
    await deleteVideo(records, userId);
    const reason =
      error instanceof AppError
        ? error
        : new AppError("目前無法確認上傳狀態", 500);
    const index = Math.min(failedIndex, uploadIds.length - 1);
    const message = `第 ${index + 1} 筆影片驗證失敗：${reason.message}`;

    throw new AppError(message, reason.statusCode);
  }
};
