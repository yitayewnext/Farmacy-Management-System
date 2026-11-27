export interface ApiError {
  field: string;
  message: string;
  code?: string | null;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string | null;
  errors: ApiError[] | null;
  traceId: string | null;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export interface PageQuery {
  page?: number;
  pageSize?: number;
}

export type ApiParams = Record<string, string | number | boolean | null | undefined>;

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 200;
