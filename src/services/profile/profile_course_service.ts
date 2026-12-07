import {
  getMyCourseDetailByIdDb,
  getCourseFormOptionsDb,
  getMyCourseDb,
  updateMyCourseForReviewDb,
  createCourseDb,
  getReadyMediaUploadForCourse,
  getReadyMediaUploadsForCourse,
} from "../../repository/profile/profile_course_repository";
import { AppError } from "../../utils/errors";
import { getCourseMediaUrls, formatCourseVideos } from "../../utils/courseMedia";
import { useImageRuler } from "../../utils/image/imageValidation";
import { uploadCourseImage } from "../../utils/image/uploadCourseImage";
import { deleteCourseFile } from "../../utils/supabase/removeSupabaseStorage";
import { validateCourseFields } from "../../utils/courseValidation";
import { cleanupCourseAfterApiError } from "../../utils/courseErrorCleanup";
import { CourseType } from "../../types/profileType";
import { Prisma } from "@prisma/client";

type VideoUpload = Pick<
  Prisma.mediaUploadTableGetPayload<object>,
  "uploadId" | "duration" | "sortOrder"
>;

export const videosValidate = (
  videoIds: string[],
  videoUploads: VideoUpload[],
): Map<string, VideoUpload> => {
  const uploadsById = new Map<string, VideoUpload>(
    videoUploads.map((upload) => [upload.uploadId, upload]),
  );

  const invalidIndex = videoIds.findIndex(
    (uploadId) => {
      const duration = uploadsById.get(uploadId)?.duration;
      return duration === null || duration === undefined || duration === "";
    },
  );

  if (invalidIndex !== -1) {
    throw new AppError(
      `第 ${invalidIndex + 1} 部影片不存在、尚未驗證完成或已被使用`,
      400,
      `videos`,
    );
  }

  const changedOrderIndex = videoIds.findIndex(
    (uploadId, index) => uploadsById.get(uploadId)?.sortOrder !== index,
  );
  if (changedOrderIndex !== -1) {
    throw new AppError(
      `第 ${changedOrderIndex + 1} 部影片順序與取得上傳授權時不同，請重新取得上傳授權`,
      400,
      "videos",
    );
  }

  return uploadsById;
};

export const createCourseLogic = async ({
  userId,
  title,
  teacher,
  content,
  price,
  originalPrice,
  image,
  videoIds,
  tagsKey,
  categoryKey,
}: Omit<CourseType, "fileName" | "id" | "reviewStatus" | "duration"> & {
  videoIds: string[];
}) => {
  let fileName: string | undefined;
  let imageUploadAttempted = false;
  try {
    //抓取影片
    const videoUploads = await getReadyMediaUploadsForCourse(videoIds, userId);

    //影片驗證
    videosValidate(videoIds, videoUploads);

    //驗證流程
    const { tagKeys, sanitizedContent } = await validateCourseFields({
      price,
      originalPrice,
      content,
      tagsKey,
      categoryKey,
    });

    //照片驗證
    const { processedImage, fileName: imagePath } = await useImageRuler(image);
    fileName = imagePath;
    imageUploadAttempted = true;
    //上傳圖片
    await uploadCourseImage(fileName, processedImage, "course");
    //建立課程
    await createCourseDb({
      userId,
      title,
      teacher,
      content: sanitizedContent,
      price,
      originalPrice,
      fileName,
      videoIds,
      tagsKey: tagKeys.map(String),
      categoryKey,
    });
  } catch (error) {
    //刪除supabase 影片與圖片
    console.log("create Cath");
    await cleanupCourseAfterApiError({
      userId,
      imageUploadAttempted,
      imagePath: fileName,
      videoIds,
    });
    throw error;
  }
};

export const getCourseFormOptionsLogic = () => getCourseFormOptionsDb();

export const getMyCourseLogic = (userId: string) => getMyCourseDb(userId);

