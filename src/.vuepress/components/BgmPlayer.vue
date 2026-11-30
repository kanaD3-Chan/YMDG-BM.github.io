<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

/**
 * 网易云歌单悬浮播放器
 *
 * 数据来源：Meting API（公共公益实例，可按需替换 / 自建）
 * 歌单 ID 取自 https://music.163.com/#/playlist?id=17864320162
 */
const PLAYLIST_ID = "17864320162";
const PLAYLIST_NAME = "密码中节目";
const PLAYLIST_PAGE = `https://music.163.com/#/playlist?id=${PLAYLIST_ID}`;

const API_ENDPOINTS = [
  "https://meting.liveling.top/api",
  "https://api.injahow.cn/meting/",
];

const STORAGE_VOLUME = "kanade-bgm-volume";
const STORAGE_INDEX = "kanade-bgm-index";

interface Track {
  id: string;
  title: string;
  artist: string;
  url: string;
  pic: string;
  lrc: string;
}

interface LyricLine {
  time: number;
  text: string;
}

const audioEl = ref<HTMLAudioElement>();
const listEl = ref<HTMLElement>();

const tracks = ref<Track[]>([]);
const loadState = ref<"idle" | "loading" | "ready" | "error">("idle");
const idx = ref(0);
const playing = ref(false);
const drawerOpen = ref(false);
const volume = ref(0.65);
const currentTime = ref(0);
const duration = ref(0);
const lyrics = ref<LyricLine[]>([]);
const errorMsg = ref("");
const seekDragging = ref(false);

const lyricCache = new Map<string, LyricLine[]>();
let lyricToken = 0;
let errorStreak = 0;
let handledErrorSrc = "";
let loadingPromise: Promise<boolean> | null = null;
let skipTimer: ReturnType<typeof setTimeout> | null = null;

const currentTrack = computed<Track | undefined>(() => tracks.value[idx.value]);

const seekPercent = computed(() =>
  duration.value > 0 ? Math.min(100, (currentTime.value / duration.value) * 100) : 0,
);

const activeLyric = computed(() => {
  if (!lyrics.value.length) return "";
  let text = "";
  for (const line of lyrics.value) {
    if (line.time <= currentTime.value + 0.15) text = line.text;
    else break;
  }
  return text;
});

const lyricText = computed(() => {
  if (errorMsg.value) return errorMsg.value;
  if (activeLyric.value) return activeLyric.value;
  if (currentTrack.value) return `♪ ${currentTrack.value.title} — ${currentTrack.value.artist}`;
  if (loadState.value === "loading") return "♪ 正在解析网易云歌单…";
  if (loadState.value === "error") return "♪ 歌单解析失败，展开后点击重试";
  return "♪ 暂无播放";
});

const miniTitle = computed(() => currentTrack.value?.title ?? "网易云歌单");

const miniSub = computed(() => {
  if (errorMsg.value) return errorMsg.value;
  if (activeLyric.value) return activeLyric.value;
  if (currentTrack.value) return currentTrack.value.artist;
  if (loadState.value === "loading") return "正在解析歌单…";
  if (loadState.value === "error") return "解析失败，点击展开";
  return "点击展开歌单";
});

function fmtTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function extractId(url: string): string {
  const match = /[?&]id=(\d+)/.exec(url);
  return match ? match[1] : "";
}

function normalizeTracks(raw: any[]): Track[] {
  return raw
    .map((item): Track => {
      const url = String(item.url ?? "");
      return {
        id: String(item.id ?? extractId(url)),
        title: String(item.title ?? item.name ?? "未知曲目"),
        artist: String(item.author ?? item.artist ?? "未知歌手"),
        url,
        pic: String(item.pic ?? ""),
        lrc: String(item.lrc ?? ""),
      };
    })
    .filter((track) => track.url.startsWith("http"));
}

