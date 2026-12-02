import {
  createCourseLogic,
  getMyCourseDetailByIdLogic,
  getCourseFormOptionsLogic,
  getMyCourseLogic,
  reReviewMyCourseLogic,
} from "../../services/profile/profile_course_service";
import { JwtAsyncFunction } from "../../types/asyncType";
import { success } from "../../utils/success";

export const createCourse: JwtAsyncFunction = async (req, res) => {
  const {
    title,
    teacher,
    content,
    price,
    originalPrice,
    videoIds: rawVideoIds,
    categoryKey,
  } = req.body;
  const videoIds: string[] = JSON.parse(rawVideoIds);
  const parsedTagsKey: unknown = JSON.parse(req.body.tagsKey);
  const tagsKey = (
    Array.isArray(parsedTagsKey) ? parsedTagsKey : [parsedTagsKey]
  ).map(String);

  await createCourseLogic({
    userId: req.user.id,
    title,
    teacher,
    content,
    price,
    originalPrice,
    image: req.file,
    videoIds,
    tagsKey,
    categoryKey,
  });

  success(res, 200);
};

export const getCourseFormOptions: JwtAsyncFunction = async (_req, res) => {
  success(res, 200, await getCourseFormOptionsLogic());
};

export const getMyCourse: JwtAsyncFunction = async (req, res) => {
  success(res, 200, await getMyCourseLogic(req.user.id));
};

export const getMyCourseDetailById: JwtAsyncFunction = async (req, res) => {
  success(res, 200, await getMyCourseDetailByIdLogic(req.body.id, req.user.id));
};

export const reReviewMyCourse: JwtAsyncFunction = async (req, res) => {
  const {
    id,
    title,
    teacher,
    content,
    price,
    originalPrice,
    videoId,
    categoryKey,
  } = req.body;

  const parsedTags: unknown = JSON.parse(req.body.tagsKey);
  const tagsKey = (Array.isArray(parsedTags) ? parsedTags : [parsedTags]).map(
    String,
  );
  const image = req.file;

  await reReviewMyCourseLogic({
    id,
    userId: req.user.id,
    title,
    teacher,
    content,
    price,
    originalPrice,
    categoryKey,
    tagsKey,
    image,
    videoId,
  });
  success(res, 200);
};
