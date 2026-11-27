const apiBaseUrl = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:3001/api/v1').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${apiBaseUrl}${path}`;
}

let csrfToken: string | null = null;

type ApiErrorBody = {
  message?: string | string[];
  error?: string;
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function readMessage(response: Response): Promise<string> {
  const body = await response.json().catch(() => null) as ApiErrorBody | null;
  if (Array.isArray(body?.message)) return body.message.join(' ');
  if (typeof body?.message === 'string') return body.message;
  return body?.error ?? 'Une erreur est survenue. Réessayez.';
}

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;

  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/auth/csrf`, {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Impossible de joindre Jema. Vérifiez que l’API est démarrée.', 0);
  }

  if (!response.ok) throw new ApiError(await readMessage(response), response.status);
  const result = await response.json() as { csrfToken?: string };
  if (!result.csrfToken) throw new ApiError('Le jeton de sécurité n’a pas été reçu. Rechargez la page.', 500);
  csrfToken = result.csrfToken;
  return csrfToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const changesData = !['GET', 'HEAD', 'OPTIONS'].includes(method);
  const headers = new Headers(options.headers);
  const isMultipart = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (options.body && !isMultipart && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  if (changesData) headers.set('X-CSRF-Token', await getCsrfToken());

  const send = () => fetch(`${apiBaseUrl}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  let response: Response;
  try {
    response = await send();
  } catch {
    throw new ApiError('La connexion à l’API a échoué. Vérifiez qu’elle est démarrée.', 0);
  }

  if (response.status === 403 && changesData) {
    csrfToken = null;
    headers.set('X-CSRF-Token', await getCsrfToken());
    try {
      response = await send();
    } catch {
      throw new ApiError('La connexion à l’API a échoué. Vérifiez qu’elle est démarrée.', 0);
    }
  }

  if (!response.ok) throw new ApiError(await readMessage(response), response.status);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export type JemaUser = {
  id: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  phoneE164: string | null;
  preferredLanguageCode: 'fr' | 'en';
  accountStatus: string;
  roles: string[];
};
