<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useWebSocket, useDocumentVisibility } from '@vueuse/core';
import {
  ClipboardCopy,
  Hash,
  Plus,
  ArrowLeftRight,
  PanelLeft,
  Menu,
  QrCode,
  Paperclip,
  Send,
  Search,
  Copy,
  Check,
  Download,
  ExternalLink,
  File as FileIcon,
  X,
  Loader2,
  AlertTriangle,
  RefreshCw,
  Wifi,
  WifiOff,
} from '@lucide/vue';
import QrcodeVue from 'qrcode.vue';
import { MessageType } from '@clipboard-lokal/shared';
import type {
  ClipboardMessage,
  ClipboardEntry,
  JoinMessage,
  PasteMessage,
  SyncMessage,
} from '@clipboard-lokal/shared';

type FilterTab = 'all' | 'text' | 'files';

const MAX_SLOTS = 50;
const route = useRoute();
const router = useRouter();
const roomId = computed(() => decodeURIComponent(String(route.params.roomId || 'home')));
const visibility = useDocumentVisibility();

const entries = ref<ClipboardEntry[]>([]);
const hasLoadedHistory = ref(false);
const inputText = ref('');
const searchQuery = ref('');
const activeFilter = ref<FilterTab>('all');
const savedRooms = ref<string[]>(['home']);
const sidebarCollapsed = ref(false);

const fileInput = ref<HTMLInputElement | null>(null);
const composerInput = ref<HTMLTextAreaElement | null>(null);
const isUploading = ref(false);
const isDragging = ref(false);
const errorBanner = ref('');
const copiedKey = ref<string | null>(null);

const lanIp = ref('');
const lanHostname = ref('');

const qrDialogRef = ref<HTMLDialogElement | null>(null);
const switchDialogRef = ref<HTMLDialogElement | null>(null);
const roomDialogMode = ref<'create' | 'switch'>('switch');
const switchRoomInput = ref('');
const switchRoomError = ref('');
const switchInputRef = ref<HTMLInputElement | null>(null);

const drawerDialogRef = ref<HTMLDialogElement | null>(null);
const drawerScrollerRef = ref<HTMLDivElement | null>(null);
const drawerSheetRef = ref<HTMLElement | null>(null);
const drawerExpanded = ref(false);
let drawerObserver: IntersectionObserver | null = null;

const toastMessage = ref('');
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const toastPaused = ref(false);

const showToast = (msg: string) => {
  toastMessage.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  if (!toastPaused.value) {
    toastTimer = setTimeout(() => {
      toastMessage.value = '';
    }, 2400);
  }
};

const pauseToast = () => {
  toastPaused.value = true;
  if (toastTimer) clearTimeout(toastTimer);
};

const resumeToast = () => {
  toastPaused.value = false;
  if (toastMessage.value) {
    toastTimer = setTimeout(() => {
      toastMessage.value = '';
    }, 1600);
  }
};

// Probe whether the browser supports transitioning display: allow-discrete for dialog exit animations
let cachedDisplayTransition: boolean | undefined;
const canTransitionDisplay = () => {
  if (cachedDisplayTransition !== undefined) return cachedDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedDisplayTransition;
};

const supportsTopLayerExit = () => {
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
};

const closeDialogAnimated = async (dialog: HTMLDialogElement | null) => {
  if (!dialog || !dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 350)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
};

const handleDialogCancel = (event: Event, dialog: HTMLDialogElement | null) => {
  if (!supportsTopLayerExit() && event.cancelable) {
    event.preventDefault();
    closeDialogAnimated(dialog);
  }
};

// Safari light-dismiss fallback when closedby is unsupported
const handleDialogBackdropClick = (event: MouseEvent, dialog: HTMLDialogElement | null) => {
  if (!dialog || !dialog.open) return;
  if ('closedBy' in HTMLDialogElement.prototype) return;
  if (event.target !== dialog) return;
  const rect = dialog.getBoundingClientRect();
  const inside =
    rect.top <= event.clientY &&
    event.clientY <= rect.top + rect.height &&
    rect.left <= event.clientX &&
    event.clientX <= rect.left + rect.width;
  if (!inside) {
    closeDialogAnimated(dialog);
  }
};

const persistRooms = (rooms: string[]) => {
  savedRooms.value = rooms;
  try {
    localStorage.setItem('clipsync:rooms', JSON.stringify(rooms));
  } catch {
    // Ignore storage quota issues
  }
};

