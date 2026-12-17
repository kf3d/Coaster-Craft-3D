export interface SvgLibraryItem {
  id: string;
  name: string;
  category: 'Drink' | 'Nature' | 'Symbols' | 'Geometric' | 'Science';
  svg: string;
}

// Clean, closed, bold vector SVGs engineered specifically for 3D extrusion & 3D printing
export const SVG_LIBRARY: SvgLibraryItem[] = [
  {
    id: 'coffee-cup',
    name: 'Coffee Cup',
    category: 'Drink',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M20 38 H68 V64 C68 76 58 84 44 84 C30 84 20 76 20 64 Z M68 44 H77 C83 44 88 49 88 55 C88 61 83 66 77 66 H68 V60 H76 C79 60 81 58 81 55 C81 52 79 50 76 50 H68 Z"/>
      <path d="M14 87 H74 C76 87 77 92 71 92 H17 C11 92 12 87 14 87 Z"/>
      <path d="M33 30 C30 24 35 20 33 13 C37 16 39 22 36 30 Z"/>
      <path d="M45 30 C42 23 48 18 45 10 C50 14 52 21 48 30 Z"/>
      <path d="M57 30 C54 24 59 20 57 13 C61 16 63 22 60 30 Z"/>
    </svg>`,
  },
  {
    id: 'mountain-sun',
    name: 'Mountain Peak',
    category: 'Nature',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <circle cx="72" cy="26" r="10"/>
      <path d="M8 82 L38 30 L56 60 L66 44 L92 82 Z M38 42 L27 60 L35 55 L42 61 L48 56 Z"/>
    </svg>`,
  },
  {
    id: 'botanical-leaf',
    name: 'Botanical Leaf',
    category: 'Nature',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M50 8 C75 24 84 52 68 74 C61 82 55 85 52 86 V94 H48 V86 C45 85 39 82 32 74 C16 52 25 24 50 8 Z M50 22 L47 26 V74 H53 V26 Z M35 44 L47 54 V60 L32 48 Z M65 44 L68 48 L53 60 V54 Z M39 31 L47 38 V44 L36 35 Z M61 31 L64 35 L53 44 V38 Z"/>
    </svg>`,
  },
  {
    id: 'compass-rose',
    name: 'Compass Star',
    category: 'Geometric',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M50 4 L60 40 L96 50 L60 60 L50 96 L40 60 L4 50 L40 40 Z M50 38 C43.4 38 38 43.4 38 50 C38 56.6 43.4 62 50 62 C56.6 62 62 56.6 62 50 C62 43.4 56.6 38 50 38 Z"/>
      <circle cx="50" cy="50" r="6"/>
    </svg>`,
  },
  {
    id: 'beer-mug',
    name: 'Craft Mug',
    category: 'Drink',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M22 34 H66 V84 C66 87 63 90 60 90 H28 C25 90 22 87 22 84 Z M32 44 V78 H38 V44 Z M48 44 V78 H54 V44 Z M66 42 H78 C84 42 88 46 88 52 V68 C88 74 84 78 78 78 H66 V71 H77 C79 71 81 69 81 67 V53 C81 51 79 49 77 49 H66 Z"/>
      <path d="M20 30 C16 24 22 16 29 18 C32 10 44 8 50 14 C57 10 68 14 67 22 C73 24 72 32 66 32 H22 C20 32 20 31 20 30 Z"/>
    </svg>`,
  },
  {
    id: 'wine-glass',
    name: 'Wine Glass',
    category: 'Drink',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M30 12 H70 L66 44 C64 55 57 60 53 61 V84 H68 V91 H32 V84 H47 V61 C43 60 36 55 34 44 Z"/>
    </svg>`,
  },
  {
    id: 'paw-print',
    name: 'Paw Print',
    category: 'Nature',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <ellipse cx="23" cy="40" rx="9" ry="12" transform="rotate(-18 23 40)"/>
      <ellipse cx="41" cy="24" rx="9" ry="12" transform="rotate(-6 41 24)"/>
      <ellipse cx="59" cy="24" rx="9" ry="12" transform="rotate(6 59 24)"/>
      <ellipse cx="77" cy="40" rx="9" ry="12" transform="rotate(18 77 40)"/>
      <path d="M50 44 C64 44 74 58 72 72 C70 82 61 84 54 81 C51 80 49 80 46 81 C39 84 30 82 28 72 C26 58 36 44 50 44 Z"/>
    </svg>`,
  },
  {
    id: 'heart-emblem',
    name: 'Classic Heart',
    category: 'Symbols',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M50 88 C22 68 10 52 10 34 C10 20 21 10 34 10 C42 10 47 14 50 20 C53 14 58 10 66 10 C79 10 90 20 90 34 C90 52 78 68 50 88 Z"/>
    </svg>`,
  },
  {
    id: 'hex-crest',
    name: 'Hex Frame',
    category: 'Geometric',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M50 6 L88 28 V72 L50 94 L12 72 V28 Z M50 15 L20 32.5 V67.5 L50 85 L80 67.5 V32.5 Z"/>
    </svg>`,
  },
  {
    id: 'star-burst',
    name: 'Five Star',
    category: 'Symbols',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <polygon points="50,8 62,36 93,38 69,58 77,89 50,72 23,89 31,58 7,38 38,36"/>
    </svg>`,
  },
  {
    id: 'snowflake',
    name: 'Snowflake',
    category: 'Nature',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect x="46" y="8" width="8" height="84" rx="4"/>
      <rect x="46" y="8" width="8" height="84" rx="4" transform="rotate(60 50 50)"/>
      <rect x="46" y="8" width="8" height="84" rx="4" transform="rotate(120 50 50)"/>
      <circle cx="50" cy="50" r="14"/>
    </svg>`,
  },
  {
    id: 'wreath-ring',
    name: 'Minimal Ring',
    category: 'Geometric',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M50 6 A44 44 0 1 0 50 94 A44 44 0 1 0 50 6 Z M50 14 A36 36 0 1 1 50 86 A36 36 0 1 1 50 14 Z"/>
    </svg>`,
  },
  {
    id: 'caffeine-molecule',
    name: 'Caffeine Molecule',
    category: 'Science',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100">
      <g fill="none" stroke="#000" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
        <!-- 6-membered pyrimidinedione ring -->
        <polygon points="30,36 48,26 66,36 66,58 48,68 30,58"/>
        <!-- 5-membered imidazole ring fused to right side -->
        <polyline points="66,36 86,29 98,47 86,65 66,58"/>
        <!-- Double bonds inside rings -->
        <line x1="60" y1="40" x2="60" y2="54"/>
        <line x1="84" y1="36" x2="91" y2="47"/>
        <!-- Carbonyl =O groups -->
        <line x1="45.5" y1="26" x2="45.5" y2="10"/>
        <line x1="50.5" y1="26" x2="50.5" y2="10"/>
        <line x1="27.5" y1="59.5" x2="14" y2="67"/>
        <line x1="30.5" y1="63.5" x2="17" y2="71"/>
        <!-- Methyl branches -->
        <line x1="30" y1="36" x2="15" y2="27"/>
        <line x1="48" y1="68" x2="48" y2="86"/>
        <line x1="86" y1="29" x2="93" y2="13"/>
      </g>
      <circle cx="48" cy="10" r="4"/>
      <circle cx="15" cy="69" r="4"/>
    </svg>`,
  },
  {
    id: 'benzene-ring',
    name: 'Benzene Ring',
    category: 'Science',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <path d="M50 8 L86 29 V71 L50 92 L14 71 V29 Z M50 17 L22 33.5 V66.5 L50 83 L78 66.5 V33.5 Z"/>
      <path d="M50 28 A22 22 0 1 0 50 72 A22 22 0 1 0 50 28 Z M50 35 A15 15 0 1 1 50 65 A15 15 0 1 1 50 35 Z"/>
    </svg>`,
  },
];
