import {
  deleteCourseByIdDb,
  getCourseByIdDb,
  getCourseDetailByIdDb,
  getCourseForAdminDb,
  getCourseTagKeysByIdDb,
  reviewCourseStatusDb,
} from "../../repository/backstage/backStage_course_repository";
import { AppError } from "../../utils/errors";
import { deleteCourseFile } from "../../utils/supabase/removeSupabaseStorage";
import {
  getCourseMediaUrls,
  formatCourseVideos,
} from "../../utils/courseMedia";
import { CourseType } from "../../types/profileType";

export const getCoursesForAdminLogic = async () => {
  const rows = await getCourseForAdminDb();

  return rows.map(
    ({
      id,
      title,
      originalPrice,
      price,
      rating,
      studentCount,
      courseTags,
      reviewStatus,
      reviewContext,
      reviewCount,
      category,
      user,
    }) => ({
      id,
      title,
      userName: user.userName,
      category: category?.CategoryName ?? null,
      tags: courseTags.map(({ tag }) => tag.label),
      originalPrice,
      price,
      reviewStatus,
      reviewContext,
      reviewCount,
      rating,
      studentCount,
    }),
  );
};

export const getAdminCourseByIdLogic = async (id: string) => {
  const course = await getCourseDetailByIdDb(id);

  if (!course) {
    throw new AppError("課程不存在", 404, "id");
  }

  const courseMedia = await getCourseMediaUrls(course);

  const { mediaUploads, courseTags, category, user, ...courseDetails } = course;

  return {
    ...courseDetails,
    ...courseMedia,
    videos: formatCourseVideos(course.mediaUploads, courseMedia.videos),
    category: category.CategoryName,
    tags: courseTags.map(({ tag }) => tag.label),
    userName: user.userName,
  };
};

export const deleteCourseLogic = async (id: string) => {
  const course = await getCourseByIdDb(id);
  if (!course) throw new AppError("課程不存在", 404);

  try {
    await deleteCourseByIdDb(id);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError("刪除課程失敗", 500);
  }

  const results = await Promise.allSettled([
    ...course.mediaUploads.map((upload) =>
      deleteCourseFile(upload.bucket, upload.path),
    ),
    deleteCourseFile("course", course.imageUrl),
  ]);

  const failures = results.flatMap((result, index) =>
    result.status === "rejected" ? [{ index, reason: result.reason }] : [],
  );

  if (failures.length > 0) {
    console.log({ failures }, "課程檔案清理失敗");
  }
};

export const reviewCourseByAdminLogic = async (
  id: string,
  reviewStatus: CourseType["reviewStatus"],
  reviewContext: string,
) => {
  const course = await getCourseTagKeysByIdDb(id);
  if (!course) {
    throw new AppError("課程不存在", 404, "id");
  }
  const videoUploads = course.mediaUploads;
  const imageKey = course.imageUrl;
  if (course.courseTags.length === 0 && reviewStatus === "APPROVED") {
    throw new AppError("課程至少需要一個標籤才能審核", 400);
  }

  if (reviewContext === "" && reviewStatus === "REJECTED") {
    throw new AppError("審核意見不能為空", 400, "reviewContext");
  }

  const shouldDeleteMedia = await reviewCourseStatusDb(
    id,
    reviewStatus,
    reviewContext,
  );

  if (!shouldDeleteMedia) {
    await Promise.allSettled([
      deleteCourseFile("course", imageKey),
      ...videoUploads.map((upload) => deleteCourseFile("videos", upload.path)),
    ]);
  }
};
