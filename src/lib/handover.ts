"use client";

/** Handing something to another app: the phone's share sheet where there is one, otherwise the clipboard or a download. */
export type Handed = "shared" | "copied" | "saved" | "cancelled" | "failed";

const stopped = (e: unknown) => (e as Error)?.name === "AbortError";

export async function sendText(title: string, text: string): Promise<Handed> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return "shared";
    } catch (e) {
      if (stopped(e)) return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}

export async function sendFile(name: string, type: string, body: string): Promise<Handed> {
  const file = new File([body], name, { type });
  // On a phone the share sheet offers the calendar app. On a computer a download opens straight in it.
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return "shared";
    } catch (e) {
      if (stopped(e)) return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "saved";
}
