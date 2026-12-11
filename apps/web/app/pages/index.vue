<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowRight, ClipboardCopy, Hash } from '@lucide/vue';

const route = useRoute();
const router = useRouter();
const roomInput = ref('');
const showPicker = ref(route.query.select === '1');
const recentRooms = ref<string[]>(['home']);

const loadSavedRooms = () => {
  try {
    const raw = localStorage.getItem('clipsync:rooms');
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
      : [];
    if (!list.includes('home')) list.unshift('home');
    recentRooms.value = list;
  } catch {
    recentRooms.value = ['home'];
  }
};

onMounted(() => {
  loadSavedRooms();
  if (!showPicker.value) {
    const lastRoom = localStorage.getItem('clipsync:lastRoom') || 'home';
    router.replace(`/${encodeURIComponent(lastRoom)}`);
  }
});

const goToRoom = (name: string) => {
  const trimmed = name.trim();
  if (!trimmed || trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) return;
  router.push(`/${encodeURIComponent(trimmed)}`);
};

const handleSubmit = () => {
  goToRoom(roomInput.value);
};
</script>

<template>
  <main v-if="showPicker" class="picker-shell">
    <section class="picker-card" aria-labelledby="picker-title">
      <div class="brand-lockup">
        <div class="brand-mark" aria-hidden="true">
          <ClipboardCopy :size="18" />
        </div>
        <div>
          <h1 id="picker-title" class="dialog-title">ClipSync</h1>
          <p class="dialog-subtitle">Local network clipboard with 24-hour retention.</p>
        </div>
      </div>

      <form @submit.prevent="handleSubmit">
        <label for="picker-room-input" class="field-label">Room name</label>
        <input
          id="picker-room-input"
          v-model="roomInput"
          type="text"
          class="text-input"
          placeholder="Enter room name"
          autocomplete="off"
          required
        />

        <div class="dialog-actions">
          <button type="submit" class="btn-primary" style="width: 100%;">
            <span>Open room</span>
            <ArrowRight :size="16" />
          </button>
        </div>
      </form>

      <div v-if="recentRooms.length > 0">
        <p class="sidebar-label" style="padding: 0 0 8px;">Saved rooms</p>
        <div class="picker-recent">
          <button
            v-for="r in recentRooms"
            :key="r"
            type="button"
            class="btn-secondary"
            @click="goToRoom(r)"
          >
            <Hash :size="13" />
            <span>{{ r }}</span>
          </button>
        </div>
      </div>
    </section>
  </main>
</template>
