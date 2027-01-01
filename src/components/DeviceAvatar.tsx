import React from 'react';
import {
  Camera,
  Cpu,
  Gamepad2,
  Headphones,
  Laptop,
  Monitor,
  Printer,
  Router as RouterIcon,
  Smartphone,
  Speaker,
  Tablet,
  Tv,
  Watch,
} from 'lucide-react';

function IPhoneIcon({
  size = 20,
  strokeWidth = 2.2,
  className = '',
}: {
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="6" y="2" width="12" height="20" rx="3.2" />
      <line x1="10" y1="5.2" x2="14" y2="5.2" />
      <line x1="10.2" y1="18.8" x2="13.8" y2="18.8" />
    </svg>
  );
}

function IPadIcon({
  size = 20,
  strokeWidth = 2.2,
  className = '',
}: {
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="4" y="2.5" width="16" height="19" rx="2.6" />
      <circle cx="12" cy="5.3" r="0.6" fill="currentColor" stroke="none" />
      <line x1="9.5" y1="18.6" x2="14.5" y2="18.6" />
    </svg>
  );
}

export type DeviceKind =
  | 'tv'
  | 'gaming'
  | 'iphone'
  | 'ipad'
  | 'tablet'
  | 'phone'
  | 'laptop'
  | 'desktop'
  | 'speaker'
  | 'headphones'
  | 'camera'
  | 'printer'
  | 'watch'
  | 'router'
  | 'iot';

export function detectDeviceKind(customName?: string, hostname?: string): DeviceKind {
  const raw = `${customName ?? ''} ${hostname ?? ''}`.toLowerCase();

  // Gaming consoles (PlayStation, Xbox, Nintendo, etc.)
  if (
    /playstation|\bps[1-5]\b|بلايستيشن|بلاي\s*ستيشن|بلاى\s*استيشن|سوني\s*بلاي|xbox|اكس\s*بوكس|nintendo|switch|نينتندو|console|gaming|game|controller/.test(
      raw,
    )
  ) {
    return 'gaming';
  }

  // TVs & streaming boxes
  if (
    /\btv\b|smart-?tv|television|تلفزيون|تليفزيون|شاشة|شاشه|bravia|roku|fire-?tv|chromecast|mi-?box|apple-?tv|webos|tizen|androidtv|projector/.test(
      raw,
    )
  ) {
    return 'tv';
  }

  // iPad
  if (/ipad|ايباد|آيباد|أيباد/.test(raw)) {
    return 'ipad';
  }

  // Generic Tablets
  if (/tablet|\btab\b|تابلت|تاب|matepad|galaxy-?tab|kindle/.test(raw)) {
    return 'tablet';
  }

  // iPhone
  if (/iphone|ايفون|آيفون|أيفون|ios-?phone/.test(raw)) {
    return 'iphone';
  }

  // Smart Watches
  if (/watch|ساعة|ساعه|amazfit|garmin|fitbit|band/.test(raw)) {
    return 'watch';
  }

  // Audio / Headphones / Earbuds
  if (/airpods|headphone|headset|earbud|سماعة\s*رأس|سماعات|buds/.test(raw)) {
    return 'headphones';
  }

  // Smart Speakers
  if (/speaker|سبيكر|سماعة|سماعه|echo|alexa|homepod|sonos|soundbar|bose|jbl/.test(raw)) {
    return 'speaker';
  }

  // Cameras & Security
  if (/camera|\bcam\b|كاميرا|كاميرات|nvr|dvr|cctv|ring|wyze|ezviz|tapo|imou|hikvision|dahua/.test(raw)) {
    return 'camera';
  }

  // Printers
  if (/printer|طابعة|طابعه|epson|canon|brother|laserjet|deskjet|officejet/.test(raw)) {
    return 'printer';
  }

  // Routers / Repeaters / Mesh
  if (/router|repeater|extender|mesh|راوتر|مقوي|ريبيتر|deco|access-?point|\bap\b/.test(raw)) {
    return 'router';
  }

  // Laptops & MacBooks
  if (/laptop|macbook|notebook|لابتوب|لاب\s*توب|لاب|thinkpad|ideapad|vivobook|zenbook|pavilion|inspiron|latitude|elitebook/.test(raw)) {
    return 'laptop';
  }

  // Desktop PCs / Workstations
  if (/desktop|\bpc\b|imac|mac-?mini|workstation|كمبيوتر|كومبيوتر|ديسك\s*توب|windows|win-/.test(raw)) {
    return 'desktop';
  }

  // Phones (Android / generic)
  if (
    /phone|mobile|android|موبايل|موبيل|جوال|هاتف|تليفون|فون|samsung|galaxy|xiaomi|redmi|poco|oppo|vivo|realme|huawei|honor|pixel|oneplus|nokia|motorola|infinix|tecno|سامسونج|شاومي|اوبو|أوبو|هواوي|ريلمي|انفنكس|تكنو/.test(
      raw,
    )
  ) {
    return 'phone';
  }

  // IoT / Smart home / fallback
  if (/smart|iot|esp|plug|bulb|light|ac\b|air|fridge|washer|vacuum|sensor|تكييف|ثلاجة|غسالة|مكنسة/.test(raw)) {
    return 'iot';
  }

  return 'phone';
}

