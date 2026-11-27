export type AppLanguage = 'en' | 'am';

export interface LocalizedCopy {
  en: string;
  am: string;
}

export type ErrorKind =
  | 'network'
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'tooLarge'
  | 'unsupported'
  | 'tooMany'
  | 'server'
  | 'unknown';

export const ERROR_COPY: Record<ErrorKind, LocalizedCopy> = {
  network: {
    en: "We couldn't reach the server. Check your connection and try again.",
    am: 'ሰርቨሩ አልተገኘም። ኢንተርኔትዎን ያረጋግጡና እንደገና ይሞክሩ።'
  },
  validation: {
    en: 'Some details need attention. Check the form and try again.',
    am: 'የተላኩት መረጃዎች ትኩረት ይፈልጋሉ። ያስተካክሉና እንደገና ይሞክሩ።'
  },
  unauthorized: {
    en: 'Your session has expired. Sign in again.',
    am: 'ክፍለ ጊዜዎ አብቅቷል። እንደገና ይግቡ።'
  },
  forbidden: {
    en: "You don't have permission to do this.",
    am: 'ይህን ተግባር ለማከናወን ፈቃድ የለዎትም።'
  },
  notFound: {
    en: "We couldn't find what you were looking for.",
    am: 'የፈለጉትን መረጃ ማግኘት አልተቻለም።'
  },
  conflict: {
    en: 'This record changed while you were working. Reload and try again.',
    am: 'መዝገቡ በሌላ ቦታ ተለውጧል። እንደገና ይጫኑና ይሞክሩ።'
  },
  tooLarge: {
    en: 'That file is too large to upload.',
    am: 'ፋይሉ ለመጫን በጣም ትልቅ ነው።'
  },
  unsupported: {
    en: "That file type isn't supported.",
    am: 'የፋይሉ ዓይነት አይደገፍም።'
  },
  tooMany: {
    en: 'Too many attempts. Wait a moment and try again.',
    am: 'ጥያቄዎች በጣም ብዙ ናቸው። ትንሽ ቆይተው ይሞክሩ።'
  },
  server: {
    en: 'Something went wrong on our side. Try again shortly.',
    am: 'በሰርቨር በኩል ችግር ተፈጥሯል። በኋላ እንደገና ይሞክሩ።'
  },
  unknown: {
    en: "We couldn't complete that request. Check your details and try again.",
    am: 'ጥያቄውን ማጠናቀቅ አልተቻለም። መረጃዎን ያረጋግጡና እንደገና ይሞክሩ።'
  }
};

export function copyForStatus(status: number | null): LocalizedCopy {
  if (status === null || status === 0) return ERROR_COPY.network;

  switch (status) {
    case 400:
    case 422:
      return ERROR_COPY.validation;
    case 401:
      return ERROR_COPY.unauthorized;
    case 403:
      return ERROR_COPY.forbidden;
    case 404:
      return ERROR_COPY.notFound;
    case 409:
      return ERROR_COPY.conflict;
    case 413:
      return ERROR_COPY.tooLarge;
    case 415:
      return ERROR_COPY.unsupported;
    case 429:
      return ERROR_COPY.tooMany;
    default:
      return status >= 500 ? ERROR_COPY.server : ERROR_COPY.unknown;
  }
}

export function localized(copy: LocalizedCopy, language: AppLanguage = 'en'): string {
  return language === 'am' ? copy.am : copy.en;
}
