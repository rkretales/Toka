/** An RFC 9457 problem returned by the API. Branch on `code`, show `title` to people. */
export class ApiProblem extends Error {
  readonly status: number
  readonly code: string
  readonly title: string
  readonly detail?: string
  readonly errors: Record<string, string[]>
  /** The whole problem body, for extensions such as the new basket on a 409. */
  readonly extensions: Record<string, unknown>

  constructor(status: number, body: Partial<{ code: string; title: string; detail: string; errors: Record<string, string[]> }> & Record<string, unknown>) {
    super(body.title ?? `Request failed (${status})`)
    this.status = status
    this.code = body.code ?? 'unknown'
    this.title = body.title ?? 'Something went wrong. Please try again.'
    this.detail = body.detail
    this.errors = body.errors ?? {}
    this.extensions = body
  }
}

/** Server validation messages keyed by the JSON path of the field (for example `name.ja`). */
export function fieldErrorsOf(error: unknown): Record<string, string[]> {
  return error instanceof ApiProblem ? error.errors : {}
}

const unsafe = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

/** Fetches JSON from the Toka API. State-changing calls carry the header the API requires against CSRF. */
export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; text?: { content: string; type: string }; headers?: Record<string, string> } = {},
): Promise<T> {
  const method = init.method ?? 'GET'
  const headers: Record<string, string> = { Accept: 'application/json', ...init.headers }
  if (unsafe.has(method)) headers['X-Toka-Request'] = '1'
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'
  if (init.text) headers['Content-Type'] = init.text.type

  const response = await fetch(path, {
    method,
    headers,
    credentials: 'same-origin',
    body: init.text ? init.text.content : init.body === undefined ? undefined : JSON.stringify(init.body),
  })

  if (!response.ok) {
    const body = response.headers.get('Content-Type')?.includes('json') ? await response.json() : {}
    throw new ApiProblem(response.status, body)
  }

  return response.status === 204 ? (undefined as T) : ((await response.json()) as T)
}
