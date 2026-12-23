// Smart Canteen — menu + add-on geometry lifted from the Figma file
// (file key JslXfTGnJvEZpNFi3rh6oR, page 0:1). All px values live in the 430x932 frame space.

export type ShadowBox = {
  src: string;
  left: number;
  top: number;
  width: number;
  height: number;
};

export type ImageBox = {
  src: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fit?: "cover" | "contain";
  rotate?: number;
};

export type Addon = {
  id: string;
  name: string;
  price: number;
  img: ImageBox;
  shadows: ShadowBox[];
};

export type MenuItem = {
  id: string;
  name: string;
  price: number;
  image: string;
  fit?: "cover" | "contain";
};

export const MENU: MenuItem[] = [
  { id: "burger", name: "Cheeseburger Wendy's Burger", price: 8.245, image: "/figma/burger.png" },
  { id: "fries", name: "Crispy French Fries", price: 3.5, image: "/figma/fries.png" },
  { id: "coleslaw", name: "Coleslaw", price: 2.9, image: "/figma/coleslaw.png" },
  { id: "salad", name: "Garden Salad", price: 4.2, image: "/figma/salad.png" },
  { id: "onion", name: "Onion Rings", price: 3.8, image: "/figma/onion-rings.png" },
  { id: "mozzarella", name: "Mozzarella Sticks", price: 4.6, image: "/figma/mozzarella.png" },
  { id: "cheese", name: "Cheese Bites", price: 3.2, image: "/figma/cheese.png" },
  { id: "bacons", name: "Bacon Bites", price: 4.8, image: "/figma/bacons.png" },
];

export function getMenuItem(id: string): MenuItem {
  return MENU.find((m) => m.id === id) ?? MENU[0];
}

// --- Toppings (Figma "Frame 78": 7 cards, 84 x 99 each) ---------------------
export const TOPPINGS: Addon[] = [
  {
    id: "tomato",
    name: "Tomato",
    price: 0.5,
    shadows: [{ src: "/figma/shadow-10.svg", left: 7.71, top: 19.42, width: 70.29, height: 43.08 }],
    img: { src: "/figma/tomato.png", left: 15, top: 8, width: 55, height: 45.911, fit: "cover" },
  },
  {
    id: "onions",
    name: "Onions",
    price: 0.5,
    shadows: [{ src: "/figma/shadow-11.svg", left: 8, top: 5, width: 70, height: 58 }],
    img: { src: "/figma/onions.png", left: 18, top: 8, width: 48, height: 47.04, fit: "cover" },
  },
  {
    id: "pickles",
    name: "Pickles",
    price: 0.5,
    shadows: [
      { src: "/figma/shadow-12.svg", left: 4, top: 19, width: 43, height: 44 },
      { src: "/figma/shadow-12.svg", left: 16, top: 20, width: 43, height: 44 },
      { src: "/figma/shadow-17.svg", left: 37, top: 19, width: 36, height: 39 },
    ],
    img: { src: "/figma/pickles.png", left: 9, top: 10, width: 65, height: 43.206, fit: "cover" },
  },
  {
    id: "bacons",
    name: "Bacons",
    price: 0.5,
    shadows: [{ src: "/figma/shadow-18.svg", left: 8, top: 24.79, width: 64, height: 35.21 }],
    img: { src: "/figma/bacons.png", left: 3, top: 6, width: 70, height: 59, fit: "cover" },
  },
  {
    id: "cheese",
    name: "Cheese",
    price: 0.5,
    shadows: [{ src: "/figma/shadow-19.svg", left: 13, top: 23.25, width: 50.5, height: 32.25 }],
    img: { src: "/figma/cheese.png", left: 3, top: 6, width: 70, height: 60, fit: "cover" },
  },
  {
    id: "mushroom",
    name: "Mushroom",
    price: 0.5,
    shadows: [{ src: "/figma/shadow-20.svg", left: 12, top: 17.5, width: 61, height: 42.5 }],
    img: { src: "/figma/mushroom.png", left: 12, top: 8, width: 60, height: 48, fit: "cover" },
  },
  {
    id: "avocado",
    name: "Avocado",
    price: 0.5,
    shadows: [{ src: "/figma/shadow-21.svg", left: 7.71, top: 19.5, width: 61.79, height: 39 }],
    img: { src: "/figma/avocado.png", left: 12, top: 6, width: 60, height: 49.36, fit: "cover" },
  },
];

// --- Side options (Figma "Frame 79": 5 cards, 84 x 116 each) ----------------
export const SIDES: Addon[] = [
  {
    id: "fries",
    name: "Fries",
    price: 1.0,
    shadows: [{ src: "/figma/shadow-13.svg", left: 7, top: 20, width: 66, height: 49 }],
    img: { src: "/figma/fries.png", left: 7, top: 16, width: 70, height: 46.667, fit: "cover" },
  },
  {
    id: "coleslaw",
    name: "Coleslaw",
    price: 1.0,
    shadows: [{ src: "/figma/shadow-13.svg", left: 7, top: 20, width: 66, height: 49 }],
    img: { src: "/figma/coleslaw.png", left: 9, top: 10, width: 65, height: 56.333, fit: "cover" },
  },
  {
    id: "salad",
    name: "Salad",
    price: 1.0,
    shadows: [{ src: "/figma/shadow-14.svg", left: 5, top: 23.92, width: 74, height: 48.58 }],
    img: {
      src: "/figma/salad.png",
      left: 8.04,
      top: 12.14,
      width: 68,
      height: 48.344,
      fit: "cover",
      rotate: -25.09,
    },
  },
  {
    id: "onion",
    name: "Onion",
    price: 1.0,
    shadows: [{ src: "/figma/shadow-15.svg", left: 5, top: 22.68, width: 74, height: 46.32 }],
    img: { src: "/figma/onion-rings.png", left: 7, top: 4, width: 70, height: 70, fit: "cover" },
  },
  {
    id: "mozzarella",
    name: "Mozzarella",
    price: 1.0,
    shadows: [{ src: "/figma/shadow-16.svg", left: 5, top: 22.68, width: 74, height: 46.32 }],
    img: { src: "/figma/mozzarella.png", left: 10, top: 0, width: 65, height: 86.667, fit: "cover" },
  },
];

export const ADDONS_BY_ID: Record<string, Addon> = Object.fromEntries(
  [...TOPPINGS, ...SIDES].map((a) => [a.id, a]),
);

export const STORE_NAME = "Smart Canteen";
export const STUDENT_NAME = "Sophia Patel";