const KIND_STYLES: Record<
  DeviceKind,
  {
    gradient: string;
    Icon: React.ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  }
> = {
  tv: {
    gradient:
      'bg-gradient-to-br from-sky-400/90 via-blue-500/85 to-indigo-600/85 shadow-[0_8px_18px_-6px_rgba(37,99,235,0.48),inset_0_1px_1px_rgba(255,255,255,0.75)]',
    Icon: Tv,
  },
  gaming: {
    gradient:
      'bg-gradient-to-br from-violet-400/90 via-purple-600/85 to-indigo-700/85 shadow-[0_8px_18px_-6px_rgba(124,58,237,0.52),inset_0_1px_1px_rgba(255,255,255,0.75)]',
    Icon: Gamepad2,
  },
  iphone: {
    gradient:
      'bg-gradient-to-br from-slate-500/90 via-slate-700/85 to-indigo-900/85 shadow-[0_8px_18px_-6px_rgba(30,41,59,0.48),inset_0_1px_1px_rgba(255,255,255,0.72)]',
    Icon: IPhoneIcon,
  },
  ipad: {
    gradient:
      'bg-gradient-to-br from-cyan-400/90 via-teal-500/85 to-sky-600/85 shadow-[0_8px_18px_-6px_rgba(14,165,233,0.48),inset_0_1px_1px_rgba(255,255,255,0.78)]',
    Icon: IPadIcon,
  },
  tablet: {
    gradient:
      'bg-gradient-to-br from-teal-300/90 via-cyan-500/85 to-blue-600/85 shadow-[0_8px_18px_-6px_rgba(6,182,212,0.46),inset_0_1px_1px_rgba(255,255,255,0.78)]',
    Icon: Tablet,
  },
  phone: {
    gradient:
      'bg-gradient-to-br from-emerald-400/90 via-teal-500/85 to-cyan-600/85 shadow-[0_8px_18px_-6px_rgba(16,185,129,0.48),inset_0_1px_1px_rgba(255,255,255,0.78)]',
    Icon: Smartphone,
  },
  laptop: {
    gradient:
      'bg-gradient-to-br from-amber-300/90 via-orange-400/85 to-rose-500/85 shadow-[0_8px_18px_-6px_rgba(249,115,22,0.46),inset_0_1px_1px_rgba(255,255,255,0.82)]',
    Icon: Laptop,
  },
  desktop: {
    gradient:
      'bg-gradient-to-br from-blue-400/90 via-indigo-500/85 to-slate-700/85 shadow-[0_8px_18px_-6px_rgba(79,70,229,0.48),inset_0_1px_1px_rgba(255,255,255,0.76)]',
    Icon: Monitor,
  },
  speaker: {
    gradient:
      'bg-gradient-to-br from-fuchsia-400/90 via-pink-500/85 to-purple-600/85 shadow-[0_8px_18px_-6px_rgba(217,70,239,0.5),inset_0_1px_1px_rgba(255,255,255,0.78)]',
    Icon: Speaker,
  },
  headphones: {
    gradient:
      'bg-gradient-to-br from-pink-400/90 via-rose-500/85 to-fuchsia-600/85 shadow-[0_8px_18px_-6px_rgba(244,63,94,0.48),inset_0_1px_1px_rgba(255,255,255,0.78)]',
    Icon: Headphones,
  },
  camera: {
    gradient:
      'bg-gradient-to-br from-lime-400/90 via-emerald-500/85 to-teal-700/85 shadow-[0_8px_18px_-6px_rgba(22,163,74,0.46),inset_0_1px_1px_rgba(255,255,255,0.78)]',
    Icon: Camera,
  },
  printer: {
    gradient:
      'bg-gradient-to-br from-yellow-300/95 via-amber-400/90 to-orange-500/85 shadow-[0_8px_18px_-6px_rgba(245,158,11,0.48),inset_0_1px_1px_rgba(255,255,255,0.85)]',
    Icon: Printer,
  },
  watch: {
    gradient:
      'bg-gradient-to-br from-rose-300/90 via-pink-500/85 to-red-500/85 shadow-[0_8px_18px_-6px_rgba(236,72,153,0.48),inset_0_1px_1px_rgba(255,255,255,0.8)]',
    Icon: Watch,
  },
  router: {
    gradient:
      'bg-gradient-to-br from-sky-300/90 via-cyan-500/85 to-blue-600/85 shadow-[0_8px_18px_-6px_rgba(14,165,233,0.48),inset_0_1px_1px_rgba(255,255,255,0.82)]',
    Icon: RouterIcon,
  },
  iot: {
    gradient:
      'bg-gradient-to-br from-indigo-300/90 via-blue-400/85 to-cyan-600/85 shadow-[0_8px_18px_-6px_rgba(99,102,241,0.44),inset_0_1px_1px_rgba(255,255,255,0.8)]',
    Icon: Cpu,
  },
};