export const getMyCourseDetailByIdLogic = async (
  id: string,
  userId: string,
) => {
  const course = await getMyCourseDetailByIdDb(id, userId);

  if (!course) {
    throw new AppError("課程不存在", 404, "id");
  }

  const courseMedia = await getCourseMediaUrls(course);

  const { mediaUploads, courseTags, category, user, ...courseDetails } = course;

  return {
    ...courseDetails,
    ...courseMedia,
    videos: formatCourseVideos(mediaUploads, courseMedia.videos),
    category: category?.CategoryName ?? null,
    tags: courseTags.map(({ tag }) => tag.label),
    tagsKey: course.tagsKey,
    userName: user.userName,
  };
};

//課程驗證
const courseValidator = (
  course: any,
  image?: Express.Multer.File,
  videoId?: string,
) => {
  if (course.reviewStatus !== "REJECTED")
    throw new AppError("課程狀態不允許重新審核", 400);
  if (!course.imageUrl && !image)
    throw new AppError("請上傳圖片", 400, "image");
  if (!course.mediaUploads.length && !videoId) {
    throw new AppError("請上傳影片", 400, "video");
  }
};

export const reReviewMyCourseLogic = async ({
  id,
  userId,
  title,
  teacher,
  content,
  price,
  originalPrice,
  categoryKey,
  tagsKey,
  image,
  videoId,
}: {
  id: string;
  userId: string;
  title: string;
  teacher: string;
  content: string;
  price: string;
  originalPrice: string;
  categoryKey: string;
  tagsKey: string[];
  image?: Express.Multer.File;
  videoId?: string;
}) => {
  const course = await getMyCourseDetailByIdDb(id, userId);
  if (!course) throw new AppError("課程不存在", 404);

  //確認新影片已由後端驗證，並從上傳紀錄取得影片路徑與時長。
  const videoUpload = videoId
    ? await getReadyMediaUploadForCourse(videoId, userId)
    : undefined;
  if (videoId && !videoUpload) {
    throw new AppError("影片不存在、尚未驗證完成或已被使用", 400, "videoId");
  }
  if (
    videoUpload &&
    (videoUpload.duration === null || videoUpload.duration === "")
  ) {
    throw new AppError("影片驗證資料不完整，請重新上傳", 400, "videoId");
  }

  //video 與 image 上傳處理
  let newImagePath = course.imageUrl;
  const newDuration = videoUpload?.duration ?? course.duration;
  let imageUploadAttempted = false;

  try {
    //course的image 與 videoKey 驗證
    courseValidator(course, image, videoId);

    //一般欄位驗證
    const { tagKeys, sanitizedContent } = await validateCourseFields({
      price,
      originalPrice,
      content,
      tagsKey,
      categoryKey,
    });

    if (image) {
      const { processedImage, fileName } = await useImageRuler(image);
      newImagePath = fileName;
      imageUploadAttempted = true;
      await uploadCourseImage(fileName, processedImage, "course");
    }

    const updated = await updateMyCourseForReviewDb({
      id,
      userId,
      title,
      teacher,
      content: sanitizedContent,
      price,
      originalPrice,
      imageUrl: newImagePath,
      duration: newDuration,
      videoId,
      tagsKey: tagKeys.map(String),
      categoryKey,
    });
    if (!updated) throw new AppError("課程不存在", 404, "id");
  } catch (error) {
    await cleanupCourseAfterApiError({
      userId,
      imageUploadAttempted,
      imagePath: newImagePath,
      videoId,
    });
    throw error;
  }
  const cleanupTasks: Promise<unknown>[] = [];

  if (imageUploadAttempted && course.imageUrl !== newImagePath) {
    cleanupTasks.push(deleteCourseFile("course", course.imageUrl));
  }

  if (videoId) {
    cleanupTasks.push(
      ...course.mediaUploads
        .filter((oldUpload) => oldUpload.uploadId !== videoId)
        .map((oldUpload) => deleteCourseFile("videos", oldUpload.path)),
    );
  }
  await Promise.allSettled(cleanupTasks);
};
