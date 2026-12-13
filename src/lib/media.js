/**
 * What uploaded bytes really are, read from their first bytes; the Content-Type header is not
 * trusted. Returns { kind, mime } or null. Audio is the AAC .m4a the app records (MP4 container).
 */
export function sniffMedia(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
    return { kind: "image", mime: "image/jpeg" };
  if (
    buf.length > 8 &&
    buf
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return { kind: "image", mime: "image/png" };
  if (buf.length > 12 && buf.toString("latin1", 4, 8) === "ftyp")
    return { kind: "audio", mime: "audio/mp4" };
  return null;
}

const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

/**
 * Blanks the GPS location in a JPEG's EXIF, in place, so a photo cannot reveal where an
 * (anonymous) student was. The rest of EXIF stays: Android keeps the photo's rotation there.
 */
export function stripGps(buf) {
  let p = 2; // after SOI
  while (p + 4 <= buf.length && buf[p] === 0xff) {
    const marker = buf[p + 1];
    if (marker === 0xda) return buf; // start of image data: no EXIF before it
    const len = buf.readUInt16BE(p + 2);
    if (
      marker === 0xe1 &&
      buf.toString("latin1", p + 4, p + 10) === "Exif\0\0"
    ) {
      blankGps(buf.subarray(p + 10, p + 2 + len));
    }
    p += 2 + len;
  }
  return buf;
}

function blankGps(tiff) {
  try {
    const le = tiff.toString("latin1", 0, 2) === "II";
    const u16 = (o) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const u32 = (o) => (le ? tiff.readUInt32LE(o) : tiff.readUInt32BE(o));
    const ifd0 = u32(4);
    for (let i = 0, n = u16(ifd0); i < n; i++) {
      const entry = ifd0 + 2 + i * 12;
      if (u16(entry) !== 0x8825) continue; // GPS IFD pointer
      const gps = u32(entry + 8);
      const count = u16(gps);
      for (let j = 0; j < count; j++) {
        const e = gps + 2 + j * 12;
        const size = (TYPE_SIZE[u16(e + 2)] ?? 1) * u32(e + 4);
        if (size > 4) tiff.fill(0, u32(e + 8), u32(e + 8) + size);
      }
      tiff.fill(0, gps + 2, gps + 2 + count * 12); // the entries themselves
      return;
    }
  } catch {
    // Malformed EXIF: leave it; the image itself is still valid.
  }
}
