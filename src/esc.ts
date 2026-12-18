export function privateHost(ip: string) {
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return false;
  const a = ip.split(".").map(Number);
  return (
    a.join(".") === ip &&
    a.every((n) => n < 256) &&
    a[3] > 0 &&
    a[3] < 255 &&
    (a[0] === 10 ||
      (a[0] === 192 && a[1] === 168) ||
      (a[0] === 172 && a[1] >= 16 && a[1] <= 31))
  );
}
// GS v 0 raster, 96-row bands. No text encoding or printer-side glyphs needed.
export function esc(data: Uint8Array, width: number, cut: boolean) {
  const stride = width / 8,
    h = data.length / stride;
  if (
    ![384, 512, 576].includes(width) ||
    !Number.isInteger(h) ||
    h < 1 ||
    h > 15000
  )
    throw Error("SIZE");
  const out = new Uint8Array(
    data.length + Math.ceil(h / 96) * 8 + 2 + 3 + (cut ? 3 : 0),
  );
  out.set([27, 64]);
  let pos = 2;
  for (let y = 0; y < h; y += 96) {
    const rows = Math.min(96, h - y);
    out.set([29, 118, 48, 0, stride, 0, rows, 0], pos);
    pos += 8;
    out.set(data.subarray(y * stride, (y + rows) * stride), pos);
    pos += rows * stride;
  }
  out.set([27, 100, 5], pos);
  if (cut) out.set([29, 86, 1], pos + 3);
  return out;
}
