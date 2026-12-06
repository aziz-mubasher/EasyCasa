/** Read a response body into memory, stopping once `maxBytes` is exceeded. The oversize body is not returned. */
export async function readCapped(response: Response, maxBytes: number): Promise<Buffer | 'too_large'> {
  const declared = Number(response.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined);
    return 'too_large';
  }
  const reader = response.body?.getReader();
  if (!reader) {
    const buf = Buffer.from(await response.arrayBuffer());
    return buf.length > maxBytes ? 'too_large' : buf;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const step = await reader.read();
    if (step.done) break;
    total += step.value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      chunks.length = 0;
      return 'too_large';
    }
    chunks.push(Buffer.from(step.value));
  }
  return Buffer.concat(chunks);
}
