import { LitMascotKind, LitMascotMood } from '../components/mascot/LitMascot';

export type LitLang = 'id' | 'en';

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

export const MASCOT_PROFILES_EN: Record<LitMascotKind, MascotProfileMeta> = {
  sala: {
    ...MASCOT_PROFILES.sala,
    species: 'the Salamander',
    tagline: 'Calm, warm, never frantic.',
    personality: 'Great if you like studying steadily at your own pace.',
    focusPoseLabel: 'Basking calmly on a warm stone',
    streakPoseLabel: 'Tail glowing warmly',
    sampleLines: {
      happy: 'One task first, the rest can wait.',
      focus: 'Take it steady. I am right here with you.',
      proud: 'One done! Feels lighter already, right?',
      remind: 'Hey, a deadline is getting closer.',
      sad: 'Missing yesterday is okay. Let us start fresh today.',
      sleep: 'Getting late — get some rest so tomorrow feels clear.',
    },
    tips: [
      'One task first, the rest can wait. Even 15 minutes is enough to start.',
      'Jot down key ideas in your own words right beside your slides.',
      'Stuck on a section? Highlight it and ask me for a quick summary.',
      'Take a short breath before moving on to the next chapter.',
    ],
  },
  lumi: {
    ...MASCOT_PROFILES.lumi,
    species: 'the Dolphin',
    tagline: 'Bright, upbeat, supportive.',
    personality: 'Great if you love an encouraging burst of energy.',
    focusPoseLabel: 'Diving deep into focus',
    streakPoseLabel: 'Leaping out of the water',
    sampleLines: {
      happy: 'Three more questions — you got this!',
      focus: 'Let us dive in and crush this focus sprint together!',
      proud: 'Awesome work! Your progress today is solid!',
      remind: 'Time to check this week’s deadlines before they sneak up!',
      sad: 'Broken streak is no big deal — let us start a new one right now!',
      sleep: 'Time to recharge. See you bright and early tomorrow!',
    },
    tips: [
      'Three more questions — you got this! Quick practice makes concepts stick.',
      'Try a 25-minute timer with rain ambience for deeper focus.',
      'Test your recall with Flashcards right after finishing a chapter.',
      'Knock out the nearest deadline first so your week feels lighter!',
    ],
  },
};

export function getMascotProfile(kind: LitMascotKind, lang: LitLang = 'id'): MascotProfileMeta {
  return lang === 'en' ? MASCOT_PROFILES_EN[kind] : MASCOT_PROFILES[kind];
}

export function getMascotDisplayName(kind: LitMascotKind, nickname?: string | null): string {
  const trimmed = nickname?.trim();
  if (trimmed && trimmed.length > 0) return trimmed;
  return MASCOT_PROFILES[kind].defaultName;
}

export function getAskMascotLabel(
  kind: LitMascotKind,
  nickname?: string | null,
  lang: LitLang = 'id'
): string {
  const name = getMascotDisplayName(kind, nickname);
  return lang === 'en' ? `Ask ${name}` : `Tanya ${name}`;
}

export function getMascotTipHeading(
  kind: LitMascotKind,
  nickname?: string | null,
  lang: LitLang = 'id'
): string {
  const name = getMascotDisplayName(kind, nickname);
  return lang === 'en' ? `Tip from ${name}` : `Tips dari ${name}`;
}

export function getTimeOfDayGreeting(
  firstName: string,
  weekDeadlineCount: number,
  lang: LitLang = 'id'
): string {
  const hour = new Date().getHours();
  if (lang === 'en') {
    const salutation =
      hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const cleanName = firstName.trim() || 'Friend';
    if (weekDeadlineCount === 0) {
      return `${salutation}, ${cleanName}! No urgent deadlines this week.`;
    }
    return `${salutation}, ${cleanName}! You have ${weekDeadlineCount} deadline${
      weekDeadlineCount === 1 ? '' : 's'
    } this week.`;
  }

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
  scorePct: number,
  lang: LitLang = 'id'
): { mood: LitMascotMood; headline: string; body: string } {
  if (lang === 'en') {
    if (scorePct >= 80) {
      return {
        mood: 'proud',
        headline: kind === 'sala' ? 'Solid work, you really know this!' : 'Awesome! High score!',
        body:
          kind === 'sala'
            ? 'You have mastered most of the concepts in this material.'
            : 'Amazing job! You are ready for the next topic!',
      };
    }
    if (scorePct >= 50) {
      return {
        mood: 'happy',
        headline: kind === 'sala' ? 'Good progress — just a bit more polish.' : 'Nice! Almost perfect!',
        body:
          kind === 'sala'
            ? 'Review the concepts below to lock them in.'
            : 'Check the missed concepts below and you will ace it next time!',
      };
    }
    return {
      mood: 'remind',
      headline: kind === 'sala' ? 'That is okay — learning takes reps.' : 'Let us give it another go!',
      body:
        kind === 'sala'
          ? 'Re-open the highlighted pages below and take it step by step.'
          : 'Review the marked pages below and watch your score jump!',
    };
  }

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
