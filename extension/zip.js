// Minimal ZIP writer. Files are stored uncompressed: PDFs barely shrink anyway.

var crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  return ~crc >>> 0;
}

// files: [{ name: string, data: Uint8Array }]
function makeZip(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  const body = [];
  const directory = [];
  let offset = 0;
  let directorySize = 0;

  for (const { name, data } of files) {
    const nameBytes = new TextEncoder().encode(name);

    // These 26 bytes are the same in the local header and the directory entry.
    const shared = new DataView(new ArrayBuffer(26));
    shared.setUint16(0, 20, true); // version needed
    shared.setUint16(2, 0x0800, true); // names are UTF-8
    shared.setUint16(6, time, true);
    shared.setUint16(8, date, true);
    shared.setUint32(10, crc32(data), true);
    shared.setUint32(14, data.length, true); // compressed size
    shared.setUint32(18, data.length, true); // original size
    shared.setUint16(22, nameBytes.length, true);

    const tail = new DataView(new ArrayBuffer(14));
    tail.setUint32(10, offset, true);

    body.push(new Uint8Array([0x50, 0x4b, 3, 4]), shared, nameBytes, data);
    directory.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0]), shared, tail, nameBytes);
    offset += 30 + nameBytes.length + data.length;
    directorySize += 46 + nameBytes.length;
  }

  if (offset + directorySize > 0xffffffff) throw new Error("More than 4 GB on one page");

  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);

  return new Blob([...body, ...directory, end], { type: "application/zip" });
}
