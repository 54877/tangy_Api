import express from "express";
import {
  loginUser,
  loginUserSV,
  logoutControllers,
  newPassword,
  refresh,
  registerUser,
  sendEmailControllers,
} from "../controllers/auth_controllers";

import {
  forgotSchema,
  loginSchema,
  loginSvSchema,
  newPasswordSchema,
  registerSchema,
} from "../validation/schemas/auth.schema";
import { openapiRoute } from "../utils/openapiRoute";
import { asyncHandler } from "../utils/asyncHandler";
import { rateLimitFactory } from "../middlewares/rateLimitFactory";

export const auth_router = express.Router();

openapiRoute({
  method: "post",
  path: "/register",
  tags: ["Auth"],
  summary: "註冊帳號",
  middlewares: rateLimitFactory.limits(
    "registration",
    { ip: "level3", account: "level4" },
    "closed",
  ),
  schema: registerSchema,
  handler: [asyncHandler(registerUser)],
  router: auth_router,
});

openapiRoute({
  method: "post",
  path: "/login",
  tags: ["Auth"],
  summary: "登入帳號",
  middlewares: rateLimitFactory.limits(
    "login",
    { ip: "level3", account: "level4" },
    "closed",
  ),
  schema: loginSchema,
  handler: [asyncHandler(loginUser)],
  router: auth_router,
});

openapiRoute({
  method: "post",
  path: "/loginSV",
  tags: ["Auth"],
  summary: "登入帳號-(二次驗證)",
  middlewares: rateLimitFactory.limits(
    "login-verification",
    { ip: "level4", account: "level4" },
    "closed",
  ),
  schema: loginSvSchema,
  handler: [asyncHandler(loginUserSV)],
  router: auth_router,
});

openapiRoute({
  method: "post",
  path: "/sendEmail",
  tags: ["Auth"],
  summary: "忘記密碼 - 寄驗證信",
  middlewares: rateLimitFactory.limits(
    "password-reset-email",
    { ip: "level4", account: "level4" },
    "closed",
  ),
  schema: forgotSchema,
  handler: [asyncHandler(sendEmailControllers)],
  router: auth_router,
});

openapiRoute({
  method: "put",
  path: "/resetPassword",
  tags: ["Auth"],
  summary: "更新密碼",
  middlewares: rateLimitFactory.limits(
    "password-reset",
    { ip: "level4", account: "level4" },
    "closed",
  ),
  schema: newPasswordSchema,
  handler: [asyncHandler(newPassword)],
  router: auth_router,
});

openapiRoute({
  method: "post",
  path: "/logout",
  tags: ["Auth"],
  summary: "登出",
  handler: [asyncHandler(logoutControllers)],
  router: auth_router,
});

openapiRoute({
  method: "post",
  path: "/refresh",
  tags: ["Auth"],
  summary: "accessToken替換",
  middlewares: rateLimitFactory.limits("refresh", { ip: "level3" }, "closed"),
  handler: [asyncHandler(refresh)],
  router: auth_router,
});
