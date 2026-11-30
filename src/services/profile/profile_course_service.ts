import {
  getMyCourseDetailByIdDb,
  getCourseFormOptionsDb,
  getMyCourseDb,
  updateMyCourseForReviewDb,
  createCourseDb,
  getReadyMediaUploadForCourse,
} from "../../repository/profile/profile_course_repository";
import { AppError } from "../../utils/errors";
import { getStorageUrl } from "../../utils/supabase/getStorageUrl";
import { useImageRuler } from "../../utils/image/imageValidation";
import { uploadCourseImage } from "../../utils/image/uploadCourseImage";
import { deleteCourseFile } from "../../utils/supabase/removeSupabaseStorage";
import { validateCourseFields } from "../../utils/courseValidation";
import { cleanupCourseAfterApiError } from "../../utils/courseErrorCleanup";
import { CourseType } from "../../types/profileType";

export const createCourseLogic = async ({
  userId,
  title,
  teacher,
  content,
  price,
  originalPrice,
  image,
  videoId,
  tagsKey,
  categoryKey,
}: Omit<CourseType, "fileName" | "id" | "reviewStatus" | "duration"> & {
  videoId: string;
}) => {
  //抓取影片
  const videoUpload = await getReadyMediaUploadForCourse(videoId, userId);
  //驗證影片資料
  if (!videoUpload) {
    throw new AppError("影片不存在、尚未驗證完成或已被使用", 400, "videoId");
  }
  if (!videoUpload.duration) {
    throw new AppError("影片驗證資料不完整，請重新上傳", 400, "videoId");
  }
  let fileName: string | undefined;
  let imageUploadAttempted = false;
  try {
    const { tagKeys, sanitizedContent } = await validateCourseFields({
      price,
      originalPrice,
      content,
      tagsKey,
      categoryKey,
    });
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
      videoId,
      tagsKey: tagKeys.map(String),
      categoryKey,
    });
  } catch (error) {
    //刪除supabase 影片與圖片
    await cleanupCourseAfterApiError({
      userId,
      imageUploadAttempted,
      imagePath: fileName,
      videoId,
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

  const [courseWithImageUrl, courseWithVideoUrl] = await Promise.all([
    getStorageUrl(course, "course", "image"),
    getStorageUrl(course, "videos", "video"),
  ]);

  const { video: _videoKey, courseTags, category, ...courseDetails } = course;

  return {
    ...courseDetails,
    videoKey: _videoKey,
    imageUrl: courseWithImageUrl.imageUrl,
    videoUrl: courseWithVideoUrl.videoUrl,
    category: category?.CategoryName ?? null,
    tags: courseTags.map(({ tag }) => tag.label),
    tagsKey: course.tagsKey,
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
  if (!course.video && !videoId) throw new AppError("請上傳影片", 400, "video");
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
  if (videoUpload && !videoUpload.duration) {
    throw new AppError("影片驗證資料不完整，請重新上傳", 400, "videoId");
  }

  //video 與 image 上傳處理
  let newImagePath = course.imageUrl;
  const newVideoKey = videoUpload?.path ?? course.video;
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
      video: newVideoKey,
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

  if (videoId && course.video !== newVideoKey) {
    cleanupTasks.push(deleteCourseFile("videos", course.video));
  }
  await Promise.allSettled(cleanupTasks);
};
