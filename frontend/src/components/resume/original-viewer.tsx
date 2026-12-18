"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { API_URL, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Shows the file the user actually uploaded - a PDF in the browser's PDF viewer, a DOCX rendered in the page (docx-preview) - not extracted text. */
export function OriginalViewer({ resumeId, ext }: { resumeId: string; ext: string }) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let url: string | null = null;
    let dead = false;
    (async () => {
      try {
        const token = useAuth.getState().token;
        const res = await fetch(`${API_URL}/resumes/${resumeId}/versions/original/download?format=original`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!res.ok) throw new ApiError(res.status, `Could not load the uploaded file (${res.status})`);
        const blob = await res.blob();
        if (dead) return;
        if (ext === "pdf") {
          url = URL.createObjectURL(blob);
          setPdfUrl(url);
        } else if (host.current) {
          host.current.innerHTML = "";
          const { renderAsync } = await import("docx-preview");
          await renderAsync(blob, host.current, undefined, { className: "docx", inWrapper: true, ignoreWidth: false, breakPages: true });
        }
      } catch (e) {
        if (!dead) setErr(e instanceof ApiError ? e.message : "Could not display the uploaded file.");
      } finally {
        if (!dead) setBusy(false);
      }
    })();
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [resumeId, ext]);

  return (
    <div>
      {busy && (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading the uploaded {ext.toUpperCase()}…
        </p>
      )}
      {err && <p className="py-4 text-sm text-destructive">{err}</p>}
      {ext === "pdf" ? (
        pdfUrl && <iframe title="Uploaded resume" src={`${pdfUrl}#toolbar=0&navpanes=0`} className="h-[560px] w-full rounded-lg border" />
      ) : (
        <div ref={host} className="max-h-[560px] overflow-auto rounded-lg border bg-neutral-200/60 p-2 dark:bg-neutral-800/60" />
      )}
    </div>
  );
}