const registerRoom = (name: string) => {
  try {
    localStorage.setItem('clipsync:lastRoom', name);
    const raw = localStorage.getItem('clipsync:rooms');
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
      : [];
    if (!list.includes('home')) list.unshift('home');
    if (!list.includes(name)) list.push(name);
    persistRooms(list);
  } catch {
    savedRooms.value = Array.from(new Set(['home', name]));
  }
};

const removeSavedRoom = (name: string) => {
  if (name === 'home' || name === roomId.value) return;
  persistRooms(savedRooms.value.filter((r) => r !== name));
  showToast(`Removed #${name}`);
};

const navigateToRoom = (target: string) => {
  const cleaned = target.trim();
  if (!cleaned) {
    switchRoomError.value = 'Room name is required.';
    return;
  }
  if (cleaned.includes('/') || cleaned.includes('\\') || cleaned.includes('..')) {
    switchRoomError.value = 'Room name cannot include "/" or "..".';
    return;
  }
  const alreadySaved = savedRooms.value.includes(cleaned);
  switchRoomError.value = '';
  closeDialogAnimated(switchDialogRef.value);
  closeDrawer();
  if (cleaned !== roomId.value) {
    router.push(`/${encodeURIComponent(cleaned)}`);
    showToast(alreadySaved ? `Opened #${cleaned}` : `Created #${cleaned}`);
  } else {
    showToast(`Already viewing #${cleaned}`);
  }
};

const openRoomDialog = (mode: 'create' | 'switch') => {
  roomDialogMode.value = mode;
  switchRoomInput.value = '';
  switchRoomError.value = '';
  closeDrawer();
  const dialog = switchDialogRef.value;
  if (!dialog || dialog.open) return;
  dialog.showModal();
  nextTick(() => {
    switchInputRef.value?.focus();
  });
};

const openQrDialog = () => {
  closeDrawer();
  fetchNetworkInfo();
  const dialog = qrDialogRef.value;
  if (dialog && !dialog.open) {
    dialog.showModal();
  }
};

const openDrawer = async () => {
  const dialog = drawerDialogRef.value;
  const scroller = drawerScrollerRef.value;
  if (!dialog || !scroller || dialog.open) return;

  dialog.showModal();

  if (!window.CSS?.supports?.('scroll-initial-target', 'nearest')) {
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }

  scroller.scrollTo({ left: 0, behavior: 'auto' });
};

const closeDrawer = () => {
  const dialog = drawerDialogRef.value;
  const scroller = drawerScrollerRef.value;
  if (!dialog || !dialog.open || !scroller) return;
  scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
};

const handleDrawerClick = (event: MouseEvent) => {
  const sheet = drawerSheetRef.value;
  if (sheet && !sheet.contains(event.target as Node)) {
    closeDrawer();
  }
};

const handleDrawerCancel = (event: Event) => {
  if (!event.cancelable) return;
  event.preventDefault();
  closeDrawer();
};

const wsUrl = computed(() => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
});

const shareUrl = computed(() => {
  const { protocol, hostname, port, pathname } = window.location;
  const portPart = port ? `:${port}` : '';
  const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
  if (isLocal && lanIp.value && lanIp.value !== 'localhost') {
    return `${protocol}//${lanIp.value}${portPart}${pathname}`;
  }
  return window.location.href;
});

const mdnsUrl = computed(() => {
  if (!lanHostname.value) return '';
  const { protocol, port, pathname } = window.location;
  const portPart = port ? `:${port}` : '';
  return `${protocol}//${lanHostname.value}.local${portPart}${pathname}`;
});

const lanDisplayHost = computed(() => {
  const port = window.location.port || '3000';
  if (lanIp.value && lanIp.value !== 'localhost') return `${lanIp.value}:${port}`;
  return window.location.host;
});

const { status, data, send, open } = useWebSocket(wsUrl.value, {
  immediate: false,
  autoReconnect: {
    retries: -1,
    delay: (retries) => Math.min(1000 * Math.pow(2, retries), 30000),
    onFailed() {
      errorBanner.value = 'Unable to reach the local server.';
    },
  },
  heartbeat: {
    message: 'ping',
    interval: 30000,
    pongTimeout: 5000,
  },
});

const fetchNetworkInfo = async () => {
  try {
    const res = await fetch('/ip');
    if (!res.ok) return;
    const info = (await res.json()) as { ip?: string; hostname?: string };
    if (info.ip) lanIp.value = info.ip;
    if (info.hostname) lanHostname.value = info.hostname;
  } catch {
    // Fallback to window location
  }
};

