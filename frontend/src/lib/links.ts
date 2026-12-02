const local = ['localhost', '127.0.0.1', '[::1]']

/** Mã bill trong một link của chính app. Link khác trả undefined, và app không bao giờ mở link đó. */
export function billIdIn(text: string): string | undefined {
  for (const word of text.trim().split(/\s+/)) {
    try {
      const url = new URL(word.startsWith('/') ? location.origin + word : /^https?:\/\//i.test(word) ? word : 'http://' + word)
      // localhost và 127.0.0.1 là cùng một máy, nên chỉ cần cùng cổng.
      const same = url.origin === location.origin || (local.includes(url.hostname) && local.includes(location.hostname) && url.port === location.port)
      const id = same && url.searchParams.get('bill')
      if (id) return id
    } catch { /* Không phải link. */ }
  }
}
