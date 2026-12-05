import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import crypto from 'node:crypto';
import type { Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const request_id = `req_${crypto.randomUUID().slice(0, 10)}`;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const obj = typeof body === 'object' && body !== null ? (body as Record<string, any>) : {};
      return res.status(status).json({
        error: obj.error || `http_${status}`,
        message: obj.message || exception.message,
        details: obj.details || [],
        request_id,
      });
    }

    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: 'internal_server_error',
      message: exception instanceof Error ? exception.message : 'Unexpected server error',
      details: [],
      request_id,
    });
  }
}
