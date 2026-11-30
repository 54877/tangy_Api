import { mediaUploadVideo } from "../repository/mediaUpload_Repository";
import { claimMediaUploadForCleanup } from "../repository/profile/profile_course_repository";
import { deleteCourseFile } from "./supabase/removeSupabaseStorage";

type CourseErrorCleanupValues = {
  userId: string;
  imageUploadAttempted: boolean;
  imagePath?: string;
  videoId?: string;
};

export const cleanupCourseAfterApiError = async ({
  userId,
  imageUploadAttempted,
  imagePath,
  videoId,
}: CourseErrorCleanupValues): Promise<void> => {
  if (imageUploadAttempted && imagePath) {
    await deleteCourseFile("course", imagePath).catch((error) => {
      console.error("建立課程失敗後刪除封面圖片失敗", {
        imagePath,
        error,
      });
    });
  }

  if (!videoId) return;

  // 原子標記為失敗後才刪除檔案，避免刪除另一個併發成功建立課程正在使用的影片。
  const claimed = await claimMediaUploadForCleanup(videoId, userId).catch(
    (err) => {
      console.error("建立課程失敗後標記影片失效失敗", { videoId, error: err });
      return { count: 0 };
    },
  );
  if (claimed.count !== 1) return;

  const upload = await mediaUploadVideo(videoId).catch((err) => {
    console.error("建立課程失敗後查詢影片上傳紀錄失敗", {
      videoId,
      error: err,
    });
    return null;
  });
  if (upload) {
    await deleteCourseFile(upload.bucket, upload.path).catch((err) => {
      console.error("建立課程失敗後刪除 Supabase 影片失敗", {
        videoId,
        bucket: upload.bucket,
        path: upload.path,
        error: err,
      });
    });
  } else {
    console.error("已標記影片失效，但找不到上傳紀錄", { videoId });
  }
};
