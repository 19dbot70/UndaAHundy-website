// Unda A Hundy - Phase 1 product catalog.
//
// Status: the drop is NOT live yet. Every product here is display-only.
// There are no prices, no SKU/inventory, and no cart wiring until the drop
// has real stock behind it. Do not add a price field without Daron's
// go-ahead, because a published price is a commitment.
//
// Photos come from the founder's source library:
//   OneDrive\Documents\UAH\Unda A Hundy Images\Product photos
// They were copied into public/images/products with clean lowercase names.
//
// Two source files are near-duplicates of another (the all-black hat and the
// black-and-white cap were shot twice). The duplicates are kept out of the
// catalog, and the unique angle of each is chosen below.

export interface Product {
  name: string;
  category: 'Hats' | 'Tees' | 'Polos' | 'Sweatshirts';
  blurb: string;
  image: string;
  alt: string;
  /** Optional: mark a piece that shows the graphic detail rather than the whole garment. */
  detail?: boolean;
}

export const products: Product[] = [
  {
    name: 'All Black Hat',
    category: 'Hats',
    blurb: 'The one you reach for before the first tee.',
    image: '/images/products/all-black-hat.jpg',
    alt: 'Unda A Hundy all black fitted cap',
  },
  {
    name: 'Black & White Cap',
    category: 'Hats',
    blurb: 'Clean contrast. Same quiet confidence.',
    image: '/images/products/black-white-cap.jpg',
    alt: 'Unda A Hundy black and white panel cap',
  },
  {
    name: 'Black Polo',
    category: 'Polos',
    blurb: 'For the range, the course, and the drive home.',
    image: '/images/products/black-polo.jpg',
    alt: 'Unda A Hundy black polo shirt',
  },
  {
    name: 'Grey Polo',
    category: 'Polos',
    blurb: 'Same cut. Lighter weight. Built for a warm day.',
    image: '/images/products/grey-polo.jpg',
    alt: 'Unda A Hundy grey polo shirt',
  },
  {
    name: 'Black Tee',
    category: 'Tees',
    blurb: 'Built for the walk from the car to the first shot.',
    image: '/images/products/black-tee.jpg',
    alt: 'Unda A Hundy black tee, front',
  },
  {
    name: 'White Tee',
    category: 'Tees',
    blurb: 'Clean white. Clean mark. Nothing extra.',
    image: '/images/products/white-tee-front.jpg',
    alt: 'Unda A Hundy white tee, front',
  },
  {
    name: 'Black Tee - Back',
    category: 'Tees',
    blurb: 'The back graphic is the whole point.',
    image: '/images/products/black-tee-back.jpg',
    alt: 'Unda A Hundy black tee, back graphic',
    detail: true,
  },
  {
    name: 'White Tee - Back',
    category: 'Tees',
    blurb: 'Still Chasin\' 99 across the shoulders.',
    image: '/images/products/white-tee-back.jpg',
    alt: 'Unda A Hundy white tee, back graphic',
    detail: true,
  },
  {
    name: 'Black Sweatshirt',
    category: 'Sweatshirts',
    blurb: 'For the 7 AM cold that nobody else shows up for.',
    image: '/images/products/black-sweatshirt.jpg',
    alt: 'Unda A Hundy black sweatshirt',
  },
  {
    name: 'White Sweatshirt',
    category: 'Sweatshirts',
    blurb: 'Heavyweight. Off-white. Built to last the season.',
    image: '/images/products/white-sweatshirt.jpg',
    alt: 'Unda A Hundy white sweatshirt',
  },
];

/**
 * U/99 left-chest mark placement graphic. This is artwork, not a garment
 * photo, so it is shown on its own rather than inside the product grid.
 */
export const logoPlacement = {
  image: '/images/products/u99-logo-chest.png',
  alt: 'U/99 logo placement on the left chest',
  caption: 'The U/99 mark, left chest.',
};
