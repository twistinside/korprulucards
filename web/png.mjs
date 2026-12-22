// Canvas encoders often write 96 dpi. Set a single PNG physical-dimensions
// chunk after IHDR without resampling or re-encoding the card.
function dimensions() {
  const bytes = new Uint8Array(21);
  const data = new DataView(bytes.buffer);
  data.setUint32(0, 9);
  bytes.set([112, 72, 89, 115], 4); // pHYs
  data.setUint32(8, 11811);
  data.setUint32(12, 11811);
  bytes[16] = 1;
  let crc = 0xffffffff;
  for (const byte of bytes.subarray(4, 17)) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  data.setUint32(17, ~crc);
  return bytes;
}

export async function printPNG(blob) {
  const bytes = await blob.arrayBuffer();
  const view = new DataView(bytes);
  const chunks = [blob.slice(0, 33), dimensions()];
  for (let pos = 33; pos < view.byteLength;) {
    const next = pos + 12 + view.getUint32(pos);
    if (view.getUint32(pos + 4) !== 0x70485973) chunks.push(blob.slice(pos, next));
    pos = next;
  }
  return new Blob(chunks, { type: "image/png" });
}