const joinCurrentRoom = () => {
  if (status.value !== 'OPEN') return;
  const joinMsg: JoinMessage = { type: MessageType.Join, roomId: roomId.value };
  send(JSON.stringify(joinMsg));
};

const syncCurrentRoom = () => {
  if (status.value !== 'OPEN') return;
  const syncMsg: SyncMessage = { type: MessageType.Sync, roomId: roomId.value };
  send(JSON.stringify(syncMsg));
};

const handleGlobalPaste = (event: ClipboardEvent) => {
  const pastedFile = event.clipboardData?.files?.[0];
  if (pastedFile) {
    event.preventDefault();
    uploadSingleFile(pastedFile);
    return;
  }

  const activeEl = document.activeElement;
  const isTypingField =
    activeEl instanceof HTMLInputElement ||
    activeEl instanceof HTMLTextAreaElement ||
    (activeEl instanceof HTMLElement && activeEl.isContentEditable);
  if (isTypingField) return;

  const text = event.clipboardData?.getData('text/plain');
  if (!text?.trim()) return;

  event.preventDefault();
  inputText.value = inputText.value ? `${inputText.value}\n${text}` : text;
  composerInput.value?.focus();
};

onMounted(() => {
  registerRoom(roomId.value);
  open();
  fetchNetworkInfo();
  window.addEventListener('paste', handleGlobalPaste);

  const drawer = drawerDialogRef.value;
  const scroller = drawerScrollerRef.value;
  const sheet = drawerSheetRef.value;
  if (!drawer || !scroller || !sheet) return;

  const visibleThreshold = 1 / Math.max(window.innerWidth, 320);
  drawerObserver = new IntersectionObserver(
    (obsEntries) => {
      const latest = obsEntries[obsEntries.length - 1];
      if (!latest) return;
      if (latest.intersectionRatio < visibleThreshold && drawer.open) {
        drawer.close();
        drawerExpanded.value = false;
      } else if (latest.intersectionRatio >= 0.99) {
        drawerExpanded.value = true;
      }
    },
    { root: drawer, threshold: [visibleThreshold, 0.99] },
  );
  drawerObserver.observe(sheet);

  if (!window.CSS?.supports?.('animation-timeline', 'scroll()')) {
    scroller.addEventListener('scroll', () => {
      if (sheet.offsetWidth > 0) {
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth));
        drawer.style.setProperty('--drawer-backdrop', String(ratio));
      }
    });
  }
});

onUnmounted(() => {
  window.removeEventListener('paste', handleGlobalPaste);
  if (drawerObserver) {
    drawerObserver.disconnect();
    drawerObserver = null;
  }
  if (toastTimer) clearTimeout(toastTimer);
});

watch(roomId, (nextRoom) => {
  registerRoom(nextRoom);
  entries.value = [];
  hasLoadedHistory.value = false;
  searchQuery.value = '';
  activeFilter.value = 'all';
  if (status.value === 'OPEN') {
    joinCurrentRoom();
  }
});

watch(status, (newStatus, oldStatus) => {
  if (newStatus !== 'OPEN') return;
  errorBanner.value = '';
  if (oldStatus !== 'OPEN') {
    joinCurrentRoom();
  } else {
    syncCurrentRoom();
  }
});

watch(visibility, (current) => {
  if (current !== 'visible') return;
  if (status.value === 'OPEN') {
    syncCurrentRoom();
  } else if (status.value !== 'CONNECTING') {
    open();
  }
});

watch(data, (newVal) => {
  if (!newVal || newVal === 'pong') return;

  try {
    const msg = JSON.parse(newVal) as ClipboardMessage;

    if (msg.type === MessageType.History && msg.roomId === roomId.value) {
      entries.value = msg.payload;
      hasLoadedHistory.value = true;
    } else if (msg.type === MessageType.Error) {
      errorBanner.value = `Server error: ${msg.payload}`;
    }
  } catch (err) {
    console.error('Failed to parse message', err);
  }
});

const newestFirst = computed(() => [...entries.value].reverse());

const textCount = computed(() => entries.value.filter((e) => !e.file).length);
const fileCount = computed(() => entries.value.filter((e) => Boolean(e.file)).length);

