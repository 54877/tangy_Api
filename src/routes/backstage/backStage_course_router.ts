import express from "express";
import { openapiRoute } from "../../utils/openapiRoute";
import { asyncHandler } from "../../utils/asyncHandler";
import {
  deleteCourse,
  getAdminCourseById,
  getCoursesForAdmin,
  reviewCourseByAdmin,
} from "../../controllers/backstage/backStage_course_controller";
import { UuidIdSchema } from "../../validation/schemas/common.schema";
import { reviewCourseSchema } from "../../validation/schemas/backstage/backStage_course.schema";

export const backStageCourseRouter = express.Router();

openapiRoute({
  method: "get",
  path: "/getCourseAdmin",
  tags: ["Backstage / Courses"],
  needAuth: true,
  summary: "課程資料列表",
  handler: [asyncHandler(getCoursesForAdmin)],
  router: backStageCourseRouter,
});

openapiRoute({
  method: "post",
  path: "/getCourseById",
  tags: ["Backstage / Courses"],
  needAuth: true,
  summary: "單筆課程資料",
  schema: UuidIdSchema,
  handler: [asyncHandler(getAdminCourseById)],
  router: backStageCourseRouter,
});

openapiRoute({
  method: "delete",
  path: "/deleteCourse",
  tags: ["Backstage / Courses"],
  needAuth: true,
  summary: "刪除課程",
  schema: UuidIdSchema,
  handler: [asyncHandler(deleteCourse)],
  router: backStageCourseRouter,
});

openapiRoute({
  method: "put",
  path: "/reviewCourseByAdmin",
  tags: ["Backstage / Courses"],
  needAuth: true,
  summary: "審核課程",
  schema: reviewCourseSchema,
  handler: [asyncHandler(reviewCourseByAdmin)],
  router: backStageCourseRouter,
});
