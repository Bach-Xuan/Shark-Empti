import { AppError,getAiAppError } from '@/lib/app-error';

export function getAiError(error: unknown): AppError {
  return getAiAppError(error);
}
