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
  console.log("開始刪除", videoId);
  if (imageUploadAttempted && imagePath) {
    await deleteCourseFile("course", imagePath).catch((error) => {
      console.error("建立課程失敗後刪除封面圖片失敗", {
        imagePath,
        error,
      });
    });
  }

  if (!videoId) return;
  console.log("標記影片為失敗", videoId);
  // 原子標記為失敗後才刪除檔案，避免刪除另一個併發成功建立課程正在使用的影片。
  const claimed = await claimMediaUploadForCleanup(videoId, userId).catch(
    (err) => {
      console.error("建立課程失敗後標記影片失效失敗", { videoId, error: err });
      return { count: 0 };
    },
  );
  console.log("claimed", claimed);
  if (claimed.count !== 1) return;

  const upload = await mediaUploadVideo(videoId).catch((err) => {
    console.error("建立課程失敗後查詢影片上傳紀錄失敗", {
      videoId,
      error: err,
    });
    return null;
  });
  console.log("upload", upload);
  if (upload) {
    console.log("刪除影片");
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
