// Tài khoản là 'owner' hoặc mã của một người trả. Token của từng người trả được lấy khi mở máy của họ.
type Session = { owner: { token: string }; payers?: Record<string, string> }
type Options = { body?: unknown; headers?: Record<string, string>; signal?: AbortSignal }

const base = '/api/v1'
const storageKey = 'pay-agent-session-v1'
const timeout = 15000
const unavailable = 'Không kết nối được máy chủ. Kiểm tra backend rồi thử lại.'

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly status = 0) { super(message) }
}

// Phiên demo nằm trong localStorage. Nếu trình duyệt chặn localStorage thì giữ tạm trong bộ nhớ.
let memory: Session | null = null
let opening: Promise<Session> | undefined
let generation = 0

function readSession(): Session | null {
  let saved: string | null
  try { saved = localStorage.getItem(storageKey) } catch { return memory }
  if (!saved) return memory
  try {
    const session = JSON.parse(saved) as Partial<Session> | null
    return session?.owner?.token ? session as Session : null
  } catch { return null }
}
function writeSession(session: Session | null) {
  memory = null
  try {
    if (session) localStorage.setItem(storageKey, JSON.stringify(session))
    else localStorage.removeItem(storageKey)
  } catch { memory = session }
}

async function send<T>(method: string, path: string, token?: string, { body, headers, signal }: Options = {}): Promise<T> {
  const limit = AbortSignal.timeout(timeout)
  try {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    })
    if (response.ok) return (response.status === 204 ? undefined : await response.json()) as T
    const error = await response.json().catch(() => null) as { code?: string; message?: string } | null
    // Không có JSON nghĩa là proxy không tới được backend.
    throw new ApiError(error?.message ?? unavailable, error?.code ?? 'SERVICE_UNAVAILABLE', response.status)
  } catch (error) {
    if (error instanceof ApiError) throw error
    signal?.throwIfAborted()
    if (limit.aborted) throw new ApiError('Máy chủ phản hồi quá lâu. Thử lại nhé.', 'TIMEOUT')
    throw new ApiError(unavailable, 'SERVICE_UNAVAILABLE')
  }
}

function closeSession(session: Session) {
  void fetch(base + '/demo/session', {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + session.owner.token }, keepalive: true,
  }).catch(() => { /* Backend tự dọn phiên cũ sau 7 ngày. */ })
}
function openSession(): Promise<Session> {
  const saved = readSession()
  if (saved) return Promise.resolve(saved)
  if (!opening) {
    // Hai máy dùng chung một lần tạo phiên, nên không truyền AbortSignal của riêng máy nào.
    const started = generation
    const pending: Promise<Session> = send<Session>('POST', '/demo/sessions').then(session => {
      if (started !== generation) {
        closeSession(session)
        throw new ApiError('Phiên demo đã được bắt đầu lại. Thử lại nhé.', 'SESSION_REQUIRED')
      }
      writeSession(session)
      return session
    }).finally(() => { if (opening === pending) opening = undefined })
    opening = pending
  }
  return opening
}
const openingPayers = new Map<string, Promise<string>>()
async function tokenFor(account: string, session: Session) {
  if (account === 'owner') return session.owner.token
  const saved = session.payers?.[account]
  if (saved) return saved
  const key = session.owner.token + account
  let pending = openingPayers.get(key)
  if (!pending) {
    pending = send<{ token: string }>('POST', '/demo/payers/' + encodeURIComponent(account) + '/tokens', session.owner.token)
      .then(({ token }) => {
        const current = readSession()
        // Không lưu token vào phiên mới nếu người dùng vừa bấm Bắt đầu lại.
        if (current?.owner.token === session.owner.token) writeSession({ ...current, payers: { ...current.payers, [account]: token } })
        return token
      }).finally(() => openingPayers.delete(key))
    openingPayers.set(key, pending)
  }
  return pending
}
export async function api<T>(account: string, method: string, path: string, options: Options = {}): Promise<T> {
  const token = await tokenFor(account, await openSession())
  options.signal?.throwIfAborted()
  return send<T>(method, path, token, options)
}
/** Bỏ phiên cũ ngay lập tức. Lần gọi API sau sẽ tạo phiên mới. */
export function resetSession() {
  const old = readSession()
  generation++
  opening = undefined
  writeSession(null)
  if (old) closeSession(old)
}

const listeners = new Set<() => void>()
export function onDataChange(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function notifyDataChange() { listeners.forEach(listener => listener()) }