const filteredEntries = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return newestFirst.value.filter((entry) => {
    if (activeFilter.value === 'text' && entry.file) return false;
    if (activeFilter.value === 'files' && !entry.file) return false;
    if (!q) return true;
    const target = entry.file ? entry.file.name : entry.text;
    return target.toLowerCase().includes(q);
  });
});

const isHttpUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (trimmed.includes('\n') || trimmed.includes(' ')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

const formatTime = (ts: number) => {
  const date = new Date(ts);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
};

const formatSize = (bytes: number) => {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};

const submitPaste = () => {
  const text = inputText.value.trim();
  if (!text) return;
  if (status.value !== 'OPEN') {
    errorBanner.value = 'Unable to send while offline. Reconnect to continue.';
    return;
  }

  const pasteMsg: PasteMessage = {
    type: MessageType.Paste,
    roomId: roomId.value,
    payload: text,
  };
  send(JSON.stringify(pasteMsg));
  inputText.value = '';
  showToast('Entry added');
};

const handleComposerKeydown = (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    submitPaste();
  }
};

const copyText = async (text: string, key: string, label = 'Copied to clipboard') => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    copiedKey.value = key;
    showToast(label);
    setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = null;
    }, 1500);
  } catch {
    errorBanner.value = 'Clipboard access unavailable. Select and copy the text manually.';
  }
};

const triggerFileUpload = () => {
  fileInput.value?.click();
};

const uploadSingleFile = async (file: File) => {
  if (file.size > 50 * 1024 * 1024) {
    errorBanner.value = `"${file.name}" exceeds the 50 MB file size limit.`;
    return;
  }

  isUploading.value = true;
  errorBanner.value = '';
  try {
    const formData = new FormData();
    formData.append('roomId', roomId.value);
    formData.append('file', file);

    const response = await fetch('/upload', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      throw new Error(await response.text());
    }

    showToast(`Uploaded ${file.name}`);
  } catch (err) {
    console.error('Upload failed:', err);
    errorBanner.value = 'Upload failed. Verify that the local server is running.';
  } finally {
    isUploading.value = false;
  }
};

const handleFileSelected = async (event: Event) => {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  if (!file) return;
  await uploadSingleFile(file);
  target.value = '';
};

const handleDragOver = (event: DragEvent) => {
  event.preventDefault();
  isDragging.value = true;
};

const handleDragLeave = () => {
  isDragging.value = false;
};

const handleDrop = async (event: DragEvent) => {
  event.preventDefault();
  isDragging.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    await uploadSingleFile(file);
  }
};

const resetFilters = () => {
  activeFilter.value = 'all';
  searchQuery.value = '';
};

const focusComposer = () => {
  composerInput.value?.focus();
};
</script>

