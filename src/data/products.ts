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
  /** 'Front' or 'Back' */
  label: string;
  image: string;
  alt: string;
}

export interface Product {
  name: string;
  category: 'Hats' | 'Tees' | 'Polos' | 'Sweatshirts';
  blurb: string;
  views: ProductView[];
}

export const products: Product[] = [
  {
    name: 'All Black Hat',
    category: 'Hats',
    blurb: 'The one you reach for before the first tee.',
    views: [
      {
        label: 'Front',
        image: '/images/products/6606-all-black-hat.webp',
        alt: 'Unda A Hundy all black retro trucker hat',
      },
      {
        label: 'Back',
        image: '/images/products/6606-all-black-hat-back.webp',
        alt: 'Unda A Hundy all black retro trucker hat, back view',
      },
    ],
  },
  {
    name: 'Black & White Cap',
    category: 'Hats',
    blurb: 'Clean contrast. Same quiet confidence.',
    views: [
      {
        label: 'Front',
        image: '/images/products/6606-black-white-cap.webp',
        alt: 'Unda A Hundy black and white retro trucker hat',
      },
      {
        label: 'Back',
        image: '/images/products/6606-black-white-cap-back.webp',
        alt: 'Unda A Hundy black and white retro trucker hat, back view',
      },
    ],
  },
  {
    name: 'Black Tee',
    category: 'Tees',
    blurb: 'Built for the walk from the car to the first shot.',
    views: [
      {
        label: 'Front',
        image: '/images/products/black-tee.webp',
        alt: 'Unda A Hundy black tee, front view',
      },
      {
        label: 'Back',
        image: '/images/products/black-tee-back.webp',
        alt: 'Unda A Hundy black tee, back view with the graphic across the shoulders',
      },
    ],
  },
  {
    name: 'White Tee',
    category: 'Tees',
    blurb: 'Clean white. Clean mark. Nothing extra.',
    views: [
      {
        label: 'Front',
        image: '/images/products/white-tee-front.webp',
        alt: 'Unda A Hundy white tee, front view with the chest logo',
      },
      {
        label: 'Back',
        image: '/images/products/white-tee-back.webp',
        alt: 'Unda A Hundy white tee, back view with the graphic across the shoulders',
      },
    ],
  },
  {
    name: 'Black Polo',
    category: 'Polos',
    blurb: 'For the range, the course, and the drive home.',
    views: [
      {
        label: 'Front',
        image: '/images/products/black-polo.webp',
        alt: 'Unda A Hundy black polo shirt',
      },
    ],
  },
  {
    name: 'Grey Polo',
    category: 'Polos',
    blurb: 'Same cut. Lighter weight. Built for a warm day.',
    views: [
      {
        label: 'Front',
        image: '/images/products/grey-polo.webp',
        alt: 'Unda A Hundy grey polo shirt',
      },
    ],
  },
  {
    name: 'Black Sweatshirt',
    category: 'Sweatshirts',
    blurb: 'For the 7 AM cold that nobody else shows up for.',
    views: [
      {
        label: 'Front',
        image: '/images/products/black-sweatshirt.webp',
        alt: 'Unda A Hundy black sweatshirt',
      },
    ],
  },
  {
    name: 'White Sweatshirt',
    category: 'Sweatshirts',
    blurb: 'Heavyweight. Off-white. Built to last the season.',
    views: [
      {
        label: 'Front',
        image: '/images/products/white-sweatshirt.webp',
        alt: 'Unda A Hundy white sweatshirt',
      },
    ],
  },
];

/**
 * U/99 left-chest mark placement graphic. This is artwork, not a garment
 * photo, so it is shown on its own rather than inside the product grid.
 */
export const logoPlacement = {
  image: '/images/products/u99-logo-chest.webp',
  alt: 'U/99 logo placement on the left chest',
  caption: 'The U/99 mark, left chest.',
};
