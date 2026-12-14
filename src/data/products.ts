// Unda A Hundy - Phase 1 product catalog.
//
// Status: the drop is NOT live yet. Every product here is display-only.
// There are no prices, no SKU/inventory, and no cart wiring until the drop
// has real stock behind it. Do not add a price field without Daron's
// go-ahead, because a published price is a commitment.
//
// PHOTOS
// Source library (founder's OneDrive):
//   OneDrive\Documents\UAH\Unda A Hundy Images\Product photos
//
// The originals were flat-lay photos on a seamless near-white backdrop
// (rgb 247,255,244). The WHITE garments sat only a few units away from that
// backdrop and were effectively invisible:
//
//   white-tee-back    90.1% of pixels within 30 of the backdrop
//   white-sweatshirt  87.6%
//   white-tee-front   70.7%
//   black-tee.jpg     54.7%   <- the readable comparison
//
// So every photo was cut out to transparent WebP by flooding the backdrop
// inward from the image border (tolerance 18), which stops at the garment
// edge instead of deleting the shirt. The cutout sits on a mid-grey well so
// both the white and the black pieces read clearly.
//
// FRONT AND BACK
// The tees were shot twice - once from the front, once from the back - and
// they are the SAME t-shirt. They are one product with two views, not two
// products. That is why a tee card shows two images side by side.

export interface ProductView {
  /** 'Front', 'Back' or 'Angle' */
  label: string;
  image: string;
  /** Intrinsic pixel width of the source image, so the browser reserves the right box. */
  width: number;
  /** Intrinsic pixel height of the source image. */
  height: number;
  alt: string;
}

export interface ProductDetails {
  /**
   * The blank the product is printed on.
   *
   * INTERNAL ONLY - the supplier and model number are never shown to
   * customers. They describe the garment, not the brand.
   */
  blank: string;
  /** Fibre content, with percentages. */
  fabric: string;
  /** Weight, where the vendor publishes one. */
  weight?: string;
  /** Construction notes worth stating. */
  construction?: string;
  /** Fit and sizing. */
  fit?: string;
  /** Care instructions. */
  care?: string;
}

export interface Product {
  name: string;
  /** URL slug for the product detail page. */
  slug: string;
  category: 'Hats' | 'Tees' | 'Polos' | 'Sweatshirts';
  /**
   * How the U/99 mark is applied to the blank.
   *
   * This follows the vendor routing settled 2026-12-11: hats and polos are
   * ALWAYS embroidered, tees and sweatshirts are printed (DTF). Never swap a
   * hat or polo to a print - that decision is permanent unless Daron says
   * otherwise.
   */
  decoration: string;
  /** One line on the card. */
  blurb: string;
  /** The longer description, shown in the details disclosure. */
  description: string;
  /** Materials and construction. */
  details: ProductDetails;
  views: ProductView[];
}

