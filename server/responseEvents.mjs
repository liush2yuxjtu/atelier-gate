export function* responseEvents(text) {
  for (const frame of text.split(/\r?\n\r?\n/)) {
    const fields = frame.split(/\r?\n/);
    const data = fields.filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");
    if (!data || data === "[DONE]") continue;
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      continue;
    }
    if (!event || typeof event !== "object" || Array.isArray(event)) continue;
    const eventName = fields.find((line) => line.startsWith("event:"))?.slice(6).trim();
    yield { ...event, type: event.type || eventName };
  }
}
