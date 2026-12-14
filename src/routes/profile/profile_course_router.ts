import express from "express";
import { authMiddleware } from "../../middlewares/auth";
import { rateLimitFactory } from "../../middlewares/rateLimitFactory";
import {
  createCourse,
  getMyCourseDetailById,
  getCourseFormOptions,
  getMyCourse,
  reReviewMyCourse,
} from "../../controllers/profile/profile_course_controller";
import { upload } from "../../middlewares/upload";
import { asyncHandler } from "../../utils/asyncHandler";
import { imageUploadType } from "../../utils/errors";
import { openapiRoute } from "../../utils/openapiRoute";
import { validateCreateCourseRequest } from "../../middlewares/validateRequest";

import { UuidIdSchema } from "../../validation/schemas/common.schema";
import {
  createImageSchema,
  createImageSchemaOptional,
} from "../../validation/utils/imageSchema";
import {
  courseSchema,
  reReviewCourseBaseSchema,
  reReviewCourseSchema,
} from "../../validation/schemas/course.schema";

export const profileCourseRouter = express.Router();

profileCourseRouter.use(authMiddleware);

openapiRoute({
  method: "post",
  path: "/getMyCourseById",
  tags: ["Profile / Courses"],
  needAuth: true,
  summary: "取得我的課程單筆詳細資料",
  schema: UuidIdSchema,
  handler: [asyncHandler(getMyCourseDetailById)],
  router: profileCourseRouter,
});

openapiRoute({
  method: "put",
  path: "/reReviewCourse",
  tags: ["Profile / Courses"],
  needAuth: true,
  summary: "重新送審課程",
  formData: true,
  middlewares: [
    ...rateLimitFactory.limits("re-review-course", { user: "level3" }),
    imageUploadType,
    upload.single("image"),
  ],
  schema: reReviewCourseSchema,
  openapiSchema: createImageSchemaOptional(reReviewCourseBaseSchema),
  handler: [asyncHandler(reReviewMyCourse)],
  router: profileCourseRouter,
});

openapiRoute({
  method: "get",
  path: "/myCourse",
  tags: ["Profile / Courses"],
  needAuth: true,
  summary: "取得我的課程列表",
  handler: [asyncHandler(getMyCourse)],
  router: profileCourseRouter,
});

openapiRoute({
  method: "get",
  path: "/getCourseFormOptions",
  tags: ["Profile / Courses"],
  needAuth: true,
  summary: "標籤與課程分類",
  handler: [asyncHandler(getCourseFormOptions)],
  router: profileCourseRouter,
});

openapiRoute({
  method: "post",
  path: "/createCourse",
  tags: ["Profile / Courses"],
  needAuth: true,
  summary: "建立線上課程",
  formData: true,
  middlewares: [imageUploadType, upload.single("image")],
  schema: courseSchema,
  validationMiddleware: validateCreateCourseRequest(courseSchema),
  openapiSchema: createImageSchema(courseSchema),
  handler: [asyncHandler(createCourse)],
  router: profileCourseRouter,
});

