// A single byte range covers browser probes and seeking in both audio routes.
export function mediaRange(request: Request, size: number, type: string) {
  const range = request.headers.get("range");
  const match = range?.match(/^bytes=(\d*)-(\d*)$/);
  const start = match && !match[1] ? Math.max(0, size - Number(match[2])) : Number(match?.[1] || 0);
  const end = match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if ((range && !match) || start > end)
    return new Response(null, { status: 416, headers: { "Content-Range": "bytes */" + size } });
  const headers = new Headers({
    "Content-Type": type,
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
  });
  if (range) headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  return { start, end, headers, status: range ? 206 : 200 };
}
