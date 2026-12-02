/** Dùng token của phiên: quản lý người dùng và mở máy. Không phải máy của ai. */
export const control = 'session'
// `phones` giữ token từng máy theo mã tài khoản, được lấy khi máy đó mở lần đầu.
type Session = { token: string; phones?: Record<string, string> }
// Bản cũ dùng token của Owner để quản lý phiên. Backend đã đổi token đó thành token của phiên.
type OldSession = { owner?: { token?: string }; payers?: Record<string, string> }
// raw gửi nguyên dữ liệu, ví dụ đoạn ghi âm. Content-Type nằm trong headers.
type Options = { body?: unknown; raw?: Blob; headers?: Record<string, string>; signal?: AbortSignal }

const base = '/api/v1'
const storageKey = 'pay-agent-session-v2'
const oldStorageKey = 'pay-agent-session-v1'
// Token của phiên vừa bỏ. Giữ tới khi phiên mới đã chép xong người dùng.
const restartKey = 'pay-agent-restart-v1'
const timeout = 15000
const unavailable = 'Không kết nối được máy chủ. Kiểm tra backend rồi thử lại.'

export class ApiError extends Error {
  constructor(message: string, readonly code: string, readonly status = 0) { super(message) }
}

// Phiên demo nằm trong localStorage. Nếu trình duyệt chặn localStorage thì giữ tạm trong bộ nhớ.
let memory: Session | null = null
let opening: Promise<Session> | undefined
let generation = 0
let restartMemory = ''

function readRestart() {
  try { return localStorage.getItem(restartKey) ?? restartMemory } catch { return restartMemory }
}
function writeRestart(token: string) {
  restartMemory = ''
  try {
    if (token) localStorage.setItem(restartKey, token)
    else localStorage.removeItem(restartKey)
  } catch { restartMemory = token }
}

function readSession(): Session | null {
  let saved: string | null
  try { saved = localStorage.getItem(storageKey) ?? localStorage.getItem(oldStorageKey) } catch { return memory }
  if (!saved) return memory
  try {
    const session = JSON.parse(saved) as Partial<Session> & OldSession | null
    const token = session?.token ?? session?.owner?.token
    return token ? { token, phones: session?.phones ?? session?.payers } : null
  } catch { return null }
}
function writeSession(session: Session | null) {
  memory = null
  try {
    if (session) localStorage.setItem(storageKey, JSON.stringify(session))
    else { localStorage.removeItem(storageKey); localStorage.removeItem(oldStorageKey) }
  } catch { memory = session }
}

async function send<T>(method: string, path: string, token?: string, { body, raw, headers, signal }: Options = {}): Promise<T> {
  const limit = AbortSignal.timeout(timeout)
  try {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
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

function closeSession(token: string) {
  void fetch(base + '/demo/session', {
    method: 'DELETE', headers: { Authorization: 'Bearer ' + token }, keepalive: true,
  }).catch(() => { /* Không xóa được thì phiên cũ vẫn tách riêng, không ảnh hưởng phiên mới. */ })
}
function openSession(): Promise<Session> {
  const saved = readSession()
  if (saved) return Promise.resolve(saved)
  if (!opening) {
    // Hai máy dùng chung một lần tạo phiên, nên không truyền AbortSignal của riêng máy nào.
    const started = generation
    const previous = readRestart()
    const pending: Promise<Session> = send<Session>('POST', '/demo/sessions', previous).then(session => {
      if (started !== generation) {
        closeSession(session.token)
        throw new ApiError('Phiên demo đã được bắt đầu lại. Thử lại nhé.', 'SESSION_REQUIRED')
      }
      // Tab khác có thể đã tạo xong phiên và xóa phiên cũ. Dùng phiên đó, vì phiên vừa tạo ở đây có thể thiếu người dùng.
      const saved = readSession()
      if (saved) {
        closeSession(session.token)
        return saved
      }
      // Phải lưu phiên mới trước khi xóa phiên cũ.
      writeSession(session)
      if (previous) { writeRestart(''); closeSession(previous) }
      return session
    }).finally(() => { if (opening === pending) opening = undefined })
    opening = pending
  }
  return opening
}
const openingPhones = new Map<string, Promise<string>>()
async function tokenFor(account: string, session: Session) {
  if (account === control) return session.token
  const saved = session.phones?.[account]
  if (saved) return saved
  const key = session.token + account
  let pending = openingPhones.get(key)
  if (!pending) {
    pending = send<{ token: string }>('POST', '/demo/accounts/' + encodeURIComponent(account) + '/tokens', session.token)
      .then(({ token }) => {
        const current = readSession()
        // Không lưu token vào phiên mới nếu người dùng vừa bấm Bắt đầu lại.
        if (current?.token === session.token) writeSession({ ...current, phones: { ...current.phones, [account]: token } })
        return token
      }).finally(() => openingPhones.delete(key))
    openingPhones.set(key, pending)
  }
  return pending
}
export async function api<T>(account: string, method: string, path: string, options: Options = {}): Promise<T> {
  const token = await tokenFor(account, await openSession())
  options.signal?.throwIfAborted()
  return send<T>(method, path, token, options)
}
/** Bỏ phiên cũ ngay lập tức. Lần gọi API sau tạo phiên mới, chép người dùng sang rồi mới xóa phiên cũ. */
export function resetSession() {
  const old = readSession()
  generation++
  opening = undefined
  if (old) writeRestart(old.token)
  writeSession(null)
}

const listeners = new Set<() => void>()
export function onDataChange(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function notifyDataChange() { listeners.forEach(listener => listener()) }
