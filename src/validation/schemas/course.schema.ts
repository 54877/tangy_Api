import { z } from "../../config/zod";
import {
  contentScheme,
  priceScheme,
  tagScheme,
  teacherScheme,
  titleScheme,
} from "../rules/course.rule";
import { CategoryKeyScheme } from "../rules/backstage.rule";

export const courseSchema = z.object({
  title: titleScheme,
  teacher: teacherScheme,
  content: contentScheme,
  price: priceScheme,
  originalPrice: priceScheme,
  videoIds: z.string().refine((value) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return z
        .array(z.string().uuid())
        .min(1)
        .max(10)
        .refine((ids) => new Set(ids).size === ids.length)
        .safeParse(parsed).success;
    } catch {
      return false;
    }
  }, "影片 ID 格式錯誤"),
  tagsKey: tagScheme,
  categoryKey: CategoryKeyScheme,
});

export const searchCourseSchema = z.object({
  context: z.string().max(30, "不可超過30個字元").optional(),
  categoryKey: z
    .array(CategoryKeyScheme)
    .max(5, "最多只能選擇5個課程分類")
    .optional(),
});

export const reReviewCourseBaseSchema = courseSchema
  .omit({ videoIds: true })
  .extend({
    id: z.string().uuid(),
    videoId: z.string().uuid().optional(),
  });
export const reReviewCourseSchema = reReviewCourseBaseSchema;
