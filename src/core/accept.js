/**
 * HTTP Accept negotiation helpers for AI fetchers that prefer text over HTML.
 */

function parseAccept(header) {
  if (!header || typeof header !== "string") return [];
  return header
    .split(",")
    .map((part) => {
      const [rawType, ...params] = part.trim().split(";");
      const type = String(rawType || "")
        .trim()
        .toLowerCase();
      if (!type) return null;
      let q = 1;
      for (const param of params) {
        const [key, value] = param.split("=").map((s) => s.trim());
        if (key === "q") {
          const parsed = Number.parseFloat(value);
          if (Number.isFinite(parsed)) q = Math.min(1, Math.max(0, parsed));
        }
      }
      return { type, q };
    })
    .filter(Boolean);
}

function qualityFor(entries, mime) {
  let best = 0;
  let matched = false;
  for (const entry of entries) {
    if (entry.type === mime || entry.type === `${mime.split("/")[0]}/*`) {
      matched = true;
      if (entry.q > best) best = entry.q;
    }
  }
  return matched ? best : 0;
}

/**
 * True when the client prefers text/markdown or text/plain over text/html.
 * Browser defaults (star-slash-star, HTML-first lists) keep returning HTML.
 */
export function prefersMachineReadableText(acceptHeader) {
  const entries = parseAccept(acceptHeader);
  if (entries.length === 0) return false;

  const markdownQ = Math.max(
    qualityFor(entries, "text/markdown"),
    qualityFor(entries, "text/x-markdown")
  );
  const plainQ = qualityFor(entries, "text/plain");
  const htmlQ = qualityFor(entries, "text/html");
  const machineQ = Math.max(markdownQ, plainQ);

  if (machineQ <= 0) return false;
  if (htmlQ > machineQ) return false;
  if (htmlQ === machineQ && htmlQ > 0) return false;
  return true;
}

export function preferredMachineReadableType(acceptHeader) {
  const entries = parseAccept(acceptHeader);
  const markdownQ = Math.max(
    qualityFor(entries, "text/markdown"),
    qualityFor(entries, "text/x-markdown")
  );
  const plainQ = qualityFor(entries, "text/plain");
  if (markdownQ > plainQ) return "text/markdown; charset=utf-8";
  return "text/plain; charset=utf-8";
}
