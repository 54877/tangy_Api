import {
  checkCompleteLogic,
  getMediaUploadStatus as getMediaUploadStatusLogic,
  getUploadTokenLogic,
} from "../services/mediaUpload_service";
import { JwtAsyncFunction } from "../types/asyncType";
import { success } from "../utils/success";

export const getToken: JwtAsyncFunction = async (req, res) => {
  const { size, contentType } = req.body;

  const result = await getUploadTokenLogic({
    userId: req.user.id,
    size,
    contentType,
  });

  success(res, 200, result);
};

export const checkComplete: JwtAsyncFunction = async (req, res) => {
  const { uploadId } = req.body;

  const result = await checkCompleteLogic(uploadId, req.user.id);
  success(res, 200, result);
};

export const getMediaUploadStatus: JwtAsyncFunction = async (req, res) => {
  const { uploadId } = req.body;
  const result = await getMediaUploadStatusLogic(uploadId, req.user.id);
  success(res, 200, result);
};
