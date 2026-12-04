import { Request, Response, NextFunction } from "express";
import { z } from "../config/zod";
import { AppError } from "../utils/errors";
import { cleanupCourseAfterApiError } from "../utils/courseErrorCleanup";
import { AuthenticatedRequest } from "./auth";

type ValidationFailureHandler = (req: Request) => Promise<void>;

export const validateRequest =
  <T extends z.ZodTypeAny>(
    schema: T,
    onValidationFailure?: ValidationFailureHandler,
  ) =>
  async (
    req: Request<{}, {}, z.infer<T>>,
    _res: Response,
    next: NextFunction,
  ) => {
    const result = schema.safeParse(req.body);
    if (result.success) {
      req.body = result.data;
      return next();
    }

    const formatted = result.error.issues.reduce(
      (acc, cur) => {
        const key = cur.path.join(".");
        acc[key] ||= [];
        acc[key].push(cur.message);
        return acc;
      },
      {} as Record<string, string[]>,
    );

    if (onValidationFailure) {
      try {
        await onValidationFailure(req);
      } catch (error) {
        console.error("請求驗證失敗後執行清理失敗", error);
      }
    }

    next(new AppError("Validation error", 400, undefined, formatted));
  };

//創建course 專用zod錯誤時移除檔案
export const validateCreateCourseRequest = (schema: z.ZodTypeAny) =>
  validateRequest(schema, async (request) => {
    const req = request as AuthenticatedRequest;
    let rawVideoIds: unknown;
    try {
      rawVideoIds = JSON.parse(req.body.videoIds);
    } catch {
      return;
    }

    const videoIds = Array.isArray(rawVideoIds)
      ? rawVideoIds.filter(
          (id): id is string =>
            typeof id === "string" && z.string().uuid().safeParse(id).success,
        )
      : [];

    await cleanupCourseAfterApiError({
      userId: req.user.id,
      imageUploadAttempted: false,
      videoIds: [...new Set(videoIds)],
    });
  });
