import { ApiError } from './api.models';
import { AppLanguage, LocalizedCopy, copyForStatus, localized } from './error-copy';

export class ApiProblem extends Error {
  override readonly name = 'ApiProblem';

  constructor(
    readonly status: number | null,
    readonly errors: ApiError[] = [],
    readonly traceId: string | null = null,
    readonly copy: LocalizedCopy = copyForStatus(status)
  ) {
    super(copy.en);
  }

  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  get isForbidden(): boolean {
    return this.status === 403;
  }

  text(language: AppLanguage = 'en'): string {
    return localized(this.copy, language);
  }

  fieldMessage(field: string): string | null {
    return this.errors.find((error) => error.field === field)?.message ?? null;
  }
}

export function problemFromEnvelope(
  message: string | null | undefined,
  errors: ApiError[] | null | undefined,
  traceId: string | null | undefined,
  status: number | null
): ApiProblem {
  const base = copyForStatus(status);
  const serverMessage = message?.trim();
  const copy: LocalizedCopy = {
    en: serverMessage || base.en,
    am: base.am
  };

  return new ApiProblem(status, errors ?? [], traceId ?? null, copy);
}
