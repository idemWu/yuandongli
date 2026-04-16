"use client";

import Link from "next/link";
import { type DragEvent, type MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

/** 素材列表 */
const MEDIA_SOURCES = [
  { id: "a", name: "视频 A", src: "/videos/a.mp4" },
  { id: "b", name: "视频 B", src: "/videos/b.mp4" },
];

const FALLBACK_CLIP_DURATION = 5;
const MIN_CLIP_DURATION = 0.1;
const KEYBOARD_SEEK_STEP = 0.5;
const DND_MIME_TYPE = "application/x-video-montage-item";

/** 时间线片段类型 */
export interface TimelineClip {
  /** 唯一标识（用于 key 和排序） */
  id: string;
  /** 素材名称 */
  name: string;
  /** 视频文件路径 */
  src: string;
  /** 截取起始时间（秒） */
  startTime: number;
  /** 截取结束时间（秒） */
  endTime: number;
}

interface DragPayload {
  type: "source" | "clip";
  id: string;
}

const clamp = (value: number, min: number, max: number) => {
  if (value < min) return min;
  if (value > max) return max;
  return value;
};

export default function VideoMontagePage() {
  const [clips, setClips] = useState<TimelineClip[]>([]);
  const [sourceDurations, setSourceDurations] = useState<Record<string, number>>({});
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentClipIndex, setCurrentClipIndex] = useState<number | null>(null);
  const [currentProgress, setCurrentProgress] = useState(0);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [isTimelineDragOver, setIsTimelineDragOver] = useState(false);
  const [timelineZoom, setTimelineZoom] = useState(1);

  const playerRef = useRef<HTMLVideoElement>(null);
  const preloadCacheRef = useRef(new Map<string, HTMLVideoElement>());
  const isSwitchingClipRef = useRef(false);

  const totalDuration = useMemo(
    () => clips.reduce((sum, clip) => sum + Math.max(0, clip.endTime - clip.startTime), 0),
    [clips],
  );

  const clipStartOffsets = useMemo(() => {
    return clips.reduce<{ offsets: number[]; elapsed: number }>(
      (acc, clip) => {
        const clipDuration = Math.max(0, clip.endTime - clip.startTime);
        return {
          offsets: [...acc.offsets, acc.elapsed],
          elapsed: acc.elapsed + clipDuration,
        };
      },
      { offsets: [], elapsed: 0 },
    ).offsets;
  }, [clips]);

  const getSourceById = useCallback(
    (sourceId: string) => MEDIA_SOURCES.find((source) => source.id === sourceId),
    [],
  );

  const warmupVideoSource = useCallback((src: string) => {
    if (preloadCacheRef.current.has(src)) return;
    const preloadVideo = document.createElement("video");
    preloadVideo.src = src;
    preloadVideo.preload = "auto";
    preloadVideo.muted = true;
    preloadVideo.load();
    preloadCacheRef.current.set(src, preloadVideo);
  }, []);

  const handleSourceMetadataLoaded = useCallback((src: string, duration: number) => {
    if (!Number.isFinite(duration) || duration <= 0) return;
    setSourceDurations((prev) => {
      if (prev[src] === duration) return prev;
      return { ...prev, [src]: duration };
    });
  }, []);

  const handleAddToTimeline = useCallback(
    (source: (typeof MEDIA_SOURCES)[number], insertIndex?: number) => {
      const sourceDuration = sourceDurations[source.src] ?? FALLBACK_CLIP_DURATION;
      const safeDuration = Math.max(sourceDuration, MIN_CLIP_DURATION);
      const newClip: TimelineClip = {
        id: `${source.id}-${crypto.randomUUID()}`,
        name: source.name,
        src: source.src,
        startTime: 0,
        endTime: safeDuration,
      };

      warmupVideoSource(source.src);
      setClips((prev) => {
        if (insertIndex === undefined) return [...prev, newClip];
        const next = [...prev];
        const safeInsertIndex = clamp(insertIndex, 0, prev.length);
        next.splice(safeInsertIndex, 0, newClip);
        return next;
      });
    },
    [sourceDurations, warmupVideoSource],
  );

  const handleUpdateClip = useCallback((clipId: string, field: "startTime" | "endTime", value: number) => {
    if (!Number.isFinite(value)) return;
    setClips((prev) =>
      prev.map((clip) => {
        if (clip.id !== clipId) return clip;

        const sourceDuration = sourceDurations[clip.src];
        const maxClipBoundary = Math.max(sourceDuration ?? clip.endTime, MIN_CLIP_DURATION);

        if (field === "startTime") {
          const nextStart = clamp(value, 0, Math.max(clip.endTime - MIN_CLIP_DURATION, 0));
          return { ...clip, startTime: nextStart };
        }

        const minEnd = clip.startTime + MIN_CLIP_DURATION;
        const nextEnd = clamp(value, minEnd, maxClipBoundary);
        return { ...clip, endTime: nextEnd };
      }),
    );
  }, [sourceDurations]);

  const handleRemoveClip = useCallback((clipId: string) => {
    setClips((prev) => prev.filter((clip) => clip.id !== clipId));
  }, []);

  const stopPlayback = useCallback((resetProgress = false) => {
    const video = playerRef.current;
    if (video) {
      video.pause();
    }
    isSwitchingClipRef.current = false;
    setIsPlaying(false);
    setCurrentClipIndex(null);
    if (resetProgress) {
      setCurrentProgress(0);
    }
  }, []);

  const playClipAtIndex = useCallback(
    (index: number) => {
      const video = playerRef.current;
      const clip = clips[index];
      if (!video || !clip) {
        stopPlayback();
        return;
      }

      setCurrentClipIndex(index);
      setCurrentProgress(clipStartOffsets[index] ?? 0);

      const nextClip = clips[index + 1];
      if (nextClip) {
        warmupVideoSource(nextClip.src);
      }

      const shouldSwitchSource = !video.currentSrc || !video.currentSrc.includes(clip.src);
      const seekAndPlay = () => {
        video.currentTime = clip.startTime;
        const playPromise = video.play();
        if (playPromise) {
          playPromise.catch(() => {
            stopPlayback();
          });
        }
      };

      if (shouldSwitchSource) {
        video.src = clip.src;
        video.load();
        const onMetadataLoaded = () => {
          seekAndPlay();
          video.removeEventListener("loadedmetadata", onMetadataLoaded);
        };
        video.addEventListener("loadedmetadata", onMetadataLoaded);
      } else {
        seekAndPlay();
      }
    },
    [clipStartOffsets, clips, stopPlayback, warmupVideoSource],
  );

  const playNextClip = useCallback(() => {
    if (currentClipIndex === null) return;
    const nextIndex = currentClipIndex + 1;
    if (nextIndex < clips.length) {
      playClipAtIndex(nextIndex);
      return;
    }
    setCurrentProgress(totalDuration);
    stopPlayback();
  }, [clips.length, currentClipIndex, playClipAtIndex, stopPlayback, totalDuration]);

  const seekToTimelineProgress = useCallback(
    (targetProgress: number, shouldAutoPlay: boolean) => {
      if (clips.length === 0) return;

      const safeProgress = clamp(targetProgress, 0, totalDuration);
      const resolvedIndex = clips.findIndex((clip, index) => {
        const startOffset = clipStartOffsets[index] ?? 0;
        const duration = Math.max(0, clip.endTime - clip.startTime);
        return safeProgress < startOffset + duration;
      });

      const index = resolvedIndex === -1 ? clips.length - 1 : resolvedIndex;
      const clip = clips[index];
      if (!clip) return;

      const clipStartOffset = clipStartOffsets[index] ?? 0;
      const clipDuration = Math.max(0, clip.endTime - clip.startTime);
      const playedInClip = clamp(safeProgress - clipStartOffset, 0, clipDuration);
      const seekTime = clamp(clip.startTime + playedInClip, clip.startTime, clip.endTime);
      const video = playerRef.current;

      setCurrentClipIndex(index);
      setCurrentProgress(safeProgress);

      if (!video) return;
      const runSeek = () => {
        video.currentTime = seekTime;
        if (shouldAutoPlay) {
          const playPromise = video.play();
          if (playPromise) {
            playPromise.catch(() => {
              setIsPlaying(false);
            });
          }
        } else {
          video.pause();
        }
      };

      const shouldSwitchSource = !video.currentSrc || !video.currentSrc.includes(clip.src);
      if (shouldSwitchSource) {
        video.src = clip.src;
        video.load();
        const onMetadataLoaded = () => {
          runSeek();
          video.removeEventListener("loadedmetadata", onMetadataLoaded);
        };
        video.addEventListener("loadedmetadata", onMetadataLoaded);
      } else {
        runSeek();
      }
    },
    [clipStartOffsets, clips, totalDuration],
  );

  const handlePause = useCallback(() => {
    const video = playerRef.current;
    if (video) {
      video.pause();
    }
    setIsPlaying(false);
  }, []);

  const handlePlay = useCallback(() => {
    if (clips.length === 0) return;
    const shouldRestart = currentProgress >= totalDuration;
    setIsPlaying(true);
    if (currentClipIndex !== null || currentProgress > 0) {
      const targetProgress = shouldRestart ? 0 : currentProgress;
      seekToTimelineProgress(targetProgress, true);
      return;
    }
    setCurrentProgress(0);
    playClipAtIndex(0);
  }, [clips.length, currentClipIndex, currentProgress, playClipAtIndex, seekToTimelineProgress, totalDuration]);

  const handleTogglePlayPause = useCallback(() => {
    if (clips.length === 0) return;
    if (isPlaying) {
      handlePause();
      return;
    }
    handlePlay();
  }, [clips.length, handlePause, handlePlay, isPlaying]);

  const handleTimeUpdate = useCallback(() => {
    if (!isPlaying || currentClipIndex === null) return;
    const video = playerRef.current;
    const clip = clips[currentClipIndex];
    if (!video || !clip) return;

    const clipDuration = Math.max(0, clip.endTime - clip.startTime);
    const playedInClip = clamp(video.currentTime - clip.startTime, 0, clipDuration);
    setCurrentProgress((clipStartOffsets[currentClipIndex] ?? 0) + playedInClip);

    if (video.currentTime >= clip.endTime - 0.03) {
      if (isSwitchingClipRef.current) return;
      isSwitchingClipRef.current = true;
      playNextClip();
      window.setTimeout(() => {
        isSwitchingClipRef.current = false;
      }, 50);
    }
  }, [clipStartOffsets, clips, currentClipIndex, isPlaying, playNextClip]);

  const handleClipEnded = useCallback(() => {
    if (!isPlaying) return;
    if (isSwitchingClipRef.current) return;
    isSwitchingClipRef.current = true;
    playNextClip();
    window.setTimeout(() => {
      isSwitchingClipRef.current = false;
    }, 50);
  }, [isPlaying, playNextClip]);

  const parseDragPayload = useCallback((event: DragEvent) => {
    const rawPayload = event.dataTransfer.getData(DND_MIME_TYPE);
    if (!rawPayload) return null;
    try {
      const payload = JSON.parse(rawPayload) as DragPayload;
      if (!payload.id || (payload.type !== "source" && payload.type !== "clip")) return null;
      return payload;
    } catch {
      return null;
    }
  }, []);

  const handleDropAtIndex = useCallback(
    (event: DragEvent, targetIndex: number) => {
      event.preventDefault();
      event.stopPropagation();
      setDragOverIndex(null);
      setIsTimelineDragOver(false);

      const payload = parseDragPayload(event);
      if (!payload) return;

      if (payload.type === "source") {
        const source = getSourceById(payload.id);
        if (!source) return;
        handleAddToTimeline(source, targetIndex);
        return;
      }

      setClips((prev) => {
        const fromIndex = prev.findIndex((clip) => clip.id === payload.id);
        if (fromIndex < 0) return prev;

        const next = [...prev];
        const [movedClip] = next.splice(fromIndex, 1);
        const insertIndex = fromIndex < targetIndex ? targetIndex - 1 : targetIndex;
        const safeIndex = clamp(insertIndex, 0, next.length);
        next.splice(safeIndex, 0, movedClip);
        return next;
      });
    },
    [getSourceById, handleAddToTimeline, parseDragPayload],
  );

  const progressPercentage = totalDuration > 0 ? (currentProgress / totalDuration) * 100 : 0;

  const dragDataForSource = useCallback(
    (sourceId: string) => JSON.stringify({ type: "source", id: sourceId } as DragPayload),
    [],
  );

  const dragDataForClip = useCallback(
    (clipId: string) => JSON.stringify({ type: "clip", id: clipId } as DragPayload),
    [],
  );

  const activeClipId = currentClipIndex === null ? null : clips[currentClipIndex]?.id ?? null;

  const handleTimelineDragOver = useCallback((event: DragEvent, nextDropIndex: number) => {
    event.preventDefault();
    setIsTimelineDragOver(true);
    setDragOverIndex(nextDropIndex);
  }, []);

  const handleTimelineDragLeave = useCallback((event: DragEvent) => {
    event.preventDefault();
    setIsTimelineDragOver(false);
    setDragOverIndex(null);
  }, []);

  const handleTimelineDropToTail = useCallback(
    (event: DragEvent) => {
      handleDropAtIndex(event, clips.length);
    },
    [clips.length, handleDropAtIndex],
  );

  const renderDropIndicator = useCallback(
    (index: number) => (
      <div
        aria-hidden
        className={`h-12 w-1 shrink-0 rounded-full transition ${
          dragOverIndex === index ? "bg-blue-500" : "bg-transparent"
        }`}
      />
    ),
    [dragOverIndex],
  );

  const handleSourceDragStart = useCallback(
    (event: DragEvent, sourceId: string) => {
      event.dataTransfer.effectAllowed = "copy";
      event.dataTransfer.setData(DND_MIME_TYPE, dragDataForSource(sourceId));
    },
    [dragDataForSource],
  );

  const handleClipDragStart = useCallback(
    (event: DragEvent, clipId: string) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(DND_MIME_TYPE, dragDataForClip(clipId));
    },
    [dragDataForClip],
  );

  const handleClipDragEnd = useCallback(() => {
    setDragOverIndex(null);
    setIsTimelineDragOver(false);
  }, []);

  const sourceDurationLabel = useCallback(
    (src: string) => {
      const duration = sourceDurations[src];
      return duration ? ` / ${duration.toFixed(1)}s` : "";
    },
    [sourceDurations],
  );

  const handlePreviewSeeked = useCallback(() => {
    isSwitchingClipRef.current = false;
  }, []);

  const handleProgressBarClick = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (totalDuration <= 0) return;
      const { left, width } = event.currentTarget.getBoundingClientRect();
      if (width <= 0) return;
      const ratio = clamp((event.clientX - left) / width, 0, 1);
      seekToTimelineProgress(ratio * totalDuration, isPlaying);
    },
    [isPlaying, seekToTimelineProgress, totalDuration],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const eventTarget = event.target as HTMLElement | null;
      if (eventTarget) {
        const tagName = eventTarget.tagName.toLowerCase();
        const editable = eventTarget.isContentEditable || tagName === "input" || tagName === "textarea";
        if (editable) return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        handleTogglePlayPause();
        return;
      }

      if (event.code === "ArrowRight") {
        event.preventDefault();
        seekToTimelineProgress(currentProgress + KEYBOARD_SEEK_STEP, isPlaying);
        return;
      }

      if (event.code === "ArrowLeft") {
        event.preventDefault();
        seekToTimelineProgress(currentProgress - KEYBOARD_SEEK_STEP, isPlaying);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [currentProgress, handleTogglePlayPause, isPlaying, seekToTimelineProgress]);

  const shouldPulseTimeline = isTimelineDragOver && clips.length === 0;

  const timelineTrackClassName = `flex min-h-[80px] items-center gap-2 rounded-lg border-2 border-dashed p-3 transition ${
    shouldPulseTimeline
      ? "border-blue-400 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/30"
      : "border-zinc-300 dark:border-zinc-600"
  }`;

  const getClipColor = useCallback((clipSrc: string) => {
    if (clipSrc.includes("a.mp4")) return "from-blue-100 to-blue-200 dark:from-blue-900/40 dark:to-blue-800/60";
    return "from-violet-100 to-violet-200 dark:from-violet-900/40 dark:to-violet-800/60";
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 font-sans dark:bg-zinc-950">
      {/* 顶部导航 */}
      <header className="border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <Link
            href="/"
            className="text-sm font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-50"
          >
            ← 返回首页
          </Link>
          <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            题目二：视频剪辑台
          </h1>
          <span className="w-16" aria-hidden />
        </div>
      </header>

      {/* 主体区域：左侧素材面板 + 右侧预览 */}
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-4 p-4">
        {/* ===== 左侧素材面板 ===== */}
        <aside className="w-60 shrink-0 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            素材库
          </h2>
          <ul className="space-y-3">
            {MEDIA_SOURCES.map((source) => (
              <li
                key={source.id}
                draggable
                onDragStart={(event) => handleSourceDragStart(event, source.id)}
                className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700"
              >
                {/* 视频缩略图 */}
                <video
                  src={source.src}
                  muted
                  preload="metadata"
                  onLoadedMetadata={(event) =>
                    handleSourceMetadataLoaded(source.src, event.currentTarget.duration)
                  }
                  className="aspect-video w-full bg-black object-cover"
                />
                <div className="flex items-center justify-between px-3 py-2">
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    {source.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAddToTimeline(source)}
                    className="rounded bg-blue-600 px-2 py-1 text-xs font-medium text-white transition hover:bg-blue-700"
                  >
                    添加
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </aside>

        {/* ===== 右侧预览区 ===== */}
        <section className="flex flex-1 flex-col items-center justify-center rounded-lg border border-zinc-200 bg-black dark:border-zinc-800">
          {/* TODO: 绑定 ref，用于播放控制 */}
          <video
            ref={playerRef}
            className="aspect-video w-full max-w-2xl"
            controls={false}
            playsInline
            preload="auto"
            onTimeUpdate={handleTimeUpdate}
            onEnded={handleClipEnded}
            onSeeked={handlePreviewSeeked}
          />
          <p className="mt-4 text-sm text-zinc-500">
            {clips.length === 0
              ? "请从左侧素材库添加片段到时间线"
              : isPlaying
                ? "正在按时间线顺序拼接播放中"
                : "点击下方播放按钮开始预览"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            快捷键：空格播放/暂停，←/→ 快退快进 {KEYBOARD_SEEK_STEP}s
          </p>
        </section>
      </div>

      {/* ===== 底部时间线 ===== */}
      <footer className="border-t border-zinc-200 bg-white px-4 py-4 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto max-w-7xl">
          {/* 控制栏 */}
          <div className="mb-3 flex items-center gap-4">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              disabled={clips.length === 0}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPlaying ? "⏸ 暂停" : "▶ 播放"}
            </button>
            <button
              type="button"
              onClick={() => seekToTimelineProgress(0, true)}
              disabled={clips.length === 0}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              ↻ 从头播放
            </button>
            <button
              type="button"
              onClick={() => stopPlayback(true)}
              disabled={clips.length === 0 && currentProgress === 0}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              ⏹ 停止
            </button>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              总时长：{totalDuration.toFixed(1)}s
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              当前进度：{currentProgress.toFixed(1)}s
            </span>
            <label className="ml-auto flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              时间线缩放
              <input
                type="range"
                min={0.8}
                max={2}
                step={0.1}
                value={timelineZoom}
                onChange={(event) => setTimelineZoom(Number(event.target.value))}
                className="w-28"
              />
              <span>{timelineZoom.toFixed(1)}x</span>
            </label>
          </div>

          {/* 进度条 */}
          <div
            className="mb-3 h-2 w-full cursor-pointer overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700"
            onClick={handleProgressBarClick}
            role="button"
            tabIndex={0}
            aria-label="跳转总进度"
          >
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{
                width: `${clamp(progressPercentage, 0, 100)}%`,
              }}
            />
          </div>

          {/* 时间线轨道 */}
          <div
            className={timelineTrackClassName}
            onDragOver={(event) => handleTimelineDragOver(event, clips.length)}
            onDragLeave={handleTimelineDragLeave}
            onDrop={handleTimelineDropToTail}
          >
            {clips.length === 0 ? (
              <p className="w-full text-center text-sm text-zinc-400">
                时间线为空 — 从左侧拖拽或点击添加素材片段
              </p>
            ) : (
              <>
                {renderDropIndicator(0)}
                {clips.map((clip, index) => {
                  const clipDuration = Math.max(0, clip.endTime - clip.startTime);
                  const widthPercent = totalDuration > 0 ? (clipDuration / totalDuration) * 100 : 100;
                  const sourceDuration = sourceDurations[clip.src];
                  const isActive = activeClipId === clip.id;

                  return (
                    <div
                      key={clip.id}
                      className="flex items-center gap-2"
                      onDragOver={(event) => handleTimelineDragOver(event, index)}
                      onDrop={(event) => handleDropAtIndex(event, index)}
                    >
                      <div
                        draggable
                        onDragStart={(event) => handleClipDragStart(event, clip.id)}
                        onDragEnd={handleClipDragEnd}
                        className={`shrink-0 rounded-md border bg-gradient-to-r px-3 py-2 shadow-sm transition ${
                          getClipColor(clip.src)
                        } ${
                          isActive
                            ? "border-blue-500 ring-1 ring-blue-400 dark:border-blue-400 dark:ring-blue-300"
                            : "border-zinc-300 dark:border-zinc-600"
                        }`}
                        style={{
                          width: `${Math.max(widthPercent * timelineZoom, 12)}%`,
                          minWidth: 220 * timelineZoom,
                        }}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="cursor-grab text-xs font-semibold text-zinc-700 active:cursor-grabbing dark:text-zinc-200">
                            {clip.name}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveClip(clip.id)}
                            className="ml-1 text-xs text-red-500 hover:text-red-700"
                          >
                            ✕
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex flex-col gap-1 text-[11px] text-zinc-600 dark:text-zinc-300">
                            开始(s)
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              max={Math.max(clip.endTime - MIN_CLIP_DURATION, 0)}
                              value={clip.startTime.toFixed(1)}
                              onChange={(event) =>
                                handleUpdateClip(clip.id, "startTime", Number(event.target.value))
                              }
                              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-800 outline-none ring-blue-500 focus:ring-2 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                            />
                          </label>

                          <label className="flex flex-col gap-1 text-[11px] text-zinc-600 dark:text-zinc-300">
                            结束(s)
                            <input
                              type="number"
                              min={clip.startTime + MIN_CLIP_DURATION}
                              step={0.1}
                              max={sourceDuration ?? undefined}
                              value={clip.endTime.toFixed(1)}
                              onChange={(event) =>
                                handleUpdateClip(clip.id, "endTime", Number(event.target.value))
                              }
                              className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-800 outline-none ring-blue-500 focus:ring-2 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
                            />
                          </label>
                        </div>

                        <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                          区间 {clip.startTime.toFixed(1)}s - {clip.endTime.toFixed(1)}s，
                          时长 {clipDuration.toFixed(1)}s
                          {sourceDurationLabel(clip.src)}
                        </p>
                      </div>
                      {renderDropIndicator(index + 1)}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
