// Giới hạn cả phản hồi dạng chunked, tránh giữ payload bản đồ quá lớn trong RAM.
export async function upstreamJson(response: Response, limit: number): Promise<unknown> {
  if (!response.ok || !response.body) throw new Error('Upstream unavailable');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Upstream payload too large');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}
