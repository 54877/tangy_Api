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

//統一移除副標題
export const getVideoTitle = (fileName: string | null) => {
  if (!fileName) return "未命名影片";
  const extensionIndex = fileName.lastIndexOf(".");
  return extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName;
};

//整理videos資料
export const formatCourseVideos = (
  mediaUploads: { duration: string | null }[],
  videos: Awaited<ReturnType<typeof getCourseMediaUrls>>["videos"],
) =>
  videos.map(({ fileName, videoUrl }, index) => {
    const duration = mediaUploads[index]?.duration;
    return {
      title: getVideoTitle(fileName),
      videoUrl,
      duration:
        duration == null || duration === ""
          ? null
          : duration,
    };
  });

// 取得課程媒體檔案的URL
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
