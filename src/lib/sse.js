export function createSseDecoder() {
  let buffer = "";

  const parseBlock = (block) => {
    let event = "message";
    const dataLines = [];
    for (const rawLine of block.split("\n")) {
      const line = rawLine.trimEnd();
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
    }
    if (!dataLines.length) return null;
    const raw = dataLines.join("\n");
    try {
      return { event, data: JSON.parse(raw) };
    } catch {
      return { event, data: raw };
    }
  };

  const drain = () => {
    const out = [];
    let idx;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const evt = parseBlock(block);
      if (evt) out.push(evt);
    }
    return out;
  };

  return {
    push(text) {
      buffer = (buffer + text).replace(/\r\n/g, "\n");
      return drain();
    },
    flush() {
      if (!buffer.trim()) {
        buffer = "";
        return [];
      }
      const evt = parseBlock(buffer);
      buffer = "";
      return evt ? [evt] : [];
    },
  };
}
