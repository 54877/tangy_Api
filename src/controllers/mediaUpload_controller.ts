import {
  checkCompleteBatchLogic,
  getMediaUploadStatus as getMediaUploadStatusLogic,
  getUploadTokenLogic,
} from "../services/mediaUpload_service";
import { JwtAsyncFunction } from "../types/asyncType";
import { success } from "../utils/success";

export const getToken: JwtAsyncFunction = async (req, res) => {
  const { videos } = req.body;

  const result = await getUploadTokenLogic({
    userId: req.user.id,
    videos,
  });

  success(res, 200, result);
};

export const checkComplete: JwtAsyncFunction = async (req, res) => {
  const { uploadIds } = req.body;

  const result = await checkCompleteBatchLogic(uploadIds, req.user.id);
  success(res, 200, result);
};

export const getMediaUploadStatus: JwtAsyncFunction = async (req, res) => {
  const { uploadIds } = req.body;
  const result = await getMediaUploadStatusLogic(uploadIds, req.user.id);
  success(res, 200, result);
};
