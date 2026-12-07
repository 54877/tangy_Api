import { getStorageUrl, getStorageUrls } from "./supabase/getStorageUrl";

type CourseMedia = {
  imageUrl?: string | null;
  mediaUploads: {
    uploadId: string;
    path: string;
    duration: string | null;
    fileName: string | null;
  }[];
};

export const getVideoTitle = (fileName: string | null) => {
  if (!fileName) return "未命名影片";
  const extensionIndex = fileName.lastIndexOf(".");
  return extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
};

export const getCourseMediaUrls = async <T extends CourseMedia>(course: T) => {
  const [courseWithImageUrl, videosWithUrl] = await Promise.all([
    getStorageUrl(course, "course", "image"),
    getStorageUrls(
      course.mediaUploads.map(({ path, ...upload }) => ({
        ...upload,
        video: path,
      })),
      "videos",
      "video",
    ),
  ]);

  return {
    imageUrl: courseWithImageUrl.imageUrl,
    videos: videosWithUrl.map(({ uploadId, fileName, videoUrl }) => ({
      videoId: uploadId,
      fileName,
      videoUrl,
    })),
    duration: videosWithUrl.reduce(
      (total, { duration }) => total + Number(duration ?? 0),
      0,
    ),
  };
};
