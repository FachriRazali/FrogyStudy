import { LitMascotKind, LitMascotMood } from '../components/mascot/LitMascot';

export interface MascotProfileMeta {
  kind: LitMascotKind;
  defaultName: string;
  species: string;
  tagline: string;
  personality: string;
  focusPoseLabel: string;
  streakPoseLabel: string;
  cardBgClass: string;
  accentTextClass: string;
  sampleLines: Record<LitMascotMood, string>;
  tips: string[];
}

export const MASCOT_PROFILES: Record<LitMascotKind, MascotProfileMeta> = {
  sala: {
    kind: 'sala',
    defaultName: 'Sala',
    species: 'si Salamander',
    tagline: 'Tenang, hangat, tidak panikan.',
    personality: 'Cocok buat kamu yang suka belajar pelan-pelan tapi pasti.',
    focusPoseLabel: 'Berjemur tenang di atas batu hangat',
    streakPoseLabel: 'Ekor menyala hangat',
    cardBgClass: 'bg-[var(--action-50)] border-[var(--action)]/30',
    accentTextClass: 'text-[var(--action-deep)]',
    sampleLines: {
      happy: 'Satu tugas dulu, sisanya nanti.',
      focus: 'Pelan-pelan saja. Aku temani dari sini.',
      proud: 'Selesai satu! Rasanya lega, kan?',
      remind: 'Hei, ada tenggat yang makin dekat nih.',
      sad: 'Tidak apa-apa kelewatan kemarin. Mulai lagi hari ini ya.',
      sleep: 'Sudah malam, istirahat dulu biar besok segar.',
    },
    tips: [
      'Satu tugas dulu, sisanya nanti. Mulai dari 15 menit saja sudah cukup.',
      'Catat poin penting pakai bahasamu sendiri di sebelah kanan materi.',
      'Kalau bingung bagian tertentu, sorot lalu minta aku ringkaskan.',
      'Tarik napas sebentar sebelum lanjut ke bab berikutnya.',
    ],
  },
  lumi: {
    kind: 'lumi',
    defaultName: 'Lumi',
    species: 'si Lumba-lumba',
    tagline: 'Cerah, penuh semangat, suportif.',
    personality: 'Cocok buat kamu yang suka dorongan energi positif.',
    focusPoseLabel: 'Menyelam fokus ke laut dalam',
    streakPoseLabel: 'Melompat keluar dari air',
    cardBgClass: 'bg-[var(--brand-50)] border-[var(--brand)]/25',
    accentTextClass: 'text-[var(--brand)]',
    sampleLines: {
      happy: 'Tiga soal lagi, kamu pasti bisa!',
      focus: 'Gas fokus bareng! Kita bereskan satu sesi ini.',
      proud: 'Keren banget! Progresmu hari ini mantap!',
      remind: 'Waktunya cek tenggat minggu ini sebelum mepet!',
      sad: 'Streak putus tidak masalah — yuk bikin rekor baru mulai sekarang!',
      sleep: 'Waktunya isi ulang energi. Sampai ketemu besok pagi!',
    },
    tips: [
      'Tiga soal lagi, kamu pasti bisa! Latihan singkat bikin konsep cepat nempel.',
      'Coba timer 25 menit + suara hujan biar fokus makin dalam.',
      'Uji ingatanmu lewat Flashcard setelah selesai membaca 1 bab.',
      'Selesaikan tugas terdekat dulu biar minggu ini langsung terasa ringan!',
    ],
  },
};

export function getMascotDisplayName(kind: LitMascotKind, nickname?: string | null): string {
  const trimmed = nickname?.trim();
  if (trimmed && trimmed.length > 0) return trimmed;
  return MASCOT_PROFILES[kind].defaultName;
}

export function getAskMascotLabel(kind: LitMascotKind, nickname?: string | null): string {
  return `Tanya ${getMascotDisplayName(kind, nickname)}`;
}

export function getMascotTipHeading(kind: LitMascotKind, nickname?: string | null): string {
  return `Tips dari ${getMascotDisplayName(kind, nickname)}`;
}

export function getTimeOfDayGreeting(firstName: string, weekDeadlineCount: number): string {
  const hour = new Date().getHours();
  const salutation =
    hour < 11 ? 'Pagi' : hour < 15 ? 'Siang' : hour < 19 ? 'Sore' : 'Malam';
  const cleanName = firstName.trim() || 'Teman';
  if (weekDeadlineCount === 0) {
    return `${salutation}, ${cleanName}! Minggu ini belum ada tenggat mendesak.`;
  }
  return `${salutation}, ${cleanName}! Ada ${weekDeadlineCount} tenggat minggu ini.`;
}

export function getQuizReactionLine(
  kind: LitMascotKind,
  scorePct: number
): { mood: LitMascotMood; headline: string; body: string } {
  if (scorePct >= 80) {
    return {
      mood: 'proud',
      headline: kind === 'sala' ? 'Mantap, sudah paham banget!' : 'Luar biasa! Skor tinggi!',
      body:
        kind === 'sala'
          ? 'Kamu sudah menguasai sebagian besar konsep di materi ini.'
          : 'Keren banget! Kamu siap banget buat bahasan selanjutnya!',
    };
  }
  if (scorePct >= 50) {
    return {
      mood: 'happy',
      headline: kind === 'sala' ? 'Lumayan banget, tinggal poles sedikit.' : 'Bagus! Dikit lagi sempurna!',
      body:
        kind === 'sala'
          ? 'Cek beberapa konsep di bawah ini biar makin mantap.'
          : 'Review konsep yang terlewat di bawah, habis itu pasti langsung jago!',
    };
  }
  return {
    mood: 'remind',
    headline: kind === 'sala' ? 'Tidak apa-apa, ini bagian dari belajar.' : 'Ayo coba sekali lagi!',
    body:
      kind === 'sala'
        ? 'Buka lagi halaman materi yang ditandai di bawah, pelan-pelan saja.'
        : 'Baca ulang bagian yang ditandai di bawah, nanti skor kamu pasti naik!',
  };
}