<template>
  <div class="workspace-shell" :class="{ 'sidebar-collapsed': sidebarCollapsed }">
    <aside class="desktop-sidebar" aria-label="Rooms and network status">
      <div class="sidebar-brand">
        <div class="brand-lockup">
          <div class="brand-mark" aria-hidden="true">
            <ClipboardCopy :size="18" />
          </div>
          <div>
            <div class="brand-title">ClipSync</div>
            <div class="brand-subtitle">Local Clipboard</div>
          </div>
        </div>
        <button
          type="button"
          class="icon-btn"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          @click="sidebarCollapsed = true"
        >
          <PanelLeft :size="18" />
        </button>
      </div>

      <nav class="sidebar-section" aria-label="Saved rooms">
        <div class="sidebar-label">Rooms</div>
        <ul class="room-list">
          <li v-for="r in savedRooms" :key="r" class="room-item">
            <button
              type="button"
              class="room-btn"
              :class="{ 'room-btn--active': r === roomId }"
              :aria-current="r === roomId ? 'page' : undefined"
              @click="navigateToRoom(r)"
            >
              <Hash :size="15" />
              <span class="room-btn-name">{{ r }}</span>
            </button>
            <button
              v-if="r !== 'home' && r !== roomId"
              type="button"
              class="room-remove-btn"
              :aria-label="`Remove room ${r}`"
              :title="`Remove ${r}`"
              @click="removeSavedRoom(r)"
            >
              <X :size="14" />
            </button>
          </li>
        </ul>

        <button type="button" class="btn-secondary" style="margin-top: 6px; width: 100%;" @click="openRoomDialog('create')">
          <Plus :size="15" />
          <span>New room</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <div class="lan-meta">
          <div class="lan-row">
            <span>Network</span>
            <span class="lan-ip tabular-nums">{{ lanDisplayHost }}</span>
          </div>
          <div class="lan-row tabular-nums">
            <span>Retention</span>
            <span>24h · {{ entries.length }}/{{ MAX_SLOTS }}</span>
          </div>
        </div>

        <button type="button" class="btn-secondary" style="width: 100%;" @click="openQrDialog">
          <QrCode :size="15" />
          <span>Device pairing</span>
        </button>
      </div>
    </aside>

    <div class="workspace-main">
      <header class="topbar">
        <div class="topbar-left">
          <button
            v-if="sidebarCollapsed"
            type="button"
            class="icon-btn desktop-only"
            aria-label="Expand sidebar"
            title="Expand sidebar"
            @click="sidebarCollapsed = false"
          >
            <PanelLeft :size="18" />
          </button>

          <button
            type="button"
            class="icon-btn mobile-only"
            aria-label="Open rooms menu"
            aria-controls="mobile-room-drawer"
            :aria-expanded="drawerExpanded ? 'true' : 'false'"
            @click="openDrawer"
          >
            <Menu :size="19" />
          </button>

          <h1 class="room-heading">
            <span class="room-hash" aria-hidden="true">#</span>{{ roomId }}
          </h1>

          <span class="quota-pill desktop-only tabular-nums">
            {{ entries.length }}/{{ MAX_SLOTS }} · 24h
          </span>
        </div>

        <div class="topbar-right">
          <button type="button" class="btn-secondary" @click="openRoomDialog('switch')">
            <ArrowLeftRight :size="14" />
            <span>Switch room</span>
          </button>

          <button
            type="button"
            class="icon-btn"
            :class="{ 'mobile-only': !sidebarCollapsed }"
            aria-label="Open device pairing QR code"
            title="Device pairing"
            @click="openQrDialog"
          >
            <QrCode :size="18" />
          </button>

          <div
            class="status-pill"
            role="status"
            aria-live="polite"
            :class="{
              'status-pill--connected': status === 'OPEN',
              'status-pill--connecting': status === 'CONNECTING',
              'status-pill--offline': status === 'CLOSED',
            }"
          >
            <Wifi v-if="status === 'OPEN'" :size="13" aria-hidden="true" />
            <Loader2 v-else-if="status === 'CONNECTING'" :size="13" class="spin-icon" aria-hidden="true" />
            <WifiOff v-else :size="13" aria-hidden="true" />
            <span>{{ status === 'OPEN' ? 'Connected' : status === 'CONNECTING' ? 'Connecting' : 'Offline' }}</span>
          </div>
        </div>
      </header>

      <main class="canvas-body">
        <div v-if="status === 'CLOSED' || errorBanner" class="alert-banner" role="alert">
          <div class="alert-banner-copy">
            <AlertTriangle :size="16" class="alert-banner-icon" aria-hidden="true" />
            <span>{{ errorBanner || 'Connection lost. Reconnect to resume syncing.' }}</span>
          </div>
          <div class="clip-actions">
            <button v-if="status === 'CLOSED'" type="button" class="btn-secondary" @click="open()">
              <RefreshCw :size="14" />
              <span>Reconnect</span>
            </button>
            <button v-else type="button" class="btn-ghost" @click="errorBanner = ''">
              <span>Dismiss</span>
            </button>
          </div>
        </div>

        <section
          class="composer-card"
          :class="{ 'composer-card--dragging': isDragging }"
          aria-label="Send clipboard item"
          @dragover="handleDragOver"
          @dragleave="handleDragLeave"
          @drop="handleDrop"
        >
          <form @submit.prevent="submitPaste">
            <label for="clip-composer" class="sr-only">Clipboard text</label>
            <textarea
              id="clip-composer"
              ref="composerInput"
              v-model="inputText"
              class="composer-textarea"
              placeholder="Enter text, command, or URL. Press Ctrl+Enter to send, or drop a file."
              :disabled="status !== 'OPEN'"
              @keydown="handleComposerKeydown"
            ></textarea>

            <input
              ref="fileInput"
              type="file"
              class="sr-only"
              aria-label="Attach file"
              @change="handleFileSelected"
            />

            <div class="composer-footer" style="margin-top: 10px;">
              <div class="composer-tools">
                <button
                  type="button"
                  class="btn-secondary"
                  :disabled="status !== 'OPEN' || isUploading"
                  @click="triggerFileUpload"
                >
                  <Loader2 v-if="isUploading" :size="15" class="spin-icon" />
                  <Paperclip v-else :size="15" />
                  <span>{{ isUploading ? 'Uploading...' : 'Attach file' }}</span>
                </button>
                <span class="composer-hint">Up to 50 MB · Expires in 24h</span>
              </div>

              <button
                type="submit"
                class="btn-primary"
                :disabled="status !== 'OPEN' || !inputText.trim()"
              >
                <span>Send</span>
                <Send :size="15" />
              </button>
            </div>
          </form>
        </section>

        <section class="toolbar-row" aria-label="Filter clipboard items">
          <div class="segmented-tabs" role="tablist" aria-label="Filter by entry type">
            <button
              type="button"
              role="tab"
              class="seg-tab"
              :class="{ 'seg-tab--active': activeFilter === 'all' }"
              :aria-selected="activeFilter === 'all'"
              @click="activeFilter = 'all'"
            >
              <span>All</span>
              <span class="seg-count tabular-nums">{{ entries.length }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="seg-tab"
              :class="{ 'seg-tab--active': activeFilter === 'text' }"
              :aria-selected="activeFilter === 'text'"
              @click="activeFilter = 'text'"
            >
              <span>Text</span>
              <span class="seg-count tabular-nums">{{ textCount }}</span>
            </button>
            <button
              type="button"
              role="tab"
              class="seg-tab"
              :class="{ 'seg-tab--active': activeFilter === 'files' }"
              :aria-selected="activeFilter === 'files'"
              @click="activeFilter = 'files'"
            >
              <span>Files</span>
              <span class="seg-count tabular-nums">{{ fileCount }}</span>
            </button>
          </div>

          <div class="search-wrap">
            <label for="clip-search" class="sr-only">Search entries</label>
            <Search :size="15" class="search-icon" aria-hidden="true" />
            <input
              id="clip-search"
              v-model="searchQuery"
              type="text"
              class="search-input"
              placeholder="Search entries..."
              autocomplete="off"
            />
          </div>
        </section>

        <section v-if="status === 'CONNECTING' && !hasLoadedHistory" class="clip-feed" aria-label="Loading clipboard">
          <div class="skeleton-card"></div>
          <div class="skeleton-card"></div>
        </section>

        <section v-else-if="entries.length === 0" class="state-panel" aria-label="Empty room">
          <h2 class="state-title">Room #{{ roomId }} is empty</h2>
          <p class="state-copy">
            Add text, links, or files above. Entries sync across devices on your local network and expire automatically after 24 hours.
          </p>
          <div class="clip-actions" style="margin-top: 6px;">
            <button type="button" class="btn-secondary" @click="focusComposer">
              <span>New entry</span>
            </button>
            <button type="button" class="btn-ghost" @click="openQrDialog">
              <QrCode :size="15" />
              <span>Pair device</span>
            </button>
          </div>
        </section>

        <section v-else-if="filteredEntries.length === 0" class="state-panel" aria-label="No matching entries">
          <h2 class="state-title">No matching entries</h2>
          <p class="state-copy">No entries match the current filter or search term.</p>
          <button type="button" class="btn-secondary" style="margin-top: 6px;" @click="resetFilters">
            <span>Reset filters</span>
          </button>
        </section>

        <section v-else class="clip-feed" aria-label="Clipboard history">
          <article
            v-for="(entry, idx) in filteredEntries"
            :key="`${entry.ts}-${idx}`"
            class="clip-card"
          >
            <div class="clip-card-head">
              <div class="clip-meta">
                <span
                  class="type-tag"
                  :class="{ 'type-tag--link': !entry.file && isHttpUrl(entry.text) }"
                >
                  {{ entry.file ? 'File' : isHttpUrl(entry.text) ? 'Link' : 'Text' }}
                </span>
                <time class="tabular-nums">{{ formatTime(entry.ts) }}</time>
              </div>

              <div class="clip-actions">
                <a
                  v-if="!entry.file && isHttpUrl(entry.text)"
                  :href="entry.text.trim()"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn-ghost"
                  aria-label="Open link in new tab"
                  title="Open link"
                >
                  <ExternalLink :size="14" />
                  <span>Open</span>
                </a>

                <button
                  v-if="!entry.file"
                  type="button"
                  class="btn-secondary"
                  @click="copyText(entry.text, `${entry.ts}-${idx}`)"
                >
                  <Check v-if="copiedKey === `${entry.ts}-${idx}`" :size="14" />
                  <Copy v-else :size="14" />
                  <span>{{ copiedKey === `${entry.ts}-${idx}` ? 'Copied' : 'Copy' }}</span>
                </button>

                <a
                  v-else
                  :href="entry.file.url"
                  target="_blank"
                  download
                  class="btn-secondary"
                >
                  <Download :size="14" />
                  <span>Download</span>
                </a>
              </div>
            </div>

            <div v-if="entry.file" class="clip-file-row">
              <div class="clip-file-info">
                <div class="clip-file-icon" aria-hidden="true">
                  <FileIcon :size="17" />
                </div>
                <div style="min-width: 0;">
                  <p class="clip-file-name">{{ entry.file.name }}</p>
                  <p class="clip-file-size tabular-nums">{{ formatSize(entry.file.size) }}</p>
                </div>
              </div>
            </div>

            <div v-else class="clip-content-box">
              <a
                v-if="isHttpUrl(entry.text)"
                :href="entry.text.trim()"
                target="_blank"
                rel="noopener noreferrer"
                class="clip-link-text"
              >{{ entry.text.trim() }}</a>
              <template v-else>{{ entry.text }}</template>
            </div>
          </article>
        </section>
      </main>
    </div>

    <dialog
      ref="switchDialogRef"
      class="obs-dialog"
      closedby="any"
      aria-labelledby="switch-dialog-title"
      @cancel="handleDialogCancel($event, switchDialogRef)"
      @click="handleDialogBackdropClick($event, switchDialogRef)"
    >
      <div class="dialog-header">
        <div>
          <h2 id="switch-dialog-title" class="dialog-title">
            {{ roomDialogMode === 'create' ? 'Create room' : 'Switch room' }}
          </h2>
          <p class="dialog-subtitle">
            {{
              roomDialogMode === 'create'
                ? 'Enter a room identifier to create a separate clipboard session.'
                : 'Select a saved room or enter a room name to open.'
            }}
          </p>
        </div>
        <button
          type="button"
          class="icon-btn"
          aria-label="Close room dialog"
          @click="closeDialogAnimated(switchDialogRef)"
        >
          <X :size="18" />
        </button>
      </div>

      <form @submit.prevent="navigateToRoom(switchRoomInput)">
        <label for="room-switch-input" class="field-label">Room name</label>
        <input
          id="room-switch-input"
          ref="switchInputRef"
          v-model="switchRoomInput"
          type="text"
          class="text-input"
          placeholder="Enter room name"
          autocomplete="off"
        />
        <p v-if="switchRoomError" style="color: var(--danger); font-size: 12px; margin: 6px 0 0;">
          {{ switchRoomError }}
        </p>

        <div v-if="roomDialogMode === 'switch' && savedRooms.length > 0" style="margin-top: 14px;">
          <div class="sidebar-label" style="padding: 0 0 8px;">Saved rooms</div>
          <div class="picker-recent">
            <button
              v-for="r in savedRooms"
              :key="r"
              type="button"
              class="btn-secondary"
              @click="navigateToRoom(r)"
            >
              <Hash :size="13" />
              <span>{{ r }}</span>
            </button>
          </div>
        </div>

        <div class="dialog-actions">
          <button
            type="button"
            class="btn-ghost"
            @click="closeDialogAnimated(switchDialogRef)"
          >
            Cancel
          </button>
          <button type="submit" class="btn-primary">
            <span>{{ roomDialogMode === 'create' ? 'Create room' : 'Open room' }}</span>
          </button>
        </div>
      </form>
    </dialog>

    <dialog
      ref="qrDialogRef"
      class="obs-dialog"
      closedby="any"
      aria-labelledby="qr-dialog-title"
      @cancel="handleDialogCancel($event, qrDialogRef)"
      @click="handleDialogBackdropClick($event, qrDialogRef)"
    >
      <div class="dialog-header">
        <div>
          <h2 id="qr-dialog-title" class="dialog-title">Device pairing</h2>
          <p class="dialog-subtitle">Scan with another device on the same local network to open #{{ roomId }}.</p>
        </div>
        <button
          type="button"
          class="icon-btn"
          aria-label="Close device pairing dialog"
          @click="closeDialogAnimated(qrDialogRef)"
        >
          <X :size="18" />
        </button>
      </div>

      <div
        v-if="shareUrl.includes('localhost') || shareUrl.includes('127.0.0.1')"
        class="alert-banner"
        style="margin-bottom: 14px;"
      >
        <div class="alert-banner-copy">
          <AlertTriangle :size="15" class="alert-banner-icon" aria-hidden="true" />
          <span>Local network address unavailable. Connect this computer to Wi-Fi or Ethernet.</span>
        </div>
      </div>

      <div class="qr-frame">
        <qrcode-vue :value="shareUrl" :size="196" level="M" />
      </div>

      <div class="url-box">
        <span class="url-text tabular-nums">{{ shareUrl }}</span>
        <button
          type="button"
          class="btn-ghost"
          aria-label="Copy network URL"
          @click="copyText(shareUrl, 'qr-lan', 'Network URL copied')"
        >
          <Check v-if="copiedKey === 'qr-lan'" :size="14" />
          <Copy v-else :size="14" />
        </button>
      </div>

      <div v-if="mdnsUrl" class="url-box">
        <span class="url-text">{{ mdnsUrl }}</span>
        <button
          type="button"
          class="btn-ghost"
          aria-label="Copy local hostname URL"
          @click="copyText(mdnsUrl, 'qr-mdns', 'Local hostname URL copied')"
        >
          <Check v-if="copiedKey === 'qr-mdns'" :size="14" />
          <Copy v-else :size="14" />
        </button>
      </div>
    </dialog>

    <dialog
      id="mobile-room-drawer"
      ref="drawerDialogRef"
      class="mobile-drawer"
      aria-label="Rooms navigation drawer"
      @click="handleDrawerClick"
      @cancel="handleDrawerCancel"
    >
      <div ref="drawerScrollerRef" class="mobile-drawer-scroller">
        <nav ref="drawerSheetRef" class="mobile-drawer-sheet" aria-label="Mobile rooms menu">
          <div class="sidebar-brand">
            <div class="brand-lockup">
              <div class="brand-mark" aria-hidden="true">
                <ClipboardCopy :size="18" />
              </div>
              <div>
                <div class="brand-title">ClipSync</div>
                <div class="brand-subtitle">Local Clipboard</div>
              </div>
            </div>
            <button
              type="button"
              class="icon-btn"
              aria-label="Close rooms menu"
              autofocus
              @click="closeDrawer"
            >
              <X :size="18" />
            </button>
          </div>

          <div class="sidebar-section">
            <div class="sidebar-label">Rooms</div>
            <ul class="room-list">
              <li v-for="r in savedRooms" :key="`m-${r}`" class="room-item">
                <button
                  type="button"
                  class="room-btn"
                  :class="{ 'room-btn--active': r === roomId }"
                  :aria-current="r === roomId ? 'page' : undefined"
                  @click="navigateToRoom(r)"
                >
                  <Hash :size="15" />
                  <span class="room-btn-name">{{ r }}</span>
                </button>
                <button
                  v-if="r !== 'home' && r !== roomId"
                  type="button"
                  class="room-remove-btn"
                  :aria-label="`Remove room ${r}`"
                  @click="removeSavedRoom(r)"
                >
                  <X :size="14" />
                </button>
              </li>
            </ul>

            <button type="button" class="btn-secondary" style="margin-top: 6px; width: 100%;" @click="openRoomDialog('create')">
              <Plus :size="15" />
              <span>New room</span>
            </button>
          </div>

          <div class="sidebar-footer">
            <div class="lan-meta">
              <div class="lan-row">
                <span>Network</span>
                <span class="lan-ip tabular-nums">{{ lanDisplayHost }}</span>
              </div>
              <div class="lan-row tabular-nums">
                <span>Retention</span>
                <span>24h · {{ entries.length }}/{{ MAX_SLOTS }}</span>
              </div>
            </div>

            <button type="button" class="btn-secondary" style="width: 100%;" @click="openQrDialog">
              <QrCode :size="15" />
              <span>Device pairing</span>
            </button>
          </div>
        </nav>
      </div>
    </dialog>

    <div
      v-if="toastMessage"
      class="toast-banner"
      role="status"
      aria-live="polite"
      @mouseenter="pauseToast"
      @mouseleave="resumeToast"
      @focusin="pauseToast"
      @focusout="resumeToast"
    >
      <Check :size="15" style="color: var(--success); flex-shrink: 0;" aria-hidden="true" />
      <span>{{ toastMessage }}</span>
    </div>
  </div>
</template>
