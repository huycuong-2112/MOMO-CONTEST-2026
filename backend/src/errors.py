"""Mọi lỗi trả JSON phẳng {"code", "message"}, thêm "field" khi chỉ ra được trường sai."""
import logging
import sqlite3

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException

log = logging.getLogger("pay_agent")


class AppError(Exception):
    def __init__(self, status: int, code: str, message: str, field: str | None = None):
        super().__init__(message)
        self.status, self.code, self.message, self.field = status, code, message, field


def session_required() -> AppError:
    return AppError(401, "SESSION_REQUIRED", "Phiên demo đã hết hạn. Bấm Bắt đầu lại để mở phiên mới.")


def user_not_found() -> AppError:
    return AppError(404, "USER_NOT_FOUND", "Không tìm thấy người dùng này.")


def bill_not_found() -> AppError:
    return AppError(404, "BILL_NOT_FOUND", "Không tìm thấy hóa đơn này trong dữ liệu demo.")


def share_not_found() -> AppError:
    return AppError(404, "SHARE_NOT_FOUND", "Không tìm thấy phần tiền này trong hóa đơn.")


def share_closed() -> AppError:
    return AppError(409, "SHARE_CLOSED", "Phần này đã được thanh toán.")


def _json(status: int, code: str, message: str, field: str | None = None) -> JSONResponse:
    body = {"code": code, "message": message}
    if field:
        body["field"] = field
    return JSONResponse(body, status_code=status)


def install_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    def app_error(_: Request, error: AppError):
        return _json(error.status, error.code, error.message, error.field)

    @app.exception_handler(RequestValidationError)
    def invalid_request(_: Request, error: RequestValidationError):
        location = [str(part) for part in error.errors()[0]["loc"] if part not in ("body", "header", "query", "path")]
        return _json(422, "VALIDATION_ERROR", "Dữ liệu gửi lên chưa hợp lệ. Kiểm tra lại rồi thử lại.", ".".join(location))

    @app.exception_handler(HTTPException)
    def http_error(_: Request, error: HTTPException):
        return _json(error.status_code, "NOT_FOUND" if error.status_code == 404 else "HTTP_ERROR", "Không xử lý được yêu cầu này.")

    @app.exception_handler(sqlite3.OperationalError)
    def database_error(_: Request, error: sqlite3.OperationalError):
        log.error("Lỗi cơ sở dữ liệu: %s", error)
        return _json(503, "SERVICE_UNAVAILABLE", "Dịch vụ đang bận. Thử lại sau ít phút.")

    @app.exception_handler(Exception)
    def unexpected_error(_: Request, error: Exception):
        # Starlette tự ghi traceback; không trả chi tiết lỗi cho trình duyệt.
        return _json(500, "INTERNAL_ERROR", "Có lỗi xảy ra. Thử lại nhé.")
