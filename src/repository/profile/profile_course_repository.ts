import prisma from "../../db/prisma";
import { CourseType } from "../../types/profileType";
import { MediaUploadStatus } from "@prisma/client";
import { AppError } from "../../utils/errors";
import { videosValidate } from "../../services/profile/profile_course_service";

export const updateMyCourseForReviewDb = async ({
  id,
  userId,
  title,
  teacher,
  content,
  price,
  originalPrice,
  imageUrl,
  duration,
  videoId,
  tagsKey,
  categoryKey,
}: {
  id: string;
  userId: string;
  title: string;
  teacher: string;
  content: string;
  price: string;
  originalPrice: string;
  imageUrl: string;
  duration: string;
  videoId?: string;
  tagsKey: string[];
  categoryKey: string;
}) =>
  prisma.$transaction(async (tx) => {
    const course = await tx.courseTable.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!course) return null;

    if (videoId) {
      await tx.mediaUploadTable.updateMany({
        where: { courseId: id, status: MediaUploadStatus.READY },
        data: { courseId: null, status: MediaUploadStatus.FAILED },
      });
      const claimed = await tx.mediaUploadTable.updateMany({
        where: {
          uploadId: videoId,
          userId,
          status: MediaUploadStatus.READY,
          courseId: null,
        },
        data: { courseId: id },
      });
      if (claimed.count !== 1) {
        throw new AppError(
          "影片不存在、尚未驗證完成或已被使用",
          400,
          "videoId",
        );
      }
    }

    return tx.courseTable.update({
      where: { id },
      data: {
        title,
        teacher,
        content,
        price,
        originalPrice,
        imageUrl,
        duration,
        reviewStatus: "PENDING",
        category: { connect: { categoryKey } },
        courseTags: {
          deleteMany: {},
          create: tagsKey.map((key) => ({ tagKey: Number(key) })),
        },
        tagsKey,
      },
    });
  });

export const getCourseFormOptionsDb = async () => {
  const [tags, categories] = await Promise.all([
    prisma.tagsTable.findMany({
      select: { key: true, label: true },
      orderBy: { key: "asc" },
    }),
    prisma.courseCategoryTable.findMany({
      select: { categoryKey: true, CategoryName: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  return {
    tags: tags.map((tag) => ({ ...tag, key: String(tag.key) })),
    categories,
  };
};

export const getMyCourseDb = async (userId: string) => {
  const courses = await prisma.courseTable.findMany({
    where: { userId },
    select: {
      id: true,
      title: true,
      teacher: true,
      rating: true,
      studentCount: true,
      price: true,
      originalPrice: true,
      reviewContext: true,
      reviewStatus: true,
      reviewCount: true,
      courseTags: {
        select: { tag: { select: { label: true } } },
      },
      category: { select: { CategoryName: true } },
      mediaUploads: {
        where: { status: MediaUploadStatus.READY },
        select: { uploadId: true, path: true, duration: true, fileName: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  return courses.map(({ category, ...course }) => ({
    ...course,
    category: category?.CategoryName ?? null,
  }));
};

export const getMyCourseDetailByIdDb = async (id: string, userId: string) =>
  prisma.courseTable.findFirst({
    where: { id, userId },
    include: {
      courseTags: {
        select: { tag: { select: { label: true } } },
      },
      category: { select: { CategoryName: true } },
      user: { select: { userName: true } },
      mediaUploads: {
        where: { status: MediaUploadStatus.READY },
        select: { uploadId: true, path: true, duration: true, fileName: true },
        orderBy: { sortOrder: "asc" },
      },
    },
  });

export const createCourseDb = async ({
  userId,
  title,
  teacher,
  content,
  price,
  originalPrice,
  fileName,
  videoIds,
  tagsKey,
  categoryKey,
}: Omit<
  CourseType,
  "image" | "id" | "reviewStatus" | "tagsLabel" | "duration"
> & {
  videoIds: string[];
}) => {
  await prisma.$transaction(async (tx) => {
    const videoUploads = await tx.mediaUploadTable.findMany({
      where: {
        uploadId: { in: videoIds },
        userId,
        status: MediaUploadStatus.READY,
        courseId: null,
      },
    });
    //影片驗證
    const uploadsById = videosValidate(videoIds, videoUploads);

    //影片計算總時間
    const totalDuration = videoIds.reduce(
      (total, uploadId) => total + Number(uploadsById.get(uploadId)!.duration),
      0,
    );

    const course = await tx.courseTable.create({
      data: {
        title,
        teacher,
        content,
        price,
        originalPrice,
        imageUrl: fileName,
        tagsKey,
        duration: String(totalDuration),
        category: {
          connect: { categoryKey },
        },
        user: {
          connect: { id: userId },
        },
        courseTags: {
          create: tagsKey.map((key) => ({
            tagKey: Number(key),
          })),
        },
      },
    });

    const claimed = await Promise.all(
      videoIds.map((uploadId, sortOrder) =>
        tx.mediaUploadTable.updateMany({
          where: {
            uploadId,
            userId,
            status: MediaUploadStatus.READY,
            courseId: null,
          },
          data: { courseId: course.id, sortOrder },
        }),
      ),
    );
    if (claimed.some((result) => result.count !== 1)) {
      throw new AppError("影片不存在、尚未驗證完成或已被使用", 400, "videos");
    }
  });
};

export const getReadyMediaUploadForCourse = async (
  uploadId: string,
  userId: string,
) => {
  console.log("uploadId", uploadId);
  console.log("userId", userId);
  return prisma.mediaUploadTable.findFirst({
    where: {
      uploadId,
      userId,
      status: MediaUploadStatus.READY,
      courseId: null,
    },
  });
};

export const getReadyMediaUploadsForCourse = async (
  uploadIds: string[],
  userId: string,
) =>
  prisma.mediaUploadTable.findMany({
    where: {
      uploadId: { in: uploadIds },
      userId,
      status: MediaUploadStatus.READY,
      courseId: null,
    },
  });

export const claimMediaUploadForCleanup = async (
  uploadId: string,
  userId: string,
) =>
  prisma.mediaUploadTable.updateMany({
    where: {
      uploadId,
      userId,
      status: MediaUploadStatus.READY,
      courseId: null,
    },
    data: { status: MediaUploadStatus.FAILED },
  });