async function fetchPlaylist(base: string): Promise<Track[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const url = `${base}?server=netease&type=playlist&id=${PLAYLIST_ID}&r=${Date.now()}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data) || !data.length) throw new Error("empty playlist");
    return normalizeTracks(data);
  } finally {
    clearTimeout(timer);
  }
}

function loadPlaylist(): Promise<boolean> {
  if (loadState.value === "ready") return Promise.resolve(true);
  if (loadingPromise) return loadingPromise;

  loadState.value = "loading";
  errorMsg.value = "";

  loadingPromise = (async () => {
    for (const base of API_ENDPOINTS) {
      try {
        const list = await fetchPlaylist(base);
        tracks.value = list;
        const saved = Number(localStorage.getItem(STORAGE_INDEX));
        idx.value = Number.isInteger(saved) && saved >= 0 && saved < list.length ? saved : 0;
        loadState.value = "ready";
        return true;
      } catch {
        // 试下一个接口
      }
    }
    loadState.value = "error";
    return false;
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

function parseLrc(text: string): LyricLine[] {
  const result: LyricLine[] = [];
  const timeTag = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes("[")) continue;
    // 跳过 [ar:xxx] [ti:xxx] 之类的元信息
    if (/^\[(ar|ti|al|by|offset|length|re|ve):/i.test(line)) continue;

    const textContent = line.replace(timeTag, "").trim();
    if (!textContent) continue;

    for (const match of line.matchAll(timeTag)) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fraction = match[3] ? Number(match[3].padEnd(3, "0")) / 1000 : 0;
      result.push({ time: minutes * 60 + seconds + fraction, text: textContent });
    }
  }

  return result.sort((a, b) => a.time - b.time);
}

async function loadLyrics(track: Track): Promise<void> {
  lyrics.value = [];
  if (!track.lrc) return;

  const token = ++lyricToken;
  const cached = lyricCache.get(track.lrc);
  if (cached) {
    lyrics.value = cached;
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(track.lrc, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return;
    const parsed = parseLrc(await res.text());
    lyricCache.set(track.lrc, parsed);
    if (token === lyricToken) lyrics.value = parsed;
  } catch {
    // 歌词失败不影响播放
  }
}

function updateMediaSession(): void {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const track = currentTrack.value;
  if (!track) return;

  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: PLAYLIST_NAME,
      artwork: track.pic ? [{ src: track.pic, sizes: "500x500" }] : [],
    });
  } catch {
    // 部分浏览器不支持
  }
}

async function selectTrack(nextIdx: number, autoplay: boolean): Promise<void> {
  if (!tracks.value.length) return;

  idx.value = (nextIdx + tracks.value.length) % tracks.value.length;
  const track = tracks.value[idx.value];
  const audio = audioEl.value;
  if (!audio) return;

  errorMsg.value = "";
  lyrics.value = [];
  currentTime.value = 0;
  duration.value = 0;
  seekDragging.value = false;
  handledErrorSrc = "";

  try {
    localStorage.setItem(STORAGE_INDEX, String(idx.value));
  } catch {
    // ignore
  }

  audio.src = track.url;
  updateMediaSession();

  if (drawerOpen.value) nextTick(scrollActiveIntoView);

  if (autoplay) {
    try {
      await audio.play();
    } catch {
      // 浏览器拦截自动播放时保持暂停，等用户手动点播放
      playing.value = false;
    }
  }

  void loadLyrics(track);
}

async function togglePlay(): Promise<void> {
  const audio = audioEl.value;
  if (!audio) return;

  if (loadState.value === "idle" || loadState.value === "error") {
    await loadPlaylist();
  }

  if (!tracks.value.length) {
    errorMsg.value = "歌单暂时不可用，点击展开重试";
    return;
  }

  if (!audio.src) {
    await selectTrack(idx.value, true);
    return;
  }

  if (audio.paused) {
    try {
      await audio.play();
    } catch {
      errorMsg.value = "浏览器阻止了自动播放，请再点一次播放";
    }
  } else {
    audio.pause();
  }
}

async function step(delta: number): Promise<void> {
  if (!tracks.value.length) {
    const ok = await loadPlaylist();
    if (!ok) return;
  }
  await selectTrack(idx.value + delta, true);
}

function onPlay(): void {
  playing.value = true;
  errorMsg.value = "";
  errorStreak = 0;
}

function onPause(): void {
  playing.value = false;
}

function onLoadedMetadata(): void {
  const audio = audioEl.value;
  if (audio && Number.isFinite(audio.duration)) duration.value = audio.duration;
}

function onTimeUpdate(): void {
  const audio = audioEl.value;
  if (!audio) return;
  if (!seekDragging.value) currentTime.value = audio.currentTime;
  if (Number.isFinite(audio.duration) && audio.duration > 0) duration.value = audio.duration;
}

function onEnded(): void {
  const audio = audioEl.value;
  if (!audio || !tracks.value.length) return;
  if (tracks.value.length === 1) {
    audio.currentTime = 0;
    void audio.play().catch(() => undefined);
    return;
  }
  errorStreak = 0;
  void selectTrack(idx.value + 1, true);
}

function onAudioError(): void {
  const audio = audioEl.value;
  if (!audio) return;
  const src = audio.currentSrc || audio.src;
  if (!src || src === handledErrorSrc) return;
  handledErrorSrc = src;

  errorStreak += 1;
  errorMsg.value = `无法播放：${currentTrack.value?.title ?? "当前曲目"}，正在跳过`;

  if (errorStreak >= 3) {
    playing.value = false;
    errorMsg.value = "连续多首无法播放，可能受版权或接口限制";
    errorStreak = 0;
    return;
  }

  if (skipTimer) clearTimeout(skipTimer);
  skipTimer = setTimeout(() => {
    void selectTrack(idx.value + 1, true);
  }, 900);
}

function onSeekInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  currentTime.value = value;
  const audio = audioEl.value;
  if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
    try {
      audio.currentTime = value;
    } catch {
      // ignore
    }
  }
}

function onSeekCommit(): void {
  seekDragging.value = false;
}

function onVolumeInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value);
  volume.value = value;
  const audio = audioEl.value;
  if (audio) audio.volume = value;
  try {
    localStorage.setItem(STORAGE_VOLUME, String(value));
  } catch {
    // ignore
  }
}

function scrollActiveIntoView(): void {
  const box = listEl.value;
  if (!box) return;
  const active = box.querySelector<HTMLElement>(".bgm-track.is-active");
  active?.scrollIntoView({ block: "nearest" });
}

function toggleDrawer(): void {
  drawerOpen.value = !drawerOpen.value;
  if (drawerOpen.value) {
    if (loadState.value === "idle") void loadPlaylist();
    nextTick(scrollActiveIntoView);
  }
}

watch([idx, drawerOpen], () => {
  if (drawerOpen.value) nextTick(scrollActiveIntoView);
});

onMounted(() => {
  const audio = audioEl.value;
  if (audio) {
    const storedVolume = Number(localStorage.getItem(STORAGE_VOLUME));
    if (Number.isFinite(storedVolume) && storedVolume >= 0 && storedVolume <= 1) {
      volume.value = storedVolume;
    }
    audio.volume = volume.value;
  }

  if ("mediaSession" in navigator) {
    try {
      navigator.mediaSession.setActionHandler("play", () => void togglePlay());
      navigator.mediaSession.setActionHandler("pause", () => audioEl.value?.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => void step(-1));
      navigator.mediaSession.setActionHandler("nexttrack", () => void step(1));
    } catch {
      // ignore
    }
  }

  // 延迟一点，避免和首屏渲染抢带宽
  setTimeout(() => void loadPlaylist(), 600);
});

onBeforeUnmount(() => {
  if (skipTimer) clearTimeout(skipTimer);
  audioEl.value?.pause();
  if ("mediaSession" in navigator) {
    for (const action of ["play", "pause", "previoustrack", "nexttrack"] as const) {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch {
        // ignore
      }
    }
  }
});
</script>

<template>
  <aside
    class="bgm-dock"
    :class="{ 'bgm-playing': playing, 'bgm-open': drawerOpen }"
    aria-label="背景音乐播放器"
  >
    <audio
      ref="audioEl"
      preload="none"
      @play="onPlay"
      @pause="onPause"
      @timeupdate="onTimeUpdate"
      @loadedmetadata="onLoadedMetadata"
      @ended="onEnded"
      @error="onAudioError"
    />

    <div class="bgm-panel">
      <transition name="bgm-slide">
        <div v-if="drawerOpen" class="bgm-drawer">
          <div class="bgm-drawer-head">
            <span class="bgm-label">
              歌单<span v-if="tracks.length" class="bgm-count"> · {{ tracks.length }} 首</span>
            </span>
            <span class="bgm-time">{{ fmtTime(currentTime) }} / {{ fmtTime(duration) }}</span>
          </div>

          <div class="bgm-lyric" :title="lyricText">
            <p>{{ lyricText }}</p>
          </div>

          <input
            class="bgm-range"
            type="range"
            min="0"
            :max="duration > 0 ? duration : 1"
            step="0.1"
            :value="currentTime"
            :style="{ '--bgm-progress': `${seekPercent}%` }"
            :disabled="!duration"
            aria-label="播放进度"
            @input="onSeekInput"
            @pointerdown="seekDragging = true"
            @pointerup="onSeekCommit"
            @pointercancel="onSeekCommit"
            @change="onSeekCommit"
          />

          <div ref="listEl" class="bgm-list">
            <div v-if="loadState === 'loading'" class="bgm-hint">正在解析网易云歌单…</div>
            <button
              v-else-if="loadState === 'error'"
              type="button"
              class="bgm-hint bgm-retry"
              @click="loadPlaylist"
            >
              歌单解析失败，点击重试
            </button>
            <button
              v-for="(track, i) in tracks"
              :key="track.id || `${i}-${track.url}`"
              type="button"
              class="bgm-track"
              :class="{ 'is-active': i === idx }"
              :title="`${track.title} — ${track.artist}`"
              @click="selectTrack(i, true)"
            >
              <span class="bgm-track-title">{{ track.title }}</span>
              <span class="bgm-track-artist">{{ track.artist }}</span>
            </button>
          </div>

          <div class="bgm-foot">
            <label class="bgm-vol">
              <span>音量</span>
              <input
                class="bgm-range"
                type="range"
                min="0"
                max="1"
                step="0.05"
                :value="volume"
                :style="{ '--bgm-progress': `${volume * 100}%` }"
                aria-label="音量"
                @input="onVolumeInput"
              />
            </label>
            <a class="bgm-src" :href="PLAYLIST_PAGE" target="_blank" rel="noopener noreferrer">
              NETEASE
            </a>
          </div>
        </div>
      </transition>

      <div class="bgm-strip">
        <button type="button" class="bgm-icon" aria-label="上一首" title="上一首" @click="step(-1)">
          «
        </button>

        <button
          type="button"
          class="bgm-play"
          :aria-label="playing ? '暂停' : '播放'"
          :title="playing ? '暂停' : '播放'"
          @click="togglePlay"
        >
          <svg v-if="playing" viewBox="0 0 12 12" aria-hidden="true">
            <rect x="2" y="1.5" width="2.6" height="9" rx="0.6" />
            <rect x="7.4" y="1.5" width="2.6" height="9" rx="0.6" />
          </svg>
          <svg v-else viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 1.6v8.8c0 .5.5.8.9.5l6.3-4.4a.6.6 0 0 0 0-1L3.9 1.1a.6.6 0 0 0-.9.5Z" />
          </svg>
        </button>

        <button type="button" class="bgm-icon" aria-label="下一首" title="下一首" @click="step(1)">
          »
        </button>

        <button
          type="button"
          class="bgm-meta"
          :aria-expanded="drawerOpen"
          :title="drawerOpen ? '收起歌单与歌词' : '展开歌词与歌单'"
          @click="toggleDrawer"
        >
          <span class="bgm-title">{{ miniTitle }}</span>
          <span class="bgm-sub">{{ miniSub }}</span>
        </button>

        <div class="bgm-eq" aria-hidden="true">
          <span v-for="n in 4" :key="n" />
        </div>

        <button
          type="button"
          class="bgm-chevron"
          :aria-label="drawerOpen ? '收起歌单面板' : '展开歌单面板'"
          :aria-expanded="drawerOpen"
          @click="toggleDrawer"
        >
          {{ drawerOpen ? "▼" : "▲" }}
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.bgm-dock {
  --bgm-accent: var(--vp-c-accent, #096dd9);
  --bgm-accent-soft: var(--vp-c-accent-soft, rgba(9, 109, 217, 0.14));
  --bgm-border: var(--vp-c-border, #c2c2c4);
  --bgm-divider: var(--vp-c-divider, #e2e2e3);
  --bgm-text: var(--vp-c-text, #3c3c43);
  --bgm-mute: var(--vp-c-text-mute, #656869);
  --bgm-soft: var(--vp-c-bg-soft, #f6f6f7);
  --bgm-panel: var(--vp-c-bg-elv, #fff);
  --bgm-mono: ui-monospace, "Cascadia Code", Consolas, "Courier New", monospace;

  position: fixed;
  right: 1rem;
  bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
  z-index: 110;
  max-width: calc(100vw - 2rem);
  font-family: var(--vp-font, "PingFang SC", "Microsoft YaHei", sans-serif);
  font-size: 12px;
  line-height: 1.4;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.bgm-dock *,
.bgm-dock *::before,
.bgm-dock *::after {
  box-sizing: border-box;
}

.bgm-panel {
  overflow: hidden;
  border: 1px solid var(--bgm-border);
  border-radius: 8px;
  background: var(--bgm-panel);
  background: color-mix(in srgb, var(--bgm-panel) 90%, transparent);
  box-shadow: 0 8px 28px var(--vp-c-shadow, rgba(0, 0, 0, 0.2));
  backdrop-filter: blur(12px) saturate(1.15);
  -webkit-backdrop-filter: blur(12px) saturate(1.15);
}

/* ---------- 折叠态迷你条 ---------- */

.bgm-strip {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px 9px;
}

.bgm-icon,
.bgm-chevron {
  flex: 0 0 auto;
  padding: 2px 3px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--bgm-mute);
  font-family: var(--bgm-mono);
  font-size: 13px;
  line-height: 1;
  cursor: pointer;
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

.bgm-chevron {
  font-size: 9px;
  padding: 4px 3px;
}

.bgm-icon:hover,
.bgm-chevron:hover {
  color: var(--bgm-accent);
  background: var(--bgm-accent-soft);
}

.bgm-play {
  display: grid;
  flex: 0 0 auto;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid color-mix(in srgb, var(--bgm-accent) 32%, var(--bgm-border));
  border-radius: 5px;
  background: var(--bgm-accent-soft);
  color: var(--bgm-accent);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    transform 0.15s ease;
}

.bgm-play:hover {
  background: color-mix(in srgb, var(--bgm-accent) 24%, transparent);
}

.bgm-play:active {
  transform: scale(0.94);
}

.bgm-play svg {
  display: block;
  width: 11px;
  height: 11px;
  fill: currentColor;
}

.bgm-meta {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  max-width: 150px;
  padding: 0 3px;
  border: 0;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.bgm-title,
.bgm-sub {
  display: block;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.bgm-title {
  color: var(--bgm-text);
  font-size: 11.5px;
  font-weight: 600;
  transition: color 0.15s ease;
}

.bgm-meta:hover .bgm-title {
  color: var(--bgm-accent);
}

.bgm-sub {
  color: var(--bgm-mute);
  font-size: 9.5px;
}

.bgm-eq {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-end;
  gap: 2px;
  height: 13px;
  padding: 0 2px;
}

.bgm-eq span {
  width: 2px;
  height: 100%;
  border-radius: 1px;
  background: var(--bgm-accent);
  opacity: 0.5;
  transform: scaleY(0.3);
  transform-origin: bottom;
  animation: bgm-eq 0.85s ease-in-out infinite alternate;
  animation-play-state: paused;
}

.bgm-eq span:nth-child(2) {
  background: var(--vp-c-accent-hover, var(--bgm-accent));
  animation-delay: 0.18s;
  opacity: 0.8;
}

.bgm-eq span:nth-child(3) {
  animation-delay: 0.35s;
}

.bgm-eq span:nth-child(4) {
  background: var(--vp-c-accent-bg, var(--bgm-accent));
  animation-delay: 0.12s;
  opacity: 0.65;
}

.bgm-playing .bgm-eq span {
  animation-play-state: running;
}

@keyframes bgm-eq {
  from {
    transform: scaleY(0.22);
  }
  to {
    transform: scaleY(1);
  }
}

/* ---------- 展开面板 ---------- */

.bgm-drawer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 292px;
  max-width: calc(100vw - 2rem);
  padding: 10px 12px 9px;
  border-bottom: 1px solid var(--bgm-border);
}

.bgm-drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--bgm-mute);
  font-size: 10px;
}

.bgm-label {
  color: var(--bgm-accent);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.bgm-count {
  color: var(--bgm-mute);
  font-weight: 400;
}

.bgm-time {
  font-family: var(--bgm-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.bgm-lyric {
  display: flex;
  align-items: center;
  min-height: 32px;
  padding: 6px 9px;
  border: 1px solid var(--bgm-border);
  border-radius: 4px;
  background: var(--bgm-soft);
}

.bgm-lyric p {
  width: 100%;
  margin: 0;
  overflow: hidden;
  color: var(--bgm-accent);
  font-size: 11px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.bgm-range {
  width: 100%;
  height: 3px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 999px;
  outline: none;
  background: linear-gradient(
    to right,
    var(--bgm-accent) 0 var(--bgm-progress, 0%),
    var(--bgm-divider) var(--bgm-progress, 0%) 100%
  );
  accent-color: var(--bgm-accent);
  cursor: pointer;
  appearance: none;
  -webkit-appearance: none;
}

.bgm-range:disabled {
  cursor: default;
  opacity: 0.55;
}

.bgm-range::-webkit-slider-thumb {
  width: 10px;
  height: 10px;
  border: 1px solid var(--bgm-panel);
  border-radius: 50%;
  background: var(--bgm-accent);
  box-shadow: 0 0 0 2px var(--bgm-accent-soft);
  appearance: none;
  -webkit-appearance: none;
}

.bgm-range::-moz-range-thumb {
  width: 9px;
  height: 9px;
  border: 1px solid var(--bgm-panel);
  border-radius: 50%;
  background: var(--bgm-accent);
  box-shadow: 0 0 0 2px var(--bgm-accent-soft);
}

.bgm-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: clamp(96px, 30vh, 196px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}

.bgm-list::-webkit-scrollbar {
  width: 4px;
}

.bgm-list::-webkit-scrollbar-thumb {
  border-radius: 4px;
  background: var(--bgm-divider);
}

.bgm-list::-webkit-scrollbar-track {
  background: transparent;
}

.bgm-track {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 4px 8px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--bgm-text);
  font-family: inherit;
  font-size: 11px;
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  transition:
    color 0.15s ease,
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.bgm-track:hover {
  border-color: var(--bgm-border);
  background: var(--bgm-accent-soft);
}

.bgm-track.is-active {
  border-color: color-mix(in srgb, var(--bgm-accent) 40%, transparent);
  background: var(--bgm-accent-soft);
  color: var(--bgm-accent);
}

.bgm-track-title {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.bgm-track-artist {
  flex: 0 0 auto;
  max-width: 46%;
  overflow: hidden;
  color: var(--bgm-mute);
  font-size: 10px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.bgm-track.is-active .bgm-track-artist {
  color: color-mix(in srgb, var(--bgm-accent) 65%, var(--bgm-mute));
}

.bgm-hint {
  padding: 14px 6px;
  border: 0;
  background: transparent;
  color: var(--bgm-mute);
  font-family: inherit;
  font-size: 11px;
  line-height: 1.6;
  text-align: center;
}

.bgm-retry {
  width: 100%;
  border-radius: 4px;
  color: var(--bgm-accent);
  cursor: pointer;
}

.bgm-retry:hover {
  background: var(--bgm-accent-soft);
}

.bgm-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 6px;
  border-top: 1px solid var(--bgm-divider);
  color: var(--bgm-mute);
  font-size: 10px;
}

.bgm-vol {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
}

.bgm-vol .bgm-range {
  flex: 1;
  height: 2px;
}

.bgm-src {
  flex: 0 0 auto;
  color: var(--bgm-mute);
  font-family: var(--bgm-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  text-decoration: none;
  opacity: 0.7;
}

.bgm-src:hover {
  color: var(--bgm-accent);
  opacity: 1;
}

.bgm-dock button:focus-visible,
.bgm-dock input:focus-visible,
.bgm-dock a:focus-visible {
  outline: 2px solid var(--bgm-accent);
  outline-offset: 2px;
}

.bgm-slide-enter-active,
.bgm-slide-leave-active {
  transition:
    opacity 0.16s ease,
    transform 0.16s ease;
}

.bgm-slide-enter-from,
.bgm-slide-leave-to {
  opacity: 0;
  transform: translateY(6px);
}

/* ---------- 窄屏 ---------- */

@media (max-width: 520px) {
  .bgm-dock {
    right: 0.65rem;
    bottom: calc(0.65rem + env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 1.3rem);
  }

  .bgm-meta {
    max-width: 122px;
  }

  .bgm-drawer {
    max-width: calc(100vw - 1.3rem);
  }
}

@media (max-width: 360px) {
  .bgm-dock {
    right: 0.4rem;
    bottom: calc(0.4rem + env(safe-area-inset-bottom, 0px));
    max-width: calc(100vw - 0.8rem);
  }

  .bgm-meta {
    max-width: 96px;
  }

  .bgm-drawer {
    max-width: calc(100vw - 0.8rem);
  }
}

@media (prefers-reduced-motion: reduce) {
  .bgm-eq span {
    animation: none;
    transform: scaleY(0.7);
  }

  .bgm-slide-enter-active,
  .bgm-slide-leave-active {
    transition: none;
  }
}
</style>
