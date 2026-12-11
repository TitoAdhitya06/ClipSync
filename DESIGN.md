# DESIGN.md

## Konteks proyek
- **Produk dan tujuan utama.** ClipSync adalah utilitas clipboard dan transfer file jaringan lokal tanpa akun yang berjalan sebagai satu proses ringan Bun dengan masa simpan otomatis 24 jam dan batas 50 entri per room.
- **Audiens dan perangkat dominan.** Pemakaian pribadi harian oleh developer, seimbang antara desktop Windows untuk kerja cepat berbasis keyboard dan HP mobile di jaringan Wi-Fi yang sama.
- **Jalur dan 3 tuas.** Jalur B | `DESIGN_VARIANCE`: 5 | `VISUAL_DENSITY`: 5 | `MOTION_INTENSITY`: 4
- **Macrostructure atau arsitektur.** Command-first workspace. Sidebar kiri ramping selebar `248px` yang bisa diciutkan di desktop dan berubah menjadi drawer geser di mobile `390px`, memuat daftar room tersimpan untuk perpindahan satu klik, tombol eksplisit Switch / Join Room, status koneksi LAN, kuota `X/50`, masa simpan `24h`, dan pemicu modal QR. Area utama kanan memuat topbar kontekstual berisi nama room aktif, tombol Switch Room cepat, dan status live, diikuti kotak Quick Capture multi-baris plus dropzone file di bagian atas kanvas, lalu bar filter `All / Text / Files` plus pencarian, dan daftar entri kliping terstruktur.
- **Arah estetika.** Quiet obsidian dark studio, terinspirasi konsep 2 hasil render Stitch dengan penyesuaian data nyata ClipSync tanpa metrik fiktif.

## Token warna wajib
Semua pasangan teks utama di atas `--bg` dan `--surface` memenuhi minimal kontras WCAG AA 4.5:1. Label kecil di atas `--surface-muted` memakai `--text-secondary`.
- `--bg`: `#111214`
- `--surface`: `#1A1C20`
- `--surface-muted`: `#22252A`
- `--border`: `#30343C`
- `--border-subtle`: `#242830`
- `--text-primary`: `#EFECE6` | rasio di `--bg` `15.8:1`
- `--text-secondary`: `#A7A299` | rasio di `--bg` `7.4:1` dan di `--surface-muted` `5.7:1`
- `--text-tertiary`: `#8C877E` | rasio di `--bg` `5.2:1`, hanya di atas `--bg` atau `--surface`
- `--accent`: `#E5A04D`
- `--accent-hover`: `#F0B369`
- `--on-accent`: `#111214` | rasio di `--accent` `8.8:1`
- `--info`: `#5BA8F7` | `--success`: `#3CC28A` | `--warning`: `#E5A04D` | `--danger`: `#F06464`

## Tipografi dan skala
- **Display dan heading.** `"Plus Jakarta Sans"`, ukuran judul room `clamp(1.0625rem, 1rem + 0.4vw, 1.25rem)`, weight `600` dan `700`, `text-wrap: balance`.
- **Body dan UI.** `"DM Sans"`, ukuran isi `14px` sampai `15px`, input mobile minimal `16px` agar tidak memicu auto-zoom, `text-wrap: pretty`, panjang baris bacaan dibatasi maksimal `70ch`.
- **Mono dan angka.** `"JetBrains Mono"`, wajib `font-variant-numeric: tabular-nums` pada penghitung slot `X/50`, timestamp, ukuran file, dan alamat IP LAN.

## Permukaan, radius, dan gerak
- **Lapisan permukaan.** Kedalaman dibedakan lewat tahapan kecerahan permukaan `#111214` ke `#1A1C20` ke `#22252A`, garis tepi tajam `1px` warna `--border`, dan sorotan tepi atas tipis `inset 0 1px 0 rgba(255, 255, 255, 0.05)`. Tanpa glassmorphism atau orb blur.
- **Skala radius.** Kontrol kecil `6px`, kartu dan panel `12px`, modal dan drawer `14px`, mengikuti rumus radius konsentris `max(4px, radius_luar - padding)`.
- **Anggaran gerak.** Kontrol harian `100ms` sampai `180ms`, panel dialog dan drawer masuk `220ms` dan keluar `150ms`, kurva `cubic-bezier(0.23, 1, 0.32, 1)` untuk kontrol dan `cubic-bezier(0.32, 0.72, 0, 1)` untuk drawer, `:active` `scale(0.97)`, patuh `@media (prefers-reduced-motion: reduce)` tanpa reset global `*`.

## Larangan proyek
- Tanpa orb gradien animasi, kaca buram dekoratif, atau aksen ungu-indigo bawaan Tailwind.
- Tanpa data atau metrik karangan seperti jumlah perangkat tersambung atau nama perangkat palsu yang tidak dikirim server.
- Tanpa tombol primer solid ganda berdampingan dalam satu area dan tanpa animasi properti pemicu layout seperti `width`, `height`, `top`, `left`, `margin`, atau `padding`.
