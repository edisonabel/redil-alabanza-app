// Read a response body but stop as soon as it passes maxBytes, so a source without
// Content-Length (or one that lies about it) never fills the function's memory.
export const readBlobWithLimit = async (
  response: Response,
  maxBytes: number,
  tooLargeMessage = 'El archivo es demasiado grande.',
) => {
  const type = response.headers.get('content-type') || '';
  if (!response.body) return new Blob([], { type });

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(tooLargeMessage);
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[], { type });
};