export const products: Product[] = [
  {
    name: 'U/99 Signature Trucker — Midnight',
    slug: 'u99-signature-trucker-midnight',
    category: 'Hats',
    decoration: 'Embroidered',
    blurb: 'The one you reach for before the first tee.',
    description:
      'Structured and stiff-backed, so the U/99 sits straight instead of sliding around mid-round. A trucker that holds its shape and breathes.',
    details: {
      blank: 'Yupoong 6606 Retro Trucker',
      fabric:
        '60% cotton / 40% polyester, or 74% polyester / 26% cotton. Composition varies by colourway and available stock.',
      construction:
        'Structured six-panel with hard buckram front panels, flat Permacurv visor with matching undervisor, breathable mesh back, plastic snap closure.',
      fit: 'Mid-profile with a low-profile embroidery area. One size, adjustable.',
      care: 'Spot clean with a damp cloth. Do not machine wash, tumble dry, or iron the embroidery.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-all-black-hat-front.webp',
        width: 574,
        height: 584,
        alt: 'Unda A Hundy all black retro trucker hat',
      },
      {
        label: 'Back',
        image: '/images/products/u99-all-black-hat-back.webp',
        width: 573,
        height: 505,
        alt: 'Unda A Hundy all black retro trucker hat, back view',
      },
      {
        label: 'Angle',
        image: '/images/products/u99-all-black-hat-angle.webp',
        width: 982,
        height: 953,
        alt: 'Unda A Hundy all black retro trucker hat, three-quarter angle',
      },
    ],
  },
  {
    name: 'U/99 Contrast Trucker',
    slug: 'u99-contrast-trucker',
    category: 'Hats',
    decoration: 'Embroidered',
    blurb: 'Clean contrast. Same quiet confidence.',
    description:
      'Black in front, white mesh behind. The same structured six-panel build as the all-black, so it holds its shape and the colour does the talking.',
    details: {
      blank: 'Yupoong 6606 Retro Trucker',
      fabric:
        '60% cotton / 40% polyester, or 74% polyester / 26% cotton. Composition varies by colourway and available stock.',
      construction:
        'Black and white colourway with a white mesh back. Structured six-panel with hard buckram front panels, flat Permacurv visor with matching undervisor, plastic snap closure.',
      fit: 'Mid-profile with a low-profile embroidery area. One size, adjustable.',
      care: 'Spot clean with a damp cloth. Do not machine wash, tumble dry, or iron the embroidery.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-bw-cap-front.webp',
        width: 574,
        height: 584,
        alt: 'Unda A Hundy black and white retro trucker hat',
      },
      {
        label: 'Back',
        image: '/images/products/u99-bw-cap-back.webp',
        width: 573,
        height: 505,
        alt: 'Unda A Hundy black and white retro trucker hat, back view',
      },
      {
        label: 'Angle',
        image: '/images/products/u99-bw-cap-angle.webp',
        width: 982,
        height: 952,
        alt: 'Unda A Hundy black and white retro trucker hat, three-quarter angle',
      },
    ],
  },
  {
    name: 'Break 100 Essential Tee — Black',
    slug: 'break-100-essential-tee-black',
    category: 'Tees',
    decoration: 'Printed',
    blurb: 'Built for the walk from the car to the first shot.',
    description:
      'Garment-dyed, so it fades the way a good shirt should, and heavy enough to stay put through a long afternoon. U/99 on the chest.',
    details: {
      blank: 'Comfort Colors 1717 Unisex Heavyweight T-Shirt',
      fabric: '100% ring-spun cotton',
      weight: '6.1 oz/yd sq (206.8 g/m sq)',
      construction:
        'Garment-dyed and pre-shrunk, with a twill-taped neck and shoulders. OEKO-TEX Standard 100 certified.',
      fit: 'Unisex',
      care: 'Machine wash cold inside out with like colours. Tumble dry low. Warm iron if needed. Do not bleach.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-black-tee-front.webp',
        width: 982,
        height: 1139,
        alt: 'Unda A Hundy black tee, front view',
      },
      {
        label: 'Back',
        image: '/images/products/u99-black-tee-back.webp',
        width: 982,
        height: 1139,
        alt: 'Unda A Hundy black tee, back view with the graphic across the shoulders',
      },
    ],
  },
  {
    name: 'Break 100 Essential Tee — White',
    slug: 'break-100-essential-tee-white',
    category: 'Tees',
    decoration: 'Printed',
    blurb: 'Clean white. Clean mark. Nothing extra.',
    description:
      'Same heavyweight cotton as the black, dyed clean white. U/99 on the chest, road-to-99 across the shoulders.',
    details: {
      blank: 'Comfort Colors 1717 Unisex Heavyweight T-Shirt',
      fabric: '100% ring-spun cotton',
      weight: '6.1 oz/yd sq (206.8 g/m sq)',
      construction:
        'Garment-dyed and pre-shrunk, with a twill-taped neck and shoulders. OEKO-TEX Standard 100 certified.',
      fit: 'Unisex',
      care: 'Machine wash cold inside out with like colours. Tumble dry low. Warm iron if needed. Do not bleach.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-white-tee-front.webp',
        width: 982,
        height: 1126,
        alt: 'Unda A Hundy white tee, front view with the chest logo',
      },
      {
        label: 'Back',
        image: '/images/products/u99-white-tee-back.webp',
        width: 982,
        height: 1138,
        alt: 'Unda A Hundy white tee, back view with the graphic across the shoulders',
      },
    ],
  },
  {
    name: 'U/99 Signature Polo — Midnight',
    slug: 'u99-signature-polo-midnight',
    category: 'Polos',
    decoration: 'Embroidered',
    blurb: 'For the range, the course, and the drive home.',
    description:
      'Pique knit with a collar that still looks right at the end of the day. Workwear build, clean enough for the clubhouse.',
    details: {
      blank: 'Port Authority K500',
      fabric: '65% polyester / 35% cotton pique',
      weight: '5.0 oz/yd sq',
      construction: 'Side-seamed, with a ribbed collar and a three-button placket.',
      fit: 'Relaxed, unisex',
      care: 'Machine wash cold with like colours. Do not bleach. Tumble dry low. Iron inside out if needed.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-black-polo.webp',
        width: 982,
        height: 1126,
        alt: 'Unda A Hundy black polo shirt',
      },
    ],
  },
  {
    name: 'U/99 Signature Polo — Graphite',
    slug: 'u99-signature-polo-graphite',
    category: 'Polos',
    decoration: 'Embroidered',
    blurb: 'Same cut. Lighter weight. Built for a warm day.',
    description:
      'The same pique knit and the same collar, in graphite. Built for a warm day and a long drive home.',
    details: {
      blank: 'Port Authority K500',
      fabric: '65% polyester / 35% cotton pique',
      weight: '5.0 oz/yd sq',
      construction: 'Side-seamed, with a ribbed collar and a three-button placket.',
      fit: 'Relaxed, unisex',
      care: 'Machine wash cold with like colours. Do not bleach. Tumble dry low. Iron inside out if needed.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-signature-polo-graphite.webp',
        width: 982,
        height: 1116,
        alt: 'Unda A Hundy graphite polo shirt',
      },
    ],
  },
  {
    name: 'U/99 Heritage Crewneck — Black',
    slug: 'u99-heritage-crewneck-black',
    category: 'Sweatshirts',
    decoration: 'Printed',
    blurb: 'For the 7 AM cold that nobody else shows up for.',
    description:
      'Mid-weight fleece, smooth face, brushed inside. Pull it on when the 7 AM cold shows up, and leave it on through the round.',
    details: {
      blank: 'Lane Seven LS14004',
      fabric: '80% cotton / 20% recycled polyester',
      weight: '8.25 oz',
      construction: 'Three-end fleece with ribbed cuffs and a ribbed waistband.',
      fit: 'Unisex',
      care: 'Machine wash cold inside out with like colours. Do not bleach. Tumble dry low. Do not iron the print.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-black-sweatshirt.webp',
        width: 982,
        height: 1134,
        alt: 'Unda A Hundy black sweatshirt',
      },
    ],
  },
  {
    name: 'U/99 Heritage Crewneck — White',
    slug: 'u99-heritage-crewneck-white',
    category: 'Sweatshirts',
    decoration: 'Printed',
    blurb: 'Heavyweight. Off-white. Built to last the season.',
    description:
      'Off-white fleece, same weight, same brushed interior. The one that ends up in the bag every single time.',
    details: {
      blank: 'Lane Seven LS14004',
      fabric: '80% cotton / 20% recycled polyester',
      weight: '8.25 oz',
      construction: 'Three-end fleece with ribbed cuffs and a ribbed waistband.',
      fit: 'Unisex',
      care: 'Machine wash cold inside out with like colours. Do not bleach. Tumble dry low. Do not iron the print.',
    },
    views: [
      {
        label: 'Front',
        image: '/images/products/u99-white-sweatshirt.webp',
        width: 982,
        height: 1137,
        alt: 'Unda A Hundy white sweatshirt',
      },
    ],
  },
];

/**
 * The U/99 mark, shown on its own.
 *
 * This used to be the full 'teaser' photo of the mark on a chest, but that
 * photo is a shot of a long-sleeve performance garment - a blank that is not
 * in the drop at all - so on a product page it read as a picture of THAT
 * product instead of a picture of the mark. It also showed the mark stitched,
 * while the tee and sweatshirt are printed.
 *
 * `u99-mark.webp` is now the real brand artwork: the U/99 mark taken from the
 * founder logo library, trimmed to the artwork and exported to WebP.
 */
export const logoPlacement = {
  image: '/images/products/u99-mark.webp',
  alt: 'The U/99 mark',
  caption: 'The U/99 mark.',
};
