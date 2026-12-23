"use client";
import type { Readiness } from "@/lib/readiness";
import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { Download, ListChecks } from "lucide-react";
export function Publication({ id, published }: { id: string; published: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [report, setReport] = useState<Readiness>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const api = "/api/admin/scenarios/" + id;
  async function check(action: "check" | "normalize" | "publish" = "check") {
    if (busy) return;
    setBusy(true);
    setError("");
    setReport(undefined);
    if (!dialog.current?.open) dialog.current?.showModal();
    try {
      if (document.querySelector('form[data-dirty="true"]')) {
        setError("Сохраните изменения перед проверкой и публикацией.");
        return;
      }
      if (action !== "check" && report) {
        const res = await fetch(api, {
          method: "PATCH",
          body: JSON.stringify({
            version: report.version,
            ...(action === "normalize" ? { normalize: true } : { published: !report.published }),
          }),
        });
        const result = await res.json();
        if (!res.ok) {
          setReport(result.report);
          throw Error(result.error);
        }
        router.refresh();
        if (action === "publish") {
          dialog.current?.close();
          return;
        }
      }
      const res = await fetch(api + "/readiness", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      setReport(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось выполнить проверку");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <a className="btn btn-ghost" href={api} download title="Экспорт сценария" aria-label="Экспорт сценария">
        <Download size={17} />
      </a>
      <button type="button" className="btn btn-primary" onClick={() => check()}>
        <ListChecks size={17} />
        {published ? "Публикация" : "Проверить"}
      </button>
      <dialog
        ref={dialog}
        aria-label="Проверка готовности"
        className="w-[min(94vw,600px)] rounded-2xl bg-[#1c212b] p-6 text-[#f5f3ef] backdrop:bg-black/70"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">Проверка готовности</h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            Закрыть
          </button>
        </div>
        {busy && <p role="status">Обработка…</p>}
        {error && (
          <p role="alert" className="my-4 text-red-300">
            {error}
          </p>
        )}
        {report && (
          <div className="my-5 space-y-4">
            <p>
              {report.title} · Готово {report.ready} / {report.total}
            </p>
            {!report.issues.length && !report.order.length && (
              <p className="text-emerald-300">Проверка пройдена. Сверьте ответы и фрагменты в предпросмотре.</p>
            )}
            <div className="max-h-[36vh] overflow-auto">
              {report.issues.map((issue, i) => (
                <a
                  key={i}
                  className="block border-b border-white/10 py-2 text-[#e2c48a]"
                  onClick={() => dialog.current?.close()}
                  href={
                    "/admin/topics/" +
                    id +
                    (issue.id ? "?tab=questions&q=" + issue.id : report.total ? "?tab=main" : "/questions/new")
                  }
                >
                  {issue.number && "№" + issue.number + " · "}
                  {issue.message} →
                </a>
              ))}
            </div>
            {!!report.order.length && (
              <details>
                <summary>Исправить повторяющиеся или нулевые номера</summary>
                <p>Порядок останется прежним. Изменения затронут и экспорт.</p>
                <div className="max-h-36 overflow-auto">
                  {report.order.map((r) => (
                    <p key={r.id}>
                      Строка {r.to} · {r.from} → {r.to}
                    </p>
                  ))}
                </div>
                <button className="btn btn-ghost" onClick={() => check("normalize")}>
                  Применить новую нумерацию
                </button>
              </details>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!report.published && !!(report.issues.length || report.order.length)}
              onClick={() => check("publish")}
            >
              {report.published ? "Снять с публикации" : "Опубликовать"}
            </button>
          </div>
        )}
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => check()}>
          Проверить повторно
        </button>
      </dialog>
    </>
  );
}
