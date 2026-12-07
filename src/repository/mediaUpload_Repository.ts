import prisma from "../db/prisma";
import { MediaUploadStatus } from "@prisma/client";

export type CreateMediaUploadInput = {
  userId: string;
  uploadId: string;
  bucket: string;
  path: string;
  expectedSize: bigint;
  contentType: string;
  method: "standard";
  expiresAt: Date;
  sortOrder: number;
  fileName: string;
};

export const createMediaUploadDb = async (input: CreateMediaUploadInput) =>
  await prisma.mediaUploadTable.create({
    data: {
      ...input,
      status: MediaUploadStatus.PENDING_UPLOAD,
    },
  });

export const deletePendingMediaUploads = async (
  uploadIds: string[],
  userId: string,
) =>
  prisma.mediaUploadTable.deleteMany({
    where: {
      uploadId: { in: uploadIds },
      userId,
      status: MediaUploadStatus.PENDING_UPLOAD,
      courseId: null,
    },
  });

export const mediaUploadVideo = async (uploadId: string) => {
  return prisma.mediaUploadTable.findUnique({ where: { uploadId } });
};

export const mediaUploadVideosByIds = async (
  uploadIds: string[],
  userId: string,
) =>
  prisma.mediaUploadTable.findMany({
    where: { uploadId: { in: uploadIds }, userId },
  });

export const getMediaUploadStatus = async (
  uploadIds: string[],
  userId: string,
) =>
  prisma.mediaUploadTable.findMany({
    where: { uploadId: { in: uploadIds }, userId },
    select: { uploadId: true, status: true, errorMessage: true },
  });

export const updateMediaUploadState = async (
  uploadId: string,
  status: MediaUploadStatus,
) => {
  return prisma.mediaUploadTable.updateMany({
    where: { uploadId, status: MediaUploadStatus.PENDING_UPLOAD },
    data: { status },
  });
};

export const markMediaUploadsFailed = async (
  uploadIds: string[],
  userId: string,
) =>
  prisma.mediaUploadTable.updateMany({
    where: { uploadId: { in: uploadIds }, userId },
    data: { status: MediaUploadStatus.FAILED },
  });

export const updateMediaUploadVerification = async (
  uploadId: string,
  status: MediaUploadStatus,
  duration?: string,
  errorMessage?: string | null,
) =>
  prisma.mediaUploadTable.updateMany({
    where: {
      uploadId,
      status: {
        in: [
          MediaUploadStatus.PENDING_VERIFICATION,
          MediaUploadStatus.VERIFYING,
        ],
      },
    },
    data: {
      status,
      ...(duration !== undefined ? { duration } : {}),
      ...(errorMessage !== undefined ? { errorMessage } : {}),
    },
  });

export const updateMediaUploadsVerification = async (
  uploadIds: string[],
  userId: string,
  status: MediaUploadStatus,
  errorMessage?: string | null,
) =>
  prisma.mediaUploadTable.updateMany({
    where: {
      uploadId: { in: uploadIds },
      userId,
      status: {
        in: [
          MediaUploadStatus.PENDING_UPLOAD,
          MediaUploadStatus.PENDING_VERIFICATION,
          MediaUploadStatus.VERIFYING,
          MediaUploadStatus.READY,
        ],
      },
    },
    data: {
      status,
      ...(errorMessage !== undefined ? { errorMessage } : {}),
    },
  });
