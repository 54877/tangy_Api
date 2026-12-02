import { mediaUploadVideosByIds } from "../repository/mediaUpload_Repository";
import { claimMediaUploadForCleanup } from "../repository/profile/profile_course_repository";
import { deleteCourseFile } from "./supabase/removeSupabaseStorage";

type CourseErrorCleanupValues = {
  userId: string;
  imageUploadAttempted: boolean;
  imagePath?: string;
  videoId?: string;
  videoIds?: string[];
};

export const cleanupCourseAfterApiError = async ({
  userId,
  imageUploadAttempted,
  imagePath,
  videoId,
  videoIds,
}: CourseErrorCleanupValues): Promise<void> => {
  const uploadIds = videoIds ?? (videoId ? [videoId] : []);
  if (imageUploadAttempted && imagePath) {
    await deleteCourseFile("course", imagePath).catch((error) => {
      console.error("建立課程失敗後刪除封面圖片失敗", {
        imagePath,
        error,
      });
    });
  }

  if (uploadIds.length === 0) return;

  // 逐筆原子標記後，僅刪除尚未被其他課程領用的影片。
  const claimResults = await Promise.all(
    uploadIds.map(async (id) => {
      try {
        const claimed = await claimMediaUploadForCleanup(id, userId);
        return claimed.count === 1 ? id : null;
      } catch (error) {
        console.error("建立課程失敗後標記影片失效失敗", {
          uploadId: id,
          error,
        });
        return null;
      }
    }),
  );
  const claimedUploadIds = claimResults.filter(
    (id): id is string => id !== null,
  );
  if (claimedUploadIds.length === 0) return;

  const uploads = await mediaUploadVideosByIds(claimedUploadIds, userId).catch((err) => {
    console.error("建立課程失敗後查詢影片上傳紀錄失敗", {
      uploadIds: claimedUploadIds,
      error: err,
    });
    return [];
  });
  if (uploads.length === 0) return;

  const paths = uploads.map((upload) => upload.path);
  await deleteCourseFile("videos", paths).catch((err) => {
    console.error("建立課程失敗後刪除 Supabase 影片失敗", {
      uploadIds: uploads.map((upload) => upload.uploadId),
      paths,
      error: err,
    });
  });
};
