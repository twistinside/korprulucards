// A sheet needs only opaque RGB images, hairlines and fixed ASCII labels.
// Keep images lossless and build the file from Blobs so a large deck never
// needs an uncompressed canvas for every page or a second full PDF buffer.
const pt = (mm) => Number((mm * 72 / 25.4).toFixed(4));

async function compress(canvas) {
  const { width, height } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < data.length; i += 4) {
    rgb[j++] = data[i];
    rgb[j++] = data[i + 1];
    rgb[j++] = data[i + 2];
  }
  const stream = new Blob([rgb]).stream().pipeThrough(new CompressionStream("deflate"));
  return new Response(stream).blob();
}

export function createPDF() {
  const parts = [], offsets = [0], pages = [];
  let length = 0;
  function append(...chunks) {
    const part = new Blob(chunks);
    parts.push(part);
    length += part.size;
  }
  append("%PDF-1.7\n%", new Uint8Array([255, 255, 255, 255]), "\n");

  // Reserve object 1 for the page tree, written after all pages are known.
  function object(properties, stream, id = offsets.length) {
    offsets[id] = length;
    const body = stream ? [` /Length ${stream.size} >>\nstream\n`, stream, "\nendstream"] : [" >>"];
    append(`${id} 0 obj\n<< ${properties}`, ...body, "\nendobj\n");
    return id;
  }
  offsets.push(0);
  const catalog = object("/Type /Catalog /Pages 1 0 R /ViewerPreferences << /PrintScaling /None /Duplex /DuplexFlipLongEdge >>");
  const font = object("/Type /Font /Subtype /Type1 /BaseFont /Helvetica");

  return {
    async image(canvas) {
      const dimensions = `/Width ${canvas.width} /Height ${canvas.height}`;
      const data = await compress(canvas);
      return object(`/Type /XObject /Subtype /Image ${dimensions} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`, data);
    },

    page({ width, height, slots, lines, labels }) {
      const commands = [], resources = [];
      for (const [i, { image, x, y, w, h }] of slots.entries()) {
        resources.push(`/Im${i} ${image} 0 R`);
        commands.push(`q ${pt(w)} 0 0 ${pt(h)} ${pt(x)} ${pt(height - y - h)} cm /Im${i} Do Q`);
      }
      commands.push("0.35 w 0.2 G 0.25 g");
      for (const [x, y, x2, y2] of lines)
        commands.push(`${pt(x)} ${pt(height - y)} m ${pt(x2)} ${pt(height - y2)} l S`);
      for (const [x, y, text] of labels)
        commands.push(`BT /F1 8 Tf ${pt(x)} ${pt(height - y)} Td (${text}) Tj ET`);
      const content = object("", new Blob([commands.join("\n")]));
      pages.push(object(
        `/Type /Page /Parent 1 0 R /MediaBox [0 0 ${pt(width)} ${pt(height)}] ` +
        `/Resources << /Font << /F1 ${font} 0 R >> /XObject << ${resources.join(" ")} >> >> /Contents ${content} 0 R`,
      ));
    },

    finish() {
      const kids = pages.map((id) => `${id} 0 R`).join(" ");
      object(`/Type /Pages /Count ${pages.length} /Kids [${kids}]`, null, 1);
      const entries = offsets.slice(1).map((n) => String(n).padStart(10, "0") + " 00000 n \n");
      append(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`, ...entries,
        `trailer\n<< /Size ${offsets.length} /Root ${catalog} 0 R >>\nstartxref\n${length}\n%%EOF\n`);
      return new Blob(parts, { type: "application/pdf" });
    },
  };
}
