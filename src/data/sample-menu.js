/**
 * Realistic sample menu for Kinarasa (Cwie Mie & Kopi).
 * Used automatically in sandbox mode or as fallback when Google Sheets is not yet connected.
 * Note: "cwie-mie-keju-pedas" is intentionally marked available: false to demonstrate
 * sold-out filtering for both human shoppers and AI agents.
 */

const CWIE_MIE_OPTIONS = [
  {
    id: "pedas",
    name: "Level Pedas",
    type: "single",
    required: true,
    default: "pedas-sedang",
    choices: [
      { id: "tidak-pedas", label: "Tidak Pedas", price_delta: 0 },
      { id: "pedas-sedang", label: "Pedas Sedang", price_delta: 0 },
      { id: "pedas-mantap", label: "Pedas Mantap", price_delta: 0 },
      { id: "extra-pedas", label: "Extra Pedas (Chili Oil)", price_delta: 2000 },
    ],
  },
  {
    id: "kuah",
    name: "Penyajian Kuah",
    type: "single",
    required: true,
    default: "kuah-pisah",
    choices: [
      { id: "kuah-pisah", label: "Kuah Pisah", price_delta: 0 },
      { id: "kuah-campur", label: "Kuah Campur", price_delta: 0 },
    ],
  },
  {
    id: "topping",
    name: "Ekstra Topping",
    type: "multi",
    required: false,
    choices: [
      { id: "pangsit-goreng", label: "Pangsit Goreng (2 pcs)", price_delta: 4000 },
      { id: "bakso-sapi", label: "Bakso Sapi (2 pcs)", price_delta: 5000 },
      { id: "ayam-ekstra", label: "Ayam Cincang Ekstra", price_delta: 6000 },
      { id: "telur-rebus", label: "Telur Rebus", price_delta: 4000 },
    ],
  },
];

const KOPI_ICED_OPTIONS = [
  {
    id: "ukuran",
    name: "Ukuran",
    type: "single",
    required: true,
    default: "reguler",
    choices: [
      { id: "reguler", label: "Reguler (12oz)", price_delta: 0 },
      { id: "large", label: "Large (16oz)", price_delta: 4000 },
    ],
  },
  {
    id: "gula",
    name: "Level Gula",
    type: "single",
    required: true,
    default: "normal-sugar",
    choices: [
      { id: "normal-sugar", label: "Normal Sugar", price_delta: 0 },
      { id: "less-sugar", label: "Less Sugar", price_delta: 0 },
      { id: "no-sugar", label: "No Sugar", price_delta: 0 },
    ],
  },
  {
    id: "es",
    name: "Level Es",
    type: "single",
    required: true,
    default: "normal-ice",
    choices: [
      { id: "normal-ice", label: "Normal Ice", price_delta: 0 },
      { id: "less-ice", label: "Less Ice", price_delta: 0 },
    ],
  },
  {
    id: "addon-kopi",
    name: "Add-on Kopi",
    type: "multi",
    required: false,
    choices: [
      { id: "oat-milk", label: "Ganti Oat Milk", price_delta: 6000 },
      { id: "extra-shot", label: "Extra Espresso Shot", price_delta: 5000 },
    ],
  },
];

const KOPI_TEMP_OPTIONS = [
  {
    id: "suhu",
    name: "Suhu",
    type: "single",
    required: true,
    default: "iced",
    choices: [
      { id: "iced", label: "Iced (Dingin)", price_delta: 0 },
      { id: "hot", label: "Hot (Panas)", price_delta: 0 },
    ],
  },
  ...KOPI_ICED_OPTIONS.filter((group) => group.id !== "es"),
];