interface DeviceAvatarProps {
  customName?: string;
  hostname?: string;
  online?: boolean;
  blocked?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function DeviceAvatar({
  customName,
  hostname,
  online = true,
  blocked = false,
  size = 'md',
}: DeviceAvatarProps) {
  const kind = detectDeviceKind(customName, hostname);
  const { gradient, Icon } = KIND_STYLES[kind];

  const boxClass =
    size === 'lg'
      ? 'w-11 h-11 rounded-[15px]'
      : size === 'sm'
      ? 'w-9 h-9 rounded-[12px]'
      : 'w-9.5 h-9.5 rounded-[13px]';
  const iconSize = size === 'lg' ? 22 : size === 'sm' ? 18 : 19;

  const surfaceClass = blocked
    ? 'bg-gradient-to-br from-rose-500/95 via-red-500/90 to-pink-600/90 shadow-[0_8px_18px_-6px_rgba(225,29,72,0.52),inset_0_1px_1px_rgba(255,255,255,0.72)]'
    : online
    ? gradient
    : `${gradient} opacity-55 grayscale-[0.45]`;

  return (
    <div
      className={`relative ${boxClass} ${surfaceClass} border border-white/65 backdrop-blur-md flex items-center justify-center shrink-0 overflow-hidden transition-transform`}
    >
      {/* Glass top specular sheen */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/45 to-white/0"
      />
      <Icon
        size={iconSize}
        strokeWidth={2.2}
        className="relative z-10 text-white drop-shadow-[0_1px_2px_rgba(15,23,42,0.32)]"
      />
    </div>
  );
}
