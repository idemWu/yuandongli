"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";

type StreamPhase = "idle" | "thinking" | "streaming" | "done" | "error";

export default function PromptOptimizerPage() {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState("");
  const [phase, setPhase] = useState<StreamPhase>("idle");
  const [errorMessage, setErrorMessage] = useState("");

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedPrompt = prompt.trim();

    if (!trimmedPrompt) {
      return;
    }

    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setResult("");
    setErrorMessage("");
    setPhase("thinking");

    try {
      const response = await fetch("/api/optimize-prompt", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt: trimmedPrompt }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error("服务暂时不可用，请稍后重试。");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let hasReceivedChunk = false;

      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        if (requestId !== requestIdRef.current) {
          await reader.cancel();
          return;
        }

        if (!hasReceivedChunk) {
          hasReceivedChunk = true;
          setPhase("streaming");
        }

        const chunkText = decoder.decode(value, { stream: true });
        setResult((prev) => prev + chunkText);
      }

      if (requestId === requestIdRef.current) {
        setPhase("done");
      }
    } catch (error) {
      if (controller.signal.aborted || requestId !== requestIdRef.current) {
        return;
      }

      setPhase("error");
      setErrorMessage(error instanceof Error ? error.message : "请求失败，请重试。");
    }
  };

  const statusText =
    phase === "thinking"
      ? "正在思考..."
      : phase === "streaming"
        ? "正在输出..."
        : phase === "done"
          ? "输出完成"
          : phase === "error"
            ? "输出失败"
            : "等待输入";

  return (
    <div className="min-h-screen bg-zinc-50 font-sans dark:bg-zinc-950">
      <header className="border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-3xl items-center justify-between">
          <Link
            href="/"
            className="text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
          >
            ← 返回首页
          </Link>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            题目一：AI 提示词优化器
          </h1>
          <span className="w-16" aria-hidden />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="text-zinc-500 dark:text-zinc-400">
          此页为题目一作答区，请在此实现 AI 提示词优化器（Streaming Text）。
        </p>
        <form className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit}>
          <div className="flex flex-col gap-2">
            <label htmlFor="prompt" className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
              Prompt
            </label>
            <input
              type="text"
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              placeholder="例如：帮我写一个短视频脚本开场"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-50 dark:placeholder:text-zinc-400"
            />
          </div>

          <div className="flex items-center justify-between gap-3">
            <button
              type="submit"
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
              disabled={!prompt.trim()}
            >
              生成优化 Prompt
            </button>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{statusText}</p>
          </div>

          <div className="min-h-56 rounded-lg border border-zinc-200 bg-white p-4 text-sm leading-7 text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100">
            {result ? (
              <pre className="whitespace-pre-wrap font-sans">{result}</pre>
            ) : (
              <p className="text-zinc-400 dark:text-zinc-500">优化结果会显示在这里...</p>
            )}
          </div>

          {errorMessage ? (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {errorMessage}
            </p>
          ) : null}
        </form>
      </main>
    </div>
  );
}