export const SAMPLE_MENU = [
  {
    slug: "cwie-mie-original",
    name: "Cwie Mie Original",
    category: "Cwie Mie",
    price: 18000,
    available: true,
    badge: "Best Seller",
    description:
      "Mie tipis kenyal dengan taburan ayam cincang gurih, selada segar, acar timun, pangsit rebus, dan kuah kaldu hangat.",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 1,
    option_groups: CWIE_MIE_OPTIONS,
  },
  {
    slug: "cwie-mie-bakso",
    name: "Cwie Mie Bakso Komplit",
    category: "Cwie Mie",
    price: 24000,
    available: true,
    badge: "Favorit",
    description:
      "Porsi komplit cwie mie original dilengkapi 3 bakso sapi kenyal, pangsit goreng renyah, dan kuah kaldu gurih.",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 2,
    option_groups: CWIE_MIE_OPTIONS,
  },
  {
    slug: "cwie-mie-jamur",
    name: "Cwie Mie Ayam Jamur",
    category: "Cwie Mie",
    price: 22000,
    available: true,
    description:
      "Cwie mie hangat dengan topping tumisan ayam jamur manis-gurih rumahan yang lembut dan wangi.",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 3,
    option_groups: CWIE_MIE_OPTIONS,
  },
  {
    slug: "cwie-mie-yamin",
    name: "Cwie Mie Yamin Manis",
    category: "Cwie Mie",
    price: 20000,
    available: true,
    description:
      "Racikan mie yamin kecap manis gurih dengan taburan ayam cincang, bawang goreng, dan kuah kaldu terpisah.",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 4,
    option_groups: CWIE_MIE_OPTIONS,
  },
  {
    slug: "cwie-mie-keju-pedas",
    name: "Cwie Mie Chili Oil Keju",
    category: "Cwie Mie",
    price: 26000,
    available: false,
    badge: "Seasonal",
    description:
      "Cwie mie pedas chili oil dengan saus keju creamy (stok harian terbatas).",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 5,
    option_groups: CWIE_MIE_OPTIONS,
  },
  {
    slug: "es-kopi-susu-kinarasa",
    name: "Es Kopi Susu Kinarasa",
    category: "Kopi",
    price: 18000,
    available: true,
    badge: "Best Seller",
    description:
      "Espresso house blend, susu segar creamy, dan gula aren organik lembut — manis seimbang buat teman makan mie.",
    image_url: "/assets/kopi-susu.jpg",
    sort_order: 6,
    option_groups: KOPI_ICED_OPTIONS,
  },
  {
    slug: "americano",
    name: "Americano",
    category: "Kopi",
    price: 15000,
    available: true,
    description:
      "Double shot espresso arabica blend dengan karakter clean, nutty, dan aftertaste cokelat ringan.",
    image_url: "/assets/kopi-susu.jpg",
    sort_order: 7,
    option_groups: [
      {
        id: "suhu",
        name: "Suhu",
        type: "single",
        required: true,
        default: "iced",
        choices: [
          { id: "iced", label: "Iced (Dingin)", price_delta: 0 },
          { id: "hot", label: "Hot (Panas)", price_delta: 0 },
        ],
      },
      KOPI_ICED_OPTIONS[0],
      KOPI_ICED_OPTIONS[1],
      {
        id: "addon-kopi",
        name: "Add-on Kopi",
        type: "multi",
        required: false,
        choices: [{ id: "extra-shot", label: "Extra Espresso Shot", price_delta: 5000 }],
      },
    ],
  },
  {
    slug: "caffe-latte",
    name: "Caffe Latte",
    category: "Kopi",
    price: 20000,
    available: true,
    description:
      "Espresso halus berpadu susu segar silky tanpa sirup tambahan, nikmat diminum panas maupun dingin.",
    image_url: "/assets/kopi-susu.jpg",
    sort_order: 8,
    option_groups: KOPI_TEMP_OPTIONS,
  },
  {
    slug: "pandan-cream-latte",
    name: "Pandan Cream Latte",
    category: "Kopi",
    price: 22000,
    available: true,
    badge: "Signature",
    description:
      "Kopi susu wangi pandan alami dengan lapisan cream lembut yang ringan dan harum.",
    image_url: "/assets/kopi-susu.jpg",
    sort_order: 9,
    option_groups: KOPI_ICED_OPTIONS,
  },
  {
    slug: "matcha-latte",
    name: "Matcha Latte (Non-Kopi)",
    category: "Kopi",
    price: 22000,
    available: true,
    description:
      "Uji matcha lembut dengan susu creamy untuk pilihan non-kopi yang menenangkan.",
    image_url: "/assets/kopi-susu.jpg",
    sort_order: 10,
    option_groups: [
      {
        id: "suhu",
        name: "Suhu",
        type: "single",
        required: true,
        default: "iced",
        choices: [
          { id: "iced", label: "Iced (Dingin)", price_delta: 0 },
          { id: "hot", label: "Hot (Panas)", price_delta: 0 },
        ],
      },
      KOPI_ICED_OPTIONS[0],
      KOPI_ICED_OPTIONS[1],
      {
        id: "addon-kopi",
        name: "Add-on",
        type: "multi",
        required: false,
        choices: [{ id: "oat-milk", label: "Ganti Oat Milk", price_delta: 6000 }],
      },
    ],
  },
  {
    slug: "pangsit-goreng-porsi",
    name: "Pangsit Goreng Isi Ayam (5 pcs)",
    category: "Pendamping",
    price: 14000,
    available: true,
    description:
      "Kulit pangsit renyah berisi ayam berbumbu dengan cocolan sambal manis atau chili oil.",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 11,
    option_groups: [
      {
        id: "saus",
        name: "Pilihan Saus",
        type: "single",
        required: true,
        default: "sambal-manis",
        choices: [
          { id: "sambal-manis", label: "Sambal Manis", price_delta: 0 },
          { id: "chili-oil", label: "Chili Oil Kinarasa", price_delta: 2000 },
        ],
      },
    ],
  },
  {
    slug: "paket-mie-kopi",
    name: "Paket Hemat Cwie Mie + Kopi Susu",
    category: "Paket Hemat",
    price: 33000,
    available: true,
    badge: "Hemat Rp 3rb",
    description:
      "1 porsi Cwie Mie Original + 1 cup Es Kopi Susu Kinarasa (Reguler). Pilihan paling pas untuk makan siang.",
    image_url: "/assets/cwie-mie.jpg",
    sort_order: 12,
    option_groups: [
      CWIE_MIE_OPTIONS[0],
      CWIE_MIE_OPTIONS[1],
      KOPI_ICED_OPTIONS[1],
      KOPI_ICED_OPTIONS[2],
    ],
  },
];
